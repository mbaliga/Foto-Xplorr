package com.fotoxplorr.core.index

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow

/**
 * ADR-013 point 5 / MASTER-PLAN Phase 8 WP8.1: the `LINUX_DIR` [Source] -- a plain directory tree
 * on a Linux (or any POSIX) filesystem, used by the Ubuntu Touch shell, the Linux desktop shell
 * and, later, any other platform with ordinary folders.
 *
 * The walk itself is pure Kotlin so it is testable on the JVM and under `linuxX64Test`; the only
 * platform-specific piece is [DirectoryLister], which the host supplies (the `:ut:bridge` module
 * ships a `platform.posix` one). Nothing here touches the network.
 *
 * Behaviour, chosen to keep TRAPS #1/#8 (never sweep on an incomplete walk) true:
 * - Breadth-first, names sorted, so a pass is deterministic and resumable-in-principle.
 * - Dot-files and dot-directories are skipped (`.thumbnails`, `.cache`, `.Trash-1000`, ...).
 * - Symbolic links are neither followed nor listed: a link cycle can never hang a walk, and a
 *   link can never smuggle a file from outside the root into the library.
 * - Only files whose extension [LocalDirMime] recognises as image/video are emitted.
 * - A directory that cannot be listed makes the pass `fullyEnumerated = false` (so no
 *   mark-and-sweep), but the pass still completes; an unreadable *root* is a [SourceEvent.Failed].
 * - Always a full enumeration: [since] is ignored and the token is `null`. Delta passes (inotify,
 *   mtime watermark) are future work and would have to say `fullyEnumerated` honestly.
 * - Size, length and date taken come from [facts]; without them the date is the file's own modified time.
 * - The one dot-folder that is read is Fotoz's own trash ([PhotoTrash.FOLDER]), when [trash] is given: its files
 *   are reported as trashed, under their original names and folders, so the catalogue keeps them (and can be
 *   rebuilt from the disk alone) until they are deleted for good. A photo in a folder nobody may change is trashed
 *   in the catalogue only ([setAsideAtMs]), and stays trashed however often the folder is read.
 */
class LocalDirSource(
    private val rootPath: String,
    private val lister: DirectoryLister,
    private val maxDepth: Int = DEFAULT_MAX_DEPTH,
    private val trash: PhotoTrash? = null,
    private val facts: FactsReader = FactsReader { _, _ -> null },
    /** When the file at a path was set aside: trashed in the catalogue only, because its folder can't be changed. */
    private val setAsideAtMs: (path: String) -> Long? = { null },
) : Source {
    override val capabilities = SourceCapabilities(canOpen = true, canThumbnail = false)

    private val root: String = rootPath.trimEnd('/').ifEmpty { "/" }
    private val rootName: String = root.substringAfterLast('/').ifEmpty { "root" }

    override fun enumerate(since: SyncToken?): Flow<SourceEvent> = flow {
        if (lister.list(root) == null) {
            emit(SourceEvent.Failed(IllegalStateException("cannot read directory: $root")))
            return@flow
        }
        var complete = true
        var scanned = 0
        // (absolute dir path, path relative to root without leading slash, depth)
        val queue = ArrayDeque<Triple<String, String, Int>>()
        queue.addLast(Triple(root, "", 0))
        while (queue.isNotEmpty()) {
            val (dir, rel, depth) = queue.removeFirst()
            val entries = lister.list(dir)
            if (entries == null) {
                complete = false
                continue
            }
            for (entry in entries.sortedBy { it.name }) {
                if (entry.name == PhotoTrash.FOLDER && entry.isDirectory && !entry.isSymlink && trash != null) {
                    val waiting = trash.contents(if (dir == "/") "/${entry.name}" else "$dir/${entry.name}")
                    if (waiting == null) complete = false
                    for (file in waiting.orEmpty()) {
                        val mime = LocalDirMime.forName(file.originalName) ?: continue
                        val folder = listOf(rootName, rel, file.originalFolder).filter { it.isNotEmpty() }.joinToString("/")
                        emit(SourceEvent.ItemFound(item(file.path, file.originalName, mime, file.entry, folder, true, file.trashedAtMs)))
                        scanned++
                    }
                    continue
                }
                if (entry.name.startsWith(".") || entry.isSymlink) continue
                val childAbs = if (dir == "/") "/${entry.name}" else "$dir/${entry.name}"
                if (entry.isDirectory) {
                    if (depth + 1 > maxDepth) {
                        complete = false
                    } else {
                        queue.addLast(Triple(childAbs, if (rel.isEmpty()) entry.name else "$rel/${entry.name}", depth + 1))
                    }
                    continue
                }
                val mime = LocalDirMime.forName(entry.name) ?: continue
                val relativePath = if (rel.isEmpty()) rootName else "$rootName/$rel"
                val setAside = setAsideAtMs(childAbs)
                emit(SourceEvent.ItemFound(item(childAbs, entry.name, mime, entry, relativePath, setAside != null, setAside)))
                scanned++
                if (scanned % PROGRESS_EVERY == 0) emit(SourceEvent.Progress(scanned))
            }
        }
        emit(SourceEvent.Completed(token = null, fullyEnumerated = complete))
    }

    private suspend fun item(
        path: String,
        name: String,
        mime: String,
        entry: DirEntry,
        folder: String,
        trashed: Boolean,
        trashedAtMs: Long?,
    ): SourceItem {
        val known = facts.read(path, entry)
        return SourceItem(
            locator = path,
            displayName = name,
            mime = mime,
            sizeBytes = entry.sizeBytes,
            width = known?.width ?: 0,
            height = known?.height ?: 0,
            durationMs = known?.durationMs ?: 0,
            dateTakenMs = known?.takenAtMs ?: entry.mtimeMs,
            dateModifiedMs = entry.mtimeMs,
            dateAddedMs = null,
            relativePath = folder,
            bucketId = null,
            bucketName = folder.substringAfterLast('/'),
            contentUri = fileUri(path),
            trashed = trashed,
            generationModified = known?.version,
            trashedAtMs = trashedAtMs,
        )
    }

    override suspend fun open(locator: String): SourceHandle = SourceHandle(fileUri(locator))

    override suspend fun thumbnail(locator: String, size: Int): SourceHandle? = null

    override suspend fun isStillThere(locator: String): Boolean {
        val entry = (lister as? LocalFiles)?.stat(locator) ?: return false
        return !entry.isDirectory && !entry.isSymlink
    }

    companion object {
        const val DEFAULT_MAX_DEPTH = 32
        private const val PROGRESS_EVERY = 200
    }
}

/** What a [DirectoryLister] reports for one directory entry. [mtimeMs] is milliseconds since the epoch. */
data class DirEntry(
    val name: String,
    val isDirectory: Boolean,
    val isSymlink: Boolean = false,
    val sizeBytes: Long = 0,
    val mtimeMs: Long = 0,
)

/** What a file's own headers say. [version] marks which reader produced it, so a better reader can read again. */
data class LocalFacts(
    val takenAtMs: Long?,
    val width: Int,
    val height: Int,
    val durationMs: Long,
    val version: Long,
)

/** Reads (or remembers) a file's [LocalFacts]; `null` leaves the size unknown and the date the file's modified time. */
fun interface FactsReader {
    suspend fun read(path: String, entry: DirEntry): LocalFacts?
}

/** The one platform seam of [LocalDirSource]: list a directory's entries, `null` when unreadable.
 *  Must report a symbolic link as [DirEntry.isSymlink] (lstat semantics), never follow it. */
fun interface DirectoryLister {
    fun list(path: String): List<DirEntry>?
}

/** Extension to mime for the image and video types the walk emits. Deliberately a closed list:
 *  an unknown extension is not media and is skipped, not guessed at. */
object LocalDirMime {
    private val table: Map<String, String> = mapOf(
        "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "jpe" to "image/jpeg",
        "png" to "image/png", "gif" to "image/gif", "webp" to "image/webp", "bmp" to "image/bmp",
        "heic" to "image/heic", "heif" to "image/heif", "avif" to "image/avif", "jxl" to "image/jxl",
        "tif" to "image/tiff", "tiff" to "image/tiff", "svg" to "image/svg+xml",
        "dng" to "image/x-adobe-dng", "cr2" to "image/x-canon-cr2", "cr3" to "image/x-canon-cr3",
        "nef" to "image/x-nikon-nef", "arw" to "image/x-sony-arw", "orf" to "image/x-olympus-orf",
        "rw2" to "image/x-panasonic-rw2", "raf" to "image/x-fuji-raf",
        "mp4" to "video/mp4", "m4v" to "video/mp4", "mov" to "video/quicktime", "mkv" to "video/x-matroska",
        "webm" to "video/webm", "3gp" to "video/3gpp", "avi" to "video/x-msvideo",
    )

    fun forName(fileName: String): String? {
        val dot = fileName.lastIndexOf('.')
        if (dot < 0 || dot == fileName.length - 1) return null
        return table[fileName.substring(dot + 1).lowercase()]
    }
}

/** `file:///home/me/a%20b.jpg`; a Windows path (`C:/Users/...`) gets the extra slash and keeps its drive colon. */
fun fileUri(path: String): String {
    val drive = path.length >= 2 && path[1] == ':' && path[0].isLetter()
    return if (drive) "file:///" + path.substring(0, 2) + percentEncodePath(path.substring(2)) else "file://" + percentEncodePath(path)
}

/** RFC 3986 percent-encoding of a filesystem path for a `file://` URI; `/` and unreserved
 *  characters pass through, every other UTF-8 byte becomes `%XX`. */
internal fun percentEncodePath(path: String): String {
    val sb = StringBuilder()
    for (b in path.encodeToByteArray()) {
        val c = b.toInt() and 0xFF
        val ch = c.toChar()
        if (c < 0x80 && (ch.isLetterOrDigit() || ch == '/' || ch == '-' || ch == '.' || ch == '_' || ch == '~')) {
            sb.append(ch)
        } else {
            sb.append('%')
            sb.append("0123456789ABCDEF"[c shr 4])
            sb.append("0123456789ABCDEF"[c and 0xF])
        }
    }
    return sb.toString()
}
