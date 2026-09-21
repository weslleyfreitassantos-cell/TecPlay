package dev.show.player

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import kotlin.random.Random

class DeviceStore(context: Context) {
    private val preferences = context.getSharedPreferences("show-player", Context.MODE_PRIVATE)

    val deviceId: String
        get() = preferences.getString(KEY_DEVICE_ID, null)
            ?: UUID.randomUUID().toString().also { preferences.edit().putString(KEY_DEVICE_ID, it).apply() }

    var activationCode: String
        get() = preferences.getString(KEY_ACTIVATION_CODE, null)
            ?: Random.nextInt(100_000, 1_000_000).toString().also { preferences.edit().putString(KEY_ACTIVATION_CODE, it).apply() }
        set(value) {
            preferences.edit().putString(KEY_ACTIVATION_CODE, value).apply()
        }

    var deviceSecret: String?
        get() = preferences.getString(KEY_DEVICE_SECRET, null)
        set(value) {
            preferences.edit().apply {
                if (value.isNullOrBlank()) remove(KEY_DEVICE_SECRET) else putString(KEY_DEVICE_SECRET, value)
            }.apply()
        }

    val functionsBaseUrl: String?
        get() = preferences.getString(KEY_FUNCTIONS_BASE_URL, null)
            ?.trim()
            ?.trimEnd('/')
            ?.takeIf { it.isNotBlank() }
            ?: BuildConfig.SHOW_FUNCTIONS_BASE_URL.trim().trimEnd('/').takeIf { it.isNotBlank() }

    fun newDeviceSecret(): String {
        val bytes = ByteArray(32)
        SecureRandom().nextBytes(bytes)
        return bytes.joinToString("") { byte -> "%02x".format(byte) }
    }

    fun configureFunctionsBaseUrl(rawUrl: String) {
        val normalized = rawUrl.trim().trimEnd('/')
        require(normalized.startsWith("https://") || normalized.startsWith("http://")) {
            "A URL precisa começar com https:// ou http://"
        }
        val current = functionsBaseUrl
        preferences.edit().apply {
            putString(KEY_FUNCTIONS_BASE_URL, normalized)
            if (current != normalized) remove(KEY_DEVICE_SECRET)
        }.apply()
    }

    companion object {
        private const val KEY_DEVICE_ID = "device_id"
        private const val KEY_ACTIVATION_CODE = "activation_code"
        private const val KEY_DEVICE_SECRET = "device_secret"
        private const val KEY_FUNCTIONS_BASE_URL = "functions_base_url"
    }
}

class SyncFailure(
    val code: String,
    val assetId: String?,
    message: String,
    cause: Throwable? = null,
) : IllegalStateException(message, cause)

data class WeatherSnapshot(
    val temperature: Double?,
    val temperatureUnit: String,
    val weatherCode: Int?,
    val description: String?,
    val observedAt: String?,
)

class PlayerApi(private val baseUrl: String) {
    val isConfigured: Boolean = baseUrl.startsWith("https://") || baseUrl.startsWith("http://")

    fun register(deviceId: String, activationCode: String, deviceSecret: String): RegistrationResponse {
        val response = post(
            "device-register",
            JSONObject()
                .put("deviceId", deviceId)
                .put("activationCode", activationCode)
                .put("deviceSecretHash", sha256Hex(deviceSecret)),
        )
        return RegistrationResponse(
            status = response.optString("status", "unknown"),
            activationCode = response.optString("activationCode").takeIf { it.isNotBlank() },
        )
    }

    fun manifest(deviceId: String, deviceSecret: String): ManifestResponse {
        val response = post(
            "player-manifest",
            JSONObject().put("deviceId", deviceId).put("deviceSecret", deviceSecret),
        )
        val status = response.optString("status", "unknown")
        val manifest = if (response.isNull("manifest")) null
        else PlayerManifest.fromJsonObject(response.getJSONObject("manifest"))
        return ManifestResponse(
            status = status,
            manifest = manifest,
            activationCode = response.optString("activationCode").takeIf { it.isNotBlank() },
            reason = response.optString("reason").takeIf { it.isNotBlank() },
        )
    }

    fun heartbeat(
        deviceId: String,
        deviceSecret: String,
        currentRevision: Long?,
        targetRevision: Long?,
        syncState: String,
        playerState: String,
        storageFreeBytes: Long,
        storageTotalBytes: Long,
        failure: SyncFailure? = null,
    ) {
        post(
            "heartbeat",
            JSONObject()
                .put("deviceId", deviceId)
                .put("deviceSecret", deviceSecret)
                .put("playerVersion", BuildConfig.VERSION_NAME)
                .put("currentRevision", currentRevision ?: JSONObject.NULL)
                .put("targetRevision", targetRevision ?: JSONObject.NULL)
                .put("syncState", syncState)
                .put("playerState", playerState)
                .put("storageFreeBytes", storageFreeBytes)
                .put("storageTotalBytes", storageTotalBytes)
                .put("errorCode", failure?.code ?: JSONObject.NULL)
                .put("errorAssetId", failure?.assetId ?: JSONObject.NULL)
                .put("errorMessage", failure?.message ?: JSONObject.NULL),
        )
    }

    fun playbackEvents(deviceId: String, deviceSecret: String, events: List<PlaybackEvent>) {
        if (events.isEmpty()) return
        val payload = JSONArray()
        events.forEach { payload.put(it.toJsonObject()) }
        post(
            "playback-events",
            JSONObject()
                .put("deviceId", deviceId)
                .put("deviceSecret", deviceSecret)
                .put("playerVersion", BuildConfig.VERSION_NAME)
                .put("events", payload),
        )
    }

    fun weather(deviceId: String, deviceSecret: String, latitude: Double, longitude: Double, unit: String): WeatherSnapshot {
        val response = post(
            "weather",
            JSONObject()
                .put("deviceId", deviceId)
                .put("deviceSecret", deviceSecret)
                .put("latitude", latitude)
                .put("longitude", longitude)
                .put("unit", unit),
        )
        val payload = response.optJSONObject("weather") ?: JSONObject()
        return WeatherSnapshot(
            temperature = if (payload.isNull("temperature")) null else payload.optDouble("temperature"),
            temperatureUnit = payload.optString("temperatureUnit", unit),
            weatherCode = if (payload.isNull("weatherCode")) null else payload.optInt("weatherCode"),
            description = payload.optString("description").takeIf { it.isNotBlank() },
            observedAt = payload.optString("observedAt").takeIf { it.isNotBlank() },
        )
    }

    private fun sha256Hex(value: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { byte -> "%02x".format(byte) }
    }

    private fun post(path: String, body: JSONObject): JSONObject {
        check(isConfigured) { "O servidor do Show Player não está configurado" }
        val connection = URL("${baseUrl.trimEnd('/')}/$path").openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.connectTimeout = 10_000
            connection.readTimeout = 20_000
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val raw = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (status !in 200..299) {
                val detail = runCatching {
                    val payload = JSONObject(raw)
                    payload.optString("message").ifBlank { payload.optString("error") }
                }.getOrNull()
                throw IllegalStateException("HTTP $status${detail?.let { ": $it" } ?: ""}")
            }
            return if (raw.isBlank()) JSONObject() else JSONObject(raw)
        } finally {
            connection.disconnect()
        }
    }
}

class ContentStore(context: Context) {
    private val root = File(context.filesDir, "show-content").apply { mkdirs() }
    private val assets = File(root, "assets").apply { mkdirs() }
    private val revisions = File(root, "revisions").apply { mkdirs() }
    private val activePointer = File(root, "active-revision.txt")

    fun activeManifest(): PlayerManifest? {
        val revision = activePointer.takeIf { it.exists() }?.readText()?.trim()?.toLongOrNull() ?: return null
        val file = File(revisions, "$revision.json")
        return if (!file.exists()) null else runCatching { PlayerManifest.fromJson(file.readText()) }.getOrNull()
    }

    fun fileFor(item: ManifestItem): File {
        require(item.isStatic) { "Streaming items do not have a local content file" }
        val sha256 = item.sha256 ?: throw IllegalArgumentException("Static item ${item.id} has no SHA-256")
        return File(assets, sha256.lowercase())
    }

    fun storageFreeBytes(): Long = root.usableSpace.coerceAtLeast(0L)

    fun storageTotalBytes(): Long = root.totalSpace.coerceAtLeast(0L)

    fun sync(manifest: PlayerManifest, onProgress: (String, ManifestItem?) -> Unit = { _, _ -> }) {
        if (manifest.syncItems.isEmpty()) {
            throw SyncFailure("MANIFEST_EMPTY", null, "A playlist da revision ${manifest.revision} está vazia")
        }

        manifest.syncItems.forEach { item ->
            if (item.isStream) {
                if (!item.url.startsWith("https://") && !item.url.startsWith("http://")) {
                    throw SyncFailure("INVALID_STREAM_URL", item.id, "URL inválida para a transmissão ${item.id}")
                }
                if (item.durationSeconds == null || item.durationSeconds <= 0) {
                    throw SyncFailure("INVALID_STREAM_DURATION", item.id, "A transmissão ${item.id} precisa de duração")
                }
                return@forEach
            }

            val sha256 = item.sha256
            if (sha256 == null || !sha256.matches(Regex("^[a-f0-9]{64}$"))) {
                throw SyncFailure("INVALID_SHA256", item.id, "SHA-256 inválido para ${item.id}")
            }

            val destination = fileFor(item)
            if (destination.exists() && verificationFailure(destination, sha256, item.sizeBytes) == null) {
                return@forEach
            }
            if (destination.exists()) destination.delete()

            val partial = File(assets, "$sha256.part")
            partial.delete()
            onProgress("DOWNLOADING", item)
            try {
                download(item.url, partial)
            } catch (error: Exception) {
                partial.delete()
                throw SyncFailure("DOWNLOAD_FAILED", item.id, error.message ?: "Falha ao baixar ${item.id}", error)
            }

            onProgress("VERIFYING", item)
            val verificationFailure = verificationFailure(partial, sha256, item.sizeBytes)
            if (verificationFailure != null) {
                partial.delete()
                throw SyncFailure(verificationFailure, item.id, "Falha de integridade em ${item.id}: $verificationFailure")
            }

            if (destination.exists()) destination.delete()
            if (!partial.renameTo(destination)) {
                partial.delete()
                throw SyncFailure("ASSET_ACTIVATION_FAILED", item.id, "Não foi possível ativar o asset ${item.id}")
            }
        }

        onProgress("READY", null)
        val revisionFile = File(revisions, "${manifest.revision}.json")
        val revisionTemp = File(revisions, "${manifest.revision}.json.tmp")
        try {
            revisionTemp.writeText(manifest.toJson())
            if (revisionFile.exists()) revisionFile.delete()
            if (!revisionTemp.renameTo(revisionFile)) {
                throw SyncFailure("MANIFEST_PERSIST_FAILED", null, "Não foi possível persistir o manifest")
            }

            onProgress("ACTIVATING", null)
            val pointerTemp = File(root, "active-revision.tmp")
            pointerTemp.writeText(manifest.revision.toString())
            if (activePointer.exists()) activePointer.delete()
            if (!pointerTemp.renameTo(activePointer)) {
                throw SyncFailure("REVISION_ACTIVATION_FAILED", null, "Não foi possível ativar a revision ${manifest.revision}")
            }
        } finally {
            revisionTemp.delete()
        }
        trimOldRevisions(manifest.revision)
    }

    private fun trimOldRevisions(activeRevision: Long) {
        revisions.listFiles { file -> file.extension == "json" }
            .orEmpty()
            .sortedByDescending { it.nameWithoutExtension.toLongOrNull() ?: 0L }
            .filterNot { it.nameWithoutExtension.toLongOrNull() == activeRevision }
            .drop(1)
            .forEach { it.delete() }
    }

    private fun download(url: String, destination: File) {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.instanceFollowRedirects = true
            connection.connectTimeout = 15_000
            connection.readTimeout = 60_000
            connection.setRequestProperty("User-Agent", "ShowPlayer/${BuildConfig.VERSION_NAME}")
            check(connection.responseCode in 200..299) { "Download HTTP ${connection.responseCode}" }
            connection.inputStream.use { input ->
                destination.outputStream().buffered().use { output -> input.copyTo(output) }
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun verificationFailure(file: File, expectedSha256: String, expectedSize: Long?): String? {
        if (!file.exists()) return "FILE_MISSING"
        if (expectedSize != null && file.length() != expectedSize) return "SIZE_MISMATCH"
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().buffered().use { input ->
            val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
            while (true) {
                val read = input.read(buffer)
                if (read <= 0) break
                digest.update(buffer, 0, read)
            }
        }
        val actual = digest.digest().joinToString("") { byte -> "%02x".format(byte) }
        return if (actual.equals(expectedSha256, ignoreCase = true)) null else "HASH_MISMATCH"
    }
}
