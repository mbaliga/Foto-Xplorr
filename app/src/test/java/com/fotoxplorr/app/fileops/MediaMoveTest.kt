package com.fotoxplorr.app.fileops

import com.fotoxplorr.app.media.MediaAsset
import com.fotoxplorr.core.model.MediaId
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The move that copies ([copyForMove]): the original may go only when nothing about it was lost. */
class MediaMoveTest {
    private val photo = asset(1, "shot.png")
    private val io = FakeIo()

    private inner class FakeIo : MoveCopyIo {
        val bytes = ByteArray(20_000) { (it % 251).toByte() }
        var original: ByteArray? = bytes
        var before: MediaRow? = MediaRow("external_primary", "Pictures/Screenshots/", bytes.size.toLong(), 0L, 1_000L)
        var after: MediaRow? = MediaRow("1a2b-3c4d", "Trips/", bytes.size.toLong(), 0L, 1_000L)
        var newId: MediaId? = MediaId(9)
        var marked = true
        var failWrite = false
        var damage = false
        var written: ByteArray? = null
        var deleted = false
        val carried = mutableListOf<Pair<MediaId, MediaId>>()

        override fun openOriginal(asset: MediaAsset): InputStream =
            ByteArrayInputStream(original ?: throw MoveStopped(MoveReason.LOCATION))

        override fun rowOf(id: MediaId): MediaRow? = if (id == photo.id) before else after
        override fun libraryIdOf(copy: MoveCopy): MediaId? = newId
        override suspend fun has(id: MediaId): Boolean = marked
        override suspend fun carry(from: MediaId, to: MediaId) {
            carried += from to to
        }

        override fun create(asset: MediaAsset): MoveCopy = object : MoveCopy {
            override fun openForWrite(): OutputStream = object : ByteArrayOutputStream() {
                override fun close() {
                    if (failWrite) throw IOException("card removed")
                    written = toByteArray().also { if (damage) it[100] = 0x7F }
                }
            }

            override fun openForRead(): InputStream? = written?.let(::ByteArrayInputStream)
            override fun delete() {
                deleted = true
            }
        }
    }

    private fun move(): CopyForMove = runBlocking { copyForMove(photo, io, lookups = 2) }

    private fun assertStays(reason: String) {
        assertEquals(reason, (move() as CopyForMove.Left).reason)
        assertTrue("the marks must not go to a copy that is not kept", io.carried.isEmpty())
    }

    @Test
    fun `an identical copy with the same date takes the marks and frees the original`() {
        val result = move() as CopyForMove.Ready
        assertEquals(MediaId(9), result.copyId)
        assertArrayEquals(io.bytes, io.written)
        assertEquals(listOf(MediaId(1) to MediaId(9)), io.carried)
        assertFalse(io.deleted)
    }

    @Test
    fun `a photo whose location Android holds back stays, and nothing is written`() {
        io.original = null
        assertStays(MoveReason.LOCATION)
        assertNull(io.written)
    }

    @Test
    fun `a photo that would jump to today stays`() {
        io.after = io.after?.copy(dateModifiedSeconds = 2_000_000L)
        assertStays(MoveReason.DATE)
        assertTrue(io.deleted)
    }

    @Test
    fun `a photo with marks stays when the folder is outside the library`() {
        io.newId = null
        assertStays(MoveReason.MARKS)
        assertTrue(io.deleted)
    }

    @Test
    fun `outside the library a photo with no date of its own stays`() {
        io.newId = null
        io.marked = false
        assertStays(MoveReason.DATE)
        assertTrue(io.deleted)
    }

    @Test
    fun `outside the library a dated photo without marks may go`() {
        io.newId = null
        io.marked = false
        io.before = io.before?.copy(dateTakenMillis = 500_000L)
        assertNull((move() as CopyForMove.Ready).copyId)
        assertFalse(io.deleted)
    }

    @Test
    fun `a copy the library has not read yet does not count`() {
        io.after = io.after?.copy(sizeBytes = 0L)
        assertStays(MoveReason.MARKS)
    }

    @Test
    fun `a damaged copy is deleted and the photo stays`() {
        io.damage = true
        assertStays(MoveReason.NOT_IDENTICAL)
        assertTrue(io.deleted)
    }

    @Test
    fun `an empty read is not a copy`() {
        io.original = ByteArray(0)
        assertStays(MoveReason.NOT_IDENTICAL)
    }

    @Test
    fun `a card that goes away while writing leaves the photo where it was`() {
        io.failWrite = true
        assertStays(MoveReason.NOT_COPIED)
        assertTrue(io.deleted)
    }

    @Test
    fun `a chosen folder is read in the library's terms`() {
        assertEquals(MoveFolder("external_primary", "Pictures/Trips"), moveFolderOf(DEVICE_STORAGE_AUTHORITY, "primary:Pictures/Trips"))
        assertEquals(MoveFolder("1a2b-3c4d", "DCIM"), moveFolderOf(DEVICE_STORAGE_AUTHORITY, "1A2B-3C4D:DCIM"))
        assertNull(moveFolderOf(DEVICE_STORAGE_AUTHORITY, "primary:"))
        assertNull(moveFolderOf(DEVICE_STORAGE_AUTHORITY, "home:Trips"))
        assertNull(moveFolderOf("com.example.cloud", "primary:Pictures/Trips"))
    }

    @Test
    fun `only the folders Android allows are moved to in place`() {
        val image = "content://media/external/images/media/1"
        val video = "content://media/external/video/media/1"
        assertTrue(MoveFolder("v", "Pictures/Trips").takesInPlace(image))
        assertFalse(MoveFolder("v", "Movies").takesInPlace(image))
        assertTrue(MoveFolder("v", "Movies").takesInPlace(video))
        assertFalse(MoveFolder("v", "Trips").takesInPlace(video))
        assertFalse(MoveFolder("v", "Pictures").takesInPlace("content://media/external/file/1"))
    }

    @Test
    fun `what stayed is named with its reason`() {
        assertNull(leftInPlaceMessage(emptyList()))
        assertEquals(
            "a.jpg stayed where it was. ${MoveReason.DATE}",
            leftInPlaceMessage(listOf(asset(1, "a.jpg") to MoveReason.DATE)),
        )
        assertEquals(
            "1, 2, 3 and 2 more stayed where they were. ${MoveReason.MARKS}",
            leftInPlaceMessage((1L..5L).map { asset(it, "$it") to MoveReason.MARKS }),
        )
    }

    private fun asset(id: Long, name: String) = MediaAsset(
        id = MediaId(id), contentUriString = "content://media/external/images/media/$id", displayName = name,
        mimeType = "image/png", bucketName = null, dateTakenMillis = 0L, dateModifiedSeconds = 1_000L,
        width = 1, height = 1, sizeBytes = 1L, relativePath = null, isFavorite = false, isTrashed = false,
    )
}
