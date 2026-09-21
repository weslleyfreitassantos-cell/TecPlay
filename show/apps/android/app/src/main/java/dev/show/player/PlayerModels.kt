package dev.show.player

import org.json.JSONArray
import org.json.JSONObject

data class ManifestItem(
    val id: String,
    val type: String,
    val mode: String,
    val url: String,
    val sha256: String?,
    val durationSeconds: Int?,
    val mimeType: String?,
    val sizeBytes: Long?,
    val provider: String?,
    val externalId: String?,
) {
    val isStream: Boolean get() = mode == "stream" || type == "live"
    val isStatic: Boolean get() = !isStream
}

data class PlayerManifest(
    val schema: String,
    val revision: Long,
    val screenId: String,
    val generatedAt: String,
    val playlist: List<ManifestItem>,
) {
    fun toJson(): String {
        val playlistJson = JSONArray()
        playlist.forEach { item ->
            playlistJson.put(
                JSONObject()
                    .put("id", item.id)
                    .put("type", item.type)
                    .put("mode", item.mode)
                    .put("url", item.url)
                    .put("sha256", item.sha256 ?: JSONObject.NULL)
                    .put("durationSeconds", item.durationSeconds ?: JSONObject.NULL)
                    .put("mimeType", item.mimeType ?: JSONObject.NULL)
                    .put("sizeBytes", item.sizeBytes ?: JSONObject.NULL)
                    .put("provider", item.provider ?: JSONObject.NULL)
                    .put("externalId", item.externalId ?: JSONObject.NULL),
            )
        }
        return JSONObject()
            .put("schema", schema)
            .put("revision", revision)
            .put("screenId", screenId)
            .put("generatedAt", generatedAt)
            .put("playlist", playlistJson)
            .toString()
    }

    companion object {
        private val supportedSchemas = setOf("show.manifest/v1", "show.manifest/v2")

        fun fromJson(raw: String): PlayerManifest {
            val root = JSONObject(raw)
            val schema = root.getString("schema")
            require(schema in supportedSchemas) { "Unsupported manifest schema: $schema" }
            val items = root.getJSONArray("playlist")
            val playlist = buildList {
                for (index in 0 until items.length()) {
                    val item = items.getJSONObject(index)
                    val type = item.getString("type")
                    val mode = if (schema == "show.manifest/v1") {
                        "static"
                    } else {
                        item.optString("mode", if (type == "live") "stream" else "static")
                    }
                    add(
                        ManifestItem(
                            id = item.getString("id"),
                            type = type,
                            mode = mode,
                            url = item.getString("url"),
                            sha256 = if (item.isNull("sha256")) null else item.optString("sha256").lowercase().takeIf { it.isNotBlank() },
                            durationSeconds = if (item.isNull("durationSeconds")) null else item.getInt("durationSeconds"),
                            mimeType = if (item.isNull("mimeType")) null else item.getString("mimeType"),
                            sizeBytes = if (item.isNull("sizeBytes")) null else item.getLong("sizeBytes"),
                            provider = if (!item.has("provider") || item.isNull("provider")) null else item.getString("provider"),
                            externalId = if (!item.has("externalId") || item.isNull("externalId")) null else item.getString("externalId"),
                        ),
                    )
                }
            }
            return PlayerManifest(
                schema = schema,
                revision = root.getLong("revision"),
                screenId = root.getString("screenId"),
                generatedAt = root.getString("generatedAt"),
                playlist = playlist,
            )
        }

        fun fromJsonObject(root: JSONObject): PlayerManifest = fromJson(root.toString())
    }
}

data class RegistrationResponse(val status: String, val activationCode: String?)

data class ManifestResponse(
    val status: String,
    val manifest: PlayerManifest?,
    val activationCode: String? = null,
    val reason: String? = null,
)

sealed interface PlayerState {
    data class SetupRequired(val message: String) : PlayerState
    data class Pairing(val code: String) : PlayerState
    data object WaitingForContent : PlayerState
    data class Syncing(val revision: Long) : PlayerState
    data class Playing(val manifest: PlayerManifest, val offline: Boolean) : PlayerState
    data class Error(val message: String, val code: String) : PlayerState
}
