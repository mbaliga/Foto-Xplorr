package com.fotoxplorr.ut.bridge

import com.fotoxplorr.core.db.FotozDatabase
import com.fotoxplorr.core.formats.raw.ByteSource
import com.fotoxplorr.core.index.LocalFiles

/** The few things that differ between the Kotlin/Native build (Linux, Ubuntu Touch) and the JVM one (Windows, Mac). */
internal expect val platformFiles: LocalFiles

internal expect fun buildDatabase(path: String): FotozDatabase

internal expect fun nowMillis(): Long

/** Runs a `suspend` DAO call from the plain synchronous functions the C ABI needs. */
internal expect fun <T> runBridge(block: suspend () -> T): T

/** An open file, read a range at a time. The caller closes it. */
internal interface OpenFile : ByteSource {
    fun close()
}

/** `null` when the file can't be opened. */
internal expect fun openForReading(path: String): OpenFile?

internal inline fun <T> OpenFile.use(block: (OpenFile) -> T): T = try {
    block(this)
} finally {
    close()
}
