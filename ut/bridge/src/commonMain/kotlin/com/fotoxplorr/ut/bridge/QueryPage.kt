package com.fotoxplorr.ut.bridge

import com.fotoxplorr.core.db.entity.AssetEntity
import com.fotoxplorr.core.db.entity.AssetUserEntity
import com.fotoxplorr.core.db.entity.Availability
import com.fotoxplorr.core.db.gallery.GalleryProjectionDefaults
import com.fotoxplorr.core.model.MediaId
import com.fotoxplorr.core.search.SearchDocument
import com.fotoxplorr.core.search.matchesQuery
import com.fotoxplorr.core.search.parseSearchQuery
import kotlinx.serialization.encodeToString

/**
 * One page of an album, as [QueryPageResponseDto]: **always** shaped with `rows`/`nextCursor`/`count`, even on a bad
 * request (an unknown `album`, a missing `folderKey` for `FOLDER`, malformed JSON), which sets `error` and leaves
 * `rows` empty. See [SmartAlbum] for what every `album` value routes to.
 *
 * `query` is the app's own search language, parsed and matched by `:core:search` exactly as on Android ([documentFor]).
 * It is applied after SQL has ordered the album, so a page is filled by reading on until it is full or the album
 * ends; [cursor] is a position in the unfiltered album.
 */
internal suspend fun queryPage(library: LibraryHandle, requestText: String?, cursor: String?): String =
    BridgeJson.json.encodeToString(page(library, requestText, cursor))

private suspend fun page(library: LibraryHandle, requestText: String?, cursor: String?): QueryPageResponseDto {
    if (requestText == null) return errorPage("ast_json is required")
    val request = try {
        BridgeJson.json.decodeFromString(QueryPageRequestDto.serializer(), requestText)
    } catch (t: Throwable) {
        return errorPage("malformed ast_json: ${t.message}")
    }
    val album = SmartAlbum.of(request.album) ?: return errorPage("unknown album '${request.album}'")
    if (album == SmartAlbum.FOLDER && request.folderKey.isNullOrBlank()) return errorPage("album FOLDER requires folderKey")

    val pageSize = request.pageSize.coerceIn(1, 500)
    val query = request.query?.takeIf { it.isNotBlank() }?.let { parseSearchQuery(it) }?.takeUnless { it.isEmpty }
    val batch = if (query == null) pageSize else SEARCH_BATCH
    var offset = cursor?.toIntOrNull()?.coerceAtLeast(0) ?: 0
    val out = ArrayList<AssetRowDto>(pageSize)
    var more = true
    while (more && out.size < pageSize) {
        val rows = fetchPage(library, album, request, offset, batch)
        more = rows.size == batch
        val users = library.db.assetUserDao().getByIds(rows.map { it.assetId }).associateBy { it.assetId }
        for ((index, asset) in rows.withIndex()) {
            offset++
            // GalleryProjectionDao does not filter on `availability` (its own gap): a file the last full scan did not
            // find is kept in the catalogue, never deleted, and must not be shown as a tile for a file that is gone.
            if (asset.availability != Availability.ONLINE && asset.availability != Availability.OFFLINE) continue
            val user = users[asset.assetId]
            if (query != null && !matchesQuery(query, documentFor(asset, user))) continue
            out += asset.toDto(user)
            if (out.size == pageSize) {
                more = more || index < rows.lastIndex
                break
            }
        }
    }
    return QueryPageResponseDto(
        rows = out,
        nextCursor = if (more) offset.toString() else null,
        count = out.size,
        textFilterApplied = query != null,
    )
}

/**
 * What a folder of files can say to the shared matcher. There is no recognition here, so labels, text and colours are
 * empty and terms about them match nothing, as on Android before its recognition pass has run.
 */
private fun documentFor(asset: AssetEntity, user: AssetUserEntity?) = SearchDocument(
    mediaId = MediaId(asset.assetId.value),
    name = asset.displayName,
    folder = asset.relativePath ?: asset.bucketName.orEmpty(),
    mimeType = asset.mime,
    takenAtMillis = asset.dateTakenMs,
    tags = emptySet(),
    labels = emptySet(),
    text = "",
    categories = buildSet {
        if (asset.mime.startsWith("video/")) add("video")
        if (user?.favorite == true) add("favourite")
        if (asset.displayName.contains("screenshot", ignoreCase = true) ||
            asset.bucketName?.contains("screenshot", ignoreCase = true) == true
        ) {
            add("screenshot")
        }
    },
    camera = "",
    iso = null,
    width = asset.width,
    height = asset.height,
    sizeBytes = asset.sizeBytes,
)

private fun errorPage(message: String) = QueryPageResponseDto(
    rows = emptyList(),
    nextCursor = null,
    count = 0,
    textFilterApplied = false,
    error = message,
)

private suspend fun fetchPage(
    library: LibraryHandle,
    album: SmartAlbum,
    request: QueryPageRequestDto,
    offset: Int,
    limit: Int,
): List<AssetEntity> {
    val dao = library.db.galleryProjectionDao()
    return when (album) {
        SmartAlbum.EVERYDAY -> dao.everyday(request.hideSensitive, request.showVideos, limit, offset)
        SmartAlbum.FAVORITES -> dao.observeFavorites(request.hideSensitive, request.showVideos, limit, offset)
        SmartAlbum.RECENT -> dao.observeRecent(
            sinceMs = nowMillis() - GalleryProjectionDefaults.RECENT_WINDOW_MILLIS,
            hideSensitive = request.hideSensitive,
            showVideos = request.showVideos,
            limit = limit,
            offset = offset,
        )
        SmartAlbum.VIDEOS -> dao.observeVideos(request.hideSensitive, limit, offset)
        SmartAlbum.SCREENSHOTS -> dao.observeScreenshots(request.hideSensitive, request.showVideos, limit, offset)
        SmartAlbum.ANIMATED -> dao.observeAnimated(request.hideSensitive, request.showVideos, limit, offset)
        SmartAlbum.LARGE_FILES -> dao.observeLargeFiles(
            GalleryProjectionDefaults.LARGE_FILE_THRESHOLD_BYTES,
            request.hideSensitive,
            request.showVideos,
            limit,
            offset,
        )
        SmartAlbum.DUPLICATES -> dao.observeDuplicates(request.hideSensitive, request.showVideos, limit, offset)
        SmartAlbum.SENSITIVE -> dao.observeSensitive(request.showVideos, limit, offset)
        SmartAlbum.ARCHIVED -> dao.observeArchived(request.hideSensitive, request.showVideos, limit, offset)
        SmartAlbum.TRASH -> dao.observeTrash(request.hideSensitive, request.showVideos, limit, offset)
        SmartAlbum.UNTAGGED -> dao.observeUntagged(request.hideSensitive, request.showVideos, limit, offset)
        SmartAlbum.FOLDER -> dao.observeFolder(requireNotNull(request.folderKey), request.showVideos, limit, offset)
    }
}

private const val SEARCH_BATCH = 500

internal fun AssetEntity.toDto(user: AssetUserEntity?) = AssetRowDto(
    assetId = assetId.value,
    sourceId = sourceId.value,
    locator = locator,
    contentUri = contentUri,
    displayName = displayName,
    mime = mime,
    formatId = formatId.value,
    sizeBytes = sizeBytes,
    width = width,
    height = height,
    orientation = orientation,
    durationMs = durationMs,
    dateTakenMs = dateTakenMs,
    dateModifiedMs = dateModifiedMs,
    dateAddedMs = dateAddedMs,
    relativePath = relativePath,
    folderKey = folderKey,
    bucketId = bucketId,
    bucketName = bucketName,
    availability = availability,
    trashed = trashed,
    trashedAtMs = trashedAtMs,
    favorite = user?.favorite == true,
    archived = user?.archived == true,
    revision = revision,
)
