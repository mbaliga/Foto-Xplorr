package com.fotoxplorr.ut.bridge

/**
 * The C API's one shared status vocabulary: every status-returning entry point, real or not yet built, returns
 * one of these, so a caller never has to guess a magic number. `BridgeStatus.kt` (linuxMain) and the Windows and
 * Mac shim (`ut/jvmcore/shim.cpp`) export them to C as accessor functions.
 */
object BridgeStatus {
    const val OK = 0
    /** A null/invalid handle was passed where an open library was required. */
    const val INVALID_HANDLE = -1
    /** The request JSON was missing, malformed, or missing a required field. */
    const val BAD_REQUEST = -2
    /** A well-formed request referred to something that does not exist (e.g. an unknown asset id). */
    const val NOT_FOUND = -3
    /** The operation is a named part of this API, but nothing behind it exists yet on this platform. Never returned
     *  for "this isn't a real operation at all" (that is [BAD_REQUEST]). */
    const val NOT_IMPLEMENTED = -4
    /** A real operation was attempted and failed for an environmental reason (a file could not be
     *  read/written, a path did not exist) -- not a bug in the request itself. */
    const val IO_ERROR = -5
    /** Anything else: an unexpected exception was caught at the boundary rather than left to cross it. */
    const val INTERNAL_ERROR = -6
}
