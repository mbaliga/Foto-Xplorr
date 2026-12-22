package com.fotoxplorr.ut.bridge

import androidx.room.Room
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import com.fotoxplorr.core.db.FotozDatabase
import com.fotoxplorr.core.index.JvmLocalFiles
import com.fotoxplorr.core.index.LocalFiles
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.InvalidPathException
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Paths
import java.nio.file.StandardOpenOption.READ

internal actual val platformFiles: LocalFiles get() = JvmLocalFiles

internal actual fun buildDatabase(path: String): FotozDatabase =
    Room.databaseBuilder<FotozDatabase>(name = path)
        .setDriver(BundledSQLiteDriver())
        .setQueryCoroutineContext(Dispatchers.IO)
        .build()

internal actual fun nowMillis(): Long = System.currentTimeMillis()

internal actual fun <T> runBridge(block: suspend () -> T): T = runBlocking { block() }

internal actual fun openForReading(path: String): OpenFile? = try {
    val file = Paths.get(path)
    if (Files.isRegularFile(file, NOFOLLOW_LINKS)) ChannelFile(FileChannel.open(file, READ)) else null
} catch (_: IOException) {
    null
} catch (_: InvalidPathException) {
    null
}

private class ChannelFile(private val channel: FileChannel) : OpenFile {
    override val length: Long = channel.size()

    override fun read(position: Long, buffer: ByteArray, offset: Int, count: Int): Int = try {
        channel.read(ByteBuffer.wrap(buffer, offset, count), position).takeIf { it > 0 } ?: -1
    } catch (_: IOException) {
        -1
    }

    override fun close() = channel.close()
}
