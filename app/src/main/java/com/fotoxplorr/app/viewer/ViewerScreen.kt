@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.fotoxplorr.app.viewer

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.LinearEasing
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.withFrameMillis
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.key
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.util.lerp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroidSize
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateRotation
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Favorite
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.TextFields
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.foundation.focusable
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.isCtrlPressed
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.fotoxplorr.app.adaptive.ViewerShortcut
import com.fotoxplorr.app.adaptive.ViewerShortcutKey
import com.fotoxplorr.app.adaptive.viewerShortcutFor
import com.fotoxplorr.app.adaptive.viewerWheelZoomFactor
import com.fotoxplorr.app.adaptive.viewerZoomFactorFor
import com.fotoxplorr.app.adaptive.PINCH_STEP_THRESHOLD
import com.fotoxplorr.app.composite.CompositeViewerLayer
import com.fotoxplorr.app.composite.MotionClipCache
import com.fotoxplorr.app.composite.StereoScreen
import com.fotoxplorr.app.gallery.TransparencyBackground
import com.fotoxplorr.app.gallery.ViewerPinchMode
import com.fotoxplorr.app.lift.LiftOverlay
import com.fotoxplorr.app.lift.canLiftSubject
import com.fotoxplorr.app.media.MediaAsset
import com.fotoxplorr.app.media.MediaImage
import com.fotoxplorr.app.viewer.colour.ApplyWindowColourMode
import com.fotoxplorr.app.viewer.colour.ColourDecision
import com.fotoxplorr.app.viewer.colour.ColourModePolicy
import com.fotoxplorr.app.viewer.colour.PhotoColourFacts
import com.fotoxplorr.app.viewer.colour.ProInfoLines
import com.fotoxplorr.app.viewer.colour.ProOverlayCard
import com.fotoxplorr.app.viewer.colour.ProOverlayRoomSection
import com.fotoxplorr.app.viewer.colour.ProOverlayStore
import com.fotoxplorr.app.viewer.colour.ProMaskLayer
import com.fotoxplorr.app.viewer.colour.WindowColourMode
import com.fotoxplorr.app.viewer.colour.rememberProAnalysis
import com.fotoxplorr.app.viewer.colour.screenColourFacts
import com.fotoxplorr.app.viewer.deepzoom.DeepZoomLayer
import com.fotoxplorr.app.viewer.sphere.SphereCopy
import com.fotoxplorr.app.viewer.sphere.SphereScreen
import com.fotoxplorr.app.viewer.slideshow.KenBurns
import com.fotoxplorr.app.viewer.slideshow.KenBurnsPath
import com.fotoxplorr.app.viewer.slideshow.SlideshowStyleRoomSection
import com.fotoxplorr.app.viewer.slideshow.SlideshowStyleStore
import com.fotoxplorr.app.viewer.slideshow.SlideshowTransition
import com.fotoxplorr.app.viewer.slideshow.SlideshowTransitions
import com.fotoxplorr.app.viewer.slideshow.TransitionFrame
import com.fotoxplorr.app.viewer.slideshow.systemAnimationsEnabled
import com.fotoxplorr.app.viewer.deepzoom.DeepZoomPolicy
import com.fotoxplorr.app.palette.PaletteMemo
import com.fotoxplorr.app.palette.PaletteSwatch
import com.fotoxplorr.app.spatial.ExpandedPhotoMap
import com.fotoxplorr.app.spatial.GeoIndexState
import com.fotoxplorr.app.spatial.MapFocus
import com.fotoxplorr.app.ui.RoomGeography
import com.fotoxplorr.app.ui.RoomKind
import com.fotoxplorr.app.ui.roomSlots
import com.fotoxplorr.app.vision.ColourVisionOverlay
import com.fotoxplorr.app.vision.ColourVisionPhoto
import com.fotoxplorr.app.vision.ColourVisionRoomSection
import com.fotoxplorr.app.vision.PhotoKey
import com.fotoxplorr.app.vision.VisionSupport
import com.fotoxplorr.app.vision.rememberColourVisionViewer
import com.fotoxplorr.app.vision.visionSupport
import com.fotoxplorr.core.formats.composite.StereoPair
import com.fotoxplorr.core.model.MediaId
import com.asystemofcells.cellshell.ParkStyle
import com.asystemofcells.cellshell.SpatialShell
import com.asystemofcells.cellshell.rememberSpatialController
import kotlin.math.ln
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The full-screen viewer, as a spatial shell with three rooms around it: what this photo is (and
 * where it was taken) at the TOP, in [PhotoDetailRoom], pulled DOWN over the photo; what you can
 * do with it at the BOTTOM, in [ViewerActionsRoom], tilted UP from under it; and how it is shown
 * at the RIGHT, in [ViewerSettingsRoom] -- with the photo itself still alive on the parked card
 * behind whichever one is open. The details room replaces two separate surfaces that
 * used to say overlapping things about the same file: a bottom `MetadataPanel` behind an "Info"
 * button, and a full-screen Material details screen behind a "Details" button. Two buttons, two
 * layouts and two half-answers about one photo is exactly the drift `docs/fonebrew-navigation.md`
 * describes; the room is the single answer.
 *
 * **This is the app's one geography, not a variation on it.** [RoomGeography] holds the table and
 * the gallery reads the same one: TOP = details, BOTTOM = actions, RIGHT = view options (owner,
 * batch 2: the rooms were not consistent between the gallery and the open photo). Details are the
 * photo's facts here and the grid's counts there; view options are the filmstrip and slideshow
 * here and columns and sort there. The edge is the part a user memorises. The viewer used to hold
 * actions at the right and settings at the bottom, the reverse of this.
 *
 * The bottom edge is shared with the filmstrip and the video transport, which scrub HORIZONTALLY.
 * That works because the shell claims a gesture by whichever axis crosses touch slop first and
 * lets a horizontal one through untouched, so a pull UP from the bottom opens the actions and a
 * sideways drag on the strip still scrubs. A diagonal that starts mostly upward is the shell's, so
 * the pull zone is lifted above the strip and the transport ([ViewerBottomReserve]): a vertical-first
 * start on either is not the actions room's.
 * The pull is two-stage: let go early and the actions room stops on its quick-action strip
 * (Favourite, Share, Edit, Move to trash); carry on and every action opens.
 *
 * The left edge has no room, so the shell refuses drags from it and draws no peek there.
 */
@Composable
fun ViewerScreen(
    asset: MediaAsset,
    position: Int,
    total: Int,
    isFavorite: Boolean,
    isSensitive: Boolean,
    hasPrevious: Boolean,
    hasNext: Boolean,
    canMoveToTrash: Boolean,
    slideshowActive: Boolean,
    slideshowIntervalSeconds: Int,
    onToggleSlideshow: () -> Unit,
    onToggleFavorite: () -> Unit,
    onToggleSensitive: () -> Unit,
    onShare: () -> Unit,
    onEdit: () -> Unit,
    onOpenWith: () -> Unit,
    onMoveToTrash: () -> Unit,
    /** "Share with options…" -- see [ViewerActionsRoom]'s own doc. Null hides the row. */
    onShareClean: (() -> Unit)? = null,
    /** Renames this photo/video, previously reachable only from the gallery's own selection. */
    onRename: (() -> Unit)? = null,
    /** See [com.fotoxplorr.app.media.MediaAsset.isExternal]. */
    isExternal: Boolean = false,
    /** Video's own Save As — re-encodes [asset] to H.264/AAC/MP4. Null (the default) leaves the
     *  action hidden; see [ViewerActionsRoom]'s own doc. Meaningless for a still photo, so a
     *  caller need not check [MediaAsset.isVideo] itself before wiring this in. */
    isConvertingToMp4: Boolean = false,
    onConvertToMp4: (() -> Unit)? = null,
    onPrevious: () -> Unit,
    onNext: () -> Unit,
    onClose: () -> Unit,
    /** Blur-sensitive preference, surfaced in the view options room so it is adjustable where it bites. */
    blurSensitive: Boolean = true,
    /** Hold the screen awake while this screen is up. */
    keepScreenOn: Boolean = false,
    /** Whether the filmstrip appears along the bottom with the rest of the chrome. */
    showFilmstrip: Boolean = true,
    /**
     * What a pinch means on this screen. [ViewerPinchMode.OPTICAL_ZOOM] (the default, and this
     * screen's original behaviour) zooms the photo, unchanged for anyone who never opens this
     * setting. [ViewerPinchMode.PANEL_SHORTCUTS] repurposes the SAME gesture entirely: pinch-in
     * opens [PhotoDetailRoom] (the TOP room, pulled down), pinch-out opens [ViewerActionsRoom]
     * (the BOTTOM room, tilted up), and neither also zooms -- see [ViewerPinchMode]'s own doc for why the two
     * are mutually exclusive within one gesture.
     */
    pinchMode: ViewerPinchMode = ViewerPinchMode.OPTICAL_ZOOM,
    onSetPinchMode: (ViewerPinchMode) -> Unit = {},
    /**
     * What is drawn behind a photo that has transparency (owner, #17), and the setter the chrome
     * button and the view options' row share. Defaults to the grid so a caller that does not
     * wire it still gets the conventional "see-through" signal.
     */
    transparencyBackground: TransparencyBackground = TransparencyBackground.CHECKERBOARD,
    onSetTransparencyBackground: (TransparencyBackground) -> Unit = {},
    /** A location the user placed by hand, for a photo whose file carries no GPS tag. */
    manualLatitude: Double? = null,
    manualLongitude: Double? = null,
    onSetLocation: ((Double, Double) -> Unit)? = null,
    onClearLocation: (() -> Unit)? = null,
    /** Embeds the hand-placed location into the file's own EXIF -- see
     *  [com.fotoxplorr.app.spatial.LocationPicker]'s own doc. Null hides the action. */
    onWriteLocationIntoFile: (() -> Unit)? = null,
    /** Play a slideshow in a random order rather than the browsing order. */
    slideshowShuffle: Boolean = false,
    /**
     * A slideshow that is up but holding on this photo (the bar's pause, owner #16). The
     * countdown stops while it is true and the chrome does not fold itself away.
     */
    slideshowPaused: Boolean = false,
    onSetSlideshowPaused: (Boolean) -> Unit = {},
    /**
     * What the slideshow's countdown calls to move on. Separate from [onNext] so a host can shuffle
     * for the timer without a swipe or the bar's Next answering with a random photo; defaults to
     * [onNext] for a caller with no such difference.
     */
    onSlideshowAdvance: () -> Unit = onNext,
    /**
     * Text the offline recognition pass read out of THIS photo, positioned.
     *
     * Defaulted to empty so every existing call site keeps working and a photo with no recognised
     * text simply has no text layer, rather than an invisible one intercepting taps.
     */
    liveTextBlocks: List<com.fotoxplorr.app.recognition.TextBlock> = emptyList(),
    /**
     * Word-level text for this photo on demand (see [com.fotoxplorr.app.recognition.TextLayoutProvider]);
     * null where a caller has none, which leaves the block-only layout from the stored index.
     */
    textLayoutProvider: com.fotoxplorr.app.recognition.TextLayoutProvider? = null,
    /**
     * Search the library for text read off this photo, from the details room's Search pill.
     *
     * Leaving the viewer is the caller's job, not this screen's: the pill hands over a string and
     * says nothing about where the results should appear, so a caller that wants search results
     * on some other surface is not fighting a close() this screen decided to do on its behalf.
     * Null leaves the pill visibly disabled -- see [com.fotoxplorr.app.lens.LensCard].
     */
    onSearchLibrary: ((String) -> Unit)? = null,
    /** This photo's stored palette, for the details room's swatches. See [PhotoDetailRoom]. */
    palette: List<PaletteSwatch> = emptyList(),
    /**
     * Every indexed photo's dominant colour, for the expanded map's dots
     * (`RecognitionIndex.dominantColoursByMedia`). Merged with [PaletteMemo] as the map opens.
     */
    dotColors: Map<MediaId, Int> = emptyMap(),
    /** This photo's tags and caption, for the details room. See [PhotoDetailRoom]. */
    tags: Set<String> = emptySet(),
    autoTags: Set<String> = emptySet(),
    onRemoveTag: ((String) -> Unit)? = null,
    caption: String = "",
    captionIsMachineWritten: Boolean = false,
    onSetCaption: ((String) -> Unit)? = null,
    /**
     * Editors for this photo's own FILE-embedded metadata — its current value is read off
     * [PhotoDetailRoom]'s own `exif` parameter, already loaded by this screen just below, not
     * passed in again here. See [PhotoDetailRoom].
     */
    onSetRating: ((Int) -> Unit)? = null,
    onSetCreator: ((String) -> Unit)? = null,
    onSetCopyright: ((String) -> Unit)? = null,
    onEmbedKeywords: (() -> Unit)? = null,
    /**
     * Bumped by the caller every time a metadata write actually lands on this asset's file, so
     * the EXIF/XMP re-read below picks it up. [exif] is otherwise only reloaded when [asset]
     * itself changes — a rating tapped or a creator typed would otherwise sit on screen showing
     * its OLD value until the viewer moved to a different photo and back, since nothing else here
     * observes a write this screen did not itself perform.
     */
    metadataRevision: Int = 0,
    /** Let GIFs and animated images play. */
    loopAnimations: Boolean = false,
    /**
     * Whether [asset] itself actually animates (P0-14's [com.fotoxplorr.app.formats.AnimationIndex],
     * sniffed from real bytes) -- independent of [loopAnimations], which is a grid-density
     * preference about decoding many tiles at once and has no equivalent cost here: the viewer
     * shows exactly one photo at a time, so a genuinely animated photo the user opened full-screen
     * plays regardless of that setting, the same way opening a GIF in most photo viewers does.
     */
    animated: Boolean = false,
    /** Start videos without waiting for a tap on play. On by default (owner, #1): a video that
     *  opens and waits is indistinguishable from one that is broken. */
    autoplayVideos: Boolean = true,
    onSetSlideshowInterval: (Int) -> Unit = {},
    onSetBlurSensitive: (Boolean) -> Unit = {},
    onSetShowFilmstrip: (Boolean) -> Unit = {},
    onSetKeepScreenOn: (Boolean) -> Unit = {},
    onSetSlideshowShuffle: (Boolean) -> Unit = {},
    onSetLoopAnimations: (Boolean) -> Unit = {},
    onSetAutoplayVideos: (Boolean) -> Unit = {},
    /**
     * The assets being paged through, feeding the filmstrip along the bottom of the photo. Empty is a safe
     * fallback -- the strip hides itself below two items.
     */
    relatedAssets: List<MediaAsset> = emptyList(),
    /** Jump straight to an asset in [relatedAssets], from the filmstrip. */
    onSelectAsset: (MediaAsset) -> Unit = {},
    /**
     * False for an ad-hoc asset opened from outside this app's own library (P0-18's
     * `ExternalViewerActivity`, for a file this app never scanned and must never write anything
     * about to any store -- catalogue, geo, recognition or favourites). Hides or disables
     * favourite, sensitive, trash, tags, captions, location set/clear, edit, convert-to-MP4 and
     * moments export; Share (through `SharePreparer`, which works on any readable URI) and "Open
     * with" both stay, since neither depends on the asset being catalogued.
     */
    catalogueActions: Boolean = true,
    /** Adds a tag typed into the details room. Null leaves the "Add Tags…" line inert. */
    onAddTag: ((String) -> Unit)? = null,
    /**
     * The library's geo index and the library itself, for the map the details room's plate grows
     * into: every located photo becomes a dot on it. Empty by default, so a caller with no library
     * (the external viewer) gets a map with only this photo on it.
     */
    geoState: GeoIndexState = GeoIndexState(),
    libraryAssets: List<MediaAsset> = emptyList(),
    /** Test seam for the plate's map backdrop; null is the flavour's own. See [PhotoDetailRoom]. */
    plateMapBackdrop: (@Composable BoxScope.(settled: Boolean) -> Unit)? = null,
    /**
     * Whether the colour-vision "Save a corrected copy" job may still read and copy [MediaAsset]. Asked
     * before it reads and again right before it makes the file, so a host answers from live state:
     * the sensitive marks of EVERY photo (the job can outlive a swipe), a folder locked again and
     * where the copy would land for a photo in a locked folder (`colourVisionCopyAllowed`, TRAPS #33);
     * an archived or trashed photo may be copied. The default says yes, which leaves only the viewer's own check: the
     * copy is refused for the photo on screen while it is marked sensitive.
     */
    colourVisionMayCopy: (MediaAsset) -> Boolean = { true },
) {
    // Chrome starts HIDDEN for a photo and stays hidden across a swipe -- and starts SHOWN the
    // first time a video opens.
    //
    // It used to default to visible AND be keyed on asset.id, so it reset to visible on every
    // photo change -- immersive was unreachable for more than one photo at a time. Not keyed on
    // the asset any more: a preference to see the position counter is a preference about the
    // viewer, not about a file (owner, 2026-08-14: "Immersive! Immersive! Immersive!").
    //
    // The exception is the first video (owner, #1, "Fotoz is not playing videos"): a video that
    // opens into bare black with no visible transport gave no sign that it could be played, so
    // the first one this viewer shows brings the chrome up. After that it is the person's to hide.
    var chromeVisible by remember { mutableStateOf(ViewerChromePolicy.initialChromeVisible(asset.isVideo)) }
    var videoChromeRevealed by remember { mutableStateOf(asset.isVideo) }
    LaunchedEffect(asset.id) {
        if (ViewerChromePolicy.revealChromeForVideo(asset.isVideo, videoChromeRevealed)) {
            chromeVisible = true
            videoChromeRevealed = true
        }
    }
    // True while THIS asset is a video that is playing or about to, as reported by VideoPlayer
    // (which always reports false again when it leaves). Keyed on the asset so a value from the
    // clip just paged away from can never hold the slideshow on a photo.
    var videoPlaying by remember(asset.id) { mutableStateOf(false) }

    var scale by remember(asset.id) { mutableFloatStateOf(1f) }
    var offsetX by remember(asset.id) { mutableFloatStateOf(0f) }
    var offsetY by remember(asset.id) { mutableFloatStateOf(0f) }
    var rotation by remember(asset.id) { mutableFloatStateOf(0f) }
    var containerSize by remember { mutableStateOf(IntSize.Zero) }
    // The full-screen mode that owns the viewer, if any: lifting a subject (long-press the photo,
    // or "Lift subject" in the actions room) or selecting text. ONE value, so the two cannot both
    // be on and every predicate below asks the same question (see ViewerMode). Keyed on asset.id
    // like every other per-photo gesture state here, so paging to the next photo cannot leave a
    // stale "picking a subject" overlay armed over a photo the user never long-pressed.
    var viewerMode by remember(asset.id) { mutableStateOf<ViewerMode>(ViewerMode.Browsing) }
    // 360 view (U14): drawn over everything while open, and counted as owning the screen.
    var sphereOpen by remember(asset.id) { mutableStateOf(false) }
    // The 3D view of a stereo MPO (WP2.8): owns the screen exactly like the 360 view.
    var stereoPair by remember(asset.id) { mutableStateOf<StereoPair?>(null) }
    val modeActive = ViewerChromePolicy.screenOwned(viewerMode, sphereOpen || stereoPair != null)
    // Whether a subject can be lifted from THIS asset at all (not a video, SVG, RAW or an
    // animated image): gates both the long press and the actions-room row, so neither offers an
    // editor that could only report that it cannot open the photo.
    val animatedImage = ViewerChromePolicy.isAnimatedImage(animated, asset.mimeType)
    val canLift = remember(asset, animatedImage) { canLiftSubject(asset, animatedImage) }
    // The tap detector below is keyed on the asset alone and captures what it reads when it
    // starts, so anything that can change under it without the asset changing -- the animated flag
    // once the sniff lands -- is read through this (TRAPS 50).
    val liftable by rememberUpdatedState(canLift)
    // The colour-vision tools: the choice is kept across a swipe (the holder is not keyed on the
    // photo), what was computed from a photo is not. See ColourVisionViewer.
    val colourSupport = visionSupport(asset, animatedImage)
    val colourCanSave = catalogueActions && !asset.isExternal && !asset.isVideo
    val colourVision = rememberColourVisionViewer(asset, colourSupport, colourCanSave)
    val colourPhotoKey by rememberUpdatedState(PhotoKey(asset))
    val liveSensitive by rememberUpdatedState(isSensitive)
    val liveAssetId by rememberUpdatedState(asset.id)
    val liveMayCopy by rememberUpdatedState(colourVisionMayCopy)
    val shell = rememberSpatialController()
    // Entering Select text, from the chip, the actions room's row or the details card's line. Rooms
    // close first (a no-op from the chip, which only shows at home) so the mode starts on a clean
    // screen; opening the mode replaces Lifting, so the two can never both be on. Offered exactly
    // where the word reader can read the photo (the same test as lifting: a still raster image) AND
    // something can supply its words: a host with no reader and no stored text would open the mode
    // on "No selectable text found" for a photo that may be full of it.
    val selectTextEntry: (() -> Unit)? = if (selectTextOffered(canLift, textLayoutProvider != null, liveTextBlocks.size)) {
        { shell.closeAll(); viewerMode = ViewerMode.open(viewerMode, ViewerMode.SelectingText) }
    } else {
        null
    }
    // Picture-in-picture shrinks the whole window to a small video: nothing drawn over the photo
    // (the position chip, the filmstrip) belongs in it. VideoPlayer hides its own transport the
    // same way; the host's chrome has to ask for itself because it is not inside that composition.
    val isInPip by rememberIsInPictureInPicture()
    // While a mode owns the screen the rooms are withdrawn (null slots): the lift editor consumes
    // every touch that lands on it, and a text stroke runs to the edges of the photo, but the shell
    // claims edge drags on an earlier pass than any child sees, so without this an edge pull would
    // open a room under the mode. Held until the shell is home so a room that was just closed to
    // start the mode slides away instead of vanishing.
    val roomsWithdrawn by remember(shell, asset.id) {
        derivedStateOf {
            ViewerChromePolicy.roomsWithdrawn(
                modeActive = ViewerChromePolicy.screenOwned(viewerMode, sphereOpen || stereoPair != null),
                atHome = shell.atHome,
            )
        }
    }
    // True while the user is moving the filmstrip (a finger on it, or its fling). Pauses a playing
    // video and keeps the next one from starting until the strip settles -- see VideoPlayer's
    // scrubSuspended. Reset by the strip itself when it leaves composition mid-gesture.
    var scrubbing by remember { mutableStateOf(false) }
    // The filmstrip's one rule, in one place, and NOT a function of the current asset: see
    // ViewerChromePolicy.filmstripShown for why a strip gated on "is this a video" cancels the
    // drag that scrubbed onto the video. The same flag sizes the video transport's bottom inset
    // below, so the two can never disagree about whether the strip is there.
    val filmstripShown = ViewerChromePolicy.filmstripShown(
        chromeVisible = chromeVisible,
        inPictureInPicture = isInPip,
        showFilmstripPreference = showFilmstrip,
        rollSize = relatedAssets.size,
        modeActive = modeActive,
    )

    // Read here rather than inside the room: the shell only composes a room once it is slightly
    // open, so reading it there would start the EXIF load on the first pixel of the pull and
    // leave the card empty for the rest of the gesture. Starts PENDING, not as an empty read: an
    // empty one says "no GPS" and offers to hand-place a location in the window before the file
    // has been looked at (P0-02 through the loading state). The photo's displayed size comes off
    // the same read, which is why it is above the flight's rectangle.
    val context = LocalContext.current
    // Motion clips copied for playback live only while the viewer is open: closing it deletes
    // them (on Dispatchers.IO, in a scope that outlives this screen), so a photo locked, hidden or
    // trashed afterwards leaves no clip in the cache. The photo on screen being marked sensitive or
    // trashed while the viewer stays open clears them at once too. A folder being locked is not
    // observable here (only the mayCopy predicate is): that case is cleared on close.
    DisposableEffect(Unit) { onDispose { MotionClipCache.clearInBackground(context) } }
    val clipProtected = isSensitive || asset.isTrashed
    val wasClipProtected = remember(asset.id) { booleanArrayOf(clipProtected) }
    LaunchedEffect(asset.id, clipProtected) {
        if (MotionClipCache.becameProtected(wasClipProtected[0], clipProtected)) MotionClipCache.clearInBackground(context)
        wasClipProtected[0] = clipProtected
    }
    var exif by remember(asset.id) { mutableStateOf(ImageExifDetails.PENDING) }
    // HDR / wide colour and the pro overlays (U7). The decision is pure (ColourModePolicy) and the
    // window is only asked for what this screen can show; the overlays are off until chosen in the
    // view-options room and are remembered between photos.
    val proStore = remember { ProOverlayStore(context) }
    var proChoice by remember { mutableStateOf(proStore.load()) }
    val colourDecision = remember(asset.id, asset.isVideo, exif) {
        if (asset.isVideo) {
            ColourDecision(WindowColourMode.DEFAULT, null)
        } else {
            ColourModePolicy.decide(
                PhotoColourFacts(exif.hasHdrGainMap, exif.colorProfile, exif.colorSpace),
                context.screenColourFacts(),
            )
        }
    }
    ApplyWindowColourMode(colourDecision.mode)
    val proAnalysis = rememberProAnalysis(asset, proChoice.needsPixels && !asset.isVideo)

    // Slideshow v2 (no music): a transition between photos and an optional slow drift on each one.
    // The look is remembered; the decisions are pure (slideshow/). With the system's animations off
    // the slideshow cuts and stays still. The outgoing photo is held for the transition's length
    // and drawn over the incoming one, which is already in place underneath.
    val slideStore = remember { SlideshowStyleStore(context) }
    var slideStyle by remember { mutableStateOf(slideStore.load()) }
    val animationsOn = remember(context) { systemAnimationsEnabled(context) }
    val slideEff = slideStyle.effective(animationsOn)
    val lastShown = remember { arrayOfNulls<MediaAsset>(1) }
    val outgoing = remember(asset.id) {
        lastShown[0]?.takeIf {
            slideshowActive && it.id != asset.id && !it.isVideo && !asset.isVideo &&
                slideEff.transition != SlideshowTransition.NONE
        }
    }
    SideEffect { lastShown[0] = asset }
    val transitionT = remember(asset.id) { Animatable(if (outgoing != null) 0f else 1f) }
    LaunchedEffect(asset.id) {
        if (transitionT.value < 1f) {
            transitionT.animateTo(1f, tween(slideEff.transitionMs(slideshowIntervalSeconds), easing = LinearEasing))
        }
    }
    val kenBurnsOn = slideshowActive && slideEff.kenBurns && !slideshowPaused && !asset.isVideo
    var kenBurnsT by remember(asset.id) { mutableFloatStateOf(0f) }
    LaunchedEffect(asset.id, kenBurnsOn, slideshowIntervalSeconds) {
        if (kenBurnsOn) {
            val total = slideshowIntervalSeconds.coerceAtLeast(2) * 1_000f
            var last = withFrameMillis { it }
            while (kenBurnsT < 1f) {
                val now = withFrameMillis { it }
                kenBurnsT = (kenBurnsT + (now - last) / total).coerceAtMost(1f)
                last = now
            }
        }
    }
    LaunchedEffect(asset.id, metadataRevision) {
        exif = readImageExifDetails(context, asset)
    }
    // A video's own file read (codec, frame rate, audio, HDR), hoisted for the same reason, and
    // PENDING until it lands for the same one. A still has none.
    var videoDetails by remember(asset.id) {
        mutableStateOf<VideoDetails?>(if (asset.isVideo) VideoDetails.PENDING else null)
    }
    LaunchedEffect(asset.id, metadataRevision) {
        if (asset.isVideo) videoDetails = readVideoDetails(context, asset)
    }
    // How many other photos in the run being paged through were taken within a minute of this one,
    // for the room's Library section. The run is what the grid or the folder handed over, so it is
    // already browsable (no locked, hidden, archived or trashed photo can be counted -- TRAPS 33).
    var nearbyCount by remember(asset.id) { mutableStateOf<Int?>(null) }
    LaunchedEffect(asset.id, relatedAssets) {
        nearbyCount = withContext(Dispatchers.Default) { MetadataSections.nearbyCount(asset, relatedAssets) }
    }

    // Whether this photo's file declares transparency (owner, #17): a bounded header read off the
    // main thread, remembered per photo, so a transparent PNG gets a backdrop and the chrome
    // button and an opaque one costs nothing. Starts from the remembered answer so paging back to
    // a photo already seen draws its backdrop on the first frame. Keyed on the modified time too:
    // an overwrite changes the bytes under one id.
    var hasAlpha by remember(asset.id, asset.dateModifiedSeconds) {
        mutableStateOf(TransparencyProbe.cached(asset) ?: false)
    }
    LaunchedEffect(asset.id, asset.dateModifiedSeconds) {
        hasAlpha = TransparencyProbe.hasAlpha(context, asset)
    }
    // The size the image actually decoded to, once Coil reports it; the backdrop's rectangle is
    // computed from it so it hugs the picture even for a vector image MediaStore gives no size.
    var decodedSize by remember(asset.id, asset.dateModifiedSeconds) { mutableStateOf<Size?>(null) }

    // ── The shrink-to-map flight (owner, #19) ─────────────────────────────────────────────────
    //
    // Pulling the details room down shrinks the photo and lands it as the pin on the map in the
    // room's place block -- a shrink-to-appear, explicitly not a tilt of the pane. Three parts:
    //
    // 1. The TOP room parks the home card with a flat SLIDE; every other room keeps the SWIVEL.
    //    Chosen here, app-side, from the shell's own progress: ParkStyle is an ordinary parameter
    //    the shell reads each composition, and the swivel angle is multiplied by `lift`, which is
    //    ~0 at the instant this flips, so there is no visible pop. A derived flag, so this screen
    //    recomposes when the room starts and stops being pulled, not on every drag frame. The
    //    flier follows the card's rectangle and a tilted card has none.
    // 2. One PhotoToPinFlight above the shell, a pure function of the shell's vertical progress,
    //    aimed at the pin tile's rectangle that the room reports (held in a plain holder).
    // 3. While the flier is up the room's pin waits beneath it instead of playing its own
    //    in-plate shrink. A zoomed or turned photo has no honest resting rectangle to lift off
    //    from, so it keeps the in-plate shrink (flightActive false) -- see ViewerChromePolicy.
    //
    // No map tile is fetched or warmed by any of this: the map behind the pin is still the
    // one-shot snapshot that SETTLE_DEBOUNCE_MILLIS gates, below.
    val topPulling by remember(shell) { derivedStateOf { shell.vProgress > 0.001f } }
    val photoAtRest by remember(asset.id) { derivedStateOf { ViewerChromePolicy.photoAtRest(scale, rotation) } }
    val flightActive = ViewerChromePolicy.flightActive(topPulling, photoAtRest, containerSize.width, containerSize.height)
    // Where the pin tile sits in the room, as the room reports it. A snapshot-backed holder read
    // only from draw/layer lambdas, so a late report repaints the flier without recomposing; a
    // fresh one per photo so one photo's position is never used for the next.
    val pinHolder = remember(asset.id) { PinRectHolder() }
    // Where the photo is drawn at rest, in the shell's coordinates. The home box fills the shell,
    // so this is the photo's Fit rectangle in that box -- of the DISPLAYED size the EXIF read
    // found (bounds and orientation), not MediaStore's stored WIDTH/HEIGHT: the scanner reads no
    // orientation, so an EXIF-rotated portrait is stored landscape and would start the flight
    // from a landscape rectangle, changing shape on the first frame of every pull. The stored
    // size is the fallback until the read lands, and for a video (no EXIF; the poster is upright).
    val photoRect = remember(asset.width, asset.height, exif.displayWidth, exif.displayHeight, containerSize) {
        val size = PlaceMorph.restingImageSize(asset.width, asset.height, exif.displayWidth, exif.displayHeight)
        PlaceMorph.fitRect(
            containerSize.width.toFloat(), containerSize.height.toFloat(),
            size.width, size.height,
        )
    }
    // Deep zoom (U6): how far this file can honestly be pinched, and whether sharp tiles run at all.
    // From the displayed size the EXIF read found, so a 100 MP photo reaches 1:1 and beyond while a
    // small one keeps the old ceiling. Pure decisions in DeepZoomPolicy; the tiles are the layer below.
    val deepSize = remember(asset.width, asset.height, exif.displayWidth, exif.displayHeight) {
        PlaceMorph.restingImageSize(asset.width, asset.height, exif.displayWidth, exif.displayHeight)
    }
    val fileOneToOne = DeepZoomPolicy.oneToOneScale(
        deepSize.width.toInt(), deepSize.height.toInt(),
        containerSize.width.toFloat(), containerSize.height.toFloat(),
    )
    // Gated on the SNAPPED rotation: a pinch carries a fraction of a degree of noise that is only
    // squared up on release, and taking the layer out of composition per pinch would close the
    // decoder and drop every tile each time.
    val tilesOn = !asset.isVideo && snapRotation(rotation) == 0f &&
        DeepZoomPolicy.tilesWorthRunning(asset.mimeType, fileOneToOne, animatedImage, colourVision.choice.filtering)
    // The ceiling and the 1:1 double-tap follow whether the tile layer REALLY runs (its region
    // decoder opened and its tiles may be drawn), not the wish: a file the platform will not
    // region-read keeps the old ceiling instead of magnifying the soft picture.
    var tilesOpen by remember(asset.id) { mutableStateOf(false) }
    val tilesLive = DeepZoomPolicy.tilesLive(tilesOn, tilesOpen)
    val oneToOne = DeepZoomPolicy.oneToOneFor(tilesLive, fileOneToOne)
    val maxScale = if (asset.isVideo) MAX_SCALE else DeepZoomPolicy.maxScaleFor(
        tilesLive, deepSize.width.toInt(), deepSize.height.toInt(),
        containerSize.width.toFloat(), containerSize.height.toFloat(),
    )
    val liveMaxScale by rememberUpdatedState(maxScale)
    // A ceiling that drops under the current zoom (a turn or a colour filter took the tiles away)
    // pulls the zoom down now, with its pan, rather than in one jump on the next pinch frame.
    LaunchedEffect(maxScale) {
        val (s, ox, oy) = DeepZoomPolicy.clampToCeiling(scale, offsetX, offsetY, maxScale)
        scale = s
        offsetX = ox
        offsetY = oy
    }
    val liveOneToOne by rememberUpdatedState(oneToOne)
    // The drift pans only along an axis the fitted photo fills, so no letterbox bar slides into view.
    val kenBurnsPath = remember(asset.id, photoRect, containerSize) {
        KenBurns.plan(
            asset.id.hashCode().toLong(),
            filledX = photoRect.width >= containerSize.width - 1f,
            filledY = photoRect.height >= containerSize.height - 1f,
        )
    }
    val onPinPositioned = remember(pinHolder) { { rect: Rect -> pinHolder.rect = rect } }
    // The pin left the room (the location picker replaced the plate): the held rectangle is stale,
    // and the flier would land, opaque, on it over the picker. No rectangle, no flier.
    val onPinGone = remember(pinHolder) { { pinHolder.rect = null } }
    val density = LocalDensity.current

    // A room is not a back-stack entry, but Back is the gesture people reach for to leave one.
    // Disabled at home so the activity's own handler still closes the viewer.
    BackHandler(enabled = !shell.atHome) { shell.closeAll() }

    // Hardware-keyboard and mouse-wheel zoom/paging for desktop windowing. Key events only reach
    // a FOCUSED node, so the photo Box below holds focus (same reasoning as the gallery's
    // galleryFocusRequester). Zoom goes through this one function so keys and wheel clamp and
    // re-centre exactly as the pinch does.
    val viewerFocusRequester = remember { FocusRequester() }
    LaunchedEffect(Unit) { viewerFocusRequester.requestFocus() }
    fun zoomBy(factor: Float) {
        val next = (scale * factor).coerceIn(MIN_SCALE, liveMaxScale)
        if (next <= 1.001f && rotation == 0f) {
            offsetX = 0f
            offsetY = 0f
        }
        scale = next
    }
    // Select text. The layout comes from the stored whole-block boxes at once and from a word-level
    // read of this photo a moment later; the boxes are normalised to the UPRIGHT decoded bitmap, so
    // the frame they are laid over is the displayed size (TRAPS 48), not MediaStore's stored
    // width/height, which an EXIF-rotated portrait reports landscape. Nothing is read while the
    // mode is off. Back leaves the mode (the lift editor registers its own).
    val textFrame = PlaceMorph.restingImageSize(asset.width, asset.height, exif.displayWidth, exif.displayHeight)
    val textSelect = rememberTextSelectState(
        active = viewerMode.isSelectingText,
        asset = asset,
        animated = animatedImage,
        blocks = liveTextBlocks,
        frameWidth = textFrame.width.toInt(),
        frameHeight = textFrame.height.toInt(),
        provider = textLayoutProvider,
    )
    BackHandler(enabled = viewerMode.isSelectingText) { viewerMode = ViewerMode.leave(viewerMode) }

    // Cleared on dispose, not just toggled off: leaving FLAG_KEEP_SCREEN_ON set behind a closed
    // viewer would hold the whole app awake for as long as it stayed in the foreground.
    val view = LocalView.current
    DisposableEffect(keepScreenOn, view) {
        view.keepScreenOn = keepScreenOn
        onDispose { view.keepScreenOn = false }
    }

    // The countdown restarts whenever any of its inputs changes, which is what lets a video play to
    // its end and THEN get a normal interval, rather than being cut off by a timer that started
    // when the clip did. See ViewerChromePolicy.slideshowMayAdvance.
    //
    // Also keyed on whether the host is running. The countdown is a coroutine in the composition,
    // which keeps ticking after Home or the lock key stops the activity; left alone it would step
    // onto a video and let the player arm behind a dark screen. Back in the foreground the
    // countdown starts afresh.
    val roomOpen = shell.anyRoomVisible
    val lifecycleStarted by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
    val hostRunning = ViewerChromePolicy.slideshowHostRunning(
        lifecycleStarted = lifecycleStarted.isAtLeast(Lifecycle.State.STARTED),
        inPictureInPicture = isInPip,
    )
    //
    // A paused slideshow does not count down at all; resuming starts a full interval afresh.
    LaunchedEffect(
        asset.id, slideshowActive, slideshowIntervalSeconds, roomOpen, videoPlaying, modeActive, hostRunning,
        slideshowPaused,
    ) {
        if (ViewerChromePolicy.slideshowMayAdvance(
                slideshowActive, total, roomOpen, videoPlaying, modeActive, hostRunning, slideshowPaused,
            )
        ) {
            delay(slideshowIntervalSeconds.coerceAtLeast(2) * 1_000L)
            onSlideshowAdvance()
        }
    }

    // The chrome during a slideshow (owner, #16). Starting one brings it up, so the bar is seen
    // at the moment it is useful (a slideshow started from the gallery opens the viewer with the
    // chrome down), and a few seconds later it folds away so the photos are seen bare. A tap
    // brings it back and the timer starts again, a press on the bar restarts it
    // ([chromePulse]), and a pause, a video, a room or a lift keeps it up
    // ([ViewerChromePolicy.slideshowChromeMayAutoHide]). Not keyed on the photo: the countdown
    // moves on every few seconds and would otherwise keep restarting this one.
    var chromePulse by remember { mutableIntStateOf(0) }
    LaunchedEffect(slideshowActive) {
        if (slideshowActive) chromeVisible = true
    }
    val chromeMayAutoHide = ViewerChromePolicy.slideshowChromeMayAutoHide(
        slideshowActive, slideshowPaused, chromeVisible, asset.isVideo, roomOpen, modeActive,
    )
    LaunchedEffect(chromeMayAutoHide, chromePulse) {
        if (chromeMayAutoHide) {
            delay(ViewerChromePolicy.SLIDESHOW_CHROME_HIDE_MS)
            chromeVisible = false
        }
    }

    // "Settled": the details room fully open AND at rest, with no finger on it -- the only moment
    // PlacePlate lets the connect flavour fetch its one-shot map. The controller cannot say
    // whether a finger is down, so this waits a beat after the room reports open: a finger that
    // pulled the room to its stop and is still holding it will move again (and un-settle it)
    // long before the debounce lands, and a release that settles at full open lands just after.
    val detailsOpen = shell.openRoom == RoomGeography.Details
    var detailsSettled by remember { mutableStateOf(false) }
    LaunchedEffect(detailsOpen) {
        detailsSettled = false
        if (detailsOpen) {
            delay(SETTLE_DEBOUNCE_MILLIS)
            detailsSettled = true
        }
    }

    // The expanded map: grows out of the plate's own rectangle (shared-element style) into the
    // whole screen, and Back shrinks it back. The origin is remembered per photo so a map opened
    // on one photo cannot survive a page swipe onto another.
    var mapOrigin by remember(asset.id) { mutableStateOf<Rect?>(null) }
    val mapExpansion = remember { Animatable(0f) }
    var overlayOrigin by remember { mutableStateOf(Offset.Zero) }
    val scope = rememberCoroutineScope()
    val collapseMap: () -> Unit = {
        scope.launch {
            mapExpansion.animateTo(0f, EXPAND_SPEC)
            mapOrigin = null
        }
    }
    LaunchedEffect(mapOrigin) {
        if (mapOrigin != null) mapExpansion.animateTo(1f, EXPAND_SPEC) else mapExpansion.snapTo(0f)
    }
    BackHandler(enabled = mapOrigin != null) { collapseMap() }

    Box(
        Modifier
            .fillMaxSize()
            .onGloballyPositioned { overlayOrigin = it.positionInRoot() },
    ) {
    val rooms = roomSlots(
        // TOP = what this photo is, pulled DOWN over it (owner's reference, 6.png).
        details = roomSlot(!roomsWithdrawn) {
            PhotoDetailRoom(
                asset = asset,
                exif = exif,
                video = videoDetails,
                nearbyCount = nearbyCount,
                isFavorite = isFavorite,
                isSensitive = isSensitive,
                manualLatitude = manualLatitude,
                manualLongitude = manualLongitude,
                onSetLocation = if (catalogueActions) onSetLocation else null,
                onClearLocation = if (catalogueActions) onClearLocation else null,
                onWriteLocationIntoFile = if (catalogueActions) onWriteLocationIntoFile else null,
                // Derived from the blocks this screen already receives rather than taken as a
                // second parameter: two sources for the same text is how they drift apart, and
                // the overlay and the details card must never disagree about what the photo says.
                recognizedText = liveTextBlocks.joinToString("\n") { it.text },
                onSearchLibrary = onSearchLibrary,
                onSelectText = selectTextEntry,
                palette = palette,
                tags = if (catalogueActions) tags else emptySet(),
                autoTags = if (catalogueActions) autoTags else emptySet(),
                onRemoveTag = if (catalogueActions) onRemoveTag else null,
                onAddTag = if (catalogueActions) onAddTag else null,
                caption = if (catalogueActions) caption else "",
                captionIsMachineWritten = captionIsMachineWritten,
                onSetCaption = if (catalogueActions) onSetCaption else null,
                onSetRating = onSetRating,
                onSetCreator = onSetCreator,
                onSetCopyright = onSetCopyright,
                onEmbedKeywords = onEmbedKeywords,
                settled = detailsSettled,
                flightActive = flightActive,
                onPinPositioned = onPinPositioned,
                onPinGone = onPinGone,
                onExpandMap = { from -> mapOrigin = from },
                plateMapBackdrop = plateMapBackdrop,
                // POSITIVE, and this is not cosmetic. A TOP room opens with vProgress running
                // POSITIVE (SpatialMotion's sign convention: +1 = TOP open, -1 = BOTTOM open),
                // while PlaceMorph.stagger clamps its input to 0..1 -- so feeding a negated
                // value, as the room needed when it was the BOTTOM room, would hold every
                // stagger at zero and render the plate and its text at alpha 0. The room would
                // be *invisible*, with nothing thrown and PlaceMorphTest still green.
                reveal = { shell.vProgress },
            )
        },
        // BOTTOM = what you can do with this photo, tilted up from under it.
        actions = roomSlot(!roomsWithdrawn) {
            ViewerActionsRoom(
                isFavorite = isFavorite,
                isSensitive = isSensitive,
                canMoveToTrash = canMoveToTrash,
                slideshowActive = slideshowActive,
                // Every action closes the room on its way out. Leaving it open would mean the
                // result of the action -- a favourite mark, a trash confirmation -- landing
                // behind the panel that triggered it.
                onToggleSlideshow = { shell.closeAll(); onToggleSlideshow() },
                onToggleFavorite = onToggleFavorite,
                onCloseRoom = { shell.closeAll() },
                hasBottomPeek = shell.hasBottomPeek,
                onToggleSensitive = onToggleSensitive,
                onShare = { shell.closeAll(); onShare() },
                onShareClean = onShareClean?.let { clean -> { shell.closeAll(); clean() } },
                onEdit = { shell.closeAll(); onEdit() },
                onOpenWith = { shell.closeAll(); onOpenWith() },
                onRename = onRename?.let { rename -> { shell.closeAll(); rename() } },
                onMoveToTrash = { shell.closeAll(); MotionClipCache.clearInBackground(context); onMoveToTrash() },
                isVideo = asset.isVideo,
                isConvertingToMp4 = isConvertingToMp4,
                onConvertToMp4 = onConvertToMp4?.let { convert -> { shell.closeAll(); convert() } },
                catalogueActions = catalogueActions,
                isExternal = isExternal,
                // Not behind catalogueActions: lifting reads only the photo's URI and writes a
                // sticker file only when asked, so it is as valid on a photo opened from another
                // app. Closing the room first hands the screen to the editor cleanly.
                onLiftSubject = if (canLift) ({ shell.closeAll(); viewerMode = ViewerMode.open(viewerMode, ViewerMode.Lifting) }) else null,
                // Any readable still photo, with or without text in the stored index (which reads
                // small and can miss print), and one opened from another app, which has none.
                onSelectText = selectTextEntry,
            )
        },
        // RIGHT = how the photo is shown: the viewing options, in from the side.
        viewOptions = roomSlot(!roomsWithdrawn) {
            ViewerSettingsRoom(
                slideshowIntervalSeconds = slideshowIntervalSeconds,
                blurSensitive = blurSensitive,
                showFilmstrip = showFilmstrip,
                keepScreenOn = keepScreenOn,
                slideshowShuffle = slideshowShuffle,
                loopAnimations = loopAnimations,
                autoplayVideos = autoplayVideos,
                onSetSlideshowInterval = onSetSlideshowInterval,
                onSetBlurSensitive = onSetBlurSensitive,
                onSetShowFilmstrip = onSetShowFilmstrip,
                onSetKeepScreenOn = onSetKeepScreenOn,
                onSetSlideshowShuffle = onSetSlideshowShuffle,
                onSetLoopAnimations = onSetLoopAnimations,
                onSetAutoplayVideos = onSetAutoplayVideos,
                pinchMode = pinchMode,
                onSetPinchMode = onSetPinchMode,
                transparencyBackground = transparencyBackground,
                onSetTransparencyBackground = onSetTransparencyBackground,
                slideshowStyleSection = {
                    SlideshowStyleRoomSection(
                        style = slideStyle,
                        onSetTransition = { slideStyle = slideStyle.copy(transition = it); slideStore.setTransition(it) },
                        onSetKenBurns = { slideStyle = slideStyle.copy(kenBurns = it); slideStore.setKenBurns(it) },
                    )
                },
                proOverlaySection = {
                    if (!asset.isVideo) {
                        ProOverlayRoomSection(proChoice) { overlay, on ->
                            proChoice = proChoice.with(overlay, on)
                            proStore.set(overlay, on)
                        }
                    }
                },
                colourVisionSection = {
                    ColourVisionRoomSection(
                        viewer = colourVision,
                        asset = asset,
                        support = colourSupport,
                        sensitive = isSensitive,
                        canSave = colourCanSave,
                        // Read live: the flag can change, and the job can outlive this photo.
                        mayCopy = { a -> !(a.id == liveAssetId && liveSensitive) && liveMayCopy(a) },
                    )
                },
            )
        },
    )
    SpatialShell(
        controller = shell,
        accentColor = MaterialTheme.colorScheme.primary,
        // The rooms sit on the same black the photo does, so opening one reads as the surface
        // moving rather than as a different screen appearing behind it.
        scrimColor = Color.Black,
        cardColor = Color.Black,
        modifier = Modifier.fillMaxSize(),
        // Shrink AND swivel (owner, 2026-08-14). The card turns about the hinge edge that
        // stays on screen, so opening a room reads as a panel swinging away rather than a
        // rectangle sliding off -- the Magic Portal shape. The shrink is kept; the swivel is
        // added to it. EXCEPT for the top room (owner, #19: "not a pane tilt, rather a
        // shrink-to-appear-on-the-map effect"): there the card slides flat and the photo's
        // copy flies to the map pin. See the flight notes above.
        parkStyle = if (topPulling) ParkStyle.SLIDE else ParkStyle.SWIVEL,
        // Which edge holds which room is RoomGeography's to say, not this screen's: the gallery
        // reads the same table, so the two cannot drift apart again.
        left = rooms.left,
        top = rooms.top,
        right = rooms.right,
        bottom = rooms.bottom,
        // A short pull from the bottom stops on the actions room's quick-action strip, a longer
        // one opens every action (RoomGeography holds how tall the strip is).
        bottomPeek = RoomGeography.peekFor(RoomKind.ACTIONS),
        // The filmstrip and the video transport scrub sideways along this edge, so the pull zone
        // that opens the actions room starts above them: a vertical-first start on either is not
        // the shell's.
        bottomReserve = ViewerBottomReserve.reserveDp(
            filmstripShown = filmstripShown,
            videoTransportShown = asset.isVideo && ViewerChromePolicy.chromeShown(chromeVisible, isInPip, modeActive),
            secondRowCollapsed = ViewerBottomReserve.secondRowCollapsed(
                filmstripShown = filmstripShown,
                screenHeightDp = LocalConfiguration.current.screenHeightDp,
            ),
        ).dp,
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black)
                .onSizeChanged { containerSize = it }
                .focusRequester(viewerFocusRequester)
                .focusable()
                .onKeyEvent { event ->
                    if (event.type != KeyEventType.KeyDown) return@onKeyEvent false
                    val shortcutKey = when (event.key) {
                        Key.DirectionLeft -> ViewerShortcutKey.ARROW_LEFT
                        Key.DirectionRight -> ViewerShortcutKey.ARROW_RIGHT
                        Key.Plus, Key.Equals, Key.NumPadAdd -> ViewerShortcutKey.PLUS
                        Key.Minus, Key.NumPadSubtract -> ViewerShortcutKey.MINUS
                        Key.Zero, Key.NumPad0 -> ViewerShortcutKey.ZERO
                        Key.Escape -> ViewerShortcutKey.ESCAPE
                        else -> null
                    } ?: return@onKeyEvent false
                    val shortcut = viewerShortcutFor(shortcutKey) ?: return@onKeyEvent false
                    when (shortcut) {
                        is ViewerShortcut.Page ->
                            if (shortcut.forward && hasNext) onNext()
                            else if (!shortcut.forward && hasPrevious) onPrevious()
                        ViewerShortcut.Close -> if (!shell.atHome) shell.closeAll() else onClose()
                        ViewerShortcut.ResetZoom -> if (!asset.isVideo) {
                            scale = 1f
                            rotation = 0f
                            offsetX = 0f
                            offsetY = 0f
                        }
                        else -> viewerZoomFactorFor(shortcut)?.let { if (!asset.isVideo) zoomBy(it) }
                    }
                    true
                }
                // Ctrl+wheel zoom. Initial pass, and consumes ONLY a Ctrl-held wheel tick, so taps,
                // drags and an unmodified scroll reach the gesture detectors below untouched.
                .pointerInput(asset.id) {
                    awaitPointerEventScope {
                        while (true) {
                            val event = awaitPointerEvent(PointerEventPass.Initial)
                            if (event.type != PointerEventType.Scroll) continue
                            val change = event.changes.firstOrNull() ?: continue
                            if (!event.keyboardModifiers.isCtrlPressed || asset.isVideo) continue
                            change.consume()
                            val scrollY = change.scrollDelta.y
                            if (scrollY != 0f) zoomBy(viewerWheelZoomFactor(scrollY))
                        }
                    }
                }
                // ONE gesture handler, not three stacked ones.
                //
                // This screen used to layer detectHorizontalDragGestures, detectTapGestures and
                // transformable as three separate pointerInput nodes. `transformable` was last,
                // so it was innermost and saw events first; its detector computes pan from the
                // CENTROID, which for a single finger is that finger, so a one-finger drag was
                // read as a pan and consumed before the swipe detector ever ran. Swipe-to-page
                // was therefore unreachable code. And because pan was discarded at scale 1, the
                // photo did not move either -- which is why the screen read as having no
                // gestures at all rather than as having a broken one.
                //
                // Arbitrating zoom, rotate, pan and page in a single loop is the only way to
                // decide between them with the whole picture: pointer count and current scale
                // both matter, and neither is visible to a detector that has already consumed.
                // Keyed on pinchMode too, not just asset.id: this is a suspend coroutine that
                // runs for as long as its key set is stable, so a mode flip mid-viewing has to
                // restart it or the closure below would keep arbitrating gestures by whichever
                // mode was in force when the viewer first opened.
                .pointerInput(asset.id, pinchMode) {
                    detectViewerGestures(
                        scaleProvider = { scale },
                        pinchMode = pinchMode,
                        // Select text reads a lone finger as a stroke over words, so while it is on
                        // the one-finger page turn and pan are off; a pinch still reaches this.
                        oneFingerInert = { !ViewerChromePolicy.oneFingerGesturesAreViewers(viewerMode.ownsScreen) },
                        onTransform = { zoomChange, panChange, rotationChange ->
                            val next = (scale * zoomChange).coerceIn(MIN_SCALE, liveMaxScale)
                            rotation += rotationChange
                            if (next <= 1.001f && rotation == 0f) {
                                offsetX = 0f
                                offsetY = 0f
                            } else {
                                offsetX += panChange.x
                                offsetY += panChange.y
                            }
                            scale = next
                        },
                        onPage = { forward ->
                            if (forward && hasNext) onNext() else if (!forward && hasPrevious) onPrevious()
                        },
                        // PANEL_SHORTCUTS only -- see ViewerPinchMode's own doc. Reuses the SAME
                        // rooms the shell's own edge-drag gestures already open (ViewerSettingsRoom's
                        // own "GESTURES" caption: "Drag the photo down for its details, up from
                        // the bottom for what you can do with it"), so this is a second way IN to
                        // a surface that already exists, not a new one. Pinch IN = the details,
                        // pinch OUT = the actions. Nothing while a mode owns the screen: the rooms
                        // are withdrawn there, and one opened anyway would compose on top of the
                        // mode, outlive its Back, and let its Lift row swap the mode underneath.
                        onPinch = { direction ->
                            if (!viewerMode.ownsScreen) {
                                when (direction) {
                                    PinchDirection.IN -> shell.open(RoomGeography.Details)
                                    PinchDirection.OUT -> shell.open(RoomGeography.Actions)
                                }
                            }
                        },
                        onGestureEnd = {
                            // Free rotation while the fingers are down, squared up on release:
                            // a photo resting at 7 degrees reads as a bug, not as a choice.
                            rotation = snapRotation(rotation)
                            if (scale <= 1.001f) {
                                offsetX = 0f
                                offsetY = 0f
                            }
                        },
                    )
                }
                .pointerInput(asset.id) {
                    detectTapGestures(
                        // Gated on the mode as well as on the mode's own overlay consuming the
                        // down: a touch that lands outside a rotated or panned text layer reaches
                        // this detector, and a tap there must not hide the chrome under the mode.
                        onTap = { tap ->
                            if (ViewerChromePolicy.oneFingerGesturesAreViewers(viewerMode.ownsScreen)) {
                                // With "Name colours" on, a tap on the picture names the colour
                                // instead; a tap off the picture (or with nothing read yet) is the
                                // ordinary chrome toggle, so the bars can still be brought up.
                                val named = colourVision.nameAt(
                                    colourPhotoKey, tap, containerSize, scale, offsetX, offsetY, rotation,
                                )
                                if (!named) chromeVisible = !chromeVisible
                            }
                        },
                        onDoubleTap = {
                            if (!asset.isVideo && ViewerChromePolicy.oneFingerGesturesAreViewers(viewerMode.ownsScreen)) {
                                // fit -> 1:1 -> fit (DeepZoomPolicy); a small photo keeps the fixed zoom.
                                val target = DeepZoomPolicy.doubleTapTarget(scale, rotation != 0f, liveOneToOne)
                                if (target <= 1f) {
                                    scale = 1f
                                    rotation = 0f
                                    offsetX = 0f
                                    offsetY = 0f
                                } else {
                                    scale = target.coerceAtMost(liveMaxScale)
                                }
                            }
                        },
                        // Long-press enters lift mode. Added as a THIRD callback on this SAME
                        // detectTapGestures call, deliberately not as a second, separate
                        // `pointerInput { detectTapGestures(...) }` block: two independent
                        // detectTapGestures detectors racing to consume the same down is exactly
                        // the "several stacked detectors" failure this file's header comment
                        // already describes fixing once for zoom/pan/page vs tap. One detector
                        // with three callbacks has no such race -- detectTapGestures arbitrates
                        // tap vs double-tap vs long-press internally, against its own single
                        // stream, and this screen never has to reason about ordering between two
                        // detectTapGestures instances at all.
                        //
                        // Long-press is Lift on every photo that can be lifted, text or no text.
                        // It used to be refused while the always-on text layer was up, because
                        // that layer sat over the whole photo and swallowed the press (TRAPS 50);
                        // the text layer now renders nothing until Select text is opened, so the
                        // press reaches this detector. It is not a way into Select text, and it
                        // does nothing while a mode is already on: leave the mode first.
                        onLongPress = {
                            if (ViewerChromePolicy.longPressStartsLift(liftable, viewerMode.ownsScreen)) {
                                viewerMode = ViewerMode.open(viewerMode, ViewerMode.Lifting)
                            }
                        },
                    )
                },
            contentAlignment = Alignment.Center,
        ) {
            // What is drawn over the photo, decided once for the video's top clearance below and
            // the chrome at the end of this box.
            val chromeShown = ViewerChromePolicy.chromeShown(chromeVisible, isInPip, modeActive)
            val slideshowBarShown = ViewerChromePolicy.slideshowBarShown(slideshowActive, total, chromeShown)
            if (asset.isVideo) {
                // key(asset.id): one VideoPlayer instance per video, not one reused across the
                // roll. VideoPlayer hands its VideoView to AndroidView's factory, and AndroidView
                // calls that factory exactly once for the life of the node -- so without this,
                // swiping from one clip to the next left the OLD, stopped VideoView on screen
                // while the new one it had built for the next clip was never attached: a black
                // or frozen frame, and a play button that flips to pause with nothing playing.
                key(asset.id) {
                    VideoPlayer(
                        asset = asset,
                        modifier = Modifier.fillMaxSize(),
                        chromeVisible = chromeVisible,
                        autoplayVideos = autoplayVideos,
                        catalogueActions = catalogueActions,
                        // Offered next to Retry when playback fails; the same action the actions
                        // room's "Open with" row runs.
                        onOpenWith = onOpenWith,
                        onPlaybackActive = { videoPlaying = it },
                        // Sits the transport above the filmstrip band instead of under it.
                        bottomInset = ViewerChromePolicy.videoBottomInsetDp(filmstripShown).dp,
                        // And the "Resume from" chip sits beneath the chip row and the slideshow bar.
                        topInset = ViewerChromePolicy.videoTopInsetDp(chromeShown, slideshowBarShown).dp,
                        scrubSuspended = scrubbing,
                    )
                }
            } else {
                // The photo and its text layer share ONE transform box. Putting the overlay
                // inside the same graphicsLayer is what keeps the OCR boxes glued to the words
                // under pinch, drag and rotate without the overlay knowing anything about the
                // current gesture state -- the only arrangement that cannot drift out of
                // alignment as the gesture code changes. The lift editor is NOT in this box: it
                // draws its own stage and the decoded photo with its own viewport, so living
                // under the pinch/rotate transform would show it zoomed and turned for no
                // reason; it sits beside this box, below.
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            // The slideshow's own motion rides on top of the viewer's zoom and
                            // only while the photo is at rest: a pinch or a turn takes over.
                            val resting = scale <= 1.001f && rotation == 0f
                            val kb = if (kenBurnsOn && resting) kenBurnsPath.at(kenBurnsT) else KenBurnsPath.Frame.REST
                            val tr = if (resting && outgoing != null) {
                                SlideshowTransitions.frame(slideEff.transition, transitionT.value)
                            } else {
                                TransitionFrame.DONE
                            }
                            scaleX = scale * kb.scale * tr.inScale
                            scaleY = scale * kb.scale * tr.inScale
                            rotationZ = rotation
                            translationX = offsetX + size.width * (kb.panX + tr.inShift)
                            translationY = offsetY + size.height * kb.panY
                            alpha = tr.inAlpha
                        },
                ) {
                    // Behind the photo and inside the zoom layer, so it moves with the picture.
                    // Image content rather than chrome: it shows with the chrome down.
                    if (ViewerChromePolicy.transparencyBackdropShown(asset.isVideo, hasAlpha, viewerMode.isLifting)) {
                        TransparencyBackdrop(
                            mode = transparencyBackground,
                            rect = TransparencyBackdropGeometry.rect(
                                containerSize.width.toFloat(), containerSize.height.toFloat(),
                                decodedSize, photoRect,
                            ),
                        )
                    }
                    // The photo itself, or the same photo through the colour-vision view the
                    // person chose (a display filter only: the file is never touched).
                    ColourVisionPhoto(
                        viewer = colourVision,
                        asset = asset,
                        support = colourSupport,
                        modifier = Modifier.fillMaxSize(),
                        onImageSize = { decodedSize = it },
                        // A GIF plays even before AnimationIndex has sniffed it (P0-14's own
                        // stated fallback) -- almost every real GIF a user has IS animated, and a
                        // static one costs nothing extra through the animated decode path when
                        // only one image is ever on screen at a time, unlike a grid tile.
                        animate = animatedImage,
                    )
                    // Sharp tiles of the full-resolution file while zoomed (U6). Nothing at all for a
                    // photo the screen already shows in full, a format region reads cannot open, an
                    // animation, a turned photo or one under a colour filter.
                    DeepZoomLayer(
                        asset = asset,
                        enabled = tilesOn,
                        containerSize = containerSize,
                        scale = { scale },
                        offsetX = { offsetX },
                        offsetY = { offsetY },
                        modifier = Modifier.fillMaxSize(),
                        onLiveChanged = { tilesOpen = it },
                    )
                    // Clipping and focus-peaking marks, in the zoom layer so they ride with the photo,
                    // and ABOVE the tiles: zooming in is exactly when the person checks them.
                    ProMaskLayer(proChoice, proAnalysis, Modifier.fillMaxSize())

                    // Select text: the outlines and the finger's strokes, inside the zoom layer so
                    // they track the image. Renders nothing at all unless the mode is on, so a photo
                    // that is just being looked at has no invisible tap target over it (TRAPS 50).
                    LiveTextOverlay(
                        state = textSelect,
                        active = viewerMode.isSelectingText,
                        scale = { scale },
                    )
                }
                // The photo just left, over the newcomer, for the length of the transition only.
                if (outgoing != null && transitionT.value < 1f) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .graphicsLayer {
                                val tr = SlideshowTransitions.frame(slideEff.transition, transitionT.value)
                                scaleX = tr.outScale
                                scaleY = tr.outScale
                                translationX = size.width * tr.outShift
                                alpha = tr.outAlpha
                            },
                    ) {
                        MediaImage(asset = outgoing, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Fit)
                    }
                }
            }

            // The lift editor, over the whole content area and OUTSIDE the zoom transform above. It
            // paints an opaque stage and the decoded photo itself, maps touches against that
            // bitmap's own size, and consumes every touch that lands on it, so the gestures on
            // this Box never see them. Renders nothing at all unless the mode is Lifting -- see
            // LiftOverlay's own KDoc for why that, not an internal armed/disarmed flag, is what
            // keeps it from contending with them. Its Back handler registers after the shell's
            // (it composes inside the shell's content), and the most recent enabled one wins.
            LiftOverlay(
                asset = asset,
                active = viewerMode.isLifting,
                onDismiss = { viewerMode = ViewerMode.leave(viewerMode) },
                modifier = Modifier.fillMaxSize(),
            )

            // The Select text toolbar: outside the zoom layer so it neither scales nor turns with
            // the photo, and on top of the text overlay so a press on a button reaches the button
            // and not the stroke detector beneath it.
            if (viewerMode.isSelectingText) {
                TextSelectBar(
                    state = textSelect,
                    assetKey = asset.id,
                    onSearchLibrary = onSearchLibrary,
                    onDone = { viewerMode = ViewerMode.leave(viewerMode) },
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .navigationBarsPadding()
                        .padding(start = 16.dp, end = 16.dp, bottom = 16.dp),
                )
            }

            // All that is left over the photo, and only when asked for: where you are in the
            // run. The actions are the bottom room, the facts are the top room, and the view
            // options are the right room -- none of them costs the photo a pixel until pulled.
            if (slideshowBarShown) {
                // The slideshow's own controls, hung from the top edge on the gallery toolbar's
                // coved bar. The chip row below is dropped by the bar's height so they stack.
                SlideshowBar(
                    playing = !slideshowPaused,
                    hasPrevious = hasPrevious,
                    onPrevious = { chromePulse++; onPrevious() },
                    onPlayPause = { chromePulse++; onSetSlideshowPaused(!slideshowPaused) },
                    onNext = { chromePulse++; onNext() },
                    modifier = Modifier.align(Alignment.TopStart),
                    topInset = WindowInsets.statusBars.asPaddingValues().calculateTopPadding(),
                )
            }
            if (chromeShown) {
                ViewerPositionChip(
                    asset = asset,
                    position = position,
                    total = total,
                    onClose = onClose,
                    isFavorite = isFavorite,
                    // Null hides the heart: the same gate as the actions room's Favourite row.
                    onToggleFavorite = if (ViewerChromePolicy.favouriteShown(chromeShown, catalogueActions, isExternal || asset.isExternal)) {
                        onToggleFavorite
                    } else {
                        null
                    },
                    transparency = transparencyBackground.takeIf {
                        ViewerChromePolicy.transparencyControlShown(chromeShown, asset.isVideo, hasAlpha)
                    },
                    onCycleTransparency = { onSetTransparencyBackground(transparencyBackground.next()) },
                    // Only where the index already found text: the chip says "this photo has some".
                    // The actions room's row is the way in for the rest.
                    onSelectText = selectTextEntry.takeIf {
                        ViewerChromePolicy.selectTextChipShown(chromeShown, canLift, liveTextBlocks.size)
                    },
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .statusBarsPadding()
                        .padding(top = ViewerChromePolicy.chipRowDropDp(slideshowBarShown).dp),
                )
            }

            // Only meaningful once the user has actually zoomed in. Not gated on the chrome: a
            // navigator that only appears when the chrome does is a navigator nobody finds while
            // zoomed, and the owner's reference shows it over the bare photo. It is the one
            // thing drawn over the photo without asking, and only while the photo is zoomed.
            // 360 view (U14): a way in for a photo sphere the viewer can actually open (an
            // equirectangular GPano block, not any panorama flag). A tap, no gesture needed.
            if (!asset.isVideo && !modeActive && chromeShown && exif.isSphere) {
                IconButton(
                    onClick = { sphereOpen = true },
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .navigationBarsPadding()
                        .padding(start = 12.dp, bottom = ViewerChromePolicy.videoBottomInsetDp(filmstripShown).dp + 12.dp)
                        .size(48.dp)
                        .background(Color.Black.copy(alpha = 0.55f), CircleShape)
                        .semantics { contentDescription = SphereCopy.OPEN },
                ) { Icon(Icons.Outlined.Public, contentDescription = null, tint = Color.White) }
            }
            // Composite media (WP2.8): play a motion photo's or Live Photo's clip without sound, save
            // its still or clip as a new file, open a stereo MPO in 3D. Draws nothing for an
            // ordinary photo; export follows the same live "may copy" answer as the colour copy.
            if (!asset.isVideo && !modeActive) {
                CompositeViewerLayer(
                    asset = asset,
                    chromeShown = chromeShown,
                    mayExport = { catalogueActions && !asset.isExternal && !liveSensitive && liveMayCopy(asset) },
                    onOpenStereo = { stereoPair = it },
                    bottomPaddingDp = ViewerChromePolicy.videoBottomInsetDp(filmstripShown) + 12 + if (exif.isSphere) 60 else 0,
                )
            }
            // The pro card (info rows and/or histogram): chrome-level, not zoomed, lifted over the filmstrip band.
            if (!asset.isVideo && !modeActive && proChoice.anyOn) {
                val proLines = remember(exif, asset.id, colourDecision) {
                    ProInfoLines.of(exif, asset.mimeType, asset.width, asset.height, asset.sizeBytes, colourDecision)
                }
                ProOverlayCard(
                    choice = proChoice,
                    lines = proLines,
                    analysis = proAnalysis,
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .navigationBarsPadding()
                        .padding(end = 12.dp, bottom = ViewerChromePolicy.videoBottomInsetDp(filmstripShown).dp + 12.dp),
                )
            }

            if (!asset.isVideo && !modeActive && scale > MINIMAP_SCALE_THRESHOLD) {
                ZoomMinimap(
                    asset = asset,
                    scale = { scale },
                    offsetX = { offsetX },
                    offsetY = { offsetY },
                    containerSize = containerSize,
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .navigationBarsPadding()
                        .padding(start = MINIMAP_INSET_START, bottom = MINIMAP_INSET_BOTTOM),
                )
            }

            // The colour-vision chip, the name of a tapped colour and the copy notice: taps only,
            // clear of the shell's edge zones, lifted over the filmstrip band.
            if (!modeActive && colourSupport != VisionSupport.NONE) {
                ColourVisionOverlay(
                    viewer = colourVision,
                    photo = colourPhotoKey,
                    support = colourSupport,
                    container = containerSize,
                    bottomReserve = ViewerChromePolicy.videoBottomInsetDp(filmstripShown).dp,
                )
            }

            // Back on the photo itself, not in the details room (owner, second round,
            // 2026-08-14: "The filmstrip has to appear not in the details view but in the view
            // where the photo is selected"). Gated on the same chrome flag as everything else
            // drawn over the photo, for the same reason: immersive means immersive by default,
            // and the strip is unambiguously chrome.
            //
            // NOT gated on the type of the current asset (owner, #28: "When I scrub through the
            // filmstrip and stop on a video, the video player progress bar etc. replaces the
            // filmstrip so scrubbing through is no longer possible"). The strip is roll-level
            // navigation and it drives this screen live, so gating it on `asset.isVideo` removed
            // it from under the finger the instant the scrub landed on a video. The two used to
            // be kept apart because both anchor to this bottom edge; instead the video transport
            // now sits `bottomInset` above the strip's resting band (above), and dims while the
            // strip is being moved. Last child but the 360 view on purpose: it stays on top of the
            // player, so it is the first thing a touch near the bottom edge reaches.
            if (filmstripShown) {
                FilmstripScrubber(
                    assets = relatedAssets,
                    currentIndex = position - 1,
                    onSelect = onSelectAsset,
                    onScrubbingChanged = { scrubbing = it },
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .navigationBarsPadding(),
                )
            }
        }
    }

    // The photo, flying to the pin. Above the shell (it leaves the parked card and lands in the
    // room), beneath the map (which grows over everything once the pin is tapped). Pointer-free,
    // so the shell's return drag on the parked card still receives every touch. A video flies as
    // its poster frame: the flier draws the asset's thumbnail, never the live player surface,
    // which a layer cannot move reliably.
    if (flightActive) {
        PhotoToPinFlight(
            asset = asset,
            progress = { shell.vProgress },
            photoRect = photoRect,
            pinRect = { pinHolder.rect },
            viewportSize = containerSize,
            bandPx = PlaceMorph.SHELL_BAND_DP * density.density,
            modifier = Modifier.testTag(PHOTO_TO_PIN_FLIGHT_TAG),
            landedDim = PlaceMorph.landedDim(
                ViewerChromePolicy.placeKnown(exif.latitude, exif.longitude, manualLatitude, manualLongitude),
            ),
        )
    }

    // The map, grown out of the plate. Above the shell, so it can fill the screen the room's
    // bottom band would otherwise cut off; drawn only while there is an origin to grow from.
    mapOrigin?.let { from ->
        val latitude = exif.latitude ?: manualLatitude
        val longitude = exif.longitude ?: manualLongitude
        if (PlaceMorph.isDrawable(latitude, longitude)) {
            val accent = MaterialTheme.colorScheme.primary.toArgb()
            // The palette colours are read ONCE, as the map opens: PaletteMemo is a memo of what
            // this process has already decoded, never a reason to decode anything for a dot.
            val focus = remember(asset.id, latitude, longitude, accent, dotColors) {
                MapFocus(
                    assetId = asset.id,
                    latitude = latitude!!,
                    longitude = longitude!!,
                    // The index's stored colours, then what this process decoded on top: both
                    // already known, so no dot ever costs a decode.
                    dotColors = dotColors + PaletteMemo.dominantColours(),
                    accentArgb = accent,
                )
            }
            // One shape per whole dp of corner radius, made once: the layer lambda below runs
            // every frame of the growth and must not allocate a shape each time.
            val cornerShapes = remember { Array(PLATE_CORNER_DP + 1) { RoundedCornerShape(it.dp) } }
            Box(
                Modifier
                    .fillMaxSize()
                    .graphicsLayer {
                        // From the plate's rectangle to the whole screen, as one scale-and-slide
                        // about the top-left corner: at 0 the layer sits exactly over the plate
                        // (its rounded corners included); at 1 it is the screen.
                        val progress = mapExpansion.value.coerceIn(0f, 1f)
                        val fromLeft = from.left - overlayOrigin.x
                        val fromTop = from.top - overlayOrigin.y
                        transformOrigin = TransformOrigin(0f, 0f)
                        scaleX = lerp((from.width / size.width).coerceAtLeast(0.01f), 1f, progress)
                        scaleY = lerp((from.height / size.height).coerceAtLeast(0.01f), 1f, progress)
                        translationX = fromLeft * (1f - progress)
                        translationY = fromTop * (1f - progress)
                        shape = cornerShapes[(PLATE_CORNER_DP * (1f - progress)).roundToInt().coerceIn(0, PLATE_CORNER_DP)]
                        clip = true
                    },
            ) {
                ExpandedPhotoMap(
                    focus = focus,
                    assets = libraryAssets.ifEmpty { relatedAssets.ifEmpty { listOf(asset) } },
                    geoState = geoState,
                    onOpenAsset = { picked -> onSelectAsset(picked) },
                    onClose = collapseMap,
                )
            }
        }
    }

    // The 360 view (U14), last of all: over the shell, its rooms, the filmstrip and every overlay,
    // and outside the photo's gesture box, so no touch reaches the viewer beneath it. While it is
    // open the screen counts as owned (screenOwned above): the slideshow stops counting down and
    // the strip, the pro card and the colour chip stand down.
    if (sphereOpen) SphereScreen(asset = asset, onClose = { sphereOpen = false })
    stereoPair?.let { pair -> StereoScreen(asset = asset, pair = pair, onClose = { stereoPair = null }) }
    }
}

/** Id of the photo-to-pin flier, for tests: present exactly while the flight is composed. */
internal const val PHOTO_TO_PIN_FLIGHT_TAG = "photoToPinFlight"

/**
 * The details room's pin tile rectangle in room coordinates, as last reported by the room.
 * Snapshot state so a late report repaints the flier (which reads it inside draw and layer
 * lambdas only), and never read during composition.
 */
private class PinRectHolder {
    var rect: Rect? by mutableStateOf(null)
}

/**
 * A room's slot for the shell: [content] while [available], otherwise null -- which the shell reads
 * as "this edge has no room", so it composes nothing for it and refuses drags from that edge.
 */
private fun roomSlot(available: Boolean, content: @Composable () -> Unit): (@Composable () -> Unit)? =
    if (available) content else null

/**
 * Zoom, rotate, pan and page, arbitrated in one pass -- or, whenever [pinchMode] is
 * [ViewerPinchMode.PANEL_SHORTCUTS], a two-or-more-finger pinch's net direction instead of zoom,
 * with rotate/pan/zoom left untouched by that gesture entirely. See [ViewerPinchMode]'s own doc
 * for why the two are mutually exclusive rather than both firing off one pinch.
 *
 * Compose ships `detectTransformGestures`, but it cannot express this screen's rule: a
 * **one-finger** drag at rest pages to the next photo, while the same drag once zoomed pans the
 * image, and two fingers always transform (or, in PANEL_SHORTCUTS, are tracked for [onPinch]
 * instead). That decision needs the pointer count and the current scale together, and any
 * detector that consumes first has already thrown the choice away.
 *
 * Nothing is consumed until the gesture passes touch slop, which is what leaves single taps and
 * double taps to the tap detector layered beside this one.
 *
 * @param scaleProvider read live rather than captured: the scale changes during the gesture this
 *   very function is driving, and a captured copy would decide "is it zoomed?" using a value from
 *   before the pinch.
 * @param oneFingerInert read live: while true a lone finger is ignored entirely (no page turn, no
 *   pan, nothing consumed) because a mode on screen owns it; a second finger still starts a pinch,
 *   which is why the lone finger is skipped rather than consumed (a consumed move would end this
 *   whole touch and a pinch begun after it would never zoom).
 * @param onPage forward = true means "next photo".
 * @param onPinch PANEL_SHORTCUTS only -- called at most once per gesture, at its end, with the
 *   pinch's net direction. Never called for OPTICAL_ZOOM, and never called at all for a pinch too
 *   small to cross [resolvePinchDirection]'s own threshold.
 */
internal suspend fun PointerInputScope.detectViewerGestures(
    scaleProvider: () -> Float,
    pinchMode: ViewerPinchMode,
    onTransform: (zoomChange: Float, panChange: Offset, rotationChange: Float) -> Unit,
    onPage: (forward: Boolean) -> Unit,
    onPinch: (PinchDirection) -> Unit,
    onGestureEnd: () -> Unit,
    oneFingerInert: () -> Boolean = { false },
) {
    awaitEachGesture {
        var zoom = 1f
        var pan = Offset.Zero
        var rotation = 0f
        var pastSlop = false
        var maxPointers = 1
        var pagingTravel = 0f
        // Accumulated ln(zoomChange) across every frame this gesture has had 2+ fingers down --
        // PANEL_SHORTCUTS only, read once at the gesture's end via [resolvePinchDirection]. Log
        // scale for the same reason [com.fotoxplorr.app.adaptive.pinchStep] uses it: sums
        // exactly across many frames where multiplying the raw ratios would drift under float
        // rounding.
        var panelPinchLog = 0f
        val slop = viewConfiguration.touchSlop

        // requireUnconsumed = false, and the down is deliberately NOT consumed: the tap detector
        // beside this one has to see the same down or taps stop working entirely.
        awaitFirstDown(requireUnconsumed = false)
        do {
            val event = awaitPointerEvent()
            if (event.changes.any { it.isConsumed }) break
            val pointersNow = event.changes.count { it.pressed }
            maxPointers = maxOf(maxPointers, pointersNow)
            // A mode owns the lone finger: do not even measure it. Two fingers are the viewer's.
            if (maxPointers == 1 && oneFingerInert()) continue

            val zoomChange = event.calculateZoom()
            val rotationChange = event.calculateRotation()
            val panChange = event.calculatePan()

            if (!pastSlop) {
                zoom *= zoomChange
                rotation += rotationChange
                pan += panChange
                val centroidSize = event.calculateCentroidSize(useCurrent = false)
                val zoomMotion = abs(1f - zoom) * centroidSize
                val rotationMotion = abs(rotation * PI.toFloat() / 180f) * centroidSize
                if (zoomMotion > slop || rotationMotion > slop || pan.getDistance() > slop) {
                    pastSlop = true
                }
            }

            if (pastSlop) {
                val zoomed = scaleProvider() > 1.001f
                when {
                    // PANEL_SHORTCUTS + two or more fingers: track the pinch's net direction
                    // ONLY -- onTransform is not called, so this gesture never also zooms, pans
                    // or rotates the photo. Locked in by maxPointers, not the live count, so the
                    // tail of the gesture (fingers lifting one at a time) still counts as the
                    // same pinch it started as -- the same reason the page-vs-transform branch
                    // below locks on maxPointers rather than the current frame's count.
                    pinchMode == ViewerPinchMode.PANEL_SHORTCUTS && maxPointers >= 2 -> {
                        if (pointersNow >= 2 && zoomChange > 0f) panelPinchLog += ln(zoomChange)
                    }
                    // One finger, not zoomed: this is a page turn, and the image must not move
                    // with it -- the photo slides only when there is something to slide within.
                    maxPointers == 1 && !zoomed -> pagingTravel += panChange.x
                    else -> onTransform(zoomChange, panChange, rotationChange)
                }
                event.changes.forEach { if (it.positionChanged()) it.consume() }
            }
        } while (event.changes.any { it.pressed })

        if (pastSlop && maxPointers == 1 && abs(pagingTravel) >= SWIPE_THRESHOLD_PX) {
            // Drag left => the next photo comes in from the right.
            onPage(pagingTravel < 0f)
        }
        if (pinchMode == ViewerPinchMode.PANEL_SHORTCUTS && maxPointers >= 2) {
            resolvePinchDirection(panelPinchLog)?.let(onPinch)
        }
        onGestureEnd()
    }
}

/** Which panel a [ViewerPinchMode.PANEL_SHORTCUTS] pinch opens. */
internal enum class PinchDirection { IN, OUT }

/**
 * Resolves one whole PANEL_SHORTCUTS gesture's accumulated log-scale pinch into a direction, or
 * null if it never crossed [threshold] either way -- pure, so this judgement call can be checked
 * without a live gesture, the same split [com.fotoxplorr.app.adaptive.pinchStep] makes
 * between its own pure arithmetic and the pointer-input code that feeds it.
 *
 * Reuses [PINCH_STEP_THRESHOLD] rather than inventing a second "how much pinch counts as
 * deliberate, not twitchy" number for what is, underneath, the exact same judgement call the
 * gallery's own zoom rungs already make -- see that constant's own doc for the reasoning.
 *
 * Negative accumulated log (fingers moved together, net, across the gesture) is
 * [PinchDirection.IN] -- the owner's own naming, and the plain-English one: pinching your fingers
 * together IS "pinch in". Positive (fingers spread apart) is [PinchDirection.OUT].
 */
internal fun resolvePinchDirection(
    accumulatedLogZoom: Float,
    threshold: Float = PINCH_STEP_THRESHOLD,
): PinchDirection? = when {
    accumulatedLogZoom <= -threshold -> PinchDirection.IN
    accumulatedLogZoom >= threshold -> PinchDirection.OUT
    else -> null
}

/**
 * Squares a free rotation up to the nearest quarter turn, normalised to 0/90/180/270.
 *
 * Pure so the wrap-around cases can be asserted: the interesting ones are negative angles and
 * anything past a full turn, where a naive round-to-90 leaves 350 degrees sitting at 360 rather
 * than at 0 and the photo then animates the long way round on the next gesture.
 */
internal fun snapRotation(degrees: Float): Float {
    val snapped = (Math.round(degrees / 90f) * 90).toFloat()
    val wrapped = snapped % 360f
    val positive = if (wrapped < 0f) wrapped + 360f else wrapped
    // `%` returns -0.0 for exact negative multiples of 360, and -0.0 is NOT equal to 0.0 once
    // boxed (Float.equals compares bit patterns), so an unnormalised result can silently fail a
    // set-membership or map-key check even though it draws identically. Adding zero canonicalises
    // it: -0.0 + 0.0 is +0.0.
    return positive + 0f
}

/**
 * The only thing that draws over the photo, and only when the chrome is asked for: which shot
 * this is, the way out, and whether it is a favourite.
 *
 * What it replaces was a full-width 78%-opaque plate carrying a filename, a counter and nine
 * text buttons, present by default.
 *
 * [onToggleFavorite] null leaves the heart out (a photo opened from another app has no catalogue
 * entry to mark); see [ViewerChromePolicy.favouriteShown]. [transparency] null leaves out the
 * background button, which only a photo with transparency gets
 * ([ViewerChromePolicy.transparencyControlShown]).
 */
@Composable
private fun ViewerPositionChip(
    asset: MediaAsset,
    position: Int,
    total: Int,
    onClose: () -> Unit,
    isFavorite: Boolean,
    onToggleFavorite: (() -> Unit)?,
    transparency: TransparencyBackground?,
    onCycleTransparency: () -> Unit,
    onSelectText: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.padding(8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        IconButton(
            onClick = onClose,
            // 48dp, not the 36dp this used to be clipped to: below the platform's own minimum
            // touch target, a close button in the corner of a full-bleed photo is exactly the
            // kind of tap that misses.
            modifier = Modifier
                .background(Color.Black.copy(alpha = 0.55f), CircleShape)
                .size(48.dp),
        ) {
            Icon(Icons.Outlined.Close, contentDescription = "Close", tint = Color.White)
        }
        Text(
            text = "$position / $total",
            color = Color.White,
            style = MaterialTheme.typography.labelLarge,
            modifier = Modifier
                .background(Color.Black.copy(alpha = 0.55f), CircleShape)
                .padding(horizontal = 12.dp, vertical = 8.dp),
        )
        if (onToggleFavorite != null) {
            FavouriteHeart(assetKey = asset.id, isFavorite = isFavorite, onToggle = onToggleFavorite)
        }
        if (transparency != null) {
            TransparencyButton(current = transparency, onCycle = onCycleTransparency)
        }
        if (onSelectText != null) {
            // The word goes when the transparency button is also here, to keep the row inside a
            // narrow phone; the icon still carries the label for a screen reader.
            SelectTextChip(labelled = transparency == null, onClick = onSelectText)
        }
    }
}

/** The chip that opens Select text: an icon and, where the row has room, its name. */
@Composable
private fun SelectTextChip(labelled: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
            .clip(CircleShape)
            .background(Color.Black.copy(alpha = 0.55f))
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
    ) {
        Icon(
            Icons.Outlined.TextFields,
            contentDescription = if (labelled) null else SELECT_TEXT_LABEL,
            tint = Color.White,
            modifier = Modifier.size(20.dp),
        )
        if (labelled) {
            Text(text = SELECT_TEXT_LABEL, color = Color.White, style = MaterialTheme.typography.labelLarge)
        }
    }
}

/** What the chip, the room's row and the toolbar's entry are called. */
internal const val SELECT_TEXT_LABEL = "Select text"

/**
 * The heart that marks the photo on view: filled and in the accent when it is a favourite,
 * outlined and white when it is not. The state is in the shape as well as the colour, and in the
 * semantics (a stable "Favourite" label with the state described separately, so TalkBack says
 * "Favourite, Favourited" or "Favourite, Not a favourite" rather than re-wording the action).
 *
 * Pops once when it turns on. The pop is skipped when the chrome comes up on a photo that already
 * is a favourite and when the page changes, which is why the last-seen state is keyed on
 * [assetKey].
 */
@Composable
private fun FavouriteHeart(assetKey: Any, isFavorite: Boolean, onToggle: () -> Unit) {
    val pop = remember { Animatable(1f) }
    var seen by remember(assetKey) { mutableStateOf(isFavorite) }
    LaunchedEffect(isFavorite) {
        if (isFavorite && !seen) {
            pop.animateTo(1.25f, tween(durationMillis = 90))
            pop.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy))
        }
        seen = isFavorite
    }
    IconButton(
        onClick = onToggle,
        modifier = Modifier
            .background(Color.Black.copy(alpha = 0.55f), CircleShape)
            .size(48.dp)
            .testTag(FAVOURITE_HEART_TAG)
            .semantics { stateDescription = ViewerChromePolicy.favouriteStateDescription(isFavorite) },
    ) {
        Icon(
            imageVector = favouriteGlyph(isFavorite),
            contentDescription = "Favourite",
            tint = if (isFavorite) MaterialTheme.colorScheme.primary else Color.White,
            modifier = Modifier.graphicsLayer {
                scaleX = pop.value
                scaleY = pop.value
            },
        )
    }
}

/**
 * The button that cycles what shows behind a see-through photo (grid, white, black). Its glyph is
 * a swatch of the current choice; its label says the choice and what a tap does.
 */
@Composable
private fun TransparencyButton(current: TransparencyBackground, onCycle: () -> Unit) {
    IconButton(
        onClick = onCycle,
        modifier = Modifier
            .background(Color.Black.copy(alpha = 0.55f), CircleShape)
            .size(48.dp)
            .testTag(TRANSPARENCY_BUTTON_TAG)
            .semantics { contentDescription = ViewerChromePolicy.transparencyControlDescription(current) },
    ) {
        TransparencySwatch(current, Modifier.size(24.dp))
    }
}

/** The test tag on the chrome row's favourite heart. */
internal const val FAVOURITE_HEART_TAG = "viewer-favourite-heart"

/**
 * The heart glyph for a favourite state: the solid heart when it is one, the outline when not.
 * The same pair as the actions room's Favourite row. Note that in the outlined theme it is
 * `Favorite` that is the solid heart and `FavoriteBorder` the outline, which is the opposite of
 * what the names suggest; `ViewerHeartTest` renders both so a library change cannot quietly turn
 * the state back into a tint alone.
 */
internal fun favouriteGlyph(isFavorite: Boolean): ImageVector =
    if (isFavorite) Icons.Outlined.Favorite else Icons.Outlined.FavoriteBorder

/**
 * The zoom navigator, to the owner's reference: bottom-left, a translucent light-blue rectangle
 * the shape of the whole image with NO border, and inside it a solid blue filled rectangle for the
 * part of the image the screen currently shows. [ZoomViewport.fractions] is the maths; it is
 * evaluated inside the draw lambda from the live `scale`/`offset` providers, so a pan re-draws the
 * viewport rectangle every frame with no recomposition and no lag behind the finger.
 *
 * The maths assumes [MediaImage] is laid out to fill the container (ContentScale.Fit, centred)
 * and that the pinch-zoom graphicsLayer scales/translates about that same centre -- true for how
 * this screen drives `scale`/`offsetX`/`offsetY` above.
 */
@Composable
internal fun ZoomMinimap(
    asset: MediaAsset,
    scale: () -> Float,
    offsetX: () -> Float,
    offsetY: () -> Float,
    containerSize: IntSize,
    modifier: Modifier = Modifier,
) {
    if (containerSize.width <= 0 || containerSize.height <= 0) return
    val (boxWidthDp, boxHeightDp) = ZoomViewport.boxSizeDp(asset.width, asset.height, MINIMAP_LONG_EDGE_DP)
    Box(
        modifier = modifier
            .size(width = boxWidthDp.dp, height = boxHeightDp.dp)
            .drawBehind {
                drawRect(MINIMAP_FIELD)
                // The inline form: four floats handed to the block, no object per frame.
                ZoomViewport.withFractions(
                    imageWidth = asset.width,
                    imageHeight = asset.height,
                    containerWidth = containerSize.width.toFloat(),
                    containerHeight = containerSize.height.toFloat(),
                    scale = scale(),
                    offsetX = offsetX(),
                    offsetY = offsetY(),
                ) { leftFraction, topFraction, rightFraction, bottomFraction ->
                    val minimumPx = 2.dp.toPx()
                    val left = (leftFraction * size.width).coerceAtMost(size.width - minimumPx)
                    val top = (topFraction * size.height).coerceAtMost(size.height - minimumPx)
                    val right = (rightFraction * size.width).coerceAtLeast(left + minimumPx)
                    val bottom = (bottomFraction * size.height).coerceAtLeast(top + minimumPx)
                    drawRect(
                        color = MINIMAP_VIEWPORT,
                        topLeft = Offset(left, top),
                        size = Size(right - left, bottom - top),
                    )
                }
            },
    )
}

// Fixed on purpose (reference design): the zoom navigator's blues are specified by the owner's
// reference, not the accent.
/** The navigator's field: light blue at about half strength, no border -- the reference's look. */
private val MINIMAP_FIELD = Color(0xFF9DB8FF).copy(alpha = 0.55f)
/** The visible viewport: solid blue, filled. */
private val MINIMAP_VIEWPORT = Color(0xFF5A8BFF)
private const val MINIMAP_LONG_EDGE_DP = 82f
private const val MINIMAP_SCALE_THRESHOLD = 1.05f
private val MINIMAP_INSET_START = 18.dp
private val MINIMAP_INSET_BOTTOM = 16.dp

/** How long the details room must sit fully open before it counts as settled. */
private const val SETTLE_DEBOUNCE_MILLIS = 160L

/** The map's growth out of the plate, and back. Eased, no overshoot -- a place you arrive at. */
private val EXPAND_SPEC = tween<Float>(durationMillis = 360, easing = FastOutSlowInEasing)

private const val SWIPE_THRESHOLD_PX = 180f

private const val MIN_SCALE = 1f
private const val MAX_SCALE = 6f
