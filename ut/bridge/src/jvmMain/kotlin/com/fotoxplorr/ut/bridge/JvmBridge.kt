package com.fotoxplorr.ut.bridge

import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

/**
 * What `ut/jvmcore/shim.cpp` calls through JNI, so that the Windows and Mac builds offer the C API `libfotozcore.so`
 * offers on Linux: androidx publishes no Room or bundled SQLite for Kotlin/Native on Windows, but does for the JVM on
 * all three.
 *
 * Text crosses as UTF-8 `ByteArray`s, not `String`s: JNI's own string functions use a modified UTF-8 that breaks any
 * file name with an emoji in it. A library is an id, never a pointer. Nothing here throws.
 */
object JvmBridge {
    private val open = ConcurrentHashMap<Long, LibraryHandle>()
    private val nextId = AtomicLong(1)

    /** 0 when the library can't be opened. */
    @JvmStatic
    fun open(path: ByteArray): Long = try {
        openLibrary(path.decodeToString())?.let { library -> nextId.getAndIncrement().also { open[it] = library } } ?: 0L
    } catch (_: Throwable) {
        0L
    }

    @JvmStatic
    fun close(id: Long) {
        try {
            open.remove(id)?.close()
        } catch (_: Throwable) {
            // Nothing a host on its way out could do about it.
        }
    }

    @JvmStatic
    fun capabilitiesJson(): ByteArray = json { capabilities() }

    @JvmStatic
    fun queryPageJson(id: Long, request: ByteArray?, cursor: ByteArray?): ByteArray? =
        call(id) { queryPage(it, request?.decodeToString(), cursor?.decodeToString()) }

    @JvmStatic
    fun foldersJson(id: Long, request: ByteArray?): ByteArray? = call(id) { folders(it, request?.decodeToString()) }

    @JvmStatic
    fun assetDetailJson(id: Long, assetId: Long): ByteArray? = call(id) { assetDetail(it, assetId) }

    @JvmStatic
    fun opsJson(id: Long, request: ByteArray?): ByteArray? = call(id) { runOps(it, request?.decodeToString()).second }

    /** The status; `message[0]` holds what the C callback is to be given, and stays null when it is not to be called. */
    @JvmStatic
    fun sync(id: Long, request: ByteArray?, message: Array<ByteArray?>): Int {
        val library = open[id] ?: return BridgeStatus.INVALID_HANDLE
        return try {
            runBridge { sync(library, request?.decodeToString()) { _, json -> message[0] = json.encodeToByteArray() } }
        } catch (_: Throwable) {
            BridgeStatus.INTERNAL_ERROR
        }
    }

    @JvmStatic
    fun rawPreviewJson(path: ByteArray?): ByteArray = json { rawPreview(path?.decodeToString()) }

    private fun call(id: Long, block: suspend (LibraryHandle) -> String): ByteArray? {
        val library = open[id] ?: return null
        return json { runBridge { block(library) } }
    }

    private inline fun json(block: () -> String): ByteArray = try {
        block()
    } catch (t: Throwable) {
        BridgeJson.encodeError(t.message ?: "internal error")
    }.encodeToByteArray()
}
