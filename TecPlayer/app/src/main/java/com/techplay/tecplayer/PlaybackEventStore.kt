package com.techplay.tecplayer

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

/**
 * Fila durável em arquivo NDJSON para Proof-of-Play offline de longa duração (até 50.000 eventos).
 * Formato por linha: "<eventId>\t<json>" — permite remoção O(1) por ID sem re-parsear milhares de JSONs
 * e funciona em testes unitários JVM sem depender de mocks de org.json.
 */
class PlaybackEventStore(
    private val file: File,
    private val maxEvents: Int = MAX_DURABLE_EVENTS
) {
    private val lock = Any()

    fun enqueueRaw(eventId: String, rawJson: String): Boolean = synchronized(lock) {
        val cleanId = eventId.replace("\t", "").replace("\n", "").replace("\r", "").trim()
        val cleanJson = rawJson.replace("\n", " ").replace("\r", " ").trim()
        if (cleanJson.isEmpty()) return false
        val current = readLinesLocked()
        if (current.size >= maxEvents) return false
        file.parentFile?.mkdirs()
        val line = "$cleanId\t$cleanJson\n"
        FileOutputStream(file, true).use { output ->
            output.write(line.toByteArray(Charsets.UTF_8))
            output.flush()
            runCatching { output.fd.sync() }
        }
        true
    }

    fun enqueue(event: JSONObject): Boolean =
        enqueueRaw(event.optString("eventId"), event.toString())

    fun migrateFromLegacy(legacy: JSONArray): Int = synchronized(lock) {
        if (legacy.length() == 0) return 0
        var migrated = 0
        for (index in 0 until legacy.length()) {
            val obj = legacy.optJSONObject(index) ?: continue
            if (enqueue(obj)) migrated++
        }
        migrated
    }

    fun peekRawBatch(limit: Int = DEFAULT_BATCH_SIZE): List<Pair<String, String>> = synchronized(lock) {
        val capped = limit.coerceIn(1, 100)
        val out = ArrayList<Pair<String, String>>(capped)
        for (line in readLinesLocked()) {
            if (out.size >= capped) break
            out.add(splitLine(line))
        }
        out
    }

    fun peekBatch(limit: Int = DEFAULT_BATCH_SIZE): List<JSONObject> =
        peekRawBatch(limit).mapNotNull { (_, json) -> runCatching { JSONObject(json) }.getOrNull() }

    fun removeByIds(eventIds: Set<String>): Int = synchronized(lock) {
        if (eventIds.isEmpty() || !file.isFile) return 0
        val lines = readLinesLocked()
        val kept = ArrayList<String>(lines.size)
        var removed = 0
        for (line in lines) {
            val (id, _) = splitLine(line)
            if (id.isNotEmpty() && id in eventIds) {
                removed++
            } else {
                kept.add(line)
            }
        }
        if (removed > 0) writeLinesLocked(kept)
        removed
    }

    fun count(): Int = synchronized(lock) { readLinesLocked().size }

    fun clear() = synchronized(lock) {
        if (file.isFile) file.delete()
    }

    private fun splitLine(line: String): Pair<String, String> {
        val tab = line.indexOf('\t')
        if (tab >= 0) return line.substring(0, tab) to line.substring(tab + 1)
        val match = EVENT_ID_REGEX.find(line)
        return (match?.groupValues?.getOrNull(1).orEmpty()) to line
    }

    private fun readLinesLocked(): List<String> {
        if (!file.isFile || file.length() <= 0L) return emptyList()
        return runCatching {
            file.readLines(Charsets.UTF_8).map { it.trim() }.filter { it.isNotEmpty() }
        }.getOrDefault(emptyList())
    }

    private fun writeLinesLocked(lines: List<String>) {
        if (lines.isEmpty()) {
            file.delete()
            return
        }
        file.parentFile?.mkdirs()
        val tmp = File(file.parentFile, file.name + ".tmp")
        FileOutputStream(tmp).use { output ->
            for (line in lines) {
                output.write((line + "\n").toByteArray(Charsets.UTF_8))
            }
            output.flush()
            runCatching { output.fd.sync() }
        }
        if (file.isFile) file.delete()
        if (!tmp.renameTo(file)) {
            tmp.copyTo(file, overwrite = true)
            tmp.delete()
        }
    }

    companion object {
        const val MAX_DURABLE_EVENTS = 50_000
        const val DEFAULT_BATCH_SIZE = 50
        private val EVENT_ID_REGEX = Regex(""""eventId"\s*:\s*"([^"]+)"""")
    }
}
