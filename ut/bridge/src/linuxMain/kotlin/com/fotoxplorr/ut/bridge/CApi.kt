@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class, kotlin.experimental.ExperimentalNativeApi::class)

package com.fotoxplorr.ut.bridge

import kotlinx.cinterop.ByteVar
import kotlinx.cinterop.CFunction
import kotlinx.cinterop.COpaquePointer
import kotlinx.cinterop.CPointer
import kotlinx.cinterop.StableRef
import kotlinx.cinterop.asStableRef
import kotlinx.cinterop.invoke
import kotlin.native.CName

/*
 * The C API of libfotozcore.so: thin wrappers that turn C strings and pointers into the shared calls in commonMain.
 * `ut/jvmcore/shim.cpp` exports the same names for Windows and Mac, over the same calls on a JVM.
 *
 * Text in and out is UTF-8 JSON. A returned string is the caller's to release with fotoz_free_string, and is null only
 * for an invalid handle; every other failure is a JSON `error`. See each shared function for what it does.
 */

/** Recovers the [LibraryHandle] a pointer from [fotoz_library_open] wraps, or `null` for a null/foreign pointer. */
internal fun COpaquePointer?.asLibraryHandleOrNull(): LibraryHandle? {
    if (this == null) return null
    return try {
        asStableRef<LibraryHandle>().get()
    } catch (t: Throwable) {
        null
    }
}

/** See [openLibrary]. `null` is the only failure signal: there is no open library yet to report an error through. */
@CName("fotoz_library_open")
fun fotoz_library_open(path: CPointer<ByteVar>?): COpaquePointer? =
    path.readUtf8OrNull()?.let(::openLibrary)?.let { StableRef.create(it).asCPointer() }

/** Closes the library and releases the reference. Safe with `null`; at most once per handle. */
@CName("fotoz_library_close")
fun fotoz_library_close(handle: COpaquePointer?) {
    if (handle == null) return
    try {
        val ref = handle.asStableRef<LibraryHandle>()
        ref.get().close()
        ref.dispose()
    } catch (t: Throwable) {
        // Closing must never throw across the C boundary: a double close is a caller bug, not a reason to crash the host.
    }
}

@CName("fotoz_capabilities")
fun fotoz_capabilities(): CPointer<ByteVar> = runCatchingJson { capabilities() }

@CName("fotoz_query_page")
fun fotoz_query_page(handle: COpaquePointer?, astJson: CPointer<ByteVar>?, cursor: CPointer<ByteVar>?): CPointer<ByteVar>? {
    val library = handle.asLibraryHandleOrNull() ?: return null
    return runCatchingJson { runBridge { queryPage(library, astJson.readUtf8OrNull(), cursor.readUtf8OrNull()) } }
}

@CName("fotoz_folders")
fun fotoz_folders(handle: COpaquePointer?, requestJson: CPointer<ByteVar>?): CPointer<ByteVar>? {
    val library = handle.asLibraryHandleOrNull() ?: return null
    return runCatchingJson { runBridge { folders(library, requestJson.readUtf8OrNull()) } }
}

@CName("fotoz_asset_detail")
fun fotoz_asset_detail(handle: COpaquePointer?, assetId: Long): CPointer<ByteVar>? {
    val library = handle.asLibraryHandleOrNull() ?: return null
    return runCatchingJson { runBridge { assetDetail(library, assetId) } }
}

/** See [sync]. Blocking, so call it from a worker thread. [callback]'s message is valid only during the call. */
@CName("fotoz_sync_start")
fun fotoz_sync_start(
    handle: COpaquePointer?,
    sourceJson: CPointer<ByteVar>?,
    callback: CPointer<CFunction<(Int, CPointer<ByteVar>?, COpaquePointer?) -> Unit>>?,
    userData: COpaquePointer?,
): Int = runCatchingStatus {
    val library = handle.asLibraryHandleOrNull() ?: return@runCatchingStatus BridgeStatus.INVALID_HANDLE
    runBridge {
        sync(library, sourceJson.readUtf8OrNull()) { status, json ->
            val message = json.toHeapCString()
            try {
                callback?.invoke(status, message, userData)
            } finally {
                fotoz_free_string(message)
            }
        }
    }
}

/** See [runOps]. The full answer: which photos were done, and why any were not. */
@CName("fotoz_ops_run")
fun fotoz_ops_run(handle: COpaquePointer?, opJson: CPointer<ByteVar>?): CPointer<ByteVar>? {
    val library = handle.asLibraryHandleOrNull() ?: return null
    return runCatchingJson { runBridge { runOps(library, opJson.readUtf8OrNull()) }.second }
}

/** The same as [fotoz_ops_run] for a caller that only wants to know whether the request made sense. */
@CName("fotoz_ops_execute")
fun fotoz_ops_execute(handle: COpaquePointer?, opJson: CPointer<ByteVar>?): Int = runCatchingStatus {
    val library = handle.asLibraryHandleOrNull() ?: return@runCatchingStatus BridgeStatus.INVALID_HANDLE
    runBridge { runOps(library, opJson.readUtf8OrNull()) }.first
}

/** See [rawPreview]. Needs no library: it only reads the one file. */
@CName("fotoz_raw_preview")
fun fotoz_raw_preview(path: CPointer<ByteVar>?): CPointer<ByteVar> = runCatchingJson { rawPreview(path.readUtf8OrNull()) }
