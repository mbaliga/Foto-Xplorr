package com.fotoxplorr.core.formats.probe

import com.fotoxplorr.core.formats.raw.ByteSource
import com.fotoxplorr.core.formats.raw.Reader
import com.fotoxplorr.core.formats.raw.Tiff
import com.fotoxplorr.core.formats.raw.TiffIfd
import com.fotoxplorr.core.formats.raw.u16
import com.fotoxplorr.core.formats.raw.u32
import com.fotoxplorr.core.formats.raw.u8

/**
 * What a file says about itself, read from its headers alone. Everything is nullable or zero when the
 * file does not say: a caller falls back (to the file's modified time, say) rather than to a guess.
 *
 * [width] and [height] are the stored pixel size, before [orientation] (EXIF 1..8, null when absent) is applied.
 */
data class MediaFacts(
    val width: Int = 0,
    val height: Int = 0,
    val orientation: Int? = null,
    val taken: TakenStamp? = null,
    val durationMs: Long = 0,
    val camera: String? = null,
) {
    val isEmpty: Boolean get() = this == EMPTY

    companion object {
        val EMPTY = MediaFacts()
    }
}

/**
 * When a photo or video was taken. EXIF stores a wall-clock time and only sometimes the zone it was read in;
 * a video container stores UTC. [localMillis] is the wall clock laid out as if it were UTC; with a known
 * [offsetMinutes] the instant is exact, without one the caller has to supply the zone.
 */
data class TakenStamp(val localMillis: Long, val offsetMinutes: Int?) {
    /** The instant, asking [zoneOffsetMinutes] (given [localMillis]) only when the file did not record a zone. */
    fun toEpochMillis(zoneOffsetMinutes: (localMillis: Long) -> Int): Long =
        localMillis - (offsetMinutes ?: zoneOffsetMinutes(localMillis)) * 60_000L
}

/**
 * Header-only metadata for the platforms with no MediaStore or PhotoKit to ask: JPEG, PNG, WebP, GIF, BMP,
 * TIFF and TIFF-shaped RAW, HEIC/HEIF/AVIF, and MP4/MOV video. Pure Kotlin over a [ByteSource].
 *
 * Never throws and never reads a whole file: every read goes through the bounds-checked, budgeted [Reader]
 * the RAW preview extractor already uses. A file it does not understand gives [MediaFacts.EMPTY].
 */
object MediaProbe {
    private const val MAX_SEGMENTS = 512
    private const val MAX_BOXES = 4096
    private const val MAX_ITEMS = 4096

    private const val TAG_WIDTH = 0x0100
    private const val TAG_HEIGHT = 0x0101
    private const val TAG_MAKE = 0x010F
    private const val TAG_MODEL = 0x0110
    private const val TAG_DATE_TIME = 0x0132
    private const val TAG_EXIF_IFD = 0x8769
    private const val TAG_DATE_ORIGINAL = 0x9003
    private const val TAG_DATE_DIGITISED = 0x9004
    private const val TAG_OFFSET_ORIGINAL = 0x9011
    private const val TAG_PIXEL_X = 0xA002
    private const val TAG_PIXEL_Y = 0xA003

    /** Seconds between the QuickTime epoch (1904) and the Unix one. */
    private const val MAC_EPOCH_SECONDS = 2_082_844_800L

    fun probe(source: ByteSource): MediaFacts = try {
        val r = Reader(source)
        val h = r.bytes(0, minOf(32L, r.length).toInt())
        when {
            h == null || h.size < 12 -> MediaFacts.EMPTY
            h.u8(0) == 0xFF && h.u8(1) == 0xD8 -> jpeg(r)
            h.u8(0) == 0x89 && h.ascii(1, "PNG") -> png(r)
            h.ascii(0, "RIFF") && h.ascii(8, "WEBP") -> webp(r)
            h.ascii(0, "GIF8") -> MediaFacts(h.u16(6, true), h.u16(8, true))
            h.ascii(0, "BM") && h.size >= 26 -> bmp(h)
            h.ascii(4, "ftyp") || h.ascii(4, "moov") || h.ascii(4, "mdat") || h.ascii(4, "wide") || h.ascii(4, "free") -> bmff(r)
            h.ascii(0, "II") || h.ascii(0, "MM") -> Tiff.open(r, 0, r.length)?.let { tiff(it, ownSize = true) } ?: MediaFacts.EMPTY
            else -> MediaFacts.EMPTY
        }
    } catch (_: Exception) {
        MediaFacts.EMPTY
    }

    // ---- still images ------------------------------------------------------------------------

    private fun jpeg(r: Reader): MediaFacts {
        var pos = 2L
        var exif = MediaFacts.EMPTY
        repeat(MAX_SEGMENTS) {
            var head = r.bytes(pos, 4) ?: return exif
            // Fill bytes: any number of 0xFF may precede a marker.
            while (head.u8(0) == 0xFF && head.u8(1) == 0xFF) {
                pos++
                head = r.bytes(pos, 4) ?: return exif
            }
            if (head.u8(0) != 0xFF) return exif
            val marker = head.u8(1)
            if (marker == 0xDA || marker == 0xD9) return exif
            if (marker == 0x01 || marker in 0xD0..0xD8) {
                pos += 2
                return@repeat
            }
            val length = head.u16(2, false)
            if (length < 2) return exif
            if (marker == 0xE1 && exif.isEmpty && length >= 16) {
                val id = r.bytes(pos + 4, 6)
                if (id != null && id.ascii(0, "Exif") && id.u8(4) == 0) {
                    Tiff.open(r, pos + 10, minOf(pos + 2 + length, r.length))?.let { exif = tiff(it, ownSize = false) }
                }
            }
            if (marker in 0xC0..0xCF && marker != 0xC4 && marker != 0xC8 && marker != 0xCC) {
                val sof = r.bytes(pos + 5, 4) ?: return exif
                return exif.copy(width = sof.u16(2, false), height = sof.u16(0, false))
            }
            pos += 2 + length
        }
        return exif
    }

    private fun png(r: Reader): MediaFacts {
        val ihdr = r.bytes(16, 8) ?: return MediaFacts.EMPTY
        val size = MediaFacts(ihdr.dimension(0), ihdr.dimension(4))
        var pos = 8L
        repeat(MAX_SEGMENTS) {
            val head = r.bytes(pos, 8) ?: return size
            val length = head.u32(0, false)
            if (head.ascii(4, "eXIf")) {
                val exif = Tiff.open(r, pos + 8, minOf(pos + 8 + length, r.length))?.let { tiff(it, ownSize = false) }
                return exif?.copy(width = size.width, height = size.height) ?: size
            }
            if (head.ascii(4, "IEND")) return size
            pos += 12 + length
        }
        return size
    }

    private fun webp(r: Reader): MediaFacts {
        var width = 0
        var height = 0
        var pos = 12L
        repeat(MAX_SEGMENTS) {
            val head = r.bytes(pos, 8) ?: return MediaFacts(width, height)
            val length = head.u32(4, true)
            val body = pos + 8
            when {
                head.ascii(0, "VP8X") -> r.bytes(body + 4, 6)?.let {
                    width = 1 + (it.u8(0) or (it.u8(1) shl 8) or (it.u8(2) shl 16))
                    height = 1 + (it.u8(3) or (it.u8(4) shl 8) or (it.u8(5) shl 16))
                }
                head.ascii(0, "VP8 ") && width == 0 -> r.bytes(body + 6, 4)?.let {
                    width = it.u16(0, true) and 0x3FFF
                    height = it.u16(2, true) and 0x3FFF
                }
                head.ascii(0, "VP8L") && width == 0 -> r.bytes(body + 1, 4)?.let {
                    val bits = it.u32(0, true)
                    width = 1 + (bits and 0x3FFF).toInt()
                    height = 1 + ((bits shr 14) and 0x3FFF).toInt()
                }
                head.ascii(0, "EXIF") -> {
                    // Some writers keep the JPEG "Exif\0\0" prefix inside the chunk.
                    val prefixed = r.bytes(body, 6)?.let { it.ascii(0, "Exif") && it.u8(4) == 0 } == true
                    val exif = Tiff.open(r, if (prefixed) body + 6 else body, minOf(body + length, r.length))
                    return exif?.let { tiff(it, ownSize = false) }?.copy(width = width, height = height) ?: MediaFacts(width, height)
                }
            }
            pos = body + length + (length and 1)
        }
        return MediaFacts(width, height)
    }

    private fun bmp(h: ByteArray): MediaFacts {
        val width = h.u32(18, true).toInt()
        val height = h.u32(22, true).toInt()   // negative = top-down rows
        if (width <= 0 || height == 0 || height == Int.MIN_VALUE) return MediaFacts.EMPTY
        return MediaFacts(width, if (height < 0) -height else height)
    }

    // ---- EXIF --------------------------------------------------------------------------------

    /** [ownSize] when the TIFF IS the file (TIFF, RAW), so its own ImageWidth/ImageLength count. */
    private fun tiff(t: Tiff, ownSize: Boolean): MediaFacts {
        val ifd0 = t.readIfd(t.ifd0) ?: return MediaFacts.EMPTY
        val exif = ifd0.uint(t, TAG_EXIF_IFD)?.let { t.readIfd(it) }
        val stamp = exif?.text(t, TAG_DATE_ORIGINAL)?.let(::exifMillis)
            ?: exif?.text(t, TAG_DATE_DIGITISED)?.let(::exifMillis)
            ?: ifd0.text(t, TAG_DATE_TIME)?.let(::exifMillis)
        val offset = exif?.text(t, TAG_OFFSET_ORIGINAL)?.let(::exifOffset)
        val make = ifd0.text(t, TAG_MAKE).orEmpty()
        val model = ifd0.text(t, TAG_MODEL).orEmpty()
        // "Canon" + "Canon EOS R5" reads as "Canon EOS R5", "Google" + "Pixel 8" as "Google Pixel 8".
        val camera = when {
            model.isEmpty() -> make
            make.isEmpty() || model.startsWith(make.substringBefore(' '), ignoreCase = true) -> model
            else -> "$make $model"
        }
        var width = 0
        var height = 0
        if (ownSize) {
            width = (exif?.uint(t, TAG_PIXEL_X) ?: ifd0.uint(t, TAG_WIDTH) ?: 0L).toDimension()
            height = (exif?.uint(t, TAG_PIXEL_Y) ?: ifd0.uint(t, TAG_HEIGHT) ?: 0L).toDimension()
        }
        return MediaFacts(
            width = width,
            height = height,
            orientation = t.orientationOfIfd0(),
            taken = stamp?.let { TakenStamp(it, offset) },
            camera = camera.ifEmpty { null },
        )
    }

    private fun TiffIfd.uint(t: Tiff, tag: Int): Long? = entries.firstOrNull { it.tag == tag }?.let { t.uint(it) }

    private fun TiffIfd.text(t: Tiff, tag: Int): String? = entries.firstOrNull { it.tag == tag }?.let { t.ascii(it) }

    /** "2024:08:31 17:05:09" (some writers use '-' or 'T') as if it were UTC, or null for the all-zero and garbage values. */
    internal fun exifMillis(text: String): Long? {
        if (text.length < 19) return null
        fun number(from: Int, to: Int): Int? = text.substring(from, to).trim().toIntOrNull()
        val year = number(0, 4) ?: return null
        val month = number(5, 7) ?: return null
        val day = number(8, 10) ?: return null
        val hour = number(11, 13) ?: return null
        val minute = number(14, 16) ?: return null
        val second = number(17, 19) ?: return null
        if (year !in 1826..2200 || month !in 1..12 || day !in 1..daysIn(year, month)) return null
        if (hour !in 0..23 || minute !in 0..59 || second !in 0..60) return null
        return (epochDay(year, month, day) * 86_400L + hour * 3_600L + minute * 60L + second) * 1_000L
    }

    /** "+05:30" to 330. */
    internal fun exifOffset(text: String): Int? {
        val t = text.trim()
        if (t == "Z") return 0
        if (t.length < 6 || (t[0] != '+' && t[0] != '-') || t[3] != ':') return null
        val hours = t.substring(1, 3).toIntOrNull() ?: return null
        val minutes = t.substring(4, 6).toIntOrNull() ?: return null
        if (hours > 14 || minutes > 59) return null
        return (hours * 60 + minutes) * if (t[0] == '-') -1 else 1
    }

    private fun daysIn(year: Int, month: Int): Int = when (month) {
        2 -> if (year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)) 29 else 28
        4, 6, 9, 11 -> 30
        else -> 31
    }

    /** Days from 1970-01-01 (proleptic Gregorian). */
    private fun epochDay(year: Int, month: Int, day: Int): Long {
        val y = (if (month <= 2) year - 1 else year).toLong()
        val era = (if (y >= 0) y else y - 399) / 400
        val yearOfEra = y - era * 400
        val dayOfYear = (153 * (month + (if (month > 2) -3 else 9)) + 2) / 5 + day - 1
        val dayOfEra = yearOfEra * 365 + yearOfEra / 4 - yearOfEra / 100 + dayOfYear
        return era * 146_097 + dayOfEra - 719_468
    }

    // ---- ISO base media: MP4, MOV, HEIC, AVIF ------------------------------------------------

    private class Box(val type: String, val body: Long, val end: Long)

    /** The boxes directly inside [start, end), stopping at the first malformed one. */
    private fun boxes(r: Reader, start: Long, end: Long): List<Box> {
        val out = ArrayList<Box>()
        var pos = start
        while (pos + 8 <= end && out.size < MAX_BOXES) {
            val head = r.bytes(pos, 8) ?: break
            var size = head.u32(0, false)
            var body = pos + 8
            if (size == 1L) {
                val large = r.bytes(body, 8) ?: break
                size = (large.u32(0, false) shl 32) or large.u32(4, false)
                body += 8
            } else if (size == 0L) {
                size = end - pos
            }
            if (size < body - pos || size > end - pos) break
            out += Box(head.decodeToString(4, 8), body, pos + size)
            pos += size
        }
        return out
    }

    private fun bmff(r: Reader): MediaFacts {
        val top = boxes(r, 0, r.length)
        top.firstOrNull { it.type == "moov" }?.let { return movie(r, it) }
        top.firstOrNull { it.type == "meta" }?.let { return heif(r, it) }
        return MediaFacts.EMPTY
    }

    private fun movie(r: Reader, moov: Box): MediaFacts {
        val children = boxes(r, moov.body, moov.end)
        var durationMs = 0L
        var taken: TakenStamp? = null
        children.firstOrNull { it.type == "mvhd" }?.let { mvhd ->
            val version = r.bytes(mvhd.body, 1)?.u8(0) ?: return@let
            val created: Long
            val scale: Long
            val duration: Long
            if (version == 1) {
                val b = r.bytes(mvhd.body + 4, 28) ?: return@let
                created = (b.u32(0, false) shl 32) or b.u32(4, false)
                scale = b.u32(16, false)
                duration = (b.u32(20, false) shl 32) or b.u32(24, false)
            } else {
                val b = r.bytes(mvhd.body + 4, 16) ?: return@let
                created = b.u32(0, false)
                scale = b.u32(8, false)
                duration = b.u32(12, false).takeIf { it != 0xFFFFFFFFL } ?: 0L
            }
            if (scale > 0 && duration in 1..Long.MAX_VALUE / 1000) durationMs = duration * 1000 / scale
            val unix = created - MAC_EPOCH_SECONDS
            // Many encoders write 0 (1904) or a bare Unix 0; neither is a date anyone filmed on.
            if (unix > 0 && unix < 7_258_118_400L) taken = TakenStamp(unix * 1000, 0)
        }
        var width = 0
        var height = 0
        var orientation: Int? = null
        for (trak in children) {
            if (trak.type != "trak") continue
            val tkhd = boxes(r, trak.body, trak.end).firstOrNull { it.type == "tkhd" } ?: continue
            val version = r.bytes(tkhd.body, 1)?.u8(0) ?: continue
            val matrix = tkhd.body + if (version == 1) 52 else 40
            val b = r.bytes(matrix, 44) ?: continue
            val w = (b.u32(36, false) shr 16).toInt()
            val h = (b.u32(40, false) shr 16).toInt()
            if (w <= 0 || h <= 0 || w.toLong() * h <= width.toLong() * height) continue
            width = w
            height = h
            orientation = when {
                b.u32(4, false) == 0x00010000L -> 6
                b.u32(4, false) == 0xFFFF0000L -> 8
                b.u32(0, false) == 0xFFFF0000L -> 3
                else -> 1
            }
        }
        return MediaFacts(width, height, orientation, taken, durationMs)
    }

    private fun heif(r: Reader, meta: Box): MediaFacts {
        val children = boxes(r, meta.body + 4, meta.end)   // a full box: version and flags first
        var width = 0
        var height = 0
        children.firstOrNull { it.type == "iprp" }?.let { iprp ->
            val ipco = boxes(r, iprp.body, iprp.end).firstOrNull { it.type == "ipco" } ?: return@let
            for (box in boxes(r, ipco.body, ipco.end)) {
                if (box.type != "ispe") continue
                val b = r.bytes(box.body + 4, 8) ?: continue
                val w = b.dimension(0)
                val h = b.dimension(4)
                // The picture is a grid of tiles plus a thumbnail, each with its own size: the picture is the largest.
                if (w.toLong() * h > width.toLong() * height) {
                    width = w
                    height = h
                }
            }
        }
        val exifId = children.firstOrNull { it.type == "iinf" }?.let { exifItem(r, it) }
        val at = exifId?.let { id -> children.firstOrNull { it.type == "iloc" }?.let { itemOffset(r, it, id) } }
        val exif = at?.let { (offset, length) ->
            val skip = r.bytes(offset, 4)?.u32(0, false) ?: return@let null
            Tiff.open(r, offset + 4 + skip, minOf(offset + length, r.length))?.let { tiff(it, ownSize = false) }
        }
        // The container's own rotation is applied by every HEIF decoder, so EXIF's copy of it must not be applied again.
        return (exif ?: MediaFacts.EMPTY).copy(width = width, height = height, orientation = null)
    }

    private fun exifItem(r: Reader, iinf: Box): Long? {
        val version = r.bytes(iinf.body, 1)?.u8(0) ?: return null
        val entries = boxes(r, iinf.body + if (version == 0) 6 else 8, iinf.end)
        for (infe in entries) {
            if (infe.type != "infe") continue
            val v = r.bytes(infe.body, 1)?.u8(0) ?: continue
            if (v < 2) continue
            val idBytes = if (v == 2) 2 else 4
            val b = r.bytes(infe.body + 4, idBytes + 6) ?: continue
            if (b.ascii(idBytes + 2, "Exif")) return if (idBytes == 2) b.u16(0, false).toLong() else b.u32(0, false)
        }
        return null
    }

    /** File offset and length of item [id]'s first extent, for the plain "offset in this file" construction only. */
    private fun itemOffset(r: Reader, iloc: Box, id: Long): Pair<Long, Long>? {
        val head = r.bytes(iloc.body, 6) ?: return null
        val version = head.u8(0)
        val offsetSize = head.u8(4) shr 4
        val lengthSize = head.u8(4) and 0xF
        val baseSize = head.u8(5) shr 4
        val indexSize = if (version == 0) 0 else head.u8(5) and 0xF
        var pos = iloc.body + 6
        fun number(size: Int): Long? {
            if (size == 0) return 0
            if (size != 2 && size != 4 && size != 8) return null
            if (pos + size > iloc.end) return null
            val b = r.bytes(pos, size) ?: return null
            pos += size
            return when (size) {
                2 -> b.u16(0, false).toLong()
                4 -> b.u32(0, false)
                else -> (b.u32(0, false) shl 32) or b.u32(4, false)
            }
        }
        val idSize = if (version < 2) 2 else 4
        val count = number(idSize) ?: return null
        repeat(minOf(count, MAX_ITEMS.toLong()).toInt()) {
            val item = number(idSize) ?: return null
            val method = if (version == 0) 0L else (number(2) ?: return null) and 0xF
            number(2) ?: return null   // data_reference_index
            val base = number(baseSize) ?: return null
            val extents = number(2) ?: return null
            var first: Pair<Long, Long>? = null
            repeat(minOf(extents, MAX_ITEMS.toLong()).toInt()) {
                number(indexSize) ?: return null
                val offset = number(offsetSize) ?: return null
                val length = number(lengthSize) ?: return null
                if (first == null) first = base + offset to length
            }
            if (item == id) return first.takeIf { method == 0L }
        }
        return null
    }

    // ---- small helpers -----------------------------------------------------------------------

    private fun ByteArray.ascii(at: Int, word: String): Boolean {
        if (size < at + word.length) return false
        for (i in word.indices) if (u8(at + i) != word[i].code) return false
        return true
    }

    private fun ByteArray.dimension(at: Int): Int = u32(at, false).toDimension()

    private fun Long.toDimension(): Int = if (this in 1..1_000_000) toInt() else 0
}
