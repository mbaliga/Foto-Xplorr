package com.fotoxplorr.ut.bridge

import kotlinx.serialization.encodeToString

/**
 * A plain report of which calls are real on this build and which are not, and why. ADR-013 point 3 asks for the
 * shared `Capability` model here; none exists for whole features yet, so [CapabilitiesDto] is bridge-local.
 */
internal fun capabilities(): String {
    val dto = CapabilitiesDto(
        schemaVersion = 1,
        database = DatabaseCapabilityDto(
            engine = "room-kmp-bundled-sqlite",
            schema = "fotoz.db v1 (ADR-011 section 2)",
        ),
        queryPage = QueryPageCapabilityDto(
            available = true,
            albums = SmartAlbum.entries.map { it.wireName },
            freeTextSearch = "the app's own search language: words, dates, folder:, type:, name:, size:, " +
                "width:, height: and category:. Nothing on this platform reads tags, labels, text or colours " +
                "yet, so those match nothing",
        ),
        assetDetail = FeatureCapabilityDto(available = true),
        setMetadata = SetMetadataCapabilityDto(
            sidecarName = true,
            strip = true,
            xmp = false,
            reason = "XmpPacket/XmpSidecarStore are jvmMain-only per ADR-010 -- not achievable on " +
                "Kotlin/Native yet. sidecarName (SidecarNaming) and strip (MetadataStripper) are " +
                "both real, native-ready :core:metadata pieces.",
        ),
        sync = FeatureCapabilityDto(
            available = true,
            reason = "LINUX_DIR only (LocalDirSource over a directory walk): a blocking, full " +
                "enumerate-and-sweep pass with a single completion callback. Date taken, size and video length " +
                "come from the file's own headers, read once per changed file.",
        ),
        ops = FeatureCapabilityDto(
            available = true,
            reason = "trash, restore, delete (from the trash only), empty_trash, favorite, archive and " +
                "forget_folder. No move, rename or copy.",
        ),
    )
    return BridgeJson.json.encodeToString(dto)
}
