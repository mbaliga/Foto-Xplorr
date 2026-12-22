package com.fotoxplorr.ut.bridge

import com.fotoxplorr.core.db.entity.AssetUserEntity
import com.fotoxplorr.core.model.AssetId
import kotlinx.serialization.encodeToString

/**
 * One asset with what the person has said about it. `user` is `null` when the asset has no `asset_user` row at all.
 * An [assetId] that does not exist is a real `{"error": "not_found"}`.
 */
internal suspend fun assetDetail(library: LibraryHandle, assetId: Long): String {
    val id = AssetId(assetId)
    val asset = library.db.assetDao().get(id) ?: return BridgeJson.encodeError("not_found")
    val user = library.db.assetUserDao().get(id)
    return BridgeJson.json.encodeToString(AssetDetailResponseDto(asset = asset.toDto(user), user = user?.toDto()))
}

private fun AssetUserEntity.toDto() = AssetUserDto(
    favorite = favorite,
    rating = rating,
    flag = flag,
    colorLabel = colorLabel,
    archived = archived,
    sensitive = sensitive,
    caption = caption,
    captionIsMachine = captionIsMachine,
)
