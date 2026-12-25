package com.fotoxplorr.app.editor

import android.content.Context
import android.os.Build
import android.os.ParcelFileDescriptor
import com.fotoxplorr.app.media.MediaAsset
import com.fotoxplorr.app.media.openForLocationRead
import com.fotoxplorr.app.media.uriForLocationRead
import java.io.InputStream
import java.io.OutputStream

/**
 * [source]'s file as [replaceWithRestore] reads and rewrites it, for an edited photo
 * ([EditedCopyWriter.overwrite]) and for edited details
 * ([com.fotoxplorr.app.metadata.MetadataWriter]). Reads go through [uriForLocationRead] so a backup
 * or a read-back is the real bytes, and a view Android had redacted is refused (null) rather than
 * returned: restoring a redacted backup would itself strip the location. What is read ends up in
 * the private safety copy and in byte comparisons, never outside the app (docs/TRAPS.md #31).
 */
internal class ResolverOriginal(context: Context, private val source: MediaAsset) : OriginalFile {
    private val appContext = context.applicationContext

    override fun openForRead(): InputStream? {
        val requested = appContext.uriForLocationRead(source.contentUri)
        val (stream, unredacted) = openForLocationRead(requested, source.contentUri) { uri ->
            appContext.contentResolver.openInputStream(uri)
        } ?: return null
        if (isRedactedView(Build.VERSION.SDK_INT, source.contentUri, readUnredacted = unredacted)) {
            stream.close()
            return null
        }
        return stream
    }

    override fun openForTruncatingWrite(): OutputStream? =
        appContext.contentResolver.openFileDescriptor(source.contentUri, "wt")
            ?.let { ParcelFileDescriptor.AutoCloseOutputStream(it) }

    // Asked of the file itself: MediaStore's recorded size can lag behind another app's edit.
    override fun currentSizeBytes(): Long =
        appContext.contentResolver.openFileDescriptor(source.contentUri, "r")?.use { it.statSize } ?: -1L
}
