package com.fotoxplorr.core.index

/** One file waiting in a trash folder. */
data class TrashedFile(
    val entry: DirEntry,
    /** Where it is now. */
    val path: String,
    /** Its name before it was trashed. */
    val originalName: String,
    /** Its folder before it was trashed, relative to the folder that holds the trash ("" for that folder itself). */
    val originalFolder: String,
    val trashedAtMs: Long?,
)

sealed interface TrashOutcome {
    data class Trashed(val path: String) : TrashOutcome

    /** [folderLocked] when the photo is there and fine but nothing in its folder may be changed: a read-only drive, or a
     *  sandbox that lets the app look and not touch. */
    data class Failed(val reason: String, val folderLocked: Boolean = false) : TrashOutcome
}

sealed interface RestoreOutcome {
    /** [path] differs from where the file came from only when that name has since been taken. */
    data class Restored(val path: String) : RestoreOutcome
    data class Failed(val reason: String) : RestoreOutcome
}

/**
 * Fotoz's own trash for plain folders (Linux, Ubuntu Touch, Windows, Mac), where there is no MediaStore or
 * PhotoKit trash to use.
 *
 * A trashed photo is **renamed** into a hidden [FOLDER] beside the pictures it came from, in the layout the
 * freedesktop trash specification uses (`files/<name>` and `info/<name>.trashinfo`):
 *
 * ```
 * Pictures/Trip/beach.jpg  ->  Pictures/.fotoz-trash/files/beach.jpg
 *                              Pictures/.fotoz-trash/info/beach.jpg.trashinfo   Path=Trip/beach.jpg
 * ```
 *
 * Why not the desktop's own trash: Fotoz promises that a trashed photo stays in its Trash until the person
 * deletes it for good, and a desktop empties its trash on its own schedule. The same folder also works inside
 * the Ubuntu Touch and Flatpak sandboxes, and travels with a drive that is unplugged.
 *
 * What keeps a photo safe, each pinned by `PhotoTrashTest`:
 * - A photo is only ever renamed on its own volume. It is never copied and then deleted, so there is no moment
 *   when a failure could leave no copy.
 * - Nothing is overwritten. Every destination name is claimed first by creating an empty file that must not
 *   exist, and the rename replaces only that claim.
 * - The record of where the photo came from is written before the photo moves.
 * - A failed step undoes its own claims and leaves the photo where it was.
 * - [deleteForGood] refuses any path outside a trash folder.
 * - If the record is lost, the photo is still listed, and restoring puts it in the folder that holds the trash.
 */
class PhotoTrash(private val files: LocalFiles) {

    /** Moves the file at [path], somewhere under the library folder [root], to the trash. */
    fun moveToTrash(path: String, root: String, nowMs: Long): TrashOutcome {
        val base = root.trimEnd('/')
        if (!path.startsWith("$base/")) return TrashOutcome.Failed("not in this library folder")
        if (holderOf(path) != null) return TrashOutcome.Failed("already in the trash")
        val entry = files.stat(path) ?: return TrashOutcome.Failed("the file is no longer there")
        if (entry.isDirectory || entry.isSymlink) return TrashOutcome.Failed("not a file")

        // The trash normally sits at the top of the library folder. Only when the photo is on another volume
        // mounted inside that folder (or the top can't be written) does it move down, one level at a time, until a
        // plain rename works.
        var holder = base
        val below = path.substring(base.length + 1).split('/')
        var reason = LOCKED
        for (level in below.indices) {
            when (val attempt = moveInto(holder, path, entry, nowMs)) {
                is Attempt.Done -> return TrashOutcome.Trashed(attempt.path)
                Attempt.OtherVolume -> reason = "the file is on another drive"
                Attempt.NoTrashHere -> reason = LOCKED
                Attempt.Refused -> return TrashOutcome.Failed(LOCKED, folderLocked = true)
            }
            holder = "$holder/${below[level]}"
        }
        return TrashOutcome.Failed(reason, folderLocked = reason == LOCKED)
    }

    private sealed interface Attempt {
        data class Done(val path: String) : Attempt
        data object OtherVolume : Attempt

        /** No trash folder can be made at this level. */
        data object NoTrashHere : Attempt

        /** The photo itself can't be moved, so no other level would help. */
        data object Refused : Attempt
    }

    private fun moveInto(holder: String, path: String, entry: DirEntry, nowMs: Long): Attempt {
        val trash = "$holder/$FOLDER"
        for (dir in listOf(trash, "$trash/files", "$trash/info")) if (!files.makeDirectory(dir)) return Attempt.NoTrashHere
        val record = TrashRecord(path.substring(holder.length + 1), nowMs).encode()
        for (n in 0 until MAX_NAMES) {
            val name = numbered(entry.name, n)
            val info = "$trash/info/$name$INFO"
            when (files.createNew(info, record)) {
                CreateResult.NAME_TAKEN -> continue
                CreateResult.FAILED -> return Attempt.NoTrashHere
                CreateResult.CREATED -> Unit
            }
            val target = "$trash/files/$name"
            when (val claimed = claimAndRename(path, target)) {
                Claim.DONE -> return Attempt.Done(target)
                Claim.NAME_TAKEN -> files.deleteFile(info)
                else -> {
                    files.deleteFile(info)
                    return if (claimed == Claim.OTHER_VOLUME) Attempt.OtherVolume else Attempt.Refused
                }
            }
        }
        return Attempt.Refused
    }

    /** Puts a trashed file back where it came from, or beside it as "name (1)" if that name is taken again. */
    fun restore(trashedPath: String): RestoreOutcome {
        val holder = holderOf(trashedPath) ?: return RestoreOutcome.Failed("not in the trash")
        val entry = files.stat(trashedPath) ?: return RestoreOutcome.Failed("the file is no longer there")
        if (entry.isDirectory || entry.isSymlink) return RestoreOutcome.Failed("not a file")
        val original = recordFor(trashedPath)?.path ?: entry.name
        val name = original.substringAfterLast('/')
        val folder = makeFolders(holder, original.substringBeforeLast('/', "")) ?: holder
        for (n in 0 until MAX_NAMES) {
            val target = "$folder/${numbered(name, n)}"
            when (claimAndRename(trashedPath, target)) {
                Claim.DONE -> {
                    files.deleteFile(infoFor(trashedPath))
                    return RestoreOutcome.Restored(target)
                }
                Claim.NAME_TAKEN -> continue
                Claim.OTHER_VOLUME -> return RestoreOutcome.Failed("the folder is now on another drive")
                Claim.FAILED -> return RestoreOutcome.Failed("the folder can't be changed")
            }
        }
        return RestoreOutcome.Failed("too many files with this name")
    }

    /** Removes one trashed file for good. Refuses anything that is not directly inside a trash folder. */
    fun deleteForGood(trashedPath: String): Boolean {
        if (holderOf(trashedPath) == null) return false
        val entry = files.stat(trashedPath)
        if (entry == null) {
            files.deleteFile(infoFor(trashedPath))
            return true   // already gone, which is what was asked for
        }
        if (entry.isDirectory || !files.deleteFile(trashedPath)) return false
        files.deleteFile(infoFor(trashedPath))
        return true
    }

    /** Everything in the trash folder [trash] (a path ending in [FOLDER]), or `null` when it can't be read. */
    fun contents(trash: String): List<TrashedFile>? {
        // An empty trash has no files/ yet, which is not the same as one that can't be read.
        if (files.stat("$trash/files") == null) return if (files.list(trash) == null) null else emptyList()
        val entries = files.list("$trash/files") ?: return null
        val holder = trash.substringBeforeLast('/')
        return entries.filter { !it.isDirectory && !it.isSymlink }.sortedBy { it.name }.mapNotNull { entry ->
            val path = "$trash/files/${entry.name}"
            val record = recordFor(path)
            // A claim left by a crash between the two steps of a move: the photo itself never left its folder.
            if (entry.sizeBytes == 0L && record != null && files.stat("$holder/${record.path}") != null) return@mapNotNull null
            TrashedFile(
                entry = entry,
                path = path,
                originalName = record?.path?.substringAfterLast('/') ?: entry.name,
                originalFolder = record?.path?.substringBeforeLast('/', "").orEmpty(),
                trashedAtMs = record?.trashedAtMs,
            )
        }
    }

    // ---- the one way a file ever moves -------------------------------------------------------

    private enum class Claim { DONE, NAME_TAKEN, OTHER_VOLUME, FAILED }

    /** Claims [target] with an empty file that must not exist yet, then renames [from] onto that claim. */
    private fun claimAndRename(from: String, target: String): Claim {
        when (files.createNew(target, ByteArray(0))) {
            CreateResult.NAME_TAKEN -> return Claim.NAME_TAKEN
            CreateResult.FAILED -> return Claim.FAILED
            CreateResult.CREATED -> Unit
        }
        val renamed = files.renameOver(from, target)
        if (renamed == RenameResult.DONE) return Claim.DONE
        // Take the claim back, but only while it is plainly still a claim: the photo is where it was and the
        // file at the target is empty. Anything else is left alone rather than guessed about.
        if (files.stat(from) != null && files.stat(target)?.sizeBytes == 0L) files.deleteFile(target)
        return if (renamed == RenameResult.OTHER_VOLUME) Claim.OTHER_VOLUME else Claim.FAILED
    }

    private fun makeFolders(holder: String, folder: String): String? {
        var path = holder
        for (part in folder.split('/')) {
            if (part.isEmpty()) continue
            path = "$path/$part"
            if (!files.makeDirectory(path)) return null
        }
        return path
    }

    private fun recordFor(trashedPath: String): TrashRecord? =
        files.readSmall(infoFor(trashedPath), MAX_RECORD)?.let(TrashRecord::decode)

    companion object {
        /** Hidden, and named for the app so that nobody has to wonder what it is. */
        const val FOLDER = ".fotoz-trash"
        private const val LOCKED = "the folder can't be changed"
        private const val INFO = ".trashinfo"
        private const val MAX_NAMES = 10_000
        private const val MAX_RECORD = 64 * 1024

        /** The folder holding the trash that [path] is directly inside, or `null` when it isn't in one. */
        fun holderOf(path: String): String? {
            val marker = "/$FOLDER/files/"
            val at = path.lastIndexOf(marker)
            if (at < 0) return null
            val name = path.substring(at + marker.length)
            return if (name.isEmpty() || '/' in name || name == "." || name == "..") null else path.substring(0, at)
        }

        private fun infoFor(trashedPath: String): String {
            val name = trashedPath.substringAfterLast('/')
            return trashedPath.substringBeforeLast("/files/") + "/info/" + name + INFO
        }

        /** `beach.jpg`, `beach (1).jpg`, `beach (2).jpg`... */
        internal fun numbered(name: String, n: Int): String {
            if (n == 0) return name
            val dot = name.lastIndexOf('.')
            return if (dot <= 0) "$name ($n)" else "${name.substring(0, dot)} ($n)${name.substring(dot)}"
        }
    }
}

/** The `.trashinfo` record: the freedesktop keys, plus the exact time in a key of our own. */
internal data class TrashRecord(val path: String, val trashedAtMs: Long?) {
    fun encode(): ByteArray = buildString {
        append("[Trash Info]\n")
        append("Path=").append(percentEncodePath(path)).append('\n')
        trashedAtMs?.let {
            append("DeletionDate=").append(isoSeconds(it)).append('\n')
            append("X-Fotoz-Trashed-Ms=").append(it).append('\n')
        }
    }.encodeToByteArray()

    companion object {
        /** `null` for a record with no usable path. A path that would leave the trash's own folder is not usable. */
        fun decode(bytes: ByteArray): TrashRecord? {
            val fields = bytes.decodeToString().lineSequence()
                .mapNotNull { line -> line.indexOf('=').takeIf { it > 0 }?.let { line.substring(0, it) to line.substring(it + 1).trimEnd('\r') } }
                .toMap()
            val path = percentDecode(fields["Path"] ?: return null) ?: return null
            if (path.startsWith("/") || path.split('/').any { it.isEmpty() || it == "." || it == ".." || '\u0000' in it }) return null
            return TrashRecord(path, fields["X-Fotoz-Trashed-Ms"]?.toLongOrNull())
        }
    }
}

/** `2026-12-22T20:15:00`, in UTC: the specification asks for local time, which needs a zone this module has no use for. */
private fun isoSeconds(ms: Long): String {
    val seconds = ms.floorDiv(1000L)
    val z = seconds.floorDiv(86_400L) + 719_468
    val rest = seconds.mod(86_400L)
    val era = z.floorDiv(146_097L)
    val doe = z.mod(146_097L)
    val yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365
    val doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
    val mp = (5 * doy + 2) / 153
    val month = if (mp < 10) mp + 3 else mp - 9
    val year = yoe + era * 400 + if (month <= 2) 1 else 0
    fun Long.pad(n: Int = 2) = toString().padStart(n, '0')
    return "${year.pad(4)}-${month.pad()}-${(doy - (153 * mp + 2) / 5 + 1).pad()}" +
        "T${(rest / 3600).pad()}:${(rest / 60 % 60).pad()}:${(rest % 60).pad()}"
}

/** The inverse of [percentEncodePath]; `null` for a broken escape. */
internal fun percentDecode(text: String): String? {
    val out = ArrayList<Byte>(text.length)
    val raw = text.encodeToByteArray()
    var i = 0
    while (i < raw.size) {
        if (raw[i] == '%'.code.toByte()) {
            if (i + 2 >= raw.size) return null
            val hi = raw[i + 1].toInt().toChar().digitToIntOrNull(16) ?: return null
            val lo = raw[i + 2].toInt().toChar().digitToIntOrNull(16) ?: return null
            out += (hi * 16 + lo).toByte()
            i += 3
        } else {
            out += raw[i++]
        }
    }
    return out.toByteArray().decodeToString()
}
