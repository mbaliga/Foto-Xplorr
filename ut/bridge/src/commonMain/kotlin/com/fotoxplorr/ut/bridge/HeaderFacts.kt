package com.fotoxplorr.ut.bridge

import com.fotoxplorr.core.db.assetRevision
import com.fotoxplorr.core.db.dao.KnownFacts
import com.fotoxplorr.core.formats.probe.DateInName
import com.fotoxplorr.core.formats.probe.MediaProbe
import com.fotoxplorr.core.formats.raw.RawPreviewExtractor
import com.fotoxplorr.core.index.DirEntry
import com.fotoxplorr.core.index.FactsReader
import com.fotoxplorr.core.index.LocalFacts
import kotlinx.datetime.Instant
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toInstant
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.encodeToString

/**
 * Date taken, size and length for a folder scan: from the file's own headers ([MediaProbe]), else from a date in its
 * name, else its modified time. A file is opened once and then remembered by the catalogue until it changes, so only
 * the first scan of a large library is slow.
 */
internal class HeaderFacts(known: List<KnownFacts>, private val zone: TimeZone = systemZone()) : FactsReader {
    private val known = known.associateBy { it.locator }

    override suspend fun read(path: String, entry: DirEntry): LocalFacts? {
        val before = known[path]
        if (before != null && before.readerVersion == VERSION && before.revision == assetRevision(entry.mtimeMs, entry.sizeBytes)) {
            return LocalFacts(before.dateTakenMs, before.width, before.height, before.durationMs, VERSION)
        }
        val facts = openForReading(path)?.use { MediaProbe.probe(it) } ?: return null
        val taken = facts.taken?.toEpochMillis(::offsetMinutesAt)
            ?: DateInName.localMillis(path.substringAfterLast('/'))?.let { it - offsetMinutesAt(it) * 60_000L }
        return LocalFacts(taken, facts.width, facts.height, facts.durationMs, VERSION)
    }

    /** The zone's offset at a wall-clock time, given as [MediaProbe] gives it: laid out as if it were UTC. */
    private fun offsetMinutesAt(localMillis: Long): Int {
        val wallClock = Instant.fromEpochMilliseconds(localMillis).toLocalDateTime(TimeZone.UTC)
        return ((localMillis - wallClock.toInstant(zone).toEpochMilliseconds()) / 60_000L).toInt()
    }

    companion object {
        /** Raise when [MediaProbe] or [DateInName] learns something worth reading every file again for. */
        const val VERSION = 1L
    }
}

private fun systemZone(): TimeZone = try {
    TimeZone.currentSystemDefault()
} catch (_: Throwable) {
    TimeZone.UTC
}

/** The largest JPEG a camera put inside its RAW file, for shells whose decoders can't read the RAW itself. */
internal fun rawPreview(path: String?): String {
    val preview = path?.let(::openForReading)?.use { RawPreviewExtractor.extract(it) } ?: return BridgeJson.encodeError("no preview")
    return BridgeJson.json.encodeToString(
        PreviewDto(preview.offset, preview.length, preview.width, preview.height, preview.orientation),
    )
}
