package com.fotoxplorr.core.formats.probe

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class DateInNameTest {
    private val atFive = 1_725_123_909_000L   // 2024-08-31 17:05:09
    private val noon = 1_725_105_600_000L

    @Test
    fun namesThatCarryADateAndATime() {
        for (name in listOf(
            "IMG_20240831_170509.jpg", "VID_20240831_170509123.mp4", "Screenshot_2024-08-31-17-05-09.png",
            "Screenshot from 2024-08-31 17-05-09.png", "Screenshot 2024-08-31 at 17.05.09.png", "2024-08-31 17.05.09.jpg",
        )) assertEquals(atFive, DateInName.localMillis(name), name)
    }

    @Test
    fun namesThatCarryOnlyADay() {
        for (name in listOf("IMG-20240831-WA0003.jpg", "2024-08-31.png", "scan 2024.08.31 final.tif", "IMG_20240831_999999.jpg"))
            assertEquals(noon, DateInName.localMillis(name), name)
    }

    @Test
    fun digitsThatAreNotADate() {
        for (name in listOf("IMG_1234.jpg", "20241399.jpg", "120240831.jpg", "202408311.jpg", "19700101.jpg", "2024-0831.jpg", "DSC02024.ARW", "a.jpg"))
            assertNull(DateInName.localMillis(name), name)
    }
}
