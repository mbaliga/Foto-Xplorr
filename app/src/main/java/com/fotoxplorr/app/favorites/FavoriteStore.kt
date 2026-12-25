package com.fotoxplorr.app.favorites

import android.content.Context
import com.fotoxplorr.app.widget.FotozWidgets
import com.fotoxplorr.core.model.MediaId
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.Collections
import java.util.WeakHashMap

/**
 * The favourite photos. The activity and a restore each build their own instance over the same
 * preferences file and keep the set in memory; every write tells the other live instances to read
 * the file again ([persist]), so what one writes is not lost when another next toggles a heart.
 */
class FavoriteStore(context: Context) {
    private val appContext = context.applicationContext
    private val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
    private val state = MutableStateFlow(load())

    init {
        peers.add(this)
    }

    fun observe(): Flow<Set<MediaId>> = state.asStateFlow()

    fun toggle(id: MediaId) {
        val updated = state.value.toMutableSet().apply {
            if (!add(id)) remove(id)
        }
        persist(updated)
    }

    fun setFavorite(ids: Set<MediaId>, favorite: Boolean) {
        if (ids.isEmpty()) return
        val updated = state.value.toMutableSet().apply {
            if (favorite) addAll(ids) else removeAll(ids)
        }
        persist(updated)
    }

    /** Makes [ids] exactly the favourites, in one write; a restore that replaces what was here. */
    fun replaceAll(ids: Set<MediaId>) = persist(ids)

    private fun persist(ids: Set<MediaId>) {
        val immutable = ids.toSet()
        state.value = immutable
        preferences.edit()
            .putStringSet(KEY_FAVORITES, FavoriteIdCodec.encode(immutable))
            .apply()
        synchronized(peers) { peers.toList() }.forEach { if (it !== this) it.state.value = it.load() }
        // "A favourite", "Library at a glance": the home-screen widgets redraw from the new set.
        FotozWidgets.requestRefresh(appContext)
    }

    private fun load(): Set<MediaId> = FavoriteIdCodec.decode(
        preferences.getStringSet(KEY_FAVORITES, emptySet()),
    )

    private companion object {
        /** Live instances, weakly held, so one that is garbage collected is simply gone. */
        val peers: MutableSet<FavoriteStore> = Collections.synchronizedSet(Collections.newSetFromMap(WeakHashMap()))

        const val PREFERENCES_NAME = "foto_xplorr_favorites"
        const val KEY_FAVORITES = "favorite_media_ids"
    }
}
