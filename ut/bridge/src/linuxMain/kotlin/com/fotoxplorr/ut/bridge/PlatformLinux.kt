@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package com.fotoxplorr.ut.bridge

import androidx.room.Room
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import com.fotoxplorr.core.db.FotozDatabase
import com.fotoxplorr.core.db.FotozDatabaseConstructor
import com.fotoxplorr.core.index.LocalFiles
import kotlinx.cinterop.addressOf
import kotlinx.cinterop.convert
import kotlinx.cinterop.usePinned
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import platform.posix.O_CLOEXEC
import platform.posix.O_RDONLY
import platform.posix.close
import platform.posix.open
import platform.posix.pread
import platform.posix.time

internal actual val platformFiles: LocalFiles get() = PosixLocalFiles

/** ADR-013 point 2: Room KMP with the bundled SQLite driver gives the same `fotoz.db` on every platform. */
internal actual fun buildDatabase(path: String): FotozDatabase =
    Room.databaseBuilder<FotozDatabase>(name = path, factory = { FotozDatabaseConstructor.initialize() })
        .setDriver(BundledSQLiteDriver())
        // Dispatchers.IO is `internal` on Kotlin/Native's own actual; Default is the public equivalent here.
        .setQueryCoroutineContext(Dispatchers.Default)
        .build()

internal actual fun nowMillis(): Long = time(null).toLong() * 1000L

internal actual fun <T> runBridge(block: suspend () -> T): T = runBlocking { block() }

internal actual fun openForReading(path: String): OpenFile? {
    val size = PosixLocalFiles.stat(path)?.takeIf { !it.isDirectory && !it.isSymlink }?.sizeBytes ?: return null
    val fd = open(path, O_RDONLY or O_CLOEXEC)
    return if (fd < 0) null else PosixFile(fd, size)
}

private class PosixFile(private val fd: Int, override val length: Long) : OpenFile {
    override fun read(position: Long, buffer: ByteArray, offset: Int, count: Int): Int {
        if (position < 0 || count <= 0 || offset < 0 || count > buffer.size - offset) return -1
        val n = buffer.usePinned { pread(fd, it.addressOf(offset), count.convert(), position.convert()) }.toInt()
        return if (n > 0) n else -1
    }

    override fun close() {
        close(fd)
    }
}
