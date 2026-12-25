package com.fotoxplorr.app.fileops

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.provider.MediaStore.MediaColumns
import com.fotoxplorr.app.media.MediaAsset
import com.fotoxplorr.core.model.MediaId
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * [MediaFileOperations.planMove] and [MediaFileOperations.move] on the same storage, over a stand-in
 * `media` provider (it enforces none of the real one's rules): the item keeps its id.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class MoveInPlaceTest {
    private val operations = MediaFileOperations(RuntimeEnvironment.getApplication())
    private val trips: Uri = Uri.parse("content://com.android.externalstorage.documents/tree/primary%3APictures%2FTrips")
    private val noMarks = object : MoveMarks {
        override suspend fun has(id: MediaId): Boolean = false
        override suspend fun carry(from: MediaId, to: MediaId): Unit = error("nothing to carry: the item stays the same one")
    }

    @Before
    fun install() {
        Robolectric.buildContentProvider(RowsProvider::class.java).create("media")
        RowsProvider.paths.clear()
        RowsProvider.refuse = false
        RowsProvider.paths["1"] = "DCIM/Camera/"
        RowsProvider.paths["2"] = "Pictures/Trips/"
    }

    @Test
    fun `a photo on the same storage moves as the same item`() = runBlocking {
        val plan = operations.planMove(trips, listOf(asset(1), asset(2)))
        assertEquals(listOf(MediaId(1)), plan.inPlace.map { it.id })
        assertEquals("already in that folder", listOf(MediaId(2)), plan.alreadyThere.map { it.id })
        assertTrue(plan.byCopy.isEmpty())

        val report = MoveReport()
        operations.move(plan, noMarks, report)

        assertEquals(listOf(MediaId(1)), report.moved.map { it.id })
        assertEquals("Pictures/Trips/", RowsProvider.paths["1"])
        assertTrue("nothing is copied, so nothing goes to the trash", report.copied.isEmpty() && report.left.isEmpty())
    }

    @Test
    fun `a move Android refuses leaves the photo where it was`() = runBlocking {
        RowsProvider.refuse = true
        val report = MoveReport()
        operations.move(operations.planMove(trips, listOf(asset(1))), noMarks, report)

        assertTrue(report.moved.isEmpty() && report.copied.isEmpty())
        assertEquals(1, report.left.size)
        assertEquals("DCIM/Camera/", RowsProvider.paths["1"])
    }

    @Test
    fun `another app's storage is never moved to`() = runBlocking {
        val cloud = Uri.parse("content://com.example.cloud/tree/root")
        val report = MoveReport()
        operations.move(operations.planMove(cloud, listOf(asset(1))), noMarks, report)

        assertEquals(listOf(MoveReason.OTHER_APP), report.left.map { it.second })
    }

    private fun asset(id: Long) = MediaAsset(
        id = MediaId(id), contentUriString = "content://media/external/images/media/$id", displayName = "$id.jpg",
        mimeType = "image/jpeg", bucketName = null, dateTakenMillis = 0L, dateModifiedSeconds = 0L,
        width = 1, height = 1, sizeBytes = 1L, relativePath = null, isFavorite = false, isTrashed = false,
    )

    class RowsProvider : ContentProvider() {
        override fun onCreate(): Boolean = true

        override fun query(uri: Uri, p: Array<out String>?, s: String?, a: Array<out String>?, o: String?): Cursor {
            val columns = requireNotNull(p)
            val cursor = MatrixCursor(columns)
            paths[uri.lastPathSegment]?.let { path ->
                cursor.addRow(
                    columns.map { column ->
                        when (column) {
                            MediaColumns.VOLUME_NAME -> "external_primary"
                            MediaColumns.RELATIVE_PATH -> path
                            else -> 1L
                        }
                    },
                )
            }
            return cursor
        }

        override fun update(uri: Uri, v: ContentValues?, s: String?, a: Array<out String>?): Int {
            require(!refuse) { "Primary directory not allowed" }
            paths[requireNotNull(uri.lastPathSegment)] = requireNotNull(v?.getAsString(MediaColumns.RELATIVE_PATH))
            return 1
        }

        override fun getType(uri: Uri): String? = null
        override fun insert(uri: Uri, v: ContentValues?): Uri? = null
        override fun delete(uri: Uri, s: String?, a: Array<out String>?): Int = 0

        companion object {
            val paths = java.util.concurrent.ConcurrentHashMap<String, String>()

            @Volatile
            var refuse = false
        }
    }
}
