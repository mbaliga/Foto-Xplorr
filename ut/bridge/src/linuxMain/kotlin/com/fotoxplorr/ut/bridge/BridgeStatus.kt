@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class, kotlin.experimental.ExperimentalNativeApi::class)

package com.fotoxplorr.ut.bridge

import kotlinx.cinterop.ByteVar
import kotlinx.cinterop.CPointer
import kotlinx.cinterop.nativeHeap
import kotlin.native.CName

/**
 * [BridgeStatus]'s values for C. Exported as accessor functions, not raw `const val`s, because Kotlin/Native's C
 * header generator does not emit a stable C symbol for a top-level Kotlin constant the way it does for a function.
 */
@CName("fotoz_status_ok")
fun fotoz_status_ok(): Int = BridgeStatus.OK

@CName("fotoz_status_invalid_handle")
fun fotoz_status_invalid_handle(): Int = BridgeStatus.INVALID_HANDLE

@CName("fotoz_status_bad_request")
fun fotoz_status_bad_request(): Int = BridgeStatus.BAD_REQUEST

@CName("fotoz_status_not_found")
fun fotoz_status_not_found(): Int = BridgeStatus.NOT_FOUND

@CName("fotoz_status_not_implemented")
fun fotoz_status_not_implemented(): Int = BridgeStatus.NOT_IMPLEMENTED

@CName("fotoz_status_io_error")
fun fotoz_status_io_error(): Int = BridgeStatus.IO_ERROR

@CName("fotoz_status_internal_error")
fun fotoz_status_internal_error(): Int = BridgeStatus.INTERNAL_ERROR

/**
 * Frees a C string this library returned from any `@CName` function that returns text, or the sync callback's
 * message argument. Every such string is heap-
 * allocated by [toHeapCString] (never Kotlin/Native's own stack-scoped `.cstr`, which would be
 * invalid the instant the returning function's `memScoped` block ended) -- this is its one
 * matching free function. Safe to call with `null`.
 */
@CName("fotoz_free_string")
fun fotoz_free_string(pointer: CPointer<ByteVar>?) {
    if (pointer != null) nativeHeap.free(pointer.rawValue)
}
