package com.techplay.tecplayer

import org.json.JSONArray

/** Durable queue decisions shared by the player and unit tests. */
object PlaybackEventQueue {
    const val MAX_PENDING_EVENTS = 1000

    fun canEnqueue(size: Int): Boolean = size < MAX_PENDING_EVENTS

    enum class FailureAction { RETAIN, DROP_HEAD, CLEAR_ALL }

    fun failureAction(statusCode: Int?): FailureAction = when {
        statusCode == 401 || statusCode == 403 -> FailureAction.CLEAR_ALL
        statusCode == 408 || statusCode == 429 -> FailureAction.RETAIN
        statusCode != null && statusCode in 400..499 -> FailureAction.DROP_HEAD
        else -> FailureAction.RETAIN
    }

    fun remove(queue: JSONArray, eventId: String): JSONArray {
        val updated = JSONArray()
        for (index in 0 until queue.length()) {
            val event = queue.optJSONObject(index) ?: continue
            if (event.optString("eventId") != eventId) updated.put(event)
        }
        return updated
    }
}
