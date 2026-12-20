package com.fotoxplorr.app.adaptive

import com.asystemofcells.zoomladder.PINCH_STEP_THRESHOLD
import com.asystemofcells.zoomladder.RungKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.ln

/**
 * The gallery's zoom rungs as they sit on the shared pinch ladder (`com.asystemofcells:zoom-ladder`),
 * the button's and the keys' stepping, and the stamp view's width-driven count.
 *
 * The ladder's own arithmetic (threshold, residual, closed ends, wrap) is tested in full by the
 * shared module's `ZoomLadderTest` / `PinchTest`. What is checked here is Fotoz's MAPPING onto it --
 * the rung numbers the stored preference keeps, the masonry/picker cap, the labels -- plus the few
 * whole-gesture behaviours the gallery promises, run through that mapping, so a change on either
 * side that would change how a pinch feels in the gallery fails in this repo.
 */
class GridZoomTest {

    // ---- the gallery's ladder ----

    @Test
    fun `the ladder is one to six columns then the stamps, most zoomed-in first`() {
        assertEquals(ZOOM_RUNG_STAMPS, GALLERY_ZOOM_LADDER.size)
        assertEquals((ZOOM_RUNG_MIN..ZOOM_RUNG_STAMPS).toList(), GALLERY_ZOOM_LADDER.rungs.map { it.payload })
        assertEquals(
            listOf("columns-1", "columns-2", "columns-3", "columns-4", "columns-5", "columns-6", "stamps"),
            GALLERY_ZOOM_LADDER.rungs.map { it.key },
        )
        assertTrue(GALLERY_ZOOM_LADDER.rungs.all { it.kind == RungKind.GRID })
        assertTrue(GALLERY_ZOOM_LADDER.kindsInCanonicalOrder)
        for (rung in ZOOM_RUNG_MIN..ZOOM_RUNG_STAMPS) {
            assertEquals(zoomRungLabel(rung), GALLERY_ZOOM_LADDER.rungs[zoomIndexOf(rung)].label)
        }
    }

    @Test
    fun `a stored rung is the ladder index plus one, so no stored preference changes`() {
        for (rung in ZOOM_RUNG_MIN..ZOOM_RUNG_STAMPS) {
            assertEquals(rung - 1, zoomIndexOf(rung))
            assertEquals(rung, zoomRungAt(zoomIndexOf(rung)))
        }
        // Out-of-range stored values are held to the ends rather than throwing.
        assertEquals(0, zoomIndexOf(-3))
        assertEquals(GALLERY_ZOOM_LADDER.lastIndex, zoomIndexOf(99))
        assertEquals(ZOOM_RUNG_MIN, zoomRungAt(-1))
        assertEquals(ZOOM_RUNG_STAMPS, zoomRungAt(99))
    }

    @Test
    fun `a grid without stamps reaches only the column rungs`() {
        assertEquals(0..zoomIndexOf(ZOOM_RUNG_STAMPS), galleryZoomRange())
        assertEquals(0..zoomIndexOf(ZOOM_RUNG_LAST_GRID), galleryZoomRange(ZOOM_RUNG_LAST_GRID))
    }

    // ---- pinch accumulation, through the mapping ----

    @Test
    fun `a small pinch well under the threshold changes nothing and just charges the residual`() {
        val result = galleryPinch(rung = 3, residual = 0f, scaleFactor = 1.02f)
        assertEquals(3, zoomRungAt(result.index))
        assertEquals(0, result.moved)
        assertTrue("expected a nonzero charge but got ${result.residual}", result.residual != 0f)
    }

    @Test
    fun `crossing the threshold steps exactly one rung and keeps the leftover`() {
        // ln(1.30) is past PINCH_STEP_THRESHOLD, so this steps once towards fewer columns and
        // keeps only the part of the motion the one step did not consume.
        val result = galleryPinch(rung = 4, residual = 0f, scaleFactor = 1.30f)
        assertEquals(3, zoomRungAt(result.index))
        assertEquals(-1, result.moved)
        assertEquals(-(ln(1.30f) - PINCH_STEP_THRESHOLD), result.residual, 1e-4f)
    }

    @Test
    fun `spreading fingers zooms in to fewer columns and pinching together zooms out`() {
        assertEquals(2, zoomRungAt(galleryPinch(3, 0f, 1.5f).index))
        assertEquals(4, zoomRungAt(galleryPinch(3, 0f, 1f / 1.5f).index))
    }

    @Test
    fun `pinching out from the sparsest column grid reaches the stamps and back`() {
        assertEquals(ZOOM_RUNG_STAMPS, zoomRungAt(galleryPinch(ZOOM_RUNG_LAST_GRID, 0f, 1f / 1.5f).index))
        val first = galleryPinch(ZOOM_RUNG_STAMPS, 0f, 1.30f)
        assertEquals(ZOOM_RUNG_LAST_GRID, zoomRungAt(first.index))
        val second = galleryPinch(zoomRungAt(first.index), first.residual, 1.30f)
        assertEquals(ZOOM_RUNG_LAST_GRID - 1, zoomRungAt(second.index))
    }

    @Test
    fun `one very large pinch walks through every rung in a single call`() {
        assertEquals(ZOOM_RUNG_STAMPS, zoomRungAt(galleryPinch(ZOOM_RUNG_MIN, 0f, 0.001f).index))
        assertEquals(ZOOM_RUNG_MIN, zoomRungAt(galleryPinch(ZOOM_RUNG_STAMPS, 0f, 1000f).index))
    }

    @Test(expected = IllegalArgumentException::class)
    fun `a non-positive scale factor is rejected`() {
        galleryPinch(3, 0f, 0f)
    }

    @Test
    fun `the rungs do not step past either closed end and nothing is banked there`() {
        val overPinched = galleryPinch(ZOOM_RUNG_STAMPS, 0f, 0.01f)
        assertEquals(ZOOM_RUNG_STAMPS, zoomRungAt(overPinched.index))
        assertEquals(0f, overPinched.residual, 1e-6f)
        val overSpread = galleryPinch(ZOOM_RUNG_MIN, 0f, 100f)
        assertEquals(ZOOM_RUNG_MIN, zoomRungAt(overSpread.index))
        assertEquals(0f, overSpread.residual, 1e-6f)
    }

    @Test
    fun `a grid without stamps stops at the sparsest column grid`() {
        val atTheEnd = galleryPinch(ZOOM_RUNG_LAST_GRID, 0f, 0.1f, maxRung = ZOOM_RUNG_LAST_GRID)
        assertEquals(ZOOM_RUNG_LAST_GRID, zoomRungAt(atTheEnd.index))
        assertEquals(0f, atTheEnd.residual, 1e-6f)
        // A rung left over from a grid that did have stamps is pulled back inside the range.
        val pulledIn = galleryPinch(ZOOM_RUNG_STAMPS, 0f, 1f, maxRung = ZOOM_RUNG_LAST_GRID)
        assertEquals(ZOOM_RUNG_LAST_GRID, zoomRungAt(pulledIn.index))
    }

    @Test
    fun `a finger resting on a boundary does not flicker`() {
        var step = galleryPinch(3, 0f, 0.78f)
        assertEquals(4, zoomRungAt(step.index))
        repeat(10) {
            step = galleryPinch(zoomRungAt(step.index), step.residual, 1.03f)
            step = galleryPinch(zoomRungAt(step.index), step.residual, 1f / 1.03f)
        }
        assertEquals(4, zoomRungAt(step.index))
    }

    // ---- the button and the keys ----

    @Test
    fun `the density button wraps from the stamps back to one column`() {
        assertEquals(2, galleryWrapOut(1))
        assertEquals(ZOOM_RUNG_STAMPS, galleryWrapOut(ZOOM_RUNG_LAST_GRID))
        assertEquals(ZOOM_RUNG_MIN, galleryWrapOut(ZOOM_RUNG_STAMPS))
    }

    @Test
    fun `the density button on a grid without stamps wraps after the sparsest column grid`() {
        assertEquals(ZOOM_RUNG_MIN, galleryWrapOut(ZOOM_RUNG_LAST_GRID, maxRung = ZOOM_RUNG_LAST_GRID))
        assertEquals(ZOOM_RUNG_MIN, galleryWrapOut(ZOOM_RUNG_STAMPS, maxRung = ZOOM_RUNG_LAST_GRID))
    }

    @Test
    fun `a key step clamps at both ends rather than wrapping`() {
        assertEquals(ZOOM_RUNG_MIN, galleryStep(ZOOM_RUNG_MIN, -1))
        assertEquals(ZOOM_RUNG_STAMPS, galleryStep(ZOOM_RUNG_STAMPS, 1))
        assertEquals(4, galleryStep(3, 1))
        assertEquals(ZOOM_RUNG_LAST_GRID, galleryStep(ZOOM_RUNG_LAST_GRID, 1, maxRung = ZOOM_RUNG_LAST_GRID))
    }

    @Test
    fun `zooming in by key from a stored stamps rung on a grid without stamps moves one visible rung`() {
        // The stored Stamps rung is drawn as 6 columns there; one step in now lands on 5 (the old
        // stepRung went 7 -> 6, which looked like nothing happening).
        assertEquals(ZOOM_RUNG_LAST_GRID - 1, galleryStep(ZOOM_RUNG_STAMPS, -1, maxRung = ZOOM_RUNG_LAST_GRID))
    }

    // ---- columns, stamps and labels ----

    @Test
    fun `rungs one to six are their own column count and the stamps take the width-driven count`() {
        for (rung in 1..6) assertEquals(rung, columnsAcross(rung, stampAcross = 11))
        assertEquals(11, columnsAcross(ZOOM_RUNG_STAMPS, stampAcross = 11))
    }

    @Test
    fun `the stamp count follows the width and stays between eight and twenty four`() {
        // (360 + 4) / (36 + 4) = 9.1
        assertEquals(9, stampAcross(360f))
        assertEquals(8, stampAcross(200f))
        assertEquals(24, stampAcross(1600f))
        assertEquals(8, stampAcross(0f))
        assertEquals(8, stampAcross(Float.NaN))
    }

    @Test
    fun `a wider window never gets fewer stamps across`() {
        var previous = 0
        for (width in 100..1800 step 50) {
            val count = stampAcross(width.toFloat())
            assertTrue("at $width dp", count >= previous)
            previous = count
        }
    }

    @Test
    fun `the photo picker never shows the stamps`() {
        assertEquals(6, pickerColumnsFor(ZOOM_RUNG_STAMPS))
        assertEquals(3, pickerColumnsFor(3))
        assertEquals(1, pickerColumnsFor(0))
    }

    @Test
    fun `a stored column count becomes the same rung except that seven becomes six`() {
        for (columns in 2..6) assertEquals(columns, zoomRungFromLegacyColumns(columns))
        assertEquals(6, zoomRungFromLegacyColumns(7))
        assertEquals(1, zoomRungFromLegacyColumns(-4))
    }

    @Test
    fun `labels say the columns and name the stamps`() {
        assertEquals("1 column", zoomRungLabel(1))
        assertEquals("3 columns", zoomRungLabel(3))
        assertEquals("6 columns", zoomRungLabel(6))
        assertEquals("Stamps", zoomRungLabel(ZOOM_RUNG_STAMPS))
        assertEquals("3", zoomRungValue(3))
        assertEquals("Stamps", zoomRungValue(ZOOM_RUNG_STAMPS))
        assertFalse(isStampRung(ZOOM_RUNG_LAST_GRID))
        assertTrue(isStampRung(ZOOM_RUNG_STAMPS))
    }
}
