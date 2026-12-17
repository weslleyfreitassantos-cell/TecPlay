package com.techplay.tecplayer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream

class OfflineStoreTest {
    @Test fun clearingMediaPreservesManifest() {
        val local = store()
        save(local, "a", "video")
        local.saveManifest("manifest")
        assertEquals(5L, local.mediaBytes())
        local.clearMedia()
        assertEquals(0L, local.mediaBytes())
        assertNull(local.file("a"))
        assertEquals("manifest", local.loadManifest())
    }
    @get:Rule val folder = TemporaryFolder()
    private var now = 1_000_000_000L
    private fun store() = OfflineStore(folder.root) { now }
    private val day = 24L * 60 * 60 * 1000

    private fun save(store: OfflineStore, key: String, text: String, expected: Long = -1L) =
        store.save(key, ByteArrayInputStream(text.toByteArray()), expected)

    @Test fun savedFileIsFoundAfterRestart() {
        val key = OfflineStore.key("abc123", "media-1")
        assertNull(store().file(key))
        save(store(), key, "video")
        assertEquals("video", store().file(key)!!.readText(Charsets.UTF_8))
    }

    @Test fun replacedMediaGetsAnotherKey() {
        assertNotEquals(OfflineStore.key("aaa", "media-1"), OfflineStore.key("bbb", "media-1"))
        assertNotEquals(OfflineStore.key("", "media-1"), OfflineStore.key("", "media-2"))
    }

    @Test fun keyNeverLeavesTheFolder() {
        assertFalse(OfflineStore.key("", "../../etc/passwd").contains('/'))
        assertFalse(OfflineStore.key("..", "x").contains(".."))
    }

    @Test fun interruptedDownloadIsNotUsed() {
        val broken = object : InputStream() {
            private var sent = 0
            override fun read(): Int = if (sent++ < 10) 1 else throw IOException("caiu a internet")
        }
        assertTrue(runCatching { store().save("k", broken, -1L) }.isFailure)
        assertNull(store().file("k"))
    }

    @Test fun truncatedDownloadIsRejected() {
        assertTrue(runCatching { save(store(), "k", "meio", expected = 100L) }.isFailure)
        assertNull(store().file("k"))
    }

    @Test fun manifestSurvivesRestartAndCanBeForgotten() {
        store().saveManifest("""{"manifest":1}""")
        assertEquals("""{"manifest":1}""", store().loadManifest())
        store().clearManifest()
        assertNull(store().loadManifest())
    }

    @Test fun manifestExpiresAfterThirtyDaysWithoutServer() {
        store().saveManifest("m")
        now += 29 * day
        assertEquals("m", store().loadManifest())
        now += 2 * day
        assertNull(store().loadManifest())
    }

    @Test fun contactWithServerRenewsTheDeadline() {
        store().saveManifest("m")
        now += 29 * day
        store().saveManifest("m")
        now += 29 * day
        assertEquals("m", store().loadManifest())
    }

    @Test fun pruneKeepsOnlyTheCurrentPlaylist() {
        save(store(), "a", "1")
        save(store(), "b", "2")
        store().saveManifest("m")
        store().prune(setOf("b"))
        assertNull(store().file("a"))
        assertEquals("2", store().file("b")!!.readText(Charsets.UTF_8))
        assertEquals("m", store().loadManifest())
    }
}
