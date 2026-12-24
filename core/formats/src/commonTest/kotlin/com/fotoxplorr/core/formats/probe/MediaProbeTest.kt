package com.fotoxplorr.core.formats.probe

import com.fotoxplorr.core.formats.raw.Buf
import com.fotoxplorr.core.formats.raw.ByteArraySource
import com.fotoxplorr.core.formats.raw.RecordingSource
import com.fotoxplorr.core.formats.raw.jpeg
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class MediaProbeTest {
    private fun probe(bytes: ByteArray) = MediaProbe.probe(ByteArraySource(bytes))

    /** A TIFF block with make, model, orientation, DateTime, DateTimeOriginal and (optionally) its zone. */
    private fun exif(le: Boolean = true, original: String = "2024:08:31 17:05:09", offset: String? = null): ByteArray {
        val b = Buf(le)
        b.ascii(0, if (le) "II" else "MM").u16(2, 42).u32(4, 8)
        fun str(at: Int, s: String) = b.ascii(at, s).u8(at + s.length, 0)
        str(200, "Canon"); str(210, "Canon EOS R5"); str(230, "2020:01:01 00:00:00"); str(260, original)
        offset?.let { str(290, it) }
        b.ifd(
            8, 0,
            intArrayOf(0x010F, 2, 6, 200), intArrayOf(0x0110, 2, 13, 210), intArrayOf(0x0112, 3, 1, 6),
            intArrayOf(0x0132, 2, 20, 230), intArrayOf(0x8769, 4, 1, 100),
        )
        if (offset == null) b.ifd(100, 0, intArrayOf(0x9003, 2, 20, 260))
        else b.ifd(100, 0, intArrayOf(0x9003, 2, 20, 260), intArrayOf(0x9011, 2, 7, 290))
        return b.pad(300).bytes
    }

    private fun jpegWithExif(tiff: ByteArray): ByteArray {
        val payload = "Exif\u0000\u0000".encodeToByteArray() + tiff
        val app1 = Buf(false).u8(0, 0xFF).u8(1, 0xE1).u16(2, payload.size + 2).put(4, payload).bytes
        val plain = jpeg(4000, 3000)
        return plain.copyOfRange(0, 2) + app1 + plain.copyOfRange(2, plain.size)
    }

    private fun box(type: String, vararg body: ByteArray): ByteArray {
        val payload = body.fold(ByteArray(0)) { a, b -> a + b }
        return Buf(false).u32(0, payload.size + 8L).ascii(4, type).put(8, payload).bytes
    }

    private val august31 = 1_725_123_909_000L   // 2024-08-31T17:05:09Z

    @Test
    fun jpegReportsSizeDateOrientationAndCamera() {
        for (le in listOf(true, false)) {
            val f = probe(jpegWithExif(exif(le)))
            assertEquals(4000, f.width)
            assertEquals(3000, f.height)
            assertEquals(6, f.orientation)
            assertEquals("Canon EOS R5", f.camera)
            assertEquals(TakenStamp(august31, null), f.taken)
        }
    }

    @Test
    fun theZoneInTheFileWinsOverTheCallersZone() {
        val withZone = probe(jpegWithExif(exif(offset = "+05:30"))).taken!!
        assertEquals(august31 - 330 * 60_000L, withZone.toEpochMillis { error("must not ask") })
        val without = probe(jpegWithExif(exif())).taken!!
        assertEquals(august31 - 60 * 60_000L, without.toEpochMillis { 60 })
    }

    @Test
    fun anUnsetClockFallsBackToTheNextDateAndThenToNothing() {
        // Cameras with no clock set write zeros; DateTime (2020) is the next best thing the file says.
        assertEquals(1_577_836_800_000L, probe(jpegWithExif(exif(original = "0000:00:00 00:00:00"))).taken!!.localMillis)
        assertNull(MediaProbe.exifMillis("0000:00:00 00:00:00"))
        assertNull(MediaProbe.exifMillis("2023:02:29 10:00:00"))
        assertNull(MediaProbe.exifMillis("    :  :     :  :  "))
        assertEquals(951_782_400_000L, MediaProbe.exifMillis("2000:02:29 00:00:00"))
        assertEquals(-1_000L, MediaProbe.exifMillis("1969:12:31 23:59:59"))
    }

    @Test
    fun jpegWithNoExifStillHasItsSize() {
        assertEquals(MediaFacts(width = 640, height = 480), probe(jpeg(640, 480)))
    }

    @Test
    fun pngWithAndWithoutExif() {
        fun chunk(type: String, body: ByteArray) =
            Buf(false).u32(0, body.size.toLong()).ascii(4, type).put(8, body).pad(12 + body.size).bytes
        val signature = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
        val ihdr = chunk("IHDR", Buf(false).u32(0, 800).u32(4, 600).pad(13).bytes)
        val plain = probe(signature + ihdr + chunk("IDAT", ByteArray(20)) + chunk("IEND", ByteArray(0)))
        assertEquals(MediaFacts(800, 600), plain)
        val dated = probe(signature + ihdr + chunk("eXIf", exif()) + chunk("IEND", ByteArray(0)))
        assertEquals(800, dated.width)
        assertEquals(august31, dated.taken!!.localMillis)
    }

    @Test
    fun webpExtendedWithExif() {
        val vp8x = Buf(true).ascii(0, "VP8X").u32(4, 10).u8(12, 0xFF).u8(13, 0x0F).u8(15, 0xB7).u8(16, 0x0B).pad(18).bytes
        val tiff = exif()
        val chunk = Buf(true).ascii(0, "EXIF").u32(4, tiff.size.toLong()).put(8, tiff).bytes
        val body = "WEBP".encodeToByteArray() + vp8x + chunk
        val f = probe("RIFF".encodeToByteArray() + Buf(true).u32(0, body.size.toLong()).bytes + body)
        assertEquals(4096, f.width)
        assertEquals(3000, f.height)
        assertEquals(august31, f.taken!!.localMillis)
    }

    @Test
    fun movieReportsLengthSizeRotationAndUtcDateEvenWithMoovLast() {
        val created = 1_725_123_909L + 2_082_844_800L
        val mvhd = box("mvhd", Buf(false).u32(4, created).u32(12, 600).u32(16, 7500).pad(100).bytes)
        val rotated = Buf(false).u32(40, 0).u32(44, 0x00010000).u32(76, 1920L shl 16).u32(80, 1080L shl 16).bytes
        val sound = Buf(false).u32(40, 0x00010000).pad(84).bytes
        val moov = box("moov", mvhd, box("trak", box("tkhd", sound)), box("trak", box("tkhd", rotated)))
        val f = probe(box("ftyp", "isommp42".encodeToByteArray()) + box("mdat", ByteArray(5000)) + moov)
        assertEquals(12_500L, f.durationMs)
        assertEquals(1920, f.width)
        assertEquals(1080, f.height)
        assertEquals(6, f.orientation)
        assertEquals(august31, f.taken!!.toEpochMillis { error("video dates are UTC") })
    }

    @Test
    fun aVideoWithNoCreationDateSaysNothingAboutIt() {
        val moov = box("moov", box("mvhd", Buf(false).u32(12, 1000).u32(16, 2000).pad(100).bytes))
        val f = probe(box("ftyp", "isom0000".encodeToByteArray()) + moov)
        assertEquals(2000L, f.durationMs)
        assertNull(f.taken)
    }

    @Test
    fun heicReadsTheLargestSizeAndTheExifItem() {
        fun full(type: String, version: Int, body: ByteArray) = box(type, byteArrayOf(version.toByte(), 0, 0, 0), body)
        fun ispe(w: Long, h: Long) = full("ispe", 0, Buf(false).u32(0, w).u32(4, h).bytes)
        val infe = full("infe", 2, Buf(false).u16(0, 7).u16(2, 0).ascii(4, "Exif").u8(8, 0).bytes)
        val iinf = full("iinf", 0, Buf(false).u16(0, 1).bytes + infe)
        val iprp = box("iprp", box("ipco", ispe(512, 512), ispe(4032, 3024), ispe(320, 240)))
        val payload = Buf(false).u32(0, 6).ascii(4, "Exif").pad(10).bytes + exif(le = false)
        fun meta(offset: Long): ByteArray {
            val iloc = full(
                "iloc", 1,
                Buf(false).u8(0, 0x44).u8(1, 0).u16(2, 1).u16(4, 7).u16(6, 0).u16(8, 0).u16(10, 1)
                    .u32(12, offset).u32(16, payload.size.toLong()).bytes,
            )
            return full("meta", 0, iinf + iprp + iloc)
        }
        val ftyp = box("ftyp", "heicmif1".encodeToByteArray())
        val at = ftyp.size + meta(0).size + 8L
        val f = probe(ftyp + meta(at) + box("mdat", payload))
        assertEquals(4032, f.width)
        assertEquals(3024, f.height)
        assertEquals(august31, f.taken!!.localMillis)
        assertNull(f.orientation, "the decoder already turns a HEIC upright")
    }

    @Test
    fun aTiffShapedRawReportsItsOwnDateAndCamera() {
        val f = probe(exif(le = false))
        assertEquals(august31, f.taken!!.localMillis)
        assertEquals("Canon EOS R5", f.camera)
    }

    @Test
    fun hostileInputNeverThrowsNorReadsOutsideTheFile() {
        val seeds = listOf(
            jpegWithExif(exif()), exif(false), jpeg(100, 100),
            box("ftyp", "isom0000".encodeToByteArray()) + box("moov", box("mvhd", ByteArray(100))),
        )
        val random = Random(7)
        repeat(3_000) { i ->
            val seed = seeds[i % seeds.size]
            val bytes = seed.copyOf(random.nextInt(1, seed.size + 1))
            repeat(random.nextInt(1, 12)) { bytes[random.nextInt(bytes.size)] = random.nextInt(256).toByte() }
            val source = RecordingSource(ByteArraySource(bytes))
            MediaProbe.probe(source)
            assertEquals(0, source.violations)
        }
        assertTrue(MediaProbe.probe(ByteArraySource(ByteArray(0))).isEmpty)
    }
}
