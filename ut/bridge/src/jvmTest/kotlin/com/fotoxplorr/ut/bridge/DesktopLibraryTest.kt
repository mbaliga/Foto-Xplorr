package com.fotoxplorr.ut.bridge

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import java.io.File
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** A person's folder of pictures, end to end through the calls the desktop shells make: real files, real SQLite. */
class DesktopLibraryTest {
    private lateinit var home: File
    private lateinit var pictures: File
    private var library = 0L

    @BeforeTest
    fun setUp() {
        home = Files.createTempDirectory("fotoz-desktop-test").toFile()
        pictures = File(home, "Pictures").apply { mkdirs() }
        library = open()
    }

    @AfterTest
    fun tearDown() {
        JvmBridge.close(library)
        home.deleteRecursively()
    }

    private val File.slashed get() = path.replace('\\', '/')
    private fun open() = JvmBridge.open("${home.slashed}/fotoz.db".encodeToByteArray()).also { assertNotEquals(0L, it) }
    private fun parse(bytes: ByteArray?): JsonObject = Json.parseToJsonElement(bytes!!.decodeToString()).jsonObject

    private fun scan(folder: File = pictures): JsonObject {
        val message = arrayOfNulls<ByteArray>(1)
        val status = JvmBridge.sync(library, """{"kind":"LINUX_DIR","path":"${folder.slashed}"}""".encodeToByteArray(), message)
        assertEquals(BridgeStatus.OK, status, message[0]?.decodeToString())
        return parse(message[0])
    }

    private fun page(album: String, query: String? = null, size: Int = 50, cursor: String? = null): JsonObject {
        val q = query?.let { ""","query":"$it"""" }.orEmpty()
        return parse(JvmBridge.queryPageJson(library, """{"album":"$album","pageSize":$size$q}""".encodeToByteArray(), cursor?.encodeToByteArray()))
    }
    private fun rows(album: String = "EVERYDAY", query: String? = null) = page(album, query)["rows"]!!.jsonArray.map { it.jsonObject }
    private fun names(album: String = "EVERYDAY", query: String? = null) = rows(album, query).map { it.text("displayName") }
    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content
    private fun id(name: String, album: String = "EVERYDAY") = rows(album).single { it.text("displayName") == name }.getValue("assetId").jsonPrimitive.long
    private fun op(op: String, vararg ids: Long, extra: String = "") =
        parse(JvmBridge.opsJson(library, """{"op":"$op","assetIds":[${ids.joinToString()}]$extra}""".encodeToByteArray()))
    private fun JsonObject.failures() = getValue("failed").jsonArray.map { it.jsonObject.text("reason") }

    /** A JPEG's first bytes with a date taken: enough for a header reader, and different for each [note]. */
    private fun photo(relative: String, taken: String? = null, note: String = relative): File {
        val out = java.io.ByteArrayOutputStream()
        fun marker(code: Int, body: ByteArray) {
            out.write(byteArrayOf(0xFF.toByte(), code.toByte(), ((body.size + 2) shr 8).toByte(), (body.size + 2).toByte()))
            out.write(body)
        }
        out.write(byteArrayOf(0xFF.toByte(), 0xD8.toByte()))
        if (taken != null) {
            val tiff = java.nio.ByteBuffer.allocate(64)
            tiff.put("MM".encodeToByteArray()).putShort(42).putInt(8)
            tiff.putShort(1).putShort(0x0132).putShort(2).putInt(20).putInt(30).putInt(0)
            tiff.position(30)
            tiff.put(taken.encodeToByteArray())
            marker(0xE1, "Exif\u0000\u0000".encodeToByteArray() + tiff.array())
        }
        marker(0xC0, byteArrayOf(8, 0, 30, 0, 40, 1, 1, 0x11, 0))
        out.write(note.encodeToByteArray())
        return File(pictures, relative).apply { parentFile.mkdirs(); writeBytes(out.toByteArray()) }
    }

    @Test
    fun `pictures are ordered by when they were taken, whatever the files' own dates say`() {
        photo("old.jpg", taken = "2019:05:01 09:00:00").setLastModified(1_700_000_000_000)
        photo("new.jpg", taken = "2024:08:31 17:05:09").setLastModified(1_500_000_000_000)
        photo("IMG-20210704-WA0001.jpg").setLastModified(1_700_000_000_000)
        photo("undated.jpg").setLastModified(1_600_000_000_000)   // September 2020
        assertEquals(4, scan()["itemsSeen"]!!.jsonPrimitive.int)
        assertEquals(listOf("new.jpg", "IMG-20210704-WA0001.jpg", "undated.jpg", "old.jpg"), names())
        assertEquals(listOf(40, 30), rows().first().let { listOf(it["width"]!!.jsonPrimitive.int, it["height"]!!.jsonPrimitive.int) })
    }

    @Test
    fun `search understands dates, folders, names and marks`() {
        photo("Trip to Goa/beach.jpg", taken = "2024:08:31 17:05:09")
        photo("Trip to Goa/dinner.jpg", taken = "2024:09:01 20:00:00")
        photo("receipt.jpg", taken = "2019:05:01 09:00:00")
        File(pictures, "clip.mp4").writeBytes(ByteArray(64))
        scan()
        assertEquals(listOf("beach.jpg"), names(query = "August 2024"))
        assertEquals(listOf("receipt.jpg"), names(query = "2019"))
        assertEquals(listOf("dinner.jpg", "beach.jpg"), names(query = "goa"))
        assertEquals(listOf("beach.jpg"), names(query = "folder:goa -dinner"))
        assertEquals(listOf("clip.mp4"), names(query = "type:video"))
        op("favorite", id("receipt.jpg"))
        assertEquals(listOf("receipt.jpg"), names(query = "category:favourite"))
        assertEquals(emptyList(), names(query = "nothing-like-this"))
    }

    @Test
    fun `a search fills its pages however far apart the matches are`() {
        repeat(1_203) { i -> photo("n%04d%s.jpg".format(i, if (i % 400 == 0) "-match" else "")) }
        scan()
        val first = page("EVERYDAY", "match", size = 2)
        assertEquals(2, first["rows"]!!.jsonArray.size)
        val second = page("EVERYDAY", "match", size = 2, cursor = first.text("nextCursor"))
        assertEquals(2, second["rows"]!!.jsonArray.size)
        val seen = (first["rows"]!!.jsonArray + second["rows"]!!.jsonArray).map { it.jsonObject.text("displayName") }
        assertEquals(4, seen.toSet().size)
        second["nextCursor"]?.jsonPrimitive?.contentOrNull?.let { assertEquals(0, page("EVERYDAY", "match", size = 2, cursor = it)["rows"]!!.jsonArray.size) }
    }

    @Test
    fun `the trash keeps a photo indexed, with its marks, until it is deleted for good`() {
        val file = photo("Trip/beach.jpg", taken = "2024:08:31 17:05:09")
        val contents = file.readBytes()
        photo("other.jpg")
        scan()
        val beach = id("beach.jpg")
        op("favorite", beach)

        assertEquals(emptyList(), op("trash", beach).failures())
        assertTrue(!file.exists())
        assertEquals(listOf("other.jpg"), names())
        assertEquals(emptyList(), names("FAVORITES"))
        assertEquals(emptyList(), names(query = "beach"))
        val waiting = rows("TRASH").single()
        assertEquals("beach.jpg", waiting.text("displayName"))
        assertNotNull(waiting["trashedAtMs"])
        repeat(2) { scan() }
        // Closing and opening again is what "until the person deletes it" has to survive.
        JvmBridge.close(library)
        library = open()
        assertEquals(listOf("beach.jpg"), names("TRASH"))

        assertEquals(emptyList(), op("restore", beach).failures())
        assertEquals(contents.toList(), file.readBytes().toList())
        assertEquals(listOf("beach.jpg"), names("FAVORITES"))
        assertEquals(emptyList(), names("TRASH"))
        scan()
        assertEquals(beach, id("beach.jpg"), "it is still the same photo, not a new one")
    }

    @Test
    fun `nothing outside the trash can be deleted`() {
        val file = photo("a.jpg")
        scan()
        val a = id("a.jpg")
        assertEquals(listOf("only a photo in the trash can be deleted for good"), op("delete", a).failures())
        op("empty_trash")
        assertTrue(file.exists())
        assertEquals(listOf("a.jpg"), names())
        op("trash", a)
        assertEquals(1, op("empty_trash")["done"]!!.jsonArray.size)
        assertEquals(emptyList(), names("TRASH"))
        assertEquals(emptyList(), pictures.walkTopDown().filter { it.isFile }.toList())
    }

    @Test
    fun `a photo that has already gone is reported, and the others are still done`() {
        val a = photo("a.jpg")
        photo("b.jpg")
        scan()
        val ids = longArrayOf(id("a.jpg"), id("b.jpg"))
        a.delete()
        val result = op("trash", *ids)
        assertEquals(listOf("the file is no longer there"), result.failures())
        assertEquals(1, result["done"]!!.jsonArray.size)
        assertEquals(listOf("b.jpg"), names("TRASH"))
    }

    @Test
    fun `archived photos show only in Archived, and in the trash if they are there`() {
        photo("a.jpg"); photo("b.jpg")
        scan()
        val a = id("a.jpg")
        op("favorite", a)
        op("archive", a)
        assertEquals(listOf("b.jpg"), names())
        assertEquals(emptyList(), names("FAVORITES"))
        assertEquals(listOf("a.jpg"), names("ARCHIVED"))
        assertTrue(rows("ARCHIVED").single().getValue("archived").jsonPrimitive.boolean)
        op("trash", a)
        assertEquals(emptyList(), names("ARCHIVED"))
        op("restore", a)
        assertEquals(listOf("a.jpg"), names("ARCHIVED"))
        op("archive", a, extra = ""","value":false""")
        assertEquals(listOf("a.jpg"), names("FAVORITES"))
    }

    @Test
    fun `in a folder that can't be changed a trashed photo is hidden, its file untouched, and it comes back`() {
        val file = photo("a.jpg")
        photo("b.jpg")
        scan()
        val a = id("a.jpg")
        op("favorite", a)
        if (!pictures.setWritable(false) || runCatching { File(pictures, "probe").createNewFile() }.getOrDefault(false).also { File(pictures, "probe").delete() }) return   // root, or Windows
        try {
            assertEquals(emptyList(), op("trash", a).failures())
            assertEquals(listOf("b.jpg"), names())
            assertEquals(listOf("a.jpg"), names("TRASH"))
            assertTrue(file.exists())
            scan()
            assertEquals(listOf("a.jpg"), names("TRASH"), "reading the folder again doesn't bring it back")
            assertEquals(listOf("Fotoz may not delete files in this folder"), op("delete", a).failures())
            op("empty_trash")
            assertTrue(file.exists())
            op("restore", a)
            assertEquals(listOf("a.jpg"), names("FAVORITES"))
        } finally {
            pictures.setWritable(true)
        }
    }

    @Test
    fun `removing a library folder touches no file, and its marks come back with it`() {
        photo("a.jpg"); val b = photo("b.jpg")
        scan()
        op("favorite", id("a.jpg"))
        op("trash", id("b.jpg"))
        op("forget_folder", extra = ""","path":"${pictures.slashed}"""")
        assertEquals(emptyList(), names())
        assertEquals(emptyList(), names("TRASH"))
        op("empty_trash")   // must not reach a trashed photo the person can no longer see
        assertTrue(File(pictures, ".fotoz-trash/files/b.jpg").exists())
        scan()
        assertEquals(listOf("a.jpg"), names("FAVORITES"))
        assertEquals(listOf("b.jpg"), names("TRASH"))
        op("restore", id("b.jpg", "TRASH"))
        assertTrue(b.exists())
    }

    @Test
    fun `a restored photo whose name was taken is shown under its new one`() {
        photo("a.jpg", note = "first")
        scan()
        val a = id("a.jpg")
        op("trash", a)
        photo("a.jpg", note = "second")
        scan()
        assertEquals(emptyList(), op("restore", a).failures())
        assertEquals(setOf("a.jpg", "a (1).jpg"), names().toSet())
        scan()
        assertEquals(setOf("a.jpg", "a (1).jpg"), names().toSet())
    }

    @Test
    fun `a file is read once, and again only when it changes`() {
        val file = photo("a.jpg", taken = "2024:08:31 17:05:09")
        scan()
        val before = rows().single().getValue("dateTakenMs").jsonPrimitive.long
        // Same size and modified time, different contents: a second read would see 2019.
        val modified = file.lastModified()
        photo("a.jpg", taken = "2019:05:01 09:00:00").setLastModified(modified)
        scan()
        assertEquals(before, rows().single().getValue("dateTakenMs").jsonPrimitive.long)
        file.setLastModified(modified + 5_000)
        scan()
        assertNotEquals(before, rows().single().getValue("dateTakenMs").jsonPrimitive.long)
    }

    @Test
    fun `bad calls come back as errors, never exceptions`() {
        // A file where the folder should be. (A folder that is merely missing is made by Room itself on the JVM.)
        assertEquals(0L, JvmBridge.open("${photo("a.jpg").slashed}/fotoz.db".encodeToByteArray()))
        assertNull(JvmBridge.queryPageJson(99, null, null))
        assertNull(JvmBridge.opsJson(99, null))
        assertEquals(BridgeStatus.INVALID_HANDLE, JvmBridge.sync(99, null, arrayOfNulls(1)))
        assertEquals(BridgeStatus.BAD_REQUEST, JvmBridge.sync(library, "nope".encodeToByteArray(), arrayOfNulls(1)))
        assertNotNull(parse(JvmBridge.opsJson(library, "nope".encodeToByteArray()))["error"])
        assertNotNull(parse(JvmBridge.opsJson(library, """{"op":"shred_everything"}""".encodeToByteArray()))["error"])
        assertNotNull(parse(JvmBridge.rawPreviewJson("/nope".encodeToByteArray()))["error"])
        assertTrue(parse(JvmBridge.capabilitiesJson())["ops"]!!.jsonObject["available"]!!.jsonPrimitive.boolean)
    }
}
