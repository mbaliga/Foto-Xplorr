package com.fotoxplorr.app.spatial

import android.location.LocationManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The compass asks for an approximate position only, from a provider that will answer without the precise permission. */
class ApproximateLocationTest {

    private val everything: (String) -> Boolean = { true }

    @Test
    fun `the network provider comes first on every version`() {
        listOf(26, 30, 31, 36).forEach { sdk ->
            assertEquals(LocationManager.NETWORK_PROVIDER, approximateLocationProvider(sdk, everything))
        }
    }

    @Test
    fun `without a network provider only Android 12 and later have another to ask`() {
        val noNetwork: (String) -> Boolean = { it != LocationManager.NETWORK_PROVIDER }
        assertNull(approximateLocationProvider(30, noNetwork))
        assertEquals(LocationManager.FUSED_PROVIDER, approximateLocationProvider(31, noNetwork))
        assertEquals(LocationManager.GPS_PROVIDER, approximateLocationProvider(31) { it == LocationManager.GPS_PROVIDER })
    }

    @Test
    fun `location switched off gives no provider`() {
        assertNull(approximateLocationProvider(36) { false })
    }

    @Test
    fun `the manifest asks for approximate and never for precise location`() {
        val manifest = listOf(File("src/main/AndroidManifest.xml"), File("app/src/main/AndroidManifest.xml"))
            .first { it.isFile }.readText()
        assertTrue("android.permission.ACCESS_COARSE_LOCATION" in manifest)
        assertFalse("android.permission.ACCESS_FINE_LOCATION" in manifest)
    }
}
