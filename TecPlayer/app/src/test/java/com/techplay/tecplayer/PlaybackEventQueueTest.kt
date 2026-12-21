package com.techplay.tecplayer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PlaybackEventQueueTest {
    @Test fun queueLimitPreservesExistingEvents() {
        assertTrue(PlaybackEventQueue.canEnqueue(PlaybackEventQueue.MAX_PENDING_EVENTS - 1))
        assertFalse(PlaybackEventQueue.canEnqueue(PlaybackEventQueue.MAX_PENDING_EVENTS))
        assertFalse(PlaybackEventQueue.canEnqueue(PlaybackEventQueue.MAX_PENDING_EVENTS + 1))
    }

    @Test fun temporaryFailuresKeepEventsForRetry() {
        for (status in listOf(null, 408, 429, 500, 503)) {
            assertEquals(PlaybackEventQueue.FailureAction.RETAIN, PlaybackEventQueue.failureAction(status))
        }
    }

    @Test fun permanentFailuresKeepExistingPolicy() {
        for (status in listOf(401, 403)) {
            assertEquals(PlaybackEventQueue.FailureAction.CLEAR_ALL, PlaybackEventQueue.failureAction(status))
        }
        assertEquals(PlaybackEventQueue.FailureAction.DROP_HEAD, PlaybackEventQueue.failureAction(400))
    }
}
