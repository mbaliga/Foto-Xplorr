package com.fotoxplorr.app.fileops

import android.net.Uri
import com.fotoxplorr.app.editor.sameBytes
import com.fotoxplorr.app.media.MediaAsset
import com.fotoxplorr.app.media.MediaKind
import com.fotoxplorr.app.media.allowedTopFolders
import com.fotoxplorr.core.model.MediaId
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.util.Locale
import kotlin.math.abs
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

/*
 * Moving a photo to another folder. Two ways, and never a third:
 *
 *  - In place: on the same storage, Android itself moves the file. It stays the same library item,
 *    so its date, its location and everything filed about it stay with it.
 *  - By copying: to another card or drive. The result is a new item, so before the original may go
 *    to the trash the copy must hold exactly the same bytes, show the same date and carry the same
 *    marks. Anything less deletes the copy and leaves the photo where it was, with the reason.
 */

/** A chosen folder in MediaStore's own terms. [relativePath] has no slash at either end. */
internal data class MoveFolder(val volumeName: String, val relativePath: String)

/** The provider behind this device's own storage, its memory cards and its USB drives. */
internal const val DEVICE_STORAGE_AUTHORITY = "com.android.externalstorage.documents"

/**
 * The folder a document tree names, or null when MediaStore has no path for it: another app's
 * storage, the root of a storage, or a root that is not a plain volume.
 */
internal fun moveFolderOf(authority: String?, treeDocumentId: String): MoveFolder? {
    if (authority != DEVICE_STORAGE_AUTHORITY) return null
    val root = treeDocumentId.substringBefore(':', "")
    val path = treeDocumentId.substringAfter(':', "").trim('/')
    if (path.isEmpty()) return null
    val volume = when {
        root == "primary" -> "external_primary"
        VOLUME_ID.matches(root) -> root.lowercase(Locale.ROOT)
        else -> return null
    }
    return MoveFolder(volume, path)
}

private val VOLUME_ID = Regex("[0-9A-Fa-f]+(-[0-9A-Fa-f]+)+")

/** Whether Android lets the item at [contentUri] be moved into this folder without copying it. */
internal fun MoveFolder.takesInPlace(contentUri: String): Boolean {
    val kind = when {
        "/images/media/" in contentUri -> MediaKind.IMAGE
        "/video/media/" in contentUri -> MediaKind.VIDEO
        else -> return false
    }
    return relativePath.substringBefore('/') in allowedTopFolders(kind)
}

/** What MediaStore says about one item right now. */
internal data class MediaRow(
    val volumeName: String,
    val relativePath: String,
    val sizeBytes: Long,
    /** 0 when the file itself carries no date. */
    val dateTakenMillis: Long,
    val dateModifiedSeconds: Long,
) {
    /** The date the gallery files it under, as [com.fotoxplorr.app.media.AndroidMediaStoreScanner] works it out. */
    val shownDateMillis: Long get() = if (dateTakenMillis > 0L) dateTakenMillis else dateModifiedSeconds * 1_000L

    fun isIn(folder: MoveFolder): Boolean = volumeName.equals(folder.volumeName, ignoreCase = true) &&
        relativePath.trim('/').equals(folder.relativePath, ignoreCase = true)
}

/** How a selection will be moved; made before Android is asked for access to the [inPlace] files. */
internal class MovePlan(
    val tree: Uri,
    val folder: MoveFolder?,
    val inPlace: List<MediaAsset>,
    val byCopy: List<MediaAsset>,
    val alreadyThere: List<MediaAsset>,
) {
    val total: Int get() = inPlace.size + byCopy.size
}

/** What a move has done so far. Filled in as it goes, so a cancelled move can still be told truthfully. */
internal class MoveReport {
    /** Now in the chosen folder. */
    val moved = mutableListOf<MediaAsset>()

    /** Copied and checked; their originals may go to the trash. */
    val copied = mutableListOf<MediaAsset>()

    /** Still where they were, each with the reason. */
    val left = mutableListOf<Pair<MediaAsset, String>>()

    /** The new library items the copies became. */
    val copyIds = mutableSetOf<MediaId>()

    /** Library items of copies that were deleted again. */
    val discardedIds = mutableSetOf<MediaId>()
}

/** Why a photo was left where it was; every reason follows its name in [leftInPlaceMessage]. */
internal object MoveReason {
    const val LOCATION = "Moving would lose the location saved in it. Allow photo-location access in Settings first."
    const val DATE = "Moving would change its date. Copy it instead if that is fine."
    const val MARKS = "Its tags and other marks cannot go to that folder. Copy it instead."
    const val NOT_COPIED = "It could not be copied there."
    const val NOT_IDENTICAL = "The copy was not identical, so it was deleted."
    const val NOT_CONFIRMED = "Android did not confirm the move."
    const val NOT_FOUND = "Android could not find it."
    const val NOT_WRITABLE = "That folder cannot be written to."
    const val OTHER_APP = "Moving works between folders on this device, its cards and drives. Copy it there instead."
}

/** "a.jpg, b.jpg and 3 more stayed where they were. <reason>", a line per reason; null when nothing stayed. */
internal fun leftInPlaceMessage(left: List<Pair<MediaAsset, String>>): String? {
    if (left.isEmpty()) return null
    return left.groupBy({ it.second }, { it.first.displayName }).map { (reason, names) ->
        val shown = names.take(MAX_NAMES).joinToString(", ") +
            if (names.size > MAX_NAMES) " and ${names.size - MAX_NAMES} more" else ""
        "$shown stayed where ${if (names.size == 1) "it was" else "they were"}. $reason"
    }.joinToString("\n\n")
}

private const val MAX_NAMES = 3

/** Everything the person filed about a photo, for a move that turns it into a new library item. */
internal interface MoveMarks {
    suspend fun has(id: MediaId): Boolean
    suspend fun carry(from: MediaId, to: MediaId)
}

/** A new, empty file in the chosen folder. */
internal interface MoveCopy {
    fun openForWrite(): OutputStream?
    fun openForRead(): InputStream?
    fun delete()
}

/** The outside world as [copyForMove] needs it; a seam so that every way it can go wrong is testable. */
internal interface MoveCopyIo : MoveMarks {
    /** The original's bytes in full; throws [MoveStopped] when Android would hold its location back. */
    fun openOriginal(asset: MediaAsset): InputStream
    fun rowOf(id: MediaId): MediaRow?
    fun create(asset: MediaAsset): MoveCopy

    /** The library item [copy] has become, or null while (or if) the library does not list it. */
    fun libraryIdOf(copy: MoveCopy): MediaId?
}

/** The move of one photo ends here, with nothing lost; [message] is one of [MoveReason]. */
internal class MoveStopped(message: String) : Exception(message)

internal sealed interface CopyForMove {
    /** The original may go: the copy is identical and has its date and marks. */
    class Ready(val copyId: MediaId?) : CopyForMove

    /** The original must stay. The copy, if any, has been deleted ([copyId] is what it was in the library). */
    class Left(val reason: String, val copyId: MediaId?) : CopyForMove
}

/**
 * Copies [asset] into the chosen folder and checks that nothing was lost. Never touches the
 * original: [CopyForMove.Ready] only says that it is now safe to ask Android to trash it.
 *
 * @param lookups how often to look for the copy in the library, [LOOKUP_PAUSE_MILLIS] apart; Android
 *   lists a new file a moment after it is written, and some folders never.
 */
internal suspend fun copyForMove(asset: MediaAsset, io: MoveCopyIo, lookups: Int): CopyForMove {
    var copy: MoveCopy? = null
    var copyId: MediaId? = null
    try {
        val before = io.rowOf(asset.id) ?: throw MoveStopped(MoveReason.NOT_FOUND)
        val written = io.openOriginal(asset).use { original ->
            val target = io.create(asset).also { copy = it }
            val output = target.openForWrite() ?: throw MoveStopped(MoveReason.NOT_COPIED)
            output.use { out ->
                original.copyTo(out).also {
                    out.flush()
                    runCatching { (out as? FileOutputStream)?.fd?.sync() }
                }
            }
        }
        val target = checkNotNull(copy)
        val identical = written > 0L && target.openForRead()?.use { copied ->
            io.openOriginal(asset).use { sameBytes(it, copied) }
        } == true
        if (!identical) throw MoveStopped(MoveReason.NOT_IDENTICAL)

        var after: MediaRow? = null
        for (look in 1..lookups) {
            copyId = io.libraryIdOf(target)
            // Android lists the file before it has read it; until the size is right, neither is the date.
            after = copyId?.let(io::rowOf)?.takeIf { it.sizeBytes == written }
            if (after != null) break
            if (look < lookups) delay(LOOKUP_PAUSE_MILLIS)
        }
        val id = copyId
        if (after == null || id == null) {
            // Outside the library nothing can carry a mark, and only a date inside the file is safe.
            if (io.has(asset.id)) throw MoveStopped(MoveReason.MARKS)
            if (before.dateTakenMillis <= 0L) throw MoveStopped(MoveReason.DATE)
            return CopyForMove.Ready(id)
        }
        if (id == asset.id) throw MoveStopped(MoveReason.NOT_COPIED)
        if (abs(after.shownDateMillis - before.shownDateMillis) > SAME_DATE_MILLIS) throw MoveStopped(MoveReason.DATE)
        io.carry(asset.id, id)
        return CopyForMove.Ready(id)
    } catch (cancelled: CancellationException) {
        copy?.delete()
        throw cancelled
    } catch (stopped: MoveStopped) {
        copy?.delete()
        return CopyForMove.Left(stopped.message ?: MoveReason.NOT_COPIED, copyId)
    } catch (error: Exception) {
        copy?.delete()
        return CopyForMove.Left(MoveReason.NOT_COPIED, copyId)
    }
}

internal const val LOOKUP_PAUSE_MILLIS = 250L

/** MediaStore keeps some dates in whole seconds. */
private const val SAME_DATE_MILLIS = 2_000L
