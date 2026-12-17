package com.techplay.tecplayer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PlayerLogTest {
    @Test fun logsAreBoundedAndRedacted() {
        PlayerLog.clear()
        PlayerLog.e("test", "https://example.com/private token=secret", Exception("private response"))
        val entry = PlayerLog.snapshot().first()
        assertFalse(entry.contains("example.com"))
        assertFalse(entry.contains("secret"))
        assertFalse(entry.contains("private response"))
        repeat(220) { PlayerLog.info("event $it") }
        assertEquals(200, PlayerLog.snapshot().size)
        assertTrue(PlayerLog.snapshot().first().contains("event 219"))
        PlayerLog.clear()
        assertTrue(PlayerLog.snapshot().isEmpty())
    }
}
