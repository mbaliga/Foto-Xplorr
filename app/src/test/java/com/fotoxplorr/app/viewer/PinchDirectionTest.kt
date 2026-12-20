package com.fotoxplorr.app.viewer

import com.asystemofcells.zoomladder.PINCH_STEP_THRESHOLD
import com.asystemofcells.zoomladder.PinchDirection
import com.asystemofcells.zoomladder.resolvePinchDirection
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import kotlin.math.ln

/**
 * [ViewerPinchMode.PANEL_SHORTCUTS]'s own judgement call: once a whole gesture's log-scale pinch
 * is in, which panel (if any) it means.
 *
 * The judgement itself now lives in the shared zoom ladder (`com.asystemofcells:zoom-ladder`, whose
 * own `PinchTest` covers it in full). This keeps the few cases the viewer depends on pinned HERE,
 * so a change to the shared rule that would swap which panel a pinch opens fails in this repo too:
 * fingers together (the old "pinch IN") open the details, fingers apart (the old "OUT") the actions.
 * The pointer-input loop that feeds it is not exercised (see `detectViewerGestures`'s own doc).
 */
class PinchDirectionTest {

    @Test
    fun `fingers moved together nets a negative log and means TOGETHER, the details panel`() {
        // ln(0.5) is well past the threshold in the negative direction.
        assertEquals(PinchDirection.TOGETHER, resolvePinchDirection(ln(0.5f)))
    }

    @Test
    fun `fingers spread apart nets a positive log and means APART, the actions panel`() {
        assertEquals(PinchDirection.APART, resolvePinchDirection(ln(2f)))
    }

    @Test
    fun `a pinch too small to cross the threshold either way means nothing`() {
        assertNull(resolvePinchDirection(0f))
        assertNull(resolvePinchDirection(PINCH_STEP_THRESHOLD * 0.5f))
        assertNull(resolvePinchDirection(-PINCH_STEP_THRESHOLD * 0.5f))
    }

    @Test
    fun `crossing the threshold exactly counts, in both directions`() {
        assertEquals(PinchDirection.APART, resolvePinchDirection(PINCH_STEP_THRESHOLD))
        assertEquals(PinchDirection.TOGETHER, resolvePinchDirection(-PINCH_STEP_THRESHOLD))
    }

    @Test
    fun `the viewer's threshold is the gallery's, unchanged at 0_22`() {
        assertEquals(0.22f, PINCH_STEP_THRESHOLD, 0f)
    }
}
