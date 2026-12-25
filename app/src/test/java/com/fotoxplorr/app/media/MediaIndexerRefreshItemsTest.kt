package com.fotoxplorr.app.media

import com.fotoxplorr.core.model.MediaId
import com.fotoxplorr.core.organize.ScanPlan
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * [MediaIndexer.refreshItems]: what the person just did to a year-old photo shows at once. The scan
 * here finds nothing, as a real delta pass does for a photo whose `DATE_MODIFIED` did not change.
 */
class MediaIndexerRefreshItemsTest {
    private val old = asset(1)
    private val other = asset(2)
    private val repository = InMemoryMediaRepository().also { runBlocking { it.upsert(listOf(old, other)) } }

    /** What the source holds now, or null when it cannot be read. */
    private var source: List<MediaAsset>? = listOf(old, other)

    private val indexer = MediaIndexer(
        scanner = object : MediaScanner {
            override fun scan(plan: ScanPlan): Flow<ScanEvent> = emptyFlow()
        },
        repository = repository,
        watermark = object : ScanWatermark {
            override fun lastCompletedSeconds(): Long = Long.MAX_VALUE
            override fun record(seconds: Long) = Unit
        },
        itemReader = { ids -> source?.filter { it.id in ids } },
    )

    private fun listed(): List<MediaAsset> = runBlocking { repository.observeAll().first() }
    private fun refresh(change: MediaChange, ids: Set<MediaId> = setOf(old.id)) =
        runBlocking { indexer.refreshItems(ids, change) }

    @Test
    fun `a trashed photo is in the trash at once`() {
        source = listOf(old.copy(isTrashed = true), other)
        refresh(MediaChange.TRASHED)
        assertTrue(listed().single { it.id == old.id }.isTrashed)
        assertEquals(other, listed().single { it.id == other.id })
    }

    @Test
    fun `a trashed photo the source stops returning is still listed as trashed`() {
        source = listOf(other)
        assertTrue(refresh(MediaChange.TRASHED).isEmpty())
        assertTrue(listed().single { it.id == old.id }.isTrashed)
    }

    @Test
    fun `a restored photo is back at once`() {
        runBlocking { repository.upsert(listOf(old.copy(isTrashed = true))) }
        refresh(MediaChange.RESTORED)
        assertEquals(old, listed().single { it.id == old.id })
    }

    @Test
    fun `a renamed photo shows its new name`() {
        source = listOf(old.copy(displayName = "Goa.jpg"), other)
        refresh(MediaChange.EDITED)
        assertEquals("Goa.jpg", listed().single { it.id == old.id }.displayName)
    }

    @Test
    fun `a deleted photo leaves the list and is reported gone`() {
        source = listOf(other)
        assertEquals(setOf(old.id), refresh(MediaChange.DELETED))
        assertEquals(listOf(other), listed())
    }

    @Test
    fun `a photo Android did not delete after all stays and is not reported gone`() {
        source = listOf(other)
        assertEquals(setOf(old.id), refresh(MediaChange.DELETED, setOf(old.id, other.id)))
        assertEquals(listOf(other), listed())
    }

    @Test
    fun `nothing is reported gone when the source cannot be read`() {
        source = null
        assertTrue(refresh(MediaChange.DELETED).isEmpty())
        assertEquals(listOf(other), listed())
    }

    private fun asset(id: Long) = MediaAsset(
        id = MediaId(id),
        contentUriString = "content://media/external/images/media/$id",
        displayName = "$id.jpg",
        mimeType = "image/jpeg",
        bucketName = "Camera",
        dateTakenMillis = id,
        dateModifiedSeconds = id,
        width = 100,
        height = 100,
        sizeBytes = 1_000,
        relativePath = "DCIM/Camera/",
        isFavorite = false,
        isTrashed = false,
    )
}
