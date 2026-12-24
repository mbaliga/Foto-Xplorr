@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package com.fotoxplorr.ut.bridge

import com.fotoxplorr.core.index.CreateResult
import com.fotoxplorr.core.index.DirEntry
import com.fotoxplorr.core.index.DirectoryLister
import com.fotoxplorr.core.index.LocalFiles
import com.fotoxplorr.core.index.RenameResult
import kotlinx.cinterop.CPointer
import kotlinx.cinterop.addressOf
import kotlinx.cinterop.alloc
import kotlinx.cinterop.convert
import kotlinx.cinterop.memScoped
import kotlinx.cinterop.pointed
import kotlinx.cinterop.ptr
import kotlinx.cinterop.toKString
import kotlinx.cinterop.usePinned
import platform.posix.EEXIST
import platform.posix.EINTR
import platform.posix.ENOENT
import platform.posix.EXDEV
import platform.posix.O_CLOEXEC
import platform.posix.O_CREAT
import platform.posix.O_EXCL
import platform.posix.O_WRONLY
import platform.posix.S_IFDIR
import platform.posix.S_IFLNK
import platform.posix.S_IFMT
import platform.posix.close
import platform.posix.closedir
import platform.posix.dirent
import platform.posix.errno
import platform.posix.fsync
import platform.posix.lstat
import platform.posix.mkdir
import platform.posix.open
import platform.posix.opendir
import platform.posix.readdir
import platform.posix.rename
import platform.posix.stat
import platform.posix.unlink
import platform.posix.write

/**
 * `:core:index`'s [DirectoryLister] over `platform.posix` (`opendir`/`readdir`/`lstat`). `lstat`,
 * not `stat`: a symbolic link is reported as a link and never followed, which is what lets
 * `LocalDirSource` skip links and so never loop or escape the chosen root. An entry whose `lstat`
 * fails because it raced away (ENOENT) is left out; any other `lstat` failure (e.g. a directory
 * readable but not searchable) makes the whole directory `null` (unreadable), so the pass is
 * never reported as a full enumeration over a partial listing.
 */
internal object PosixDirectoryLister : DirectoryLister {
    override fun list(path: String): List<DirEntry>? {
        val dir = opendir(path) ?: return null
        val out = ArrayList<DirEntry>()
        var incomplete = false
        try {
            while (true) {
                val ent = readdir(dir) ?: break
                val name = ent.pointed_name()
                if (name == "." || name == "..") continue
                val child = if (path == "/") "/$name" else "$path/$name"
                memScoped {
                    val st = alloc<stat>()
                    if (lstat(child, st.ptr) != 0) {
                        // Raced away (ENOENT) is fine; anything else (EACCES on a dir with r but no x, ...) means the
                        // listing is partial and must not be mistaken for a complete one: a sweep would hide real files.
                        if (errno != ENOENT) incomplete = true
                        return@memScoped
                    }
                    out += st.entry(name)
                }
            }
        } finally {
            closedir(dir)
        }
        return if (incomplete) null else out
    }

    private fun CPointer<dirent>.pointed_name(): String = pointed.d_name.toKString()
}

private fun stat.entry(name: String): DirEntry {
    val fmt = st_mode.toInt() and S_IFMT
    return DirEntry(
        name = name,
        isDirectory = fmt == S_IFDIR,
        isSymlink = fmt == S_IFLNK,
        sizeBytes = st_size,
        mtimeMs = st_mtim.tv_sec * 1000L + st_mtim.tv_nsec / 1_000_000L,
    )
}

/** [LocalFiles] over `platform.posix`; `JvmLocalFiles` (`:core:index`) is its twin on Windows and Mac. */
internal object PosixLocalFiles : LocalFiles, DirectoryLister by PosixDirectoryLister {
    override fun stat(path: String): DirEntry? = memScoped {
        val st = alloc<stat>()
        if (lstat(path, st.ptr) == 0) st.entry(path.substringAfterLast('/')) else null
    }

    override fun makeDirectory(path: String): Boolean = mkdir(path, 493u /* 0755 */) == 0 || stat(path)?.isDirectory == true

    override fun readSmall(path: String, limit: Int): ByteArray? {
        val size = stat(path)?.sizeBytes ?: return null
        return if (size > limit) null else readWholeFile(path)
    }

    override fun createNew(path: String, bytes: ByteArray): CreateResult {
        val fd = open(path, O_CREAT or O_EXCL or O_WRONLY or O_CLOEXEC, 420 /* 0644 */)
        if (fd < 0) return if (errno == EEXIST) CreateResult.NAME_TAKEN else CreateResult.FAILED
        var ok = true
        if (bytes.isNotEmpty()) {
            bytes.usePinned { pinned ->
                var at = 0
                while (at < bytes.size) {
                    val n = write(fd, pinned.addressOf(at), (bytes.size - at).convert()).toInt()
                    if (n > 0) at += n else if (errno != EINTR) break
                }
                ok = at == bytes.size
            }
            if (fsync(fd) != 0) ok = false
        }
        if (close(fd) != 0) ok = false
        if (ok) return CreateResult.CREATED
        unlink(path)   // ours: O_EXCL says nothing was there before
        return CreateResult.FAILED
    }

    override fun renameOver(from: String, to: String): RenameResult = when {
        rename(from, to) == 0 -> RenameResult.DONE
        errno == EXDEV -> RenameResult.OTHER_VOLUME
        else -> RenameResult.FAILED
    }

    override fun deleteFile(path: String): Boolean = unlink(path) == 0
}
