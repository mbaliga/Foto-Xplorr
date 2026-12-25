package com.fotoxplorr.app.metadata

import android.Manifest
import android.graphics.Bitmap
import com.fotoxplorr.app.editor.OriginalFile
import com.fotoxplorr.app.editor.OverwriteException
import com.fotoxplorr.app.editor.OverwriteRecovery
import com.fotoxplorr.app.media.MediaAsset
import com.fotoxplorr.app.vision.FakeMediaStoreProvider
import com.fotoxplorr.core.model.MediaId
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Editing a photo's details keeps the same safety copy as Replace the original. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
class MetadataSafetyCopyTest {
    private val context = RuntimeEnvironment.getApplication()
    private val recoveryDir = OverwriteRecovery.dir(context)
    private val photo = File.createTempFile("fx-photo", ".jpg").apply {
        outputStream().use { Bitmap.createBitmap(8, 8, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.JPEG, 90, it) }
    }
    private val before = photo.readBytes()
    private val staged = File.createTempFile("fx-staged", ".jpg").apply { writeBytes(ByteArray(900) { 7 }) }

    private fun asset(uri: String = "content://media/external/images/media/77") = MediaAsset(
        id = MediaId(77), contentUriString = uri, displayName = "Goa.jpg", mimeType = "image/jpeg", bucketName = null,
        dateTakenMillis = 0L, dateModifiedSeconds = 0L, width = 8, height = 8, sizeBytes = before.size.toLong(),
        relativePath = null, isFavorite = false, isTrashed = false,
    )

    /** [photo], whose first write dies halfway; [putBackFails] makes every later one fail to open. */
    private inner class DyingWrite(
        private val putBackFails: Boolean = false,
        private val death: () -> Nothing = { throw IOException("disk full") },
    ) : OriginalFile {
        private var opens = 0
        override fun openForRead(): InputStream = photo.inputStream()
        override fun openForTruncatingWrite(): OutputStream {
            opens++
            if (opens > 1) return if (putBackFails) throw IOException("gone") else photo.outputStream()
            photo.writeBytes(ByteArray(3))
            return object : OutputStream() {
                override fun write(b: Int) {
                    death()
                }
            }
        }
    }

    @Test
    fun `an edit lands in the file and leaves no safety copy behind`() {
        FakeMediaStoreProvider.install()
        shadowOf(context).grantPermissions(Manifest.permission.ACCESS_MEDIA_LOCATION)
        val uri = FakeMediaStoreProvider.serve("77", photo)

        val outcome = runBlocking { MetadataWriter(context).write(asset(uri.toString()), MetadataEdit(caption = "At the beach")) }

        assertTrue("${outcome.exceptionOrNull()}", outcome.isSuccess)
        assertEquals("At the beach", androidx.exifinterface.media.ExifInterface(photo).getAttribute("ImageDescription"))
        assertTrue(OverwriteRecovery.pendingCopies(context).isEmpty())
    }

    @Test
    fun `a write that fails puts the photo back exactly as it was`() {
        try {
            writeOverOriginal(DyingWrite(), staged, recoveryDir, asset())
            fail("the failure must be reported")
        } catch (e: OverwriteException.FailedAfterWrite) {
            assertTrue(e.restored)
            assertTrue(e.message.orEmpty().contains("put back exactly as it was"))
        }
        assertArrayEquals(before, photo.readBytes())
        assertTrue(OverwriteRecovery.pendingCopies(context).isEmpty())
    }

    @Test
    fun `a photo that cannot be put back keeps a named safety copy that is offered`() {
        try {
            writeOverOriginal(DyingWrite(putBackFails = true), staged, recoveryDir, asset())
            fail("the failure must be reported")
        } catch (e: OverwriteException.FailedAfterWrite) {
            assertFalse(e.restored)
            assertTrue(e.message.orEmpty().contains("\"Goa.jpg\""))
        }
        val kept = OverwriteRecovery.pendingCopies(context).single()
        assertEquals("Goa.jpg", kept.photoName)
        assertArrayEquals(before, kept.file.readBytes())
    }

    @Test
    fun `the whole photo is safe before its first byte is touched`() {
        var safeCopy: ByteArray? = null
        try {
            writeOverOriginal(
                DyingWrite {
                    // Where a killed app would stop: the photo is already cut short.
                    safeCopy = recoveryDir.listFiles().orEmpty().single { it.name.endsWith(".bin") }.readBytes()
                    throw IOException("killed")
                },
                staged, recoveryDir, asset(),
            )
        } catch (e: OverwriteException.FailedAfterWrite) {
            // Expected: only what lay in the recovery folder at that moment matters here.
        }
        assertArrayEquals(before, safeCopy)
    }

    @Test
    fun `with no safety copy possible the photo is not touched`() {
        val unreadable = object : OriginalFile {
            override fun openForRead(): InputStream? = null
            override fun openForTruncatingWrite(): OutputStream = error("must not be opened")
        }
        try {
            writeOverOriginal(unreadable, staged, recoveryDir, asset())
            fail("the edit must be refused")
        } catch (e: OverwriteException.Refused) {
            assertEquals(OverwriteException.Refused.Reason.BACKUP_FAILED, e.reason)
        }
        assertArrayEquals(before, photo.readBytes())
    }
}
