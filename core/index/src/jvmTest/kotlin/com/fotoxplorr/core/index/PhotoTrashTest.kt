package com.fotoxplorr.core.index

import java.io.File
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The promise under test is one sentence: whatever happens, the photo is somewhere. Real files in a real
 * temporary folder, plus [Awkward], which makes chosen steps fail.
 */
class PhotoTrashTest {
    private lateinit var root: File
    private val trash = PhotoTrash(JvmLocalFiles)

    @BeforeTest
    fun setUp() {
        root = Files.createTempDirectory("fotoz-trash-test").toFile()
    }

    @AfterTest
    fun tearDown() {
        root.setWritable(true)
        root.deleteRecursively()
    }

    private val rootPath get() = root.path.replace('\\', '/')
    private fun write(relative: String, text: String): String {
        val file = File(root, relative)
        file.parentFile.mkdirs()
        file.writeText(text)
        return "$rootPath/$relative"
    }
    private fun read(path: String) = File(path).readText()
    private fun trashed(outcome: TrashOutcome) = assertIs<TrashOutcome.Trashed>(outcome).path
    private fun restored(outcome: RestoreOutcome) = assertIs<RestoreOutcome.Restored>(outcome).path

    /** Every file under the library with its contents, trash records left out. */
    private fun photos(): List<String> =
        root.walkTopDown().filter { it.isFile && !it.name.endsWith(".trashinfo") }.map { it.readText() }.sorted().toList()

    @Test
    fun `a photo goes to the trash and comes back exactly as it was`() {
        val path = write("Trip/beach.jpg", "sand")
        File(path).setLastModified(1_600_000_000_000)

        val waiting = trashed(trash.moveToTrash(path, rootPath, nowMs = 1_766_434_500_000))
        assertFalse(File(path).exists())
        assertEquals("$rootPath/.fotoz-trash/files/beach.jpg", waiting)
        assertEquals("sand", read(waiting))
        assertEquals(1_600_000_000_000, File(waiting).lastModified(), "the date survives, so the photo keeps its place")

        val listed = trash.contents("$rootPath/.fotoz-trash")!!.single()
        assertEquals("beach.jpg", listed.originalName)
        assertEquals("Trip", listed.originalFolder)
        assertEquals(1_766_434_500_000, listed.trashedAtMs)
        val record = File(root, ".fotoz-trash/info/beach.jpg.trashinfo").readText()
        assertTrue("DeletionDate=2025-12-22T20:15:00\n" in record, record)

        assertEquals(path, restored(trash.restore(waiting)))
        assertEquals("sand", read(path))
        assertEquals(1_600_000_000_000, File(path).lastModified())
        assertEquals(emptyList(), trash.contents("$rootPath/.fotoz-trash"))
        assertEquals(emptyList(), File(root, ".fotoz-trash/info").list()!!.toList(), "no records are left behind")
    }

    @Test
    fun `two photos with one name both survive the trash and both go home`() {
        val first = write("A/img.jpg", "one")
        val second = write("B/img.jpg", "two")
        val a = trashed(trash.moveToTrash(first, rootPath, 1))
        val b = trashed(trash.moveToTrash(second, rootPath, 2))
        assertEquals("$rootPath/.fotoz-trash/files/img (1).jpg", b)
        assertEquals(listOf("one", "two"), photos())
        assertEquals(second, restored(trash.restore(b)))
        assertEquals(first, restored(trash.restore(a)))
        assertEquals("one", read(first))
        assertEquals("two", read(second))
    }

    @Test
    fun `restoring never replaces a photo that has taken the old name`() {
        val path = write("img.jpg", "old")
        val waiting = trashed(trash.moveToTrash(path, rootPath, 1))
        write("img.jpg", "new")
        assertEquals("$rootPath/img (1).jpg", restored(trash.restore(waiting)))
        assertEquals("new", read(path))
        assertEquals("old", read("$rootPath/img (1).jpg"))
    }

    @Test
    fun `restoring makes the old folder again when it has gone`() {
        val path = write("Trip/Day 1/a.jpg", "a")
        val waiting = trashed(trash.moveToTrash(path, rootPath, 1))
        File(root, "Trip").deleteRecursively()
        assertEquals(path, restored(trash.restore(waiting)))
        assertEquals("a", read(path))
    }

    @Test
    fun `names that are awkward to write down still find their way home`() {
        for (name in listOf("100% #1 über 🏖️.jpg", "a=b\nc.jpg", ".jpg", "noext", "con (1).jpg")) {
            // A name this system can't spell at all (a newline on Windows, an accent under a C locale) can't be a photo's.
            if (runCatching { File(root, name).toPath() }.isFailure) continue
            val path = write("A b/$name", name)
            val waiting = trashed(trash.moveToTrash(path, rootPath, 1))
            assertEquals(name, trash.contents("$rootPath/.fotoz-trash")!!.single().originalName)
            assertEquals(path, restored(trash.restore(waiting)))
            assertEquals(name, read(path))
        }
    }

    @Test
    fun `a photo whose record is lost or unreadable is still listed and still comes back`() {
        val path = write("Trip/a.jpg", "a")
        val waiting = trashed(trash.moveToTrash(path, rootPath, 1))
        File(root, ".fotoz-trash/info/a.jpg.trashinfo").delete()
        val listed = trash.contents("$rootPath/.fotoz-trash")!!.single()
        assertEquals("a.jpg", listed.originalName)
        assertNull(listed.trashedAtMs)
        assertEquals("$rootPath/a.jpg", restored(trash.restore(waiting)))
        assertEquals("a", read("$rootPath/a.jpg"))
    }

    @Test
    fun `a record can't send a photo outside the library folder`() {
        val outside = File(root.parentFile, "fotoz-escape-${root.name}.jpg")
        for (bad in listOf("../${outside.name}", "/etc/x.jpg", "a/../../x.jpg", "", "%zz")) {
            write(".fotoz-trash/files/a.jpg", "a")
            write(".fotoz-trash/info/a.jpg.trashinfo", "[Trash Info]\nPath=$bad\n")
            assertEquals("$rootPath/a.jpg", restored(trash.restore("$rootPath/.fotoz-trash/files/a.jpg")), bad)
            File(root, "a.jpg").delete()
        }
        assertFalse(outside.exists())
    }

    @Test
    fun `deleting for good works only inside the trash`() {
        val path = write("keep.jpg", "keep")
        assertFalse(trash.deleteForGood(path))
        assertFalse(trash.deleteForGood("$rootPath/.fotoz-trash/files/../../keep.jpg"))
        assertFalse(trash.deleteForGood("$rootPath/.fotoz-trash/files/"))
        assertFalse(trash.deleteForGood("$rootPath/.fotoz-trash/info/keep.jpg.trashinfo"))
        assertEquals("keep", read(path))

        val waiting = trashed(trash.moveToTrash(path, rootPath, 1))
        assertTrue(trash.deleteForGood(waiting))
        assertEquals(emptyList(), photos())
        assertEquals(emptyList(), File(root, ".fotoz-trash/info").list()!!.toList())
    }

    @Test
    fun `only a plain file inside the library folder can be trashed`() {
        val path = write("Trip/a.jpg", "a")
        assertIs<TrashOutcome.Failed>(trash.moveToTrash(path, "$rootPath/Other", 1))
        assertIs<TrashOutcome.Failed>(trash.moveToTrash("$rootPath/Trip", rootPath, 1))
        assertIs<TrashOutcome.Failed>(trash.moveToTrash("$rootPath/gone.jpg", rootPath, 1))
        val waiting = trashed(trash.moveToTrash(path, rootPath, 1))
        assertIs<TrashOutcome.Failed>(trash.moveToTrash(waiting, rootPath, 2))
        assertIs<RestoreOutcome.Failed>(trash.restore(path))
        assertEquals(listOf("a"), photos())
    }

    /** Fails or misreports chosen steps, and otherwise does the real thing. */
    private class Awkward(
        private val rename: (String, String) -> RenameResult? = { _, _ -> null },
        private val create: (String) -> CreateResult? = { null },
        private val makeDirectory: (String) -> Boolean? = { null },
    ) : LocalFiles by JvmLocalFiles {
        override fun renameOver(from: String, to: String) = rename(from, to) ?: JvmLocalFiles.renameOver(from, to)
        override fun createNew(path: String, bytes: ByteArray) = create(path) ?: JvmLocalFiles.createNew(path, bytes)
        override fun makeDirectory(path: String) = makeDirectory.invoke(path) ?: JvmLocalFiles.makeDirectory(path)
    }

    @Test
    fun `every step that can fail leaves the photo where it was and no litter`() {
        val failures = mapOf(
            "rename" to Awkward(rename = { _, _ -> RenameResult.FAILED }),
            "other volume all the way down" to Awkward(rename = { _, _ -> RenameResult.OTHER_VOLUME }),
            "record" to Awkward(create = { if (it.endsWith(".trashinfo")) CreateResult.FAILED else null }),
            "claim" to Awkward(create = { if ("/files/" in it) CreateResult.FAILED else null }),
            "folder" to Awkward(makeDirectory = { false }),
        )
        val path = write("Trip/a.jpg", "a")
        for ((what, files) in failures) {
            val outcome = assertIs<TrashOutcome.Failed>(PhotoTrash(files).moveToTrash(path, rootPath, 1), what)
            assertEquals(!what.startsWith("other volume"), outcome.folderLocked, what)
            assertEquals("a", read(path), what)
            val litter = root.walkTopDown().filter { it.isFile && it.path.replace('\\', '/') != path }.toList()
            assertEquals(emptyList(), litter, what)
        }
    }

    @Test
    fun `a restore that fails leaves the photo in the trash with its record`() {
        val path = write("Trip/a.jpg", "a")
        val waiting = trashed(trash.moveToTrash(path, rootPath, 5))
        assertIs<RestoreOutcome.Failed>(PhotoTrash(Awkward(rename = { _, _ -> RenameResult.FAILED })).restore(waiting))
        assertFalse(File(path).exists(), "the empty claim is taken back")
        assertEquals("a", read(waiting))
        assertEquals(5, trash.contents("$rootPath/.fotoz-trash")!!.single().trashedAtMs)
        assertEquals(path, restored(trash.restore(waiting)))
    }

    @Test
    fun `a photo on a drive mounted inside the library is trashed on that drive`() {
        // Renames work only between paths on the same side of the mount point.
        val mount = "$rootPath/Drive/"
        val files = Awkward(rename = { a, b -> if (a.startsWith(mount) != b.startsWith(mount)) RenameResult.OTHER_VOLUME else null })
        val path = write("Drive/Trip/a.jpg", "a")
        val waiting = trashed(PhotoTrash(files).moveToTrash(path, rootPath, 1))
        assertEquals("$rootPath/Drive/.fotoz-trash/files/a.jpg", waiting)
        assertEquals(path, restored(PhotoTrash(files).restore(waiting)))
        assertEquals("a", read(path))
    }

    @Test
    fun `an interrupted move is not mistaken for a trashed photo`() {
        val path = write("a.jpg", "a")
        write(".fotoz-trash/files/a.jpg", "")
        write(".fotoz-trash/info/a.jpg.trashinfo", "[Trash Info]\nPath=a.jpg\n")
        assertEquals(emptyList(), trash.contents("$rootPath/.fotoz-trash"))
        // and the leftovers don't get in the way of trashing it properly
        assertEquals("$rootPath/.fotoz-trash/files/a (1).jpg", trashed(trash.moveToTrash(path, rootPath, 1)))
        assertEquals("a", read("$rootPath/.fotoz-trash/files/a (1).jpg"))
    }

    @Test
    fun `the claim refuses to touch a name that exists`() {
        val path = write("a.jpg", "a")
        assertEquals(CreateResult.NAME_TAKEN, JvmLocalFiles.createNew(path, ByteArray(0)))
        assertContentEquals("a".toByteArray(), JvmLocalFiles.readSmall(path, 10))
        assertNull(JvmLocalFiles.readSmall(path, 0))
        assertFalse(JvmLocalFiles.deleteFile(rootPath), "never a folder")
    }
}
