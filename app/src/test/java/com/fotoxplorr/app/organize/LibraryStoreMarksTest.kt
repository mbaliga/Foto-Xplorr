package com.fotoxplorr.app.organize

import com.fotoxplorr.app.spatial.GeoMetadataRepository
import com.fotoxplorr.core.model.MediaId
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** What a person filed about a photo outlives everything but that photo's own deletion, and follows it when it moves. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LibraryStoreMarksTest {
    private val context = RuntimeEnvironment.getApplication()
    private val library = LibraryStore(context)
    private val deleted = MediaId(1)

    /** On a memory card that is out: in no list the app has right now. */
    private val onAbsentCard = MediaId(2)

    private fun fileEverything(id: MediaId): String {
        val trip = checkNotNull(library.createCollection("Trip")).id
        library.addToCollection(trip, setOf(id))
        library.addTag(setOf(id), "family")
        library.addAutoTags(id, setOf("sky"))
        library.setCaption(id, "Us, in Goa")
        library.setArchived(setOf(id), true)
        return trip
    }

    @Test
    fun `deleting one photo forgets only that photo`() {
        val trip = fileEverything(onAbsentCard)
        library.addToCollection(trip, setOf(deleted))
        library.addTag(setOf(deleted), "family")

        library.removeMedia(setOf(deleted))

        val state = library.observe().value
        assertEquals(setOf(onAbsentCard), state.collections.single().mediaIds)
        assertEquals(setOf("family", "sky"), state.tagsFor(onAbsentCard))
        assertEquals("Us, in Goa", state.captionFor(onAbsentCard))
        assertTrue(onAbsentCard in state.archivedIds)
        assertFalse(state.hasOwnMarks(deleted))
    }

    @Test
    fun `everything filed about a photo is given to the item it became`() {
        val moved = MediaId(9)
        fileEverything(deleted)

        library.copyMarks(from = deleted, to = moved)

        val state = library.observe().value
        assertEquals(setOf(deleted, moved), state.collections.single().mediaIds)
        assertEquals(setOf("family", "sky"), state.tagsFor(moved))
        assertEquals("machine tags stay marked as such", setOf("sky"), state.autoTagsFor(moved))
        assertEquals("Us, in Goa", state.captionFor(moved))
        assertFalse(state.isMachineCaption(moved))
        assertTrue(moved in state.archivedIds)
    }

    @Test
    fun `tags only the app made are not marks of the person's own`() {
        library.addAutoTags(deleted, setOf("sky"))
        assertFalse(library.observe().value.hasOwnMarks(deleted))
        library.addTag(setOf(deleted), "family")
        assertTrue(library.observe().value.hasOwnMarks(deleted))
    }

    @Test
    fun `a pin placed by hand stays while its photo is not listed`() = runBlocking {
        val geo = GeoMetadataRepository(context)
        geo.setManualLocation(onAbsentCard, 15.3, 74.1)

        geo.pruneTo(setOf(deleted))

        assertEquals(listOf(onAbsentCard), geo.manualPins().map { it.mediaId })
    }
}
