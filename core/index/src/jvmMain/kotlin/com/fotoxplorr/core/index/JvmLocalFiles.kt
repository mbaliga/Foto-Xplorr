package com.fotoxplorr.core.index

import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.FileAlreadyExistsException
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import java.nio.file.Paths
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardOpenOption.CREATE_NEW
import java.nio.file.StandardOpenOption.WRITE
import java.nio.file.attribute.BasicFileAttributes

/** [LocalFiles] over `java.nio`: what the Windows and Mac builds run on, and what this module's tests use. */
object JvmLocalFiles : LocalFiles {
    override fun list(path: String): List<DirEntry>? = attempt {
        val out = ArrayList<DirEntry>()
        Files.newDirectoryStream(path(path)).use { stream ->
            for (child in stream) {
                val attributes = try {
                    Files.readAttributes(child, BasicFileAttributes::class.java, NOFOLLOW_LINKS)
                } catch (_: NoSuchFileException) {
                    continue   // raced away
                }
                // Any other failure escapes to attempt(): a partial listing must not look like a complete one.
                out += entry(child, attributes)
            }
        }
        out
    }

    override fun stat(path: String): DirEntry? = attempt {
        path(path).let { entry(it, Files.readAttributes(it, BasicFileAttributes::class.java, NOFOLLOW_LINKS)) }
    }

    override fun makeDirectory(path: String): Boolean = attempt {
        val dir = path(path)
        try {
            Files.createDirectory(dir)
            if (dir.fileName.toString() == PhotoTrash.FOLDER) hideOnWindows(dir)
        } catch (_: FileAlreadyExistsException) {
            // checked below: it may be a file
        }
        Files.isDirectory(dir, NOFOLLOW_LINKS)
    } ?: false

    override fun readSmall(path: String, limit: Int): ByteArray? = attempt {
        val file = path(path)
        if (Files.size(file) > limit) null else Files.readAllBytes(file)
    }

    override fun createNew(path: String, bytes: ByteArray): CreateResult = attempt {
        try {
            val file = path(path)
            FileChannel.open(file, CREATE_NEW, WRITE).use { channel ->
                try {
                    val buffer = ByteBuffer.wrap(bytes)
                    while (buffer.hasRemaining()) channel.write(buffer)
                    if (bytes.isNotEmpty()) channel.force(true)
                    CreateResult.CREATED
                } catch (_: IOException) {
                    null
                }
            } ?: CreateResult.FAILED.also { Files.deleteIfExists(file) }   // ours: CREATE_NEW says nothing was there before
        } catch (_: FileAlreadyExistsException) {
            CreateResult.NAME_TAKEN
        }
    } ?: CreateResult.FAILED

    override fun renameOver(from: String, to: String): RenameResult = attempt {
        try {
            Files.move(path(from), path(to), ATOMIC_MOVE)
            RenameResult.DONE
        } catch (_: AtomicMoveNotSupportedException) {
            RenameResult.OTHER_VOLUME
        }
    } ?: RenameResult.FAILED

    override fun deleteFile(path: String): Boolean = attempt {
        val file = path(path)
        if (Files.isDirectory(file, NOFOLLOW_LINKS)) false else {
            Files.delete(file)
            true
        }
    } ?: false

    private fun path(path: String): Path = Paths.get(path)

    private fun entry(path: Path, attributes: BasicFileAttributes) = DirEntry(
        name = path.fileName?.toString() ?: path.toString(),
        isDirectory = attributes.isDirectory,
        isSymlink = attributes.isSymbolicLink || (attributes.isOther && !isCloudItem(path, attributes)),
        sizeBytes = attributes.size(),
        mtimeMs = attributes.lastModifiedTime().toMillis(),
    )

    /**
     * What is neither a file, a folder nor a link to Java is a pipe or a socket on Linux and Mac. On Windows it is a
     * reparse point: everything in a OneDrive folder is one, Pictures usually included, and so is a junction, which
     * leads out of the folder. A junction's real place is somewhere else; a OneDrive folder's is where it is.
     */
    private fun isCloudItem(path: Path, attributes: BasicFileAttributes): Boolean {
        if (!onWindows) return false
        if (!attributes.isDirectory) return true
        return try {
            path.toRealPath() == path.toAbsolutePath().parent?.toRealPath()?.resolve(path.fileName)
        } catch (_: IOException) {
            false
        }
    }

    /**
     * True when reading the file would make Windows download it first: it is in OneDrive or its like and only a
     * placeholder is here. Fotoz never causes a download.
     */
    fun isElsewhere(path: Path): Boolean = onWindows && try {
        (Files.getAttribute(path, "dos:attributes", NOFOLLOW_LINKS) as Int) and RECALL_ON_DATA_ACCESS != 0
    } catch (_: Exception) {
        false
    }

    /** An ordinary file, OneDrive's included, that can be read without following a link. */
    fun isPlainFile(path: Path): Boolean = try {
        val attributes = Files.readAttributes(path, BasicFileAttributes::class.java, NOFOLLOW_LINKS)
        attributes.isRegularFile || (attributes.isOther && !attributes.isDirectory && onWindows)
    } catch (_: IOException) {
        false
    }

    private val onWindows = File.separatorChar == '\\'
    private const val RECALL_ON_DATA_ACCESS = 0x00400000

    /** A leading dot hides a folder on Linux and Mac; Windows needs the attribute. */
    private fun hideOnWindows(dir: Path) {
        try {
            if (onWindows) Files.setAttribute(dir, "dos:hidden", true)
        } catch (_: Exception) {
            // Cosmetic only.
        }
    }

    private inline fun <T> attempt(block: () -> T): T? = try {
        block()
    } catch (_: IOException) {
        null
    } catch (_: SecurityException) {
        null
    } catch (_: IllegalArgumentException) {
        null   // InvalidPathException: a name this system can't hold
    } catch (_: java.nio.file.DirectoryIteratorException) {
        null
    }
}
