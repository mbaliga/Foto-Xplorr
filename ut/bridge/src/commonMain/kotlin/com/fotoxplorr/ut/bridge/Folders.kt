package com.fotoxplorr.ut.bridge

import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

@Serializable
data class FolderDto(val folderKey: String, val name: String, val itemCount: Int, val newestMs: Long)

@Serializable
data class FoldersResponseDto(val folders: List<FolderDto>, val error: String? = null)

/**
 * The folders the library currently shows (newest content first), for a shell's folder list -- pair each
 * [FolderDto.folderKey] with a `{"album":"FOLDER","folderKey":...}` query page. [requestText] is optional:
 * `{"showVideos":false}` hides video-only folders; `null` or `{}` means defaults.
 */
internal suspend fun folders(library: LibraryHandle, requestText: String?): String {
    val showVideos = requestText?.let {
        try {
            BridgeJson.json.decodeFromString(FoldersRequestDto.serializer(), it).showVideos
        } catch (t: Throwable) {
            return BridgeJson.encodeError("malformed request: ${t.message}")
        }
    } ?: true
    val rows = library.db.galleryProjectionDao().folders(showVideos)
    return BridgeJson.json.encodeToString(
        FoldersResponseDto(rows.map { FolderDto(it.folderKey, it.name, it.itemCount, it.newestMs) }),
    )
}

@Serializable
data class FoldersRequestDto(val showVideos: Boolean = true)
