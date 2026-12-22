package com.fotoxplorr.ut.bridge

import com.fotoxplorr.core.db.entity.SourceEntity
import com.fotoxplorr.core.db.entity.SourceKind
import com.fotoxplorr.core.db.entity.SourceState
import com.fotoxplorr.core.index.LocalDirSource
import com.fotoxplorr.core.index.PhotoTrash
import com.fotoxplorr.core.index.SyncEngine
import com.fotoxplorr.core.index.SyncResult
import com.fotoxplorr.core.model.SourceId
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

/** [fotoz_sync_start]'s request: only `kind = "LINUX_DIR"` exists on this platform today. */
@Serializable
data class SyncRequestDto(val kind: String? = null, val path: String? = null)

/** What the callback's message carries on success. */
@Serializable
data class SyncResultDto(val sourceId: Long, val itemsSeen: Int, val fullyEnumerated: Boolean)

/**
 * Runs one real [SyncEngine] pass over a [LocalDirSource] (ADR-013 point 5's `LINUX_DIR`, which is any plain
 * folder tree: the Windows and Mac builds use it too) and reports the outcome through [deliver].
 *
 * **Blocking.** The pass runs to completion on the calling thread, so a shell calls it from a worker thread.
 * [deliver] is called at most once, at the end, and there is no cancellation.
 *
 * [requestText] is a [SyncRequestDto]. A well-formed request for any other `kind` is
 * [BridgeStatus.NOT_IMPLEMENTED]; a missing or blank `path` or malformed JSON is [BridgeStatus.BAD_REQUEST], with
 * nothing delivered. The source row is created on first use and reused afterwards (unique on kind + root path), so
 * scanning a folder again is an incremental upsert-and-sweep, not a duplicate library.
 *
 * Outcomes, delivered AND returned:
 * - [BridgeStatus.OK] + [SyncResultDto]. `fullyEnumerated = false` means some folder could not be read or the
 *   depth cap was hit, in which case nothing was marked missing.
 * - [BridgeStatus.IO_ERROR] + `{"error":...}` when the root itself cannot be read (nothing marked missing).
 */
internal suspend fun sync(library: LibraryHandle, requestText: String?, deliver: (Int, String) -> Unit): Int {
    val request = try {
        BridgeJson.json.decodeFromString(SyncRequestDto.serializer(), requestText ?: return BridgeStatus.BAD_REQUEST)
    } catch (t: Throwable) {
        return BridgeStatus.BAD_REQUEST
    }
    fun done(status: Int, json: String): Int {
        deliver(status, json)
        return status
    }

    val kind = request.kind ?: return BridgeStatus.BAD_REQUEST
    if (kind != SourceKind.LINUX_DIR) {
        return done(
            BridgeStatus.NOT_IMPLEMENTED,
            BridgeJson.encodeError("source kind '$kind' is not implemented on this platform; only LINUX_DIR is"),
        )
    }
    val path = request.path?.trim()?.takeIf { it.isNotEmpty() }?.let { it.trimEnd('/').ifEmpty { "/" } }
        ?: return BridgeStatus.BAD_REQUEST

    val sources = library.db.sourceDao()
    val row = sources.findByLocator(SourceKind.LINUX_DIR, path) ?: run {
        val id = sources.insert(
            SourceEntity(
                sourceId = SourceId(0),
                kind = SourceKind.LINUX_DIR,
                rootLocator = path,
                volumeUuid = null,
                displayName = path.substringAfterLast('/').ifEmpty { path },
                state = SourceState.ONLINE,
                syncVersion = null,
                syncGeneration = null,
                lastFullScanMs = null,
            ),
        )
        requireNotNull(sources.get(SourceId(id)))
    }
    val known = library.db.assetDao().knownFactsForSource(row.sourceId)
    val setAside = known.filter { it.trashed && PhotoTrash.holderOf(it.locator) == null }.associate { it.locator to (it.trashedAtMs ?: 0L) }
    val source = LocalDirSource(path, library.files, trash = library.trash, facts = HeaderFacts(known), setAsideAtMs = setAside::get)
    val engine = SyncEngine(sources, library.db.assetDao(), library.db.assetUserDao())
    return when (val result = engine.sync(source, row, partialAccess = false, nowMs = nowMillis())) {
        is SyncResult.Completed -> done(
            BridgeStatus.OK,
            BridgeJson.json.encodeToString(SyncResultDto(row.sourceId.value, result.itemsSeen, result.fullyEnumerated)),
        )
        is SyncResult.Failed -> done(BridgeStatus.IO_ERROR, BridgeJson.encodeError(result.error.message ?: "sync failed"))
    }
}
