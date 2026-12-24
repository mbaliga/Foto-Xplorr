package com.fotoxplorr.core.formats.probe

/**
 * The date many cameras and apps put in a file's name (`IMG_20240831_170509.jpg`, `Screenshot from 2024-08-31
 * 17-05-09.png`, `IMG-20240831-WA0003.jpg`), for files whose headers say nothing. Chat apps strip a picture's
 * metadata and a copy often resets its modified time, so this is regularly the only honest date left.
 *
 * Only a real calendar date from 1990 on, standing apart from other digits, counts. With no time of day in the name it
 * is noon, which stays on the right day wherever it is read.
 */
object DateInName {
    private val date = Regex("""(?<!\d)((?:19|20)\d\d)([-_.]?)(\d\d)\2(\d\d)(?!\d)""")
    private val time = Regex("""^(?:[-_. T]|\s+at\s+){1,3}(\d\d)[-_.: ]?(\d\d)[-_.: ]?(\d\d)(?:\d{1,3})?(?!\d)""")

    /** Wall-clock milliseconds laid out as if they were UTC, the way [TakenStamp.localMillis] is; `null` when there is none. */
    fun localMillis(fileName: String): Long? {
        for (match in date.findAll(fileName)) {
            val (year, _, month, day) = match.destructured
            if (year.toInt() < 1990) continue
            val clock = time.find(fileName.substring(match.range.last + 1))?.destructured
            val withTime = clock?.let { (h, m, s) -> MediaProbe.exifMillis("$year:$month:$day $h:$m:$s") }
            (withTime ?: MediaProbe.exifMillis("$year:$month:$day 12:00:00"))?.let { return it }
        }
        return null
    }
}
