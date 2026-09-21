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
    val playlistId: String? = null,
    val muted: Boolean = true,
) {
    val isStream: Boolean get() = mode == "stream" || type == "live"
    val isStatic: Boolean get() = !isStream
}

data class PlayerModule(
    val id: String,
    val moduleKey: String,
    val resourceType: String,
    val name: String,
    val url: String?,
    val identifier: String?,
    val durationSeconds: Int,
    val config: Map<String, String> = emptyMap(),
)

data class TemplateFrame(
    val id: String,
    val name: String,
    val frameType: String,
    val role: String,
    val x: Int,
    val y: Int,
    val width: Int,
    val height: Int,
    val zIndex: Int,
    val backgroundColor: String,
    val opacity: Float,
    val borderRadius: Int,
    val playlistId: String?,
    val playlistName: String?,
    val playlist: List<ManifestItem>,
    val modules: List<PlayerModule> = emptyList(),
    val config: Map<String, String> = emptyMap(),
)

data class PlayerTemplate(
    val id: String,
    val name: String,
    val version: Long,
    val width: Int,
    val height: Int,
    val backgroundColor: String,
    val frames: List<TemplateFrame>,
)

data class PlayerManifest(
    val schema: String,
    val revision: Long,
    val screenId: String,
    val generatedAt: String,
    val playlist: List<ManifestItem>,
    val template: PlayerTemplate? = null,
    val syncPlaylist: List<ManifestItem>? = null,
    val modules: List<PlayerModule> = emptyList(),
) {
    val syncItems: List<ManifestItem> get() = syncPlaylist ?: playlist

    fun forFrame(frame: TemplateFrame): PlayerManifest = copy(
        schema = "show.manifest/v2",
        playlist = frame.playlist,
        template = null,
        syncPlaylist = null,
        modules = frame.modules,
    )

    private fun itemJson(item: ManifestItem): JSONObject = JSONObject()
        .put("id", item.id)
        .put("type", item.type)
        .put("mode", item.mode)
        .put("url", item.url)
        .put("sha256", item.sha256 ?: JSONObject.NULL)
        .put("durationSeconds", item.durationSeconds ?: JSONObject.NULL)
        .put("mimeType", item.mimeType ?: JSONObject.NULL)
        .put("sizeBytes", item.sizeBytes ?: JSONObject.NULL)
        .put("provider", item.provider ?: JSONObject.NULL)
        .put("externalId", item.externalId ?: JSONObject.NULL)
        .put("playlistId", item.playlistId ?: JSONObject.NULL)
        .put("muted", item.muted)

    private fun moduleJson(module: PlayerModule): JSONObject = JSONObject()
        .put("id", module.id)
        .put("moduleKey", module.moduleKey)
        .put("resourceType", module.resourceType)
        .put("name", module.name)
        .put("url", module.url ?: JSONObject.NULL)
        .put("identifier", module.identifier ?: JSONObject.NULL)
        .put("durationSeconds", module.durationSeconds)
        .put("config", JSONObject(module.config))

    private fun itemsJson(items: List<ManifestItem>): JSONArray = JSONArray().apply {
        items.forEach { put(itemJson(it)) }
    }

    fun toJson(): String {
        val root = JSONObject()
            .put("schema", schema)
            .put("revision", revision)
            .put("screenId", screenId)
            .put("generatedAt", generatedAt)
            .put("playlist", itemsJson(syncItems))
        if (modules.isNotEmpty()) root.put("modules", JSONArray().apply { modules.forEach { put(moduleJson(it)) } })
        template?.let { layout ->
            val frames = JSONArray()
            layout.frames.forEach { frame ->
                frames.put(
                    JSONObject()
                        .put("id", frame.id)
                        .put("name", frame.name)
                        .put("frameType", frame.frameType)
                        .put("role", frame.role)
                        .put("x", frame.x)
                        .put("y", frame.y)
                        .put("width", frame.width)
                        .put("height", frame.height)
                        .put("zIndex", frame.zIndex)
                        .put("backgroundColor", frame.backgroundColor)
                        .put("opacity", frame.opacity)
                        .put("borderRadius", frame.borderRadius)
                        .put("playlistId", frame.playlistId ?: JSONObject.NULL)
                        .put("playlistName", frame.playlistName ?: JSONObject.NULL)
                        .put("playlist", itemsJson(frame.playlist))
                        .put("modules", JSONArray().apply { frame.modules.forEach { put(moduleJson(it)) } })
                        .put("config", JSONObject(frame.config)),
                )
            }
            root.put(
                "template",
                JSONObject()
                    .put("id", layout.id)
                    .put("name", layout.name)
                    .put("version", layout.version)
                    .put("width", layout.width)
                    .put("height", layout.height)
                    .put("backgroundColor", layout.backgroundColor)
                    .put("frames", frames),
            )
        }
        return root.toString()
    }

    companion object {
        private val supportedSchemas = setOf("show.manifest/v1", "show.manifest/v2", "show.manifest/v3")

        private fun parseItems(items: JSONArray, schema: String): List<ManifestItem> = buildList {
            for (index in 0 until items.length()) {
                val item = items.getJSONObject(index)
                val type = item.getString("type")
                val mode = if (schema == "show.manifest/v1") "static" else item.optString("mode", if (type == "live") "stream" else "static")
                add(
                    ManifestItem(
                        id = item.getString("id"),
                        type = type,
                        mode = mode,
                        url = item.getString("url"),
                        sha256 = if (item.isNull("sha256")) null else item.optString("sha256").lowercase().takeIf { it.isNotBlank() },
                        durationSeconds = if (!item.has("durationSeconds") || item.isNull("durationSeconds")) null else item.getInt("durationSeconds"),
                        mimeType = if (!item.has("mimeType") || item.isNull("mimeType")) null else item.getString("mimeType"),
                        sizeBytes = if (!item.has("sizeBytes") || item.isNull("sizeBytes")) null else item.getLong("sizeBytes"),
                        provider = if (!item.has("provider") || item.isNull("provider")) null else item.getString("provider"),
                        externalId = if (!item.has("externalId") || item.isNull("externalId")) null else item.getString("externalId"),
                        playlistId = if (!item.has("playlistId") || item.isNull("playlistId")) null else item.getString("playlistId"),
                        muted = when {
                            !item.has("muted") || item.isNull("muted") -> true
                            item.opt("muted") is Boolean -> item.optBoolean("muted", true)
                            else -> item.optInt("muted", 1) != 0
                        },
                    ),
                )
            }
        }

        private fun parseConfig(value: JSONObject?): Map<String, String> = buildMap {
            if (value == null) return@buildMap
            val keys = value.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val item = value.opt(key)
                if (item != null && item != JSONObject.NULL) put(key, item.toString())
            }
        }

        private fun parseModules(items: JSONArray): List<PlayerModule> = buildList {
            for (index in 0 until items.length()) {
                val item = items.getJSONObject(index)
                add(
                    PlayerModule(
                        id = item.optString("id", "module-$index"),
                        moduleKey = item.optString("moduleKey", "external"),
                        resourceType = item.optString("resourceType", "resource"),
                        name = item.optString("name", "Conteúdo"),
                        url = if (!item.has("url") || item.isNull("url")) null else item.optString("url").takeIf { it.isNotBlank() },
                        identifier = if (!item.has("identifier") || item.isNull("identifier")) null else item.optString("identifier").takeIf { it.isNotBlank() },
                        durationSeconds = item.optInt("durationSeconds", 10).coerceAtLeast(1),
                        config = parseConfig(item.optJSONObject("config")),
                    ),
                )
            }
        }

        private fun parseTemplate(root: JSONObject, schema: String): PlayerTemplate? {
            if (!root.has("template") || root.isNull("template")) return null
            val layout = root.getJSONObject("template")
            val framesJson = layout.optJSONArray("frames") ?: JSONArray()
            val frames = buildList {
                for (index in 0 until framesJson.length()) {
                    val frame = framesJson.getJSONObject(index)
                    add(
                        TemplateFrame(
                            id = frame.optString("id", "frame-$index"),
                            name = frame.optString("name", "Frame ${index + 1}"),
                            frameType = frame.optString("frameType", "MEDIA"),
                            role = frame.optString("role", "CONTENT"),
                            x = frame.optInt("x", 0),
                            y = frame.optInt("y", 0),
                            width = frame.optInt("width", layout.optInt("width", 1920) / 2),
                            height = frame.optInt("height", layout.optInt("height", 1080) / 2),
                            zIndex = frame.optInt("zIndex", index),
                            backgroundColor = frame.optString("backgroundColor", "#172235"),
                            opacity = frame.optDouble("opacity", 1.0).toFloat(),
                            borderRadius = frame.optInt("borderRadius", 0),
                            playlistId = if (!frame.has("playlistId") || frame.isNull("playlistId")) null else frame.getString("playlistId"),
                            playlistName = if (!frame.has("playlistName") || frame.isNull("playlistName")) null else frame.getString("playlistName"),
                            playlist = parseItems(frame.optJSONArray("playlist") ?: JSONArray(), schema),
                            modules = parseModules(frame.optJSONArray("modules") ?: JSONArray()),
                            config = parseConfig(frame.optJSONObject("config")),
                        ),
                    )
                }
            }
            return PlayerTemplate(
                id = layout.optString("id"),
                name = layout.optString("name", "Template"),
                version = layout.optLong("version", 1L),
                width = layout.optInt("width", 1920),
                height = layout.optInt("height", 1080),
                backgroundColor = layout.optString("backgroundColor", "#0B1320"),
                frames = frames.sortedBy { it.zIndex },
            )
        }

        fun fromJson(raw: String): PlayerManifest {
            val root = JSONObject(raw)
            val schema = root.getString("schema")
            require(schema in supportedSchemas) { "Unsupported manifest schema: $schema" }
            val playlist = parseItems(root.optJSONArray("playlist") ?: JSONArray(), schema)
            return PlayerManifest(
                schema = schema,
                revision = root.getLong("revision"),
                screenId = root.getString("screenId"),
                generatedAt = root.getString("generatedAt"),
                playlist = playlist,
                template = parseTemplate(root, schema),
                syncPlaylist = if (root.has("syncPlaylist") && !root.isNull("syncPlaylist")) parseItems(root.getJSONArray("syncPlaylist"), schema) else null,
                modules = parseModules(root.optJSONArray("modules") ?: JSONArray()),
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
