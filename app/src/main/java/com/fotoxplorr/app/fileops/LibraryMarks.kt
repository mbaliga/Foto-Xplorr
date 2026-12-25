package com.fotoxplorr.app.fileops

import android.content.Context
import com.fotoxplorr.app.favorites.FavoriteStore
import com.fotoxplorr.app.organize.LibraryStore
import com.fotoxplorr.app.privacy.SensitiveStore
import com.fotoxplorr.app.spatial.GeoMetadataRepository
import com.fotoxplorr.core.model.MediaId
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext

/** [MoveMarks] over the app's own stores: sensitive, favourite, collections, tags, captions, archive and hand-placed pins. */
internal class LibraryMarks(
    context: Context,
    private val library: LibraryStore,
    private val favorites: FavoriteStore,
    private val sensitive: SensitiveStore,
) : MoveMarks {
    private val geo by lazy { GeoMetadataRepository(context.applicationContext) }

    override suspend fun has(id: MediaId): Boolean =
        id in sensitive.observe().value || id in favorites.observe().first() ||
            library.observe().value.hasOwnMarks(id) || geo.manualPins().any { it.mediaId == id }

    override suspend fun carry(from: MediaId, to: MediaId) {
        // On the main thread, where every other change to these stores is made. Sensitive first:
        // the new item is already in the library, and it must be hidden before anything else.
        withContext(Dispatchers.Main) {
            if (from in sensitive.observe().value) sensitive.setSensitive(to, true)
            library.copyMarks(from, to)
            if (from in favorites.observe().first()) favorites.setFavorite(setOf(to), true)
        }
        geo.manualPins().firstOrNull { it.mediaId == from }?.let { geo.importManualPins(listOf(it.copy(mediaId = to))) }
    }
}
