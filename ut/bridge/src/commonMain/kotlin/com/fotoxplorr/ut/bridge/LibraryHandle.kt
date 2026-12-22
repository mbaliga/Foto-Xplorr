package com.fotoxplorr.ut.bridge

import com.fotoxplorr.core.db.FotozDatabase
import com.fotoxplorr.core.index.LocalFiles
import com.fotoxplorr.core.index.PhotoTrash

/**
 * What opening a library hands back to C, behind an opaque pointer (Kotlin/Native) or an id (the JVM build): the
 * open [FotozDatabase] and the files it describes. Never a Kotlin object graph crossing the boundary (ADR-013).
 */
internal class LibraryHandle(val db: FotozDatabase, val files: LocalFiles = platformFiles) {
    val trash = PhotoTrash(files)

    fun close() = db.close()
}

/**
 * Opens (or creates) `fotoz.db` at [path], the full path of the database FILE. Its folder must exist: finding and
 * making the right data folder is the shell's job. `null` when Room or SQLite can't open it.
 *
 * Room opens the connection lazily, on first real access, so a cheap real query forces it here: a bad path is
 * reported when the library is opened, not on some arbitrary later call.
 */
internal fun openLibrary(path: String): LibraryHandle? {
    val db = try {
        buildDatabase(path)
    } catch (t: Throwable) {
        return null
    }
    return try {
        runBridge { db.assetDao().count() }
        LibraryHandle(db)
    } catch (t: Throwable) {
        try {
            db.close()
        } catch (closeError: Throwable) {
            // Already failing to open; a failure to close too is not a new condition.
        }
        null
    }
}
