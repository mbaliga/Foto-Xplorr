package com.fotoxplorr.app

import com.fotoxplorr.app.media.MediaAsset
import com.fotoxplorr.core.model.MediaId
import org.junit.Assert.assertEquals
import org.junit.Test

/** What the background pass covers. */
class LibraryBackgroundWorkTest {

    private fun asset(id: Long, video: Boolean, trashed: Boolean) = MediaAsset(
        id = MediaId(id),
        contentUriString = "content://media/external/file/$id",
        displayName = "$id",
        mimeType = if (video) "video/mp4" else "image/jpeg",
        bucketName = "Camera",
        dateTakenMillis = id,
        dateModifiedSeconds = 1_000L,
        width = 100,
        height = 100,
        sizeBytes = 1_000,
        relativePath = "DCIM/Camera/",
        isFavorite = false,
        isTrashed = trashed,
    )

    @Test
    fun `key moments cover every video, the trash included, and no photo`() {
        val video = asset(1, video = true, trashed = false)
        val trashedVideo = asset(2, video = true, trashed = true)
        val photo = asset(3, video = false, trashed = false)
        assertEquals(listOf(video, trashedVideo), momentCandidates(listOf(video, trashedVideo, photo)))
    }
}
