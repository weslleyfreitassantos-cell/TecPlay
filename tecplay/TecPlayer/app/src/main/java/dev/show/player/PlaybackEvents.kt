package dev.show.player

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.Instant
import java.util.UUID

data class PlaybackEvent(
    val id: String,
    val revision: Long,
    val assetId: String,
    val eventType: String,
    val occurredAt: String,
    val errorCode: String? = null,
    val errorMessage: String? = null,
) {
    fun toJsonObject(): JSONObject = JSONObject()
        .put("id", id)
        .put("revision", revision)
        .put("assetId", assetId)
        .put("eventType", eventType)
        .put("occurredAt", occurredAt)
        .put("errorCode", errorCode ?: JSONObject.NULL)
        .put("errorMessage", errorMessage ?: JSONObject.NULL)

    companion object {
        fun create(
            revision: Long,
            assetId: String,
            eventType: String,
            errorCode: String? = null,
            errorMessage: String? = null,
        ): PlaybackEvent = PlaybackEvent(
            id = UUID.randomUUID().toString(),
            revision = revision,
            assetId = assetId,
            eventType = eventType,
            occurredAt = Instant.now().toString(),
            errorCode = errorCode,
            errorMessage = errorMessage,
        )

        fun fromJsonObject(root: JSONObject): PlaybackEvent = PlaybackEvent(
            id = root.getString("id"),
            revision = root.getLong("revision"),
            assetId = root.getString("assetId"),
            eventType = root.getString("eventType"),
            occurredAt = root.getString("occurredAt"),
            errorCode = root.optString("errorCode").takeIf { it.isNotBlank() },
            errorMessage = root.optString("errorMessage").takeIf { it.isNotBlank() },
        )
    }
}

class PlaybackEventStore(context: Context) {
    private val root = File(context.filesDir, "show-playback-events").apply { mkdirs() }
    private val pendingFile = File(root, "pending.json")

    @Synchronized
    fun enqueue(
        revision: Long,
        item: ManifestItem,
        eventType: String,
        errorCode: String? = null,
        errorMessage: String? = null,
    ) {
        require(eventType in EVENT_TYPES) { "Evento de playback inválido: $eventType" }
        val events = readPending()
        events += PlaybackEvent.create(
            revision = revision,
            assetId = item.id,
            eventType = eventType,
            errorCode = errorCode?.take(80),
            errorMessage = errorMessage?.take(500),
        )
        persist(events.takeLast(MAX_PENDING_EVENTS))
    }

    @Synchronized
    fun pending(limit: Int = 100): List<PlaybackEvent> =
        readPending().take(limit.coerceIn(1, 100))

    @Synchronized
    fun acknowledge(ids: Set<String>) {
        if (ids.isEmpty()) return
        persist(readPending().filterNot { it.id in ids })
    }

    @Synchronized
    fun clear() {
        pendingFile.delete()
        File(root, "pending.json.tmp").delete()
    }

    private fun readPending(): MutableList<PlaybackEvent> {
        if (!pendingFile.exists()) return mutableListOf()
        return runCatching {
            val array = JSONArray(pendingFile.readText())
            buildList {
                for (index in 0 until array.length()) {
                    add(PlaybackEvent.fromJsonObject(array.getJSONObject(index)))
                }
            }.toMutableList()
        }.getOrElse {
            val corrupt = File(root, "pending-corrupt-${System.currentTimeMillis()}.json")
            runCatching { pendingFile.renameTo(corrupt) }
            mutableListOf()
        }
    }

    private fun persist(events: List<PlaybackEvent>) {
        if (events.isEmpty()) {
            pendingFile.delete()
            return
        }

        val array = JSONArray()
        events.forEach { array.put(it.toJsonObject()) }
        val temp = File(root, "pending.json.tmp")
        temp.writeText(array.toString())
        if (pendingFile.exists()) pendingFile.delete()
        if (!temp.renameTo(pendingFile)) {
            temp.copyTo(pendingFile, overwrite = true)
            temp.delete()
        }
    }

    companion object {
        private val EVENT_TYPES = setOf("PLAY_STARTED", "PLAY_COMPLETED", "PLAY_FAILED")
        private const val MAX_PENDING_EVENTS = 20_000
    }
}

