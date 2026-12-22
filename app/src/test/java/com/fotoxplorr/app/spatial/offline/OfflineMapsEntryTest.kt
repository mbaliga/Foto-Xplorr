package com.fotoxplorr.app.spatial.offline

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.fotoxplorr.app.BuildConfig
import com.fotoxplorr.app.basemap.MapFileCopy
import com.fotoxplorr.app.gallery.GalleryPreferencesState
import com.fotoxplorr.app.gallery.SettingsTab
import com.fotoxplorr.app.gallery.SettingsTabsRoom
import com.fotoxplorr.app.render.emptyState
import com.fotoxplorr.app.render.noOpActions
import com.fotoxplorr.app.ui.FotoXplorrTheme
import com.fotoxplorr.app.ui.PaneScaffold
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeFalse
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The Settings > Data row for Offline maps and the sheet it opens, in whichever build this runs in.
 * Composition only: Robolectric proves the row is there and opens something, not how it looks.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w440dp-h956dp-xhdpi")
class OfflineMapsEntryTest {

    @get:Rule
    val compose = createComposeRule()

    private fun dataTab() {
        compose.setContent {
            FotoXplorrTheme(GalleryPreferencesState()) {
                Box(Modifier.fillMaxSize().background(Color.Black)) {
                    PaneScaffold(title = "Settings", onBack = {}) {
                        SettingsTabsRoom(
                            state = emptyState(),
                            actions = noOpActions(),
                            onOpenLegacyScreen = {},
                            onOpenSupport = {},
                            onOpenMoreApps = {},
                            initialTab = SettingsTab.DATA,
                            showHeader = false,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }

    @Test
    fun `the Connect build's data tab has the Offline maps row with its caption`() {
        assumeTrue(BuildConfig.NETWORK_FEATURES)
        dataTab()
        compose.onNodeWithText(OfflineMapsCopy.ROW_LABEL).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(OfflineMapsCopy.ROW_CAPTION).performScrollTo().assertIsDisplayed()
    }

    @Test
    fun `a tap on the row opens the pane and nothing else`() {
        assumeTrue(BuildConfig.NETWORK_FEATURES)
        dataTab()
        compose.onNodeWithText(OfflineMapsCopy.ROW_LABEL).performScrollTo().performClick()
        compose.waitForIdle()
        // The row's label and the pane's title.
        assertTrue(compose.onAllNodesWithText(OfflineMapsCopy.ROW_LABEL).fetchSemanticsNodes().size >= 2)
    }

    @Test
    fun `the Offline build offers a map file to import and no row it cannot honour`() {
        assumeFalse(BuildConfig.NETWORK_FEATURES)
        dataTab()
        compose.onNodeWithText(MapFileCopy.IMPORT).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(OfflineMapsCopy.ROW_LABEL).assertDoesNotExist()
        compose.onNodeWithText(OfflineMapsCopy.STUB_ROW).assertDoesNotExist()
    }
}
