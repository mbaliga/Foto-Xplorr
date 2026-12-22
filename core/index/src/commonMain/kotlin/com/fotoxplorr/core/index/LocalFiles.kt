package com.fotoxplorr.core.index

/**
 * The few file operations [PhotoTrash] and [LocalDirSource] need, small enough that each platform's version is
 * obvious: `platform.posix` in `:ut:bridge`, `java.nio` in this module's `jvmMain`.
 *
 * There is deliberately no copy and no recursive delete. Everything this library does to a photo is a rename on
 * the same volume, or the removal of one file the person has already put in the trash.
 *
 * Paths use `/` on every platform (`C:/Users/...` on Windows). Nothing here throws.
 */
interface LocalFiles : DirectoryLister {
    /** The entry itself (a symbolic link is reported as a link, never followed), or `null` when there is none. */
    fun stat(path: String): DirEntry?

    /** Creates one directory level. True when [path] is a directory afterwards. */
    fun makeDirectory(path: String): Boolean

    /** The whole of a small file, or `null` when it is missing, unreadable or longer than [limit] bytes. */
    fun readSmall(path: String, limit: Int): ByteArray?

    /** Writes [bytes] to a file that must not exist yet, atomically claiming the name (`O_EXCL`). */
    fun createNew(path: String, bytes: ByteArray): CreateResult

    /** Atomically renames [from] onto [to], replacing [to]. Never falls back to copying. */
    fun renameOver(from: String, to: String): RenameResult

    /** Removes one file (never a directory). */
    fun deleteFile(path: String): Boolean
}

enum class CreateResult { CREATED, NAME_TAKEN, FAILED }

enum class RenameResult {
    DONE,

    /** The two paths are on different volumes, so a rename cannot do it. */
    OTHER_VOLUME,
    FAILED,
}
