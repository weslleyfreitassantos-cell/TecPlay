package com.techplay.tecplayer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class PlaybackEventStoreTest {
    @get:Rule val folder = TemporaryFolder()

    private fun store(maxEvents: Int = 100) =
        PlaybackEventStore(File(folder.root, "playback_events.ndjson"), maxEvents)

    @Test fun enqueuePeekBatchAndRemoveByIds() {
        val s = store()
        for (i in 1..5) {
            assertTrue(s.enqueueRaw("ev-$i", """{"eventId":"ev-$i","mediaAssetId":"m-$i"}"""))
        }
        assertEquals(5, s.count())
        val batch = s.peekRawBatch(3)
        assertEquals(3, batch.size)
        assertEquals("ev-1", batch[0].first)
        assertTrue(batch[0].second.contains("m-1"))

        assertEquals(2, s.removeByIds(setOf("ev-1", "ev-3")))
        assertEquals(3, s.count())
        assertEquals("ev-2", s.peekRawBatch(1)[0].first)
    }

    @Test fun enforcesMaxLimitAndSurvivesRestart() {
        val s = store(maxEvents = 2)
        assertTrue(s.enqueueRaw("old-1", """{"eventId":"old-1"}"""))
        assertTrue(s.enqueueRaw("old-2", """{"eventId":"old-2"}"""))
        assertFalse(s.enqueueRaw("overflow", """{"eventId":"overflow"}"""))
        assertEquals(2, store(maxEvents = 2).count())
        s.clear()
        assertEquals(0, store(maxEvents = 2).count())
    }
}
