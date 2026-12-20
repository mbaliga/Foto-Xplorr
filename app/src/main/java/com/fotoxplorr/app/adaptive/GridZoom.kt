package com.fotoxplorr.app.adaptive

import com.asystemofcells.zoomladder.LadderStep
import com.asystemofcells.zoomladder.Rung
import com.asystemofcells.zoomladder.RungKind
import com.asystemofcells.zoomladder.ZoomLadder

/**
 * The gallery's zoom as ONE ordered list of rungs, mapped onto the constellation's shared pinch
 * ladder (`com.asystemofcells:zoom-ladder`, from the `shared-libraries` submodule).
 *
 * The owner's ask (#21) was one continuous grid, not a set of views: a grid of 1, 2, 3, 4, 5 or 6
 * columns, and past the sparsest of those the same grid turns into postage stamps grouped by month,
 * still one long scroll. So the rungs are just numbers. Rungs `1..6` are the column count and rung
 * [ZOOM_RUNG_STAMPS] is the stamp view, whose own column count depends on the window's width (see
 * [stampAcross]). Zooming out is always "the next rung up", zooming in "the next rung down", for
 * every rung alike.
 *
 * The pinch ARITHMETIC (the `ln`-scale accumulator, its 0.22 step, the residual carried between
 * frames, the two closed ends that discard motion pushed against them, the density button's wrap)
 * used to live here and now lives in the shared `ZoomLadder`, which Fylz and the music player use
 * too, so a pinch feels the same in every app (owner, 2026-12-20: the pinch model "should be used
 * for Fotoz as well" and belongs in the shared libraries). What stays here is Fotoz's own: which
 * rungs exist, the stamp geometry, the picker's cap and the labels.
 *
 * The stored preference stays the 1-based rung (`gridZoomRung`, 1..7) it always was, so no
 * preference migration: the ladder's index is simply `rung - 1` ([zoomIndexOf] / [zoomRungAt]).
 *
 * Pure Kotlin on purpose (like [galleryShortcutFor]): the mapping into Compose types -- the pointer
 * stream, the window width in dp -- happens at the call sites, so everything here is checked by a
 * plain JVM test.
 */
const val ZOOM_RUNG_MIN = 1

/** The widest of the plain column grids. Also the widest the photo picker and a masonry grid go. */
const val ZOOM_RUNG_LAST_GRID = 6

/** The stamp view: one tiny stamp per photo, grouped under a header per month. The last rung. */
const val ZOOM_RUNG_STAMPS = 7

/** Three columns, the same density the grid has always opened at. */
const val DEFAULT_ZOOM_RUNG = 3

/** The most tiles ever drawn across one row of stamps, however wide the window. */
private const val STAMPS_ACROSS_MIN = 8
private const val STAMPS_ACROSS_MAX = 24

/**
 * The gallery's rungs on the shared ladder, most zoomed-in first: `columns-1` .. `columns-6`, then
 * `stamps`. Every rung is a [RungKind.GRID] (the stamps are the same grid at its densest), so the
 * kinds are in the shared model's canonical order. The payload is Fotoz's own rung number, so
 * `rungs[i].payload == zoomRungAt(i)`.
 */
val GALLERY_ZOOM_LADDER: ZoomLadder<Int> = ZoomLadder(
    (ZOOM_RUNG_MIN..ZOOM_RUNG_STAMPS).map { rung ->
        Rung(
            key = if (isStampRung(rung)) "stamps" else "columns-$rung",
            kind = RungKind.GRID,
            payload = rung,
            label = zoomRungLabel(rung),
        )
    },
)

/** Fotoz's 1-based rung as an index on [GALLERY_ZOOM_LADDER] (clamped to the ladder). */
fun zoomIndexOf(rung: Int): Int = GALLERY_ZOOM_LADDER.clamp(rung - ZOOM_RUNG_MIN)

/** An index on [GALLERY_ZOOM_LADDER] back to Fotoz's 1-based rung (clamped to the ladder). */
fun zoomRungAt(index: Int): Int = GALLERY_ZOOM_LADDER.clamp(index) + ZOOM_RUNG_MIN

/**
 * The reachable part of the ladder for a grid whose last rung is [maxRung]: [ZOOM_RUNG_STAMPS] for
 * the main grid, [ZOOM_RUNG_LAST_GRID] where there are no stamps (a masonry grid, the photo picker).
 */
fun galleryZoomRange(maxRung: Int = ZOOM_RUNG_STAMPS): IntRange =
    0..zoomIndexOf(maxRung.coerceIn(ZOOM_RUNG_MIN, ZOOM_RUNG_STAMPS))

/**
 * One pinch frame on the gallery's ladder, in Fotoz's rung numbers: [rung] and the unspent
 * [residual] in, the shared [LadderStep] out (its `index` is a ladder index; [zoomRungAt] turns it
 * back into a rung). Positive [LadderStep.moved] is zooming out (more columns, then Stamps).
 */
fun galleryPinch(rung: Int, residual: Float, scaleFactor: Float, maxRung: Int = ZOOM_RUNG_STAMPS): LadderStep =
    GALLERY_ZOOM_LADDER.pinch(zoomIndexOf(rung), residual, scaleFactor, galleryZoomRange(maxRung))

/** [rung] moved by [delta] rungs (positive zooms out), held inside `1..maxRung`. */
fun galleryStep(rung: Int, delta: Int, maxRung: Int = ZOOM_RUNG_STAMPS): Int =
    zoomRungAt(GALLERY_ZOOM_LADDER.step(zoomIndexOf(rung), delta, galleryZoomRange(maxRung)))

/**
 * The next rung out, wrapping from the last one back to the first -- what the density button does,
 * since a button has no gesture to go back with.
 */
fun galleryWrapOut(rung: Int, maxRung: Int = ZOOM_RUNG_STAMPS): Int =
    zoomRungAt(GALLERY_ZOOM_LADDER.wrapOut(zoomIndexOf(rung), galleryZoomRange(maxRung)))

/** Whether [rung] is the stamp view. */
fun isStampRung(rung: Int): Boolean = rung >= ZOOM_RUNG_STAMPS

/** How many tiles sit across one row at [rung]; [stampAcross] is the stamp view's own count. */
fun columnsAcross(rung: Int, stampAcross: Int): Int =
    if (isStampRung(rung)) stampAcross.coerceAtLeast(1) else rung.coerceIn(ZOOM_RUNG_MIN, ZOOM_RUNG_LAST_GRID)

/**
 * How many stamps fit across [widthDp], each about [targetTileDp] wide with [gutterDp] between,
 * held to `8..24` so a narrow window still reads as a sheet of stamps and a very wide one does not
 * turn them to dust. Width in dp, not px, so the answer is the same on every screen density.
 */
fun stampAcross(widthDp: Float, targetTileDp: Float = 36f, gutterDp: Float = 4f): Int {
    if (!widthDp.isFinite() || widthDp <= 0f) return STAMPS_ACROSS_MIN
    val fit = ((widthDp + gutterDp) / (targetTileDp + gutterDp)).toInt()
    return fit.coerceIn(STAMPS_ACROSS_MIN, STAMPS_ACROSS_MAX)
}

/** The columns the photo picker draws for a stored rung: the stamp view is not offered there. */
fun pickerColumnsFor(rung: Int): Int = rung.coerceIn(ZOOM_RUNG_MIN, ZOOM_RUNG_LAST_GRID)

/**
 * A stored column count from before the rungs, as a rung. The old range was 2..7: 2 to 6 are the
 * same rung, and a 7 becomes 6 rather than Stamps, so nobody's grid changes structure under them
 * on the update.
 */
fun zoomRungFromLegacyColumns(columns: Int): Int = columns.coerceIn(ZOOM_RUNG_MIN, ZOOM_RUNG_LAST_GRID)

/** What a screen reader and a stepper say for [rung]: "1 column", "3 columns", "Stamps". */
fun zoomRungLabel(rung: Int): String = when {
    isStampRung(rung) -> "Stamps"
    rung <= ZOOM_RUNG_MIN -> "1 column"
    else -> "${rung.coerceAtMost(ZOOM_RUNG_LAST_GRID)} columns"
}

/** The short form for a stepper's value: "3" or "Stamps". */
fun zoomRungValue(rung: Int): String =
    if (isStampRung(rung)) "Stamps" else rung.coerceIn(ZOOM_RUNG_MIN, ZOOM_RUNG_LAST_GRID).toString()
