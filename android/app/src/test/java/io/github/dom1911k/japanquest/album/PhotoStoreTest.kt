package io.github.dom1911k.japanquest.album

import io.github.dom1911k.japanquest.album.Orphans.Entry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PhotoStoreTest {
    private val now = 1_800_000_000_000L

    @Test
    fun leftoverShotsAreRescuedOldestFirstAndEmptyOnesDeleted() {
        val plan = Orphans.plan(
            listOf(
                Entry("b.jpg", 3_000_000, now - 60_000),
                Entry("a.jpg", 2_500_000, now - 3_600_000),
                Entry("empty.jpg", 0, now - 60_000),
            ),
            now, skip = null,
        )
        assertEquals(listOf("a.jpg", "b.jpg"), plan.rescue)
        assertEquals(listOf("empty.jpg"), plan.delete)
    }

    @Test
    fun theShotTheCameraHasOpenIsLeftAlone() {
        val plan = Orphans.plan(listOf(Entry("open.jpg", 0, now - 60_000), Entry("old.jpg", 10, now - 60_000)), now, skip = "open.jpg")
        assertEquals(listOf("old.jpg"), plan.rescue)
        assertEquals(emptyList<String>(), plan.delete)
    }

    @Test
    fun aFileStillBeingWrittenWaits() {
        val plan = Orphans.plan(listOf(Entry("new.jpg", 100, now - 1_000), Entry("new-empty.jpg", 0, now - 1_000)), now, skip = null)
        assertEquals(emptyList<String>(), plan.rescue)
        assertEquals(emptyList<String>(), plan.delete)
    }

    @Test
    fun otherFilesAreNotTouched() {
        val plan = Orphans.plan(listOf(Entry("x.jpg.tmp", 100, now - 60_000), Entry("notes.txt", 0, now - 60_000)), now, skip = null)
        assertEquals(emptyList<String>(), plan.rescue)
        assertEquals(emptyList<String>(), plan.delete)
    }

    @Test
    fun thumbnailsSitNextToThePhotos() {
        assertEquals("photos/thumbs/lx3k-9a.jpg", PhotoStore.thumbFor("photos/lx3k-9a.jpg"))
        assertNull(PhotoStore.thumbFor("photos/thumbs/lx3k-9a.jpg"))
        assertNull(PhotoStore.thumbFor("data:image/jpeg;base64,AAAA"))
        assertNull(PhotoStore.thumbFor("photos/"))
        assertNull(PhotoStore.thumbFor("../photos/x.jpg"))
    }
}
