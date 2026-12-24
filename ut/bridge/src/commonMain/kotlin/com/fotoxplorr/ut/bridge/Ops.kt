package com.fotoxplorr.ut.bridge

import com.fotoxplorr.core.db.entity.AssetEntity
import com.fotoxplorr.core.db.entity.AuditLogEntity
import com.fotoxplorr.core.db.entity.Availability
import com.fotoxplorr.core.db.entity.SourceKind
import com.fotoxplorr.core.db.folderKey
import com.fotoxplorr.core.index.PhotoTrash
import com.fotoxplorr.core.index.RestoreOutcome
import com.fotoxplorr.core.index.TrashOutcome
import com.fotoxplorr.core.index.fileUri
import com.fotoxplorr.core.model.AssetId
import kotlinx.serialization.encodeToString

/**
 * Everything a shell can do to a photo. Each operation works through its photos one at a time and reports which were
 * done and which were not, with a reason a person can read; one failure never stops the rest.
 *
 * | op | does |
 * |---|---|
 * | `trash` | moves the files into Fotoz's own trash (`PhotoTrash`) and keeps them indexed. Where a folder can't be changed the file stays put and is only set aside: hidden everywhere but the trash |
 * | `restore` | puts them back |
 * | `delete` | deletes them for good. Only a photo whose file is already in the trash |
 * | `empty_trash` | the same for everything in the trash |
 * | `favorite`, `archive` | sets the mark to `value`, in the catalogue only |
 * | `forget_folder` | stops showing the library folder at `path`. Its files are not touched, and marks come back if it is added again |
 *
 * The file moves first and its row follows. If the program dies in between, the next scan finds the photo where it
 * now is, in the trash or in its folder: the marks on it may be lost, the photo is not.
 */
internal suspend fun runOps(library: LibraryHandle, requestText: String?): Pair<Int, String> {
    val request = try {
        BridgeJson.json.decodeFromString(
            OpsRequestDto.serializer(),
            requestText ?: return BridgeStatus.BAD_REQUEST to BridgeJson.encodeError("a request is required"),
        )
    } catch (t: Throwable) {
        return BridgeStatus.BAD_REQUEST to BridgeJson.encodeError("malformed request: ${t.message}")
    }
    val op = request.op ?: return BridgeStatus.BAD_REQUEST to BridgeJson.encodeError("op is required")
    val ids = request.assetIds.map(::AssetId)
    val result = when (op) {
        "trash" -> each(ids) { library.trashOne(it) }
        "restore" -> each(ids) { library.restoreOne(it) }
        "delete" -> each(ids) { library.deleteOne(it) }.also { library.recordDeletion(it) }
        "empty_trash" -> {
            val waiting = library.db.galleryProjectionDao().observeTrash(hideSensitive = false, showVideos = true, limit = -1, offset = 0)
                // Only what the Trash album shows: never a photo in a folder the person has since removed from the library.
                .filter { it.availability == Availability.ONLINE || it.availability == Availability.OFFLINE }
            each(waiting.map { it.assetId }) { library.deleteOne(it) }.also { library.recordDeletion(it) }
        }
        "favorite" -> {
            ids.chunked(SQL_CHUNK).forEach { library.db.assetUserDao().setFavorite(it, request.value) }
            Result(ids, emptyList())
        }
        "archive" -> {
            ids.chunked(SQL_CHUNK).forEach { library.db.assetUserDao().setArchived(it, request.value) }
            Result(ids, emptyList())
        }
        "forget_folder" -> {
            val path = request.path ?: return BridgeStatus.BAD_REQUEST to BridgeJson.encodeError("path is required")
            val source = library.db.sourceDao().findByLocator(SourceKind.LINUX_DIR, path)
                ?: return BridgeStatus.NOT_FOUND to BridgeJson.encodeError("not a library folder")
            library.db.assetDao().setAvailabilityForSource(source.sourceId, Availability.MISSING_CONFIRMED)
            Result(emptyList(), emptyList())
        }
        else -> return BridgeStatus.NOT_IMPLEMENTED to BridgeJson.encodeError("unknown operation '$op'")
    }
    return BridgeStatus.OK to BridgeJson.json.encodeToString(
        OpsResponseDto(op, result.done.map { it.value }, result.failed.map { (id, reason) -> OpsFailureDto(id.value, reason) }),
    )
}

private const val SQL_CHUNK = 500

private class Result(val done: List<AssetId>, val failed: List<Pair<AssetId, String>>)

/** [one] returns `null` when it worked, or why it did not. */
private suspend fun each(ids: List<AssetId>, one: suspend (AssetId) -> String?): Result {
    val done = ArrayList<AssetId>()
    val failed = ArrayList<Pair<AssetId, String>>()
    for (id in ids) {
        val reason = try {
            one(id)
        } catch (t: Throwable) {
            t.message ?: "something went wrong"
        }
        if (reason == null) done += id else failed += id to reason
    }
    return Result(done, failed)
}

private const val GONE = "the photo is no longer in the library"

private suspend fun LibraryHandle.rootOf(asset: AssetEntity): String? =
    db.sourceDao().get(asset.sourceId)?.takeIf { it.kind == SourceKind.LINUX_DIR }?.rootLocator

private suspend fun LibraryHandle.trashOne(id: AssetId): String? {
    val asset = db.assetDao().get(id) ?: return GONE
    if (asset.trashed) return null
    val root = rootOf(asset) ?: return "not in a library folder"
    val now = nowMillis()
    return when (val outcome = trash.moveToTrash(asset.locator, root, now)) {
        is TrashOutcome.Failed -> {
            if (!outcome.folderLocked) return outcome.reason
            // Set aside: the person wanted it out of sight, and that much is always possible.
            db.assetDao().update(asset.copy(trashed = true, trashedAtMs = now))
            null
        }
        is TrashOutcome.Trashed -> {
            follow(asset, asset.copy(locator = outcome.path, trashed = true, trashedAtMs = now))
            null
        }
    }
}

private suspend fun LibraryHandle.restoreOne(id: AssetId): String? {
    val asset = db.assetDao().get(id) ?: return GONE
    if (!asset.trashed) return null
    if (PhotoTrash.holderOf(asset.locator) == null) {   // set aside: its file never moved
        db.assetDao().update(asset.copy(trashed = false, trashedAtMs = null))
        return null
    }
    val root = rootOf(asset) ?: return "not in a library folder"
    return when (val outcome = trash.restore(asset.locator)) {
        is RestoreOutcome.Failed -> outcome.reason
        is RestoreOutcome.Restored -> {
            val rootName = root.trimEnd('/').substringAfterLast('/').ifEmpty { "root" }
            val below = outcome.path.removePrefix(root.trimEnd('/') + "/").substringBeforeLast('/', "")
            val folder = if (below.isEmpty()) rootName else "$rootName/$below"
            val bucket = folder.substringAfterLast('/')
            follow(
                asset,
                asset.copy(
                    locator = outcome.path,
                    displayName = outcome.path.substringAfterLast('/'),
                    relativePath = folder,
                    folderKey = folderKey(asset.sourceId, folder, asset.bucketId, bucket),
                    bucketName = bucket,
                    trashed = false,
                    trashedAtMs = null,
                ),
            )
            null
        }
    }
}

/** Moves [before]'s row to where its file now is. Any other row for that path describes a file that is gone, because
 *  the name was free when `PhotoTrash` claimed it. */
private suspend fun LibraryHandle.follow(before: AssetEntity, after: AssetEntity) {
    val stale = db.assetDao().findByLocator(before.sourceId, after.locator)
    if (stale != null && stale.assetId != before.assetId) db.assetDao().deletePermanently(stale.assetId)
    db.assetDao().update(after.copy(contentUri = fileUri(after.locator), availability = Availability.ONLINE))
}

private suspend fun LibraryHandle.deleteOne(id: AssetId): String? {
    val asset = db.assetDao().get(id) ?: return null   // already gone, which is what was asked for
    if (!asset.trashed) return "only a photo in the trash can be deleted for good"
    if (PhotoTrash.holderOf(asset.locator) == null) return "Fotoz may not delete files in this folder"
    if (!trash.deleteForGood(asset.locator)) return "the file couldn't be deleted"
    db.assetDao().deletePermanently(id)
    return null
}

private suspend fun LibraryHandle.recordDeletion(result: Result) {
    if (result.done.isEmpty()) return
    db.auditLogDao().insert(AuditLogEntity(atMs = nowMillis(), action = "DELETE_FOR_GOOD", assetCount = result.done.size, detail = null))
}
