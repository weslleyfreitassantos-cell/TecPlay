package com.techplay.tecplayer

import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Shader
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings

import android.view.Gravity
import android.view.GestureDetector
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.VideoView
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import kotlin.math.roundToInt
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : Activity() {
    private val httpExecutor = Executors.newSingleThreadExecutor()
    private val mediaExecutor = Executors.newSingleThreadExecutor()
    private val downloadExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val offlineStore by lazy { OfflineStore(File(filesDir, "offline")) }
    private val syncInFlight = AtomicBoolean(false)
    private val remoteDiagnostics by lazy { RemoteDiagnostics(this) }
    private var remoteEnabled = false
    private var remotePollInFlight = false
    private var remoteEndpointAvailable = true
    private var lastManifestSyncMs = 0L
    private var serverOnline: Boolean? = null
    private var activationView: ActivationView? = null
    @Volatile private var cacheGeneration = 0
    @Volatile private var cacheMaintenance = false
    private var requestGeneration = 0
    private var updateStatus = R.string.control_update_hint
    private var updateReady = false
    private var playerUpdater: PlayerUpdater? = null
    private val remoteMenu by lazy {
        RemoteMenu(this, { menuSnapshot() }, { prefs.getFloat("local_brightness", -1f) },
            { value ->
                prefs.edit().putFloat("local_brightness", value).apply()
                val attributes = window.attributes
                attributes.screenBrightness = value
                window.attributes = attributes
            },
            { prefs.getInt("local_orientation", -1) },
            { value ->
                prefs.edit().putInt("local_orientation", value).apply()
                requestedOrientation = if (value == -1) prefs.getInt("playback_orientation", ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE) else value
            },
            { if (heartbeatStarted) refreshManifest() else pollActivation() },
            { if (currentItems.isNotEmpty() || currentFrame != null) playCurrentItem() },
            { action -> when (action) {
                PlayerMaintenance.RECONFIGURE -> startNewConfiguration()
                PlayerMaintenance.CLEAR_CACHE -> clearPlayerCache()
                PlayerMaintenance.UPDATE -> updatePlayer()
                PlayerMaintenance.DEVICE_SETTINGS -> openDeviceSettings()
                PlayerMaintenance.EXIT -> {
                    PlayerLog.info("Player exit requested")
                    stopCurrentMedia()
                    finishAndRemoveTask()
                }
            } })
    }

    private fun openDeviceSettings() {
        PlayerLog.info("Device settings requested")
        try {
            startActivity(android.content.Intent(Settings.ACTION_SETTINGS))
        } catch (error: Exception) {
            PlayerLog.w("TecPlayer", "Device settings unavailable", error)
            try {
                startActivity(android.content.Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:$packageName")))
            } catch (fallback: Exception) {
                PlayerLog.w("TecPlayer", "Application settings unavailable", fallback)
            }
        }
    }
    private val menuGesture by lazy {
        GestureDetector(this, object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(event: MotionEvent) = true
            override fun onDoubleTap(event: MotionEvent): Boolean {
                mainHandler.post { if (!isFinishing && !isDestroyed) remoteMenu.show() }
                return true
            }
        })
    }
    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        menuGesture.onTouchEvent(event)
        return super.dispatchTouchEvent(event)
    }
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode in intArrayOf(KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER)) {
            if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) remoteMenu.show()
            return true
        }
        return super.dispatchKeyEvent(event)
    }
    private fun remoteSnapshot() = remoteDiagnostics.snapshot(isPlayingMedia || currentStage != null,
        resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_PORTRAIT)

    private fun menuSnapshot(): JSONObject {
        val zones = currentFrame?.optJSONArray("zones")
        val result = remoteSnapshot()
            .put("itemCount", currentItems.size)
            .put("itemPosition", if (currentItems.isEmpty()) 0 else currentItemIndex + 1)
            .put("zoneCount", zones?.length() ?: if (currentItems.isEmpty()) 0 else 1)
            .put("playlistVersion", currentPlaylistVersion ?: "")
            .put("lastSyncMs", lastManifestSyncMs)
            .put("cacheBytes", offlineStore.mediaBytes())
            .put("pendingPlays", readPlaybackEvents().length())
            .put("screenWidth", resources.displayMetrics.widthPixels)
            .put("screenHeight", resources.displayMetrics.heightPixels)
            .put("updateStatus", updateStatus)
            .put("updateReady", updateReady)
        serverOnline?.let { result.put("serverOnline", it) }
        return result
    }

    private fun updatePlayer() {
        val updater = playerUpdater ?: PlayerUpdater(this, baseUrl) { status, ready ->
            updateStatus = status
            updateReady = ready
            remoteMenu.refresh()
        }.also { playerUpdater = it }
        if (updater.ready) updater.install() else updater.download()
    }

    @Deprecated("Android permission activity result")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: android.content.Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == PlayerUpdater.INSTALL_PERMISSION) playerUpdater?.permissionReturned()
    }

    private fun clearPlayerCache() {
        if (cacheMaintenance) return
        PlayerLog.info("Media cache clear requested")
        cacheMaintenance = true
        cacheGeneration++
        showStatus(getString(R.string.control_cache_clearing))
        submit(downloadExecutor) {
            offlineStore.clearMedia()
            mainHandler.post {
                if (isDestroyed) return@post
                cacheMaintenance = false
                if (currentItems.isNotEmpty() || currentFrame != null) playCurrentItem()
                if (heartbeatStarted) refreshManifest()
            }
        }
    }

    private fun startNewConfiguration() {
        if (cacheMaintenance) return
        PlayerLog.info("New configuration requested")
        cacheMaintenance = true
        cacheGeneration++
        requestGeneration++
        heartbeatStarted = false
        showStatus(getString(R.string.control_cache_clearing))
        submit(downloadExecutor) {
            offlineStore.clearMedia()
            offlineStore.clearManifest()
            mainHandler.post {
                if (isDestroyed) return@post
                prefs.edit().remove("device_uuid").remove("device_secret").remove("playlist_signature")
                    .remove(PENDING_PLAYBACK_EVENTS_KEY).commit()
                recreate()
            }
        }
    }

    private fun pollRemoteTools() {
        if (!remoteEndpointAvailable || remotePollInFlight) return
        remotePollInFlight = true
        val body = JSONObject().put("deviceUuid", deviceUuid)
        if (remoteEnabled) body.put("telemetry", remoteSnapshot())
        apiRequest("POST", "/api/player/remote/poll", body, onSuccess = { response ->
            remotePollInFlight = false
            remoteEnabled = response.optBoolean("enabled", false)
            val command = response.optJSONObject("command")
            if (remoteEnabled && command != null && command.optString("command") in setOf("status", "memory", "storage", "network", "refresh")) {
                if (command.optString("command") == "refresh") refreshManifest()
                val result = JSONObject().put("deviceUuid", deviceUuid).put("commandId", command.optString("id"))
                    .put("telemetry", remoteSnapshot())
                apiRequest("POST", "/api/player/remote/result", result, onSuccess = {}, onFailure = {})
            }
        }, onFailure = { error ->
            remotePollInFlight = false
            remoteEnabled = false
            if (error.message?.contains("HTTP 404") == true) remoteEndpointAvailable = false
        })
    }
    private val refreshTask = Runnable { refreshManifest() }
    private val prefs by lazy { getSharedPreferences("tecplayer", 0) }
    private val baseUrl by lazy { BuildConfig.API_BASE_URL.trimEnd('/') }
    private val deviceUuid: String
        get() = prefs.getString("device_uuid", null) ?: UUID.randomUUID().toString().also {
            prefs.edit().putString("device_uuid", it).apply()
        }

    // Segredo emitido pelo servidor no registro; so e enviado para o proprio servidor.
    private fun authHeaders(): Map<String, String> =
        prefs.getString("device_secret", null)?.let { mapOf("Authorization" to "Device $it") } ?: emptyMap()

    private var currentMediaView: View? = null
    private var currentAudioPlayer: MediaPlayer? = null
    private var playbackTimer: Runnable? = null
    private var playbackGeneration = 0
    private var registrationInFlight = false
    private var heartbeatStarted = false
    private var playbackEventFlushInFlight = false
    private var playbackEventRetryAtMillis = 0L
    private var manifestRequestInFlight = false
    private var isPlayingMedia = false
    private var currentItems = emptyList<JSONObject>()
    private var currentItemIndex = 0
    private var currentPlaybackSlots = emptyList<JSONObject>()
    private var currentPlaybackSlotIndex = 0
    private var currentPlaybackSlotItemOffset = 0
    private val playbackSlotCursors = mutableMapOf<String, Int>()
    private var currentFrame: JSONObject? = null
    private var footerGeneration = 0
    private var currentStage: FrameLayout? = null
    private var currentZoneContainers: Map<String, FrameLayout> = emptyMap()
    private var currentFrameGeometrySignature: String? = null
    private var currentFooterSignature: String? = null
    private val frameZoneTimers = mutableMapOf<String, Runnable>()
    private val frameZonePlayers = mutableMapOf<String, MediaPlayer>()
    private val frameZoneFit = mutableMapOf<String, String>()
    private val frameZonePosition = mutableMapOf<String, Pair<Float, Float>>()
    private var currentPlaylistId: String? = null
    private var currentPlaylistVersion: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        PlayerLog.info("Player started")
        requestedOrientation = prefs.getInt("local_orientation", -1).takeIf { it != -1 }
            ?: prefs.getInt("playback_orientation", ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE)
        window.attributes = window.attributes.apply { screenBrightness = prefs.getFloat("local_brightness", -1f) }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        applyImmersiveMode()
        showStatus("Conectando ao servidor…")
        restoreOfflinePlaylist()
        registerDevice()
        askAutoStartPermission()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) applyImmersiveMode()
    }

    override fun onDestroy() {
        remoteMenu.close()
        playerUpdater?.close()
        playbackGeneration++
        mainHandler.removeCallbacksAndMessages(null)
        stopCurrentMedia()
        httpExecutor.shutdownNow()
        mediaExecutor.shutdownNow()
        downloadExecutor.shutdownNow()
        super.onDestroy()
    }

    /** Android 10+ só deixa abrir sozinho ao ligar com "sobrepor outros apps". Pede uma vez, na instalação. */
    private fun askAutoStartPermission() {
        if (android.os.Build.VERSION.SDK_INT < 29 || Settings.canDrawOverlays(this)) return
        if (prefs.getBoolean("asked_autostart", false)) return
        prefs.edit().putBoolean("asked_autostart", true).apply()
        try {
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        } catch (error: Exception) {
            PlayerLog.w("TecPlayer", "Autostart permission screen unavailable", error)
        }
    }

    // Respostas que chegam depois do encerramento não podem usar um executor já desligado.
    private fun submit(executor: ExecutorService, task: () -> Unit) {
        if (!executor.isShutdown) executor.execute { task() }
    }

    private fun applyImmersiveMode() {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_FULLSCREEN
            or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_LAYOUT_STABLE)
    }

    private fun telemetry() = JSONObject()
        .put("appVersion", BuildConfig.VERSION_NAME)
        .put("appVersionCode", BuildConfig.VERSION_CODE)
        .put("app_version", BuildConfig.VERSION_NAME)
        .put("app_version_code", BuildConfig.VERSION_CODE)
        .put("sdkInt", android.os.Build.VERSION.SDK_INT)
        .put("sdk_int", android.os.Build.VERSION.SDK_INT)
        .put("buildFingerprint", android.os.Build.FINGERPRINT)
        .put("build_fingerprint", android.os.Build.FINGERPRINT)

    private fun registerDevice() {
        if (registrationInFlight) return
        registrationInFlight = true
        apiRequest(
            "POST", "/api/player/register",
            telemetry()
                .put("deviceUuid", deviceUuid)
                .put("manufacturer", android.os.Build.MANUFACTURER)
                .put("model", android.os.Build.MODEL)
                .put("androidVersion", android.os.Build.VERSION.RELEASE),
            onSuccess = { response ->
                registrationInFlight = false
                serverOnline = true
                response.optString("deviceSecret").takeIf { it.isNotBlank() }
                    ?.let { prefs.edit().putString("device_secret", it).apply() }
                handleDeviceState(response.optJSONObject("state") ?: JSONObject())
                scheduleActivationPoll(5_000)
            },
            onFailure = { error ->
                registrationInFlight = false
                serverOnline = false
                if (error.message?.contains("DEVICE_AUTH_REQUIRED") == true) {
                    // O servidor nao reconhece mais a credencial: recomeca como dispositivo novo.
                    prefs.edit().remove("device_uuid").remove("device_secret").apply()
                    forgetPlaylist()
                }
                showOfflineNotice()
                scheduleRegistrationRetry()
            }
        )
    }

    private fun scheduleRegistrationRetry() {
        mainHandler.postDelayed({ registerDevice() }, 5_000)
    }

    private fun scheduleActivationPoll(delayMs: Long) {
        mainHandler.postDelayed({ pollActivation() }, delayMs)
    }

    private fun pollActivation() {
        apiRequest("GET", "/api/player/activation/$deviceUuid", null,
            onSuccess = { response ->
                serverOnline = true
                handleDeviceState(response.optJSONObject("state") ?: JSONObject())
                scheduleActivationPoll(if (heartbeatStarted) 30_000 else 5_000)
            },
            onFailure = {
                serverOnline = false
                showOfflineNotice()
                scheduleActivationPoll(5_000)
            })
    }

    private fun handleDeviceState(state: JSONObject) {
        when (state.optString("status")) {
            "AUTHORIZED" -> {
                if (!heartbeatStarted) sendHeartbeat()
                refreshManifest()
            }
            "PENDING" -> {
                forgetPlaylist()
                val code = listOf("activationCode", "activation_code", "code")
                    .firstNotNullOfOrNull { key -> state.optString(key).takeIf { it.matches(Regex("\\d{6}")) } }
                showActivation(code, true)
            }
            "CUSTOMER_SUSPENDED", "LICENSE_SUSPENDED", "LICENSE_EXPIRED" -> {
                forgetPlaylist()
                showStatus("PLAYER TEMPORARIAMENTE INDISPONÍVEL")
            }
            "REVOKED" -> {
                forgetPlaylist()
                showStatus("DISPOSITIVO NÃO AUTORIZADO\n\nAtive novamente no TecPlay.")
            }
            else -> if (!isPlayingMedia && currentItems.isEmpty()) showStatus("Conectando ao TecPlay…")
        }
    }

    private fun sendHeartbeat() {
        apiRequest("POST", "/api/player/heartbeat",
            telemetry()
                .put("deviceUuid", deviceUuid)
                .put("manufacturer", android.os.Build.MANUFACTURER)
                .put("model", android.os.Build.MODEL)
                .put("androidVersion", android.os.Build.VERSION.RELEASE),
            onSuccess = { response ->
                serverOnline = true
                val state = response.optJSONObject("state") ?: JSONObject()
                if (state.optString("status") == "AUTHORIZED") {
                    heartbeatStarted = true
                    pollRemoteTools()
                    flushPlaybackEvents()
                    mainHandler.postDelayed({ sendHeartbeat() }, 15_000)
                    refreshManifest()
                } else {
                    heartbeatStarted = false
                    handleDeviceState(state)
                }
            },
            onFailure = {
                serverOnline = false
                showOfflineNotice()
                mainHandler.postDelayed({ sendHeartbeat() }, 5_000)
            })
    }

    private fun refreshManifest() {
        if (manifestRequestInFlight) return
        manifestRequestInFlight = true
        apiRequest("GET", "/api/player/manifest/$deviceUuid", null,
            onSuccess = { response ->
                manifestRequestInFlight = false
                lastManifestSyncMs = System.currentTimeMillis()
                val manifest = response.optJSONObject("manifest")
                applyManifest(manifest)
                keepOfflineCopy(manifest)
                scheduleRefresh(15_000)
            },
            onFailure = {
                manifestRequestInFlight = false
                if (!isPlayingMedia && currentItems.isEmpty()) showStatus("PLAYER ATIVO\n\nAguardando playlist…")
                scheduleRefresh(10_000)
            })
    }

    private fun scheduleRefresh(delayMs: Long) {
        mainHandler.removeCallbacks(refreshTask)
        mainHandler.postDelayed(refreshTask, delayMs)
    }

    private fun applyManifest(manifest: JSONObject?) {
        val itemsJson = manifest?.optJSONArray("items") ?: JSONArray()
        val items = (0 until itemsJson.length()).mapNotNull { itemsJson.optJSONObject(it) }
        val slotsJson = manifest?.optJSONArray("playback_slots") ?: JSONArray()
        val slots = (0 until slotsJson.length()).mapNotNull { slotsJson.optJSONObject(it) }
        val frame = manifest?.optJSONObject("frame")
        applyPlaybackOrientation(frame)
        if (manifest == null || items.isEmpty()) {
            currentItems = emptyList()
            currentFrame = null
            currentPlaylistId = null
            currentPlaylistVersion = null
            showStatus("PLAYER ATIVO\n\nNenhuma playlist com conteúdo foi atribuída a esta TV.")
        } else {
            val playlistId = manifest.optString("playlist_id")
            val playlistVersion = manifest.optString("playlist_version")
            val itemSignature = items.joinToString("|") { "${it.optString("playlist_item_id")}:${it.optString("zone_id", "main")}:${it.optString("sha256")}:${it.optString("schedule")}" } + "|" + (frame?.toString() ?: "")
            val currentSignature = currentItems.joinToString("|") { "${it.optString("playlist_item_id")}:${it.optString("zone_id", "main")}:${it.optString("sha256")}:${it.optString("schedule")}" } + "|" + (currentFrame?.toString() ?: "")
            val previousSignature = prefs.getString("playlist_signature", "") ?: ""
            if (playlistId != currentPlaylistId || playlistVersion != currentPlaylistVersion || itemSignature != currentSignature || previousSignature != itemSignature) {
                currentItems = items
                currentPlaybackSlots = if (slots.isNotEmpty()) slots else items.mapIndexed { index, item ->
                    JSONObject().put("slot_id", item.optString("playlist_item_id", index.toString()))
                        .put("playback_mode", "ALL").put("items", JSONArray().put(item))
                }
                currentFrame = frame
                currentPlaylistId = playlistId
                currentPlaylistVersion = playlistVersion
                prefs.edit().putString("playlist_signature", itemSignature).apply()
                currentItemIndex = 0
                currentPlaybackSlotIndex = 0
                currentPlaybackSlotItemOffset = 0
                playbackSlotCursors.clear()
                playCurrentItem()
            }
        }
    }

    private fun restoreOfflinePlaylist() {
        if (prefs.getString("device_secret", null) == null) return
        try {
            val manifest = JSONObject(offlineStore.loadManifest() ?: return)
            applyManifest(manifest)
        } catch (error: Exception) {
            PlayerLog.w("TecPlayer", "Offline playlist unavailable", error)
            offlineStore.clearManifest()
        }
    }

    private fun showOfflineNotice() {
        activationView?.let { it.update(it.activationCode, false); return }
        if (!isPlayingMedia && currentItems.isEmpty()) showStatus("Sem conexão com o servidor\n\nTentando novamente…")
    }

    private fun showActivation(code: String?, online: Boolean) {
        activationView?.let { it.update(code, online); return }
        playbackGeneration++
        stopCurrentMedia()
        val view = ActivationView(this)
        activationView = view
        view.update(code, online)
        setContentView(view)
        applyImmersiveMode()
    }

    private fun forgetPlaylist() {
        currentItems = emptyList()
        currentPlaybackSlots = emptyList()
        currentFrame = null
        currentPlaylistId = null
        currentPlaylistVersion = null
        offlineStore.clearManifest()
    }

    private fun cacheKey(item: JSONObject) = OfflineStore.key(item.optString("sha256"), item.optString("media_id"))

    /** Arquivos da playlist atual: chave local para o caminho no servidor. */
    private fun offlineFiles(manifest: JSONObject): Map<String, String> {
        val files = linkedMapOf<String, String>()
        val items = manifest.optJSONArray("items") ?: JSONArray()
        for (index in 0 until items.length()) {
            val item = items.optJSONObject(index) ?: continue
            val url = item.optString("url")
            if (url.isNotBlank()) files[cacheKey(item)] = url
        }
        val logo = manifest.optJSONObject("frame")?.optJSONObject("footer")?.optString("logo_url").orEmpty()
        if (logo.startsWith("/")) files[OfflineStore.key("", logo)] = logo
        return files
    }

    private fun keepOfflineCopy(manifest: JSONObject?) {
        if (cacheMaintenance) return
        if (manifest == null || currentItems.isEmpty()) {
            offlineStore.clearManifest()
            return
        }
        try { offlineStore.saveManifest(manifest.toString()) } catch (error: Exception) { PlayerLog.w("TecPlayer", "Could not save playlist", error) }
        val files = offlineFiles(manifest)
        val generation = cacheGeneration
        if (!syncInFlight.compareAndSet(false, true)) return
        submit(downloadExecutor) {
            try {
                var complete = true
                for ((key, path) in files) {
                    if (generation != cacheGeneration) return@submit
                    if (offlineStore.file(key) != null) continue
                    if (runCatching { download(key, path) }.isSuccess) continue
                    // Pouco espaço: apaga o que saiu da playlist e tenta mais uma vez.
                    offlineStore.prune(files.keys)
                    runCatching { download(key, path) }.onFailure {
                        complete = false
                        PlayerLog.w("TecPlayer", "Offline copy failed", it)
                    }
                }
                if (complete && generation == cacheGeneration) offlineStore.prune(files.keys)
            } finally {
                syncInFlight.set(false)
            }
        }
    }

    private fun download(key: String, path: String) {
        val connection = (URL("$baseUrl$path").openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 60_000
            authHeaders().forEach { (name, value) -> setRequestProperty(name, value) }
        }
        try {
            if (connection.responseCode !in 200..299) throw IOException("HTTP ${connection.responseCode}")
            val expected = connection.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
            connection.inputStream.use { offlineStore.save(key, it, expected) }
        } finally {
            connection.disconnect()
        }
    }

    /** Usa a cópia local quando existe; senão, transmite do servidor. */
    private fun mediaSource(item: JSONObject): Pair<Uri, Map<String, String>> {
        val local = offlineStore.file(cacheKey(item))
        return if (local != null) Uri.fromFile(local) to emptyMap() else Uri.parse("$baseUrl${item.optString("url")}") to authHeaders()
    }

    private fun skipFailedItem(generation: Int) {
        // Espera antes de pular, para não girar sem parar quando falta internet e não há cópia.
        mainHandler.postDelayed({ if (generation == playbackGeneration) advanceToNextItem() }, 2_000)
    }

    private fun applyPlaybackOrientation(frame: JSONObject?) {
        val orientation = if (frame?.optString("orientation", "landscape")?.equals("portrait", ignoreCase = true) == true) {
            ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        } else {
            ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        }
        if (prefs.getInt("playback_orientation", ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE) != orientation) {
            prefs.edit().putInt("playback_orientation", orientation).apply()
        }
        val effective = prefs.getInt("local_orientation", -1).takeIf { it != -1 } ?: orientation
        if (requestedOrientation != effective) requestedOrientation = effective
    }

    private fun stopPlayableFrameZones() {
        frameZoneTimers.keys.filter { it != "footer-clock" }.forEach { key ->
            frameZoneTimers.remove(key)?.let(mainHandler::removeCallbacks)
        }
        frameZonePlayers.values.forEach { player ->
            try { if (player.isPlaying) player.stop() } catch (_: Exception) { }
            try { player.release() } catch (_: Exception) { }
        }
        frameZonePlayers.clear()
    }

    private fun stopCurrentMedia() {
        footerGeneration++
        currentStage = null
        currentZoneContainers = emptyMap()
        currentFrameGeometrySignature = null
        currentFooterSignature = null
        playbackTimer?.let(mainHandler::removeCallbacks)
        playbackTimer = null
        (currentMediaView as? VideoView)?.stopPlayback()
        currentMediaView = null
        currentAudioPlayer?.let { player ->
            try { if (player.isPlaying) player.stop() } catch (_: Exception) { }
            try { player.release() } catch (_: Exception) { }
        }
        currentAudioPlayer = null
        frameZoneTimers.values.forEach(mainHandler::removeCallbacks)
        frameZoneTimers.clear()
        frameZonePlayers.values.forEach { player ->
            try { if (player.isPlaying) player.stop() } catch (_: Exception) { }
            try { player.release() } catch (_: Exception) { }
        }
        frameZonePlayers.clear()
        isPlayingMedia = false
    }

    private fun showStatus(message: String) {
        activationView = null
        playbackGeneration++
        stopCurrentMedia()
        val background = try { getColor(R.color.background_color) } catch (_: Exception) { Color.rgb(8, 11, 16) }
        val root = FrameLayout(this).apply { setBackgroundColor(background) }
        val label = TextView(this).apply {
            text = message
            setTextColor(Color.WHITE)
            textSize = 24f
            gravity = Gravity.CENTER
            setPadding(48, 28, 48, 28)
        }
        root.addView(label, FrameLayout.LayoutParams(-1, -1))
        setContentView(root)
        applyImmersiveMode()
    }

    private fun playCurrentItem() {
        currentFrame?.let { frame ->
            if (!frame.optBoolean("sequence_mode", false)) {
                playFrameZones(frame)
                return
            }
        }
        if (currentItems.isEmpty() && currentPlaybackSlots.isEmpty()) return
        if (currentItems.isNotEmpty() && currentItems.none(::isItemActive)) {
            waitForSchedule()
            return
        }
        stopCurrentMedia()
        val generation = ++playbackGeneration
        val item = activePlaybackItem() ?: return
        if (!isItemActive(item)) {
            mainHandler.post { if (generation == playbackGeneration) advanceToNextItem() }
            return
        }
        val url = item.optString("url")
        val mediaType = item.optString("type").uppercase()
        // No modo sequencial cada bloco ocupa a tela inteira durante sua vez.
        val zoneId = item.optString("zone_id", "main")
        val zones = currentFrame?.optJSONArray("zones")
        if (currentFrame?.optBoolean("sequence_mode", false) == true && zones != null) {
            for (index in 0 until zones.length()) {
                val zone = zones.optJSONObject(index) ?: continue
                if (zone.optString("id") != zoneId) continue
                frameZoneFit[zoneId] = zone.optString("fit", "fill")
                val position = zone.optJSONObject("position")
                frameZonePosition[zoneId] = ((position?.optDouble("x", 50.0) ?: 50.0).coerceIn(0.0, 100.0) / 100).toFloat() to
                    ((position?.optDouble("y", 50.0) ?: 50.0).coerceIn(0.0, 100.0) / 100).toFloat()
                break
            }
        }
        if (url.isBlank()) {
            advanceToNextItem()
            return
        }

        if (mediaType == "AUDIO") {
            val audioPlayer = MediaPlayer()
            currentAudioPlayer = audioPlayer
            val audioStage = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
            val audioLabel = TextView(this).apply {
                text = item.optString("name", "Reproduzindo música")
                setTextColor(Color.WHITE)
                textSize = 24f
                gravity = Gravity.CENTER
                setPadding(48, 28, 48, 28)
            }
            audioStage.addView(audioLabel, FrameLayout.LayoutParams(-1, -1))
            showMediaView(audioStage)
            try {
                mediaSource(item).let { (uri, headers) -> audioPlayer.setDataSource(this, uri, headers) }
                audioPlayer.setOnPreparedListener { prepared ->
                    if (generation != playbackGeneration || currentAudioPlayer !== prepared) return@setOnPreparedListener
                    isPlayingMedia = true
                    prepared.start()
                    recordPlayback(item, -1)
                }
                audioPlayer.setOnCompletionListener { if (generation == playbackGeneration) advanceToNextItem() }
                audioPlayer.setOnErrorListener { _, what, extra ->
                    PlayerLog.e("TecPlayer", "Audio playback failed: what=$what extra=$extra")
                    if (generation == playbackGeneration) skipFailedItem(generation)
                    true
                }
                audioPlayer.prepareAsync()
            } catch (error: Exception) {
                PlayerLog.e("TecPlayer", "Audio playback setup failed", error)
                skipFailedItem(generation)
            }
        } else if (mediaType == "VIDEO" && currentFrame?.optBoolean("sequence_mode", false) == true) {
            val backdrop = if (frameZoneFit[zoneId] == "contain") framingBackdrop() else null
            val texture = TextureView(this).apply { isOpaque = backdrop == null }
            var surface: Surface? = null
            texture.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                override fun onSurfaceTextureAvailable(st: SurfaceTexture, width: Int, height: Int) {
                    if (generation != playbackGeneration) return
                    val player = MediaPlayer()
                    currentAudioPlayer = player
                    try {
                        surface = Surface(st)
                        player.setSurface(surface)
                        mediaSource(item).let { (uri, headers) -> player.setDataSource(this@MainActivity, uri, headers) }
                        player.setOnPreparedListener { prepared ->
                            if (generation != playbackGeneration || currentAudioPlayer !== prepared) return@setOnPreparedListener
                            if (item.optInt("muted", item.optInt("item_muted", 0)) == 1) prepared.setVolume(0f, 0f)
                            fitVideo(texture, prepared, zoneId)
                            isPlayingMedia = true
                            prepared.start()
                            recordPlayback(item, -1)
                        }
                        player.setOnCompletionListener { if (generation == playbackGeneration) advanceToNextItem() }
                        player.setOnErrorListener { _, _, _ -> if (generation == playbackGeneration) skipFailedItem(generation); true }
                        player.prepareAsync()
                    } catch (error: Exception) {
                        PlayerLog.e("TecPlayer", "Sequence video setup failed", error)
                        if (generation == playbackGeneration) skipFailedItem(generation)
                    }
                }
                override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, width: Int, height: Int) {
                    currentAudioPlayer?.let { fitVideo(texture, it, zoneId) }
                }
                override fun onSurfaceTextureUpdated(st: SurfaceTexture) {
                    updateVideoBackdrop(texture, backdrop, currentAudioPlayer)
                }
                override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
                    surface?.release()
                    surface = null
                    return true
                }
            }
            currentMediaView = texture
            if (backdrop != null) {
                val layer = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
                layer.addView(backdrop, FrameLayout.LayoutParams(-1, -1))
                layer.addView(texture, FrameLayout.LayoutParams(-1, -1))
                showMediaView(layer)
            } else showMediaView(texture)
        } else if (mediaType == "VIDEO") {
            val video = VideoView(this)
            currentMediaView = video
            showMediaView(video)
            video.setOnPreparedListener { player ->
                if (generation != playbackGeneration) return@setOnPreparedListener
                val muted = item.optInt("muted", item.optInt("item_muted", 0)) == 1
                if (muted) player.setVolume(0f, 0f)
                isPlayingMedia = true
                video.start()
                recordPlayback(item, -1)
            }
            video.setOnCompletionListener { if (generation == playbackGeneration) advanceToNextItem() }
            video.setOnErrorListener { _, what, extra ->
                PlayerLog.e("TecPlayer", "Video playback failed: what=$what extra=$extra")
                skipFailedItem(generation)
                true
            }
            mediaSource(item).let { (uri, headers) -> video.setVideoURI(uri, headers) }
            video.requestFocus()
        } else {
            val backdrop = if (currentFrame?.optBoolean("sequence_mode", false) == true && frameZoneFit[zoneId] == "contain") framingBackdrop() else null
            val image = ImageView(this).apply {
                scaleType = if (currentFrame?.optBoolean("sequence_mode", false) == true) imageScaleFor(zoneId) else ImageView.ScaleType.CENTER_CROP
                if (backdrop == null) setBackgroundColor(Color.BLACK)
            }
            currentMediaView = image
            if (backdrop != null) {
                val layer = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
                layer.addView(backdrop, FrameLayout.LayoutParams(-1, -1))
                layer.addView(image, FrameLayout.LayoutParams(-1, -1))
                showMediaView(layer)
            } else showMediaView(image)
            submit(mediaExecutor) {
                try {
                    val bitmap = downloadBitmap("$baseUrl$url", offlineStore.file(cacheKey(item)))
                    mainHandler.post {
                        if (generation != playbackGeneration) {
                            bitmap.recycle()
                            return@post
                        }
                        image.setImageBitmap(bitmap)
                        backdrop?.let { updateFramingBackdrop(it, bitmap) }
                        if (currentFrame?.optBoolean("sequence_mode", false) == true) positionFrameImage(image, bitmap, zoneId)
                        isPlayingMedia = true
                        val duration = item.optInt("duration", 10).let { if (it <= 0) 10 else it.coerceAtMost(86_400) }
                        recordPlayback(item, duration)
                        playbackTimer = Runnable { if (generation == playbackGeneration) advanceToNextItem() }
                        mainHandler.postDelayed(playbackTimer!!, duration * 1_000L)
                    }
                } catch (error: Exception) {
                    PlayerLog.e("TecPlayer", "Image playback failed", error)
                    skipFailedItem(generation)
                }
            }
        }
    }

    /** Regra de datas, dias e horário da mídia, pelo relógio do aparelho. */
    private fun isItemActive(item: JSONObject): Boolean {
        val rule = item.optJSONObject("schedule") ?: return true
        val days = rule.optJSONArray("days")
        return ItemSchedule(
            startDate = rule.optString("startDate"),
            endDate = rule.optString("endDate"),
            days = (0 until (days?.length() ?: 0)).map { days!!.optInt(it) }.toSet(),
            startTime = rule.optString("startTime"),
            endTime = rule.optString("endTime")
        ).isActive(Calendar.getInstance())
    }

    /** Fora do horário de tudo: tela preta até alguma mídia voltar a valer. */
    private fun waitForSchedule() {
        showStatus("")
        val generation = playbackGeneration
        mainHandler.postDelayed({ if (generation == playbackGeneration) playCurrentItem() }, SCHEDULE_CHECK_MS)
    }

    // A small bitmap enlarged behind the foreground provides a soft, inexpensive
    // backdrop for letterboxed media, including on older Android devices.
    private fun framingBackdrop(): ImageView = ImageView(this).apply {
        scaleType = ImageView.ScaleType.CENTER_CROP
        alpha = 0.72f
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    private fun updateFramingBackdrop(view: ImageView, source: Bitmap) {
        if (source.width <= 0 || source.height <= 0) return
        val scale = 24f / maxOf(source.width, source.height)
        val small = Bitmap.createScaledBitmap(source,
            maxOf(1, (source.width * scale).roundToInt()),
            maxOf(1, (source.height * scale).roundToInt()), true)
        view.setImageBitmap(small)
    }

    private fun updateVideoBackdrop(texture: TextureView, backdrop: ImageView?, player: MediaPlayer?) {
        if (backdrop == null || player == null || !texture.isAvailable) return
        val now = android.os.SystemClock.elapsedRealtime()
        val last = (backdrop.tag as? Long) ?: 0L
        if (now - last < 1500) return
        try {
            val w = player.videoWidth
            val h = player.videoHeight
            if (w <= 0 || h <= 0) return
            val scale = 64f / maxOf(w, h)
            val bitmap = texture.getBitmap(maxOf(1, (w * scale).roundToInt()), maxOf(1, (h * scale).roundToInt())) ?: return
            updateFramingBackdrop(backdrop, bitmap)
            backdrop.tag = now
        } catch (_: Exception) { /* Surface may have been released. */ }
    }

    private fun imageScaleFor(zoneId: String) = when (frameZoneFit[zoneId]) {
        "contain" -> ImageView.ScaleType.FIT_CENTER
        "stretch" -> ImageView.ScaleType.FIT_XY
        else -> ImageView.ScaleType.MATRIX
    }

    private fun positionFrameImage(view: ImageView, bitmap: Bitmap, zoneId: String) {
        if (imageScaleFor(zoneId) != ImageView.ScaleType.MATRIX) return
        fun update() {
            if (view.width <= 0 || view.height <= 0) return
            val scale = maxOf(view.width.toFloat() / bitmap.width, view.height.toFloat() / bitmap.height)
            val (x, y) = frameZonePosition[zoneId] ?: (0.5f to 0.5f)
            view.imageMatrix = Matrix().apply {
                setScale(scale, scale)
                postTranslate((view.width - bitmap.width * scale) * x, (view.height - bitmap.height * scale) * y)
            }
        }
        view.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> update() }
        update()
    }

    private fun fitVideo(view: TextureView, player: MediaPlayer, zoneId: String) {
        val (scaleX, scaleY) = try {
            videoScale(frameZoneFit[zoneId] ?: "fill", view.width, view.height, player.videoWidth, player.videoHeight)
        } catch (_: IllegalStateException) { return } // ainda preparando ou já liberado
        val (x, y) = frameZonePosition[zoneId] ?: (0.5f to 0.5f)
        view.setTransform(Matrix().apply {
            setScale(scaleX, scaleY, view.width / 2f, view.height / 2f)
            if (frameZoneFit[zoneId] == null || frameZoneFit[zoneId] == "fill") {
                postTranslate(view.width * (1 - scaleX) * (x - 0.5f), view.height * (1 - scaleY) * (y - 0.5f))
            }
        })
    }

    private fun showMediaView(view: View) {
        val stage = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        stage.addView(view, FrameLayout.LayoutParams(-1, -1))
        setContentView(stage)
        applyImmersiveMode()
    }

    private fun playFrameZones(frame: JSONObject) {
        val zonesJson = frame.optJSONArray("zones") ?: JSONArray()
        if (zonesJson.length() == 0) return
        val zones = (0 until zonesJson.length()).mapNotNull { zonesJson.optJSONObject(it) }
        val geometrySignature = zones.joinToString("|") { z ->
            "${z.optString("id", "main")}:${z.optDouble("x", 0.0)}:${z.optDouble("y", 0.0)}:${z.optDouble("width", 100.0)}:${z.optDouble("height", 100.0)}"
        }
        val footer = frame.optJSONObject("footer")
        val footerEnabled = footer?.optBoolean("enabled", false) == true
        val footerSignature = if (footerEnabled) (footer?.toString() ?: "") else ""
        val reuseStageAndFooter = currentStage != null && footerEnabled &&
            geometrySignature == currentFrameGeometrySignature &&
            footerSignature == currentFooterSignature &&
            currentZoneContainers.containsKey("footer")

        if (reuseStageAndFooter) {
            stopPlayableFrameZones()
            val generation = ++playbackGeneration
            zones.forEach { zone ->
                val id = zone.optString("id", "main")
                val container = currentZoneContainers[id] ?: return@forEach
                frameZoneFit[id] = zone.optString("fit", "fill")
                val position = zone.optJSONObject("position")
                frameZonePosition[id] = ((position?.optDouble("x", 50.0) ?: 50.0).coerceIn(0.0, 100.0) / 100).toFloat() to
                    ((position?.optDouble("y", 50.0) ?: 50.0).coerceIn(0.0, 100.0) / 100).toFloat()
                if (id == "footer") return@forEach
                val itemsJson = zone.optJSONArray("items") ?: JSONArray()
                val items = (0 until itemsJson.length()).mapNotNull { itemsJson.optJSONObject(it) }
                if (items.isNotEmpty()) playFrameZone(id, container, items, 0, generation) else container.removeAllViews()
            }
            return
        }

        stopCurrentMedia()
        val generation = ++playbackGeneration
        val fGeneration = ++footerGeneration
        val stage = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        val containers = zones.associate { zone ->
            val id = zone.optString("id", "main")
            id to FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        }
        containers.values.forEach { stage.addView(it) }
        stage.addOnLayoutChangeListener { _, left, top, right, bottom, _, _, _, _ ->
            val width = (right - left).coerceAtLeast(1)
            val height = (bottom - top).coerceAtLeast(1)
            zones.forEach { zone ->
                val id = zone.optString("id", "main")
                val container = containers[id] ?: return@forEach
                val x = zone.optDouble("x", 0.0).coerceIn(0.0, 100.0)
                val y = zone.optDouble("y", 0.0).coerceIn(0.0, 100.0)
                val zoneWidth = zone.optDouble("width", 100.0).coerceIn(1.0, 100.0)
                val zoneHeight = zone.optDouble("height", 100.0).coerceIn(1.0, 100.0)
                val params = FrameLayout.LayoutParams(
                    (width * zoneWidth / 100.0).toInt().coerceAtLeast(1),
                    (height * zoneHeight / 100.0).toInt().coerceAtLeast(1)
                ).apply {
                    leftMargin = (width * x / 100.0).toInt()
                    topMargin = (height * y / 100.0).toInt()
                }
                container.layoutParams = params
            }
        }
        currentStage = stage
        currentZoneContainers = containers
        currentFrameGeometrySignature = geometrySignature
        currentFooterSignature = footerSignature
        setContentView(stage)
        applyImmersiveMode()
        zones.forEach { zone ->
            val id = zone.optString("id", "main")
            val itemsJson = zone.optJSONArray("items") ?: JSONArray()
            val items = (0 until itemsJson.length()).mapNotNull { itemsJson.optJSONObject(it) }
            val container = containers[id] ?: return@forEach
            frameZoneFit[id] = zone.optString("fit", "fill")
                val position = zone.optJSONObject("position")
                frameZonePosition[id] = ((position?.optDouble("x", 50.0) ?: 50.0).coerceIn(0.0, 100.0) / 100).toFloat() to
                    ((position?.optDouble("y", 50.0) ?: 50.0).coerceIn(0.0, 100.0) / 100).toFloat()
            if (id == "footer" && footerEnabled && footer != null) {
                showInteractiveFooter(container, footer, fGeneration)
            } else if (items.isNotEmpty()) playFrameZone(id, container, items, 0, generation)
        }
    }

    private fun showInteractiveFooter(container: FrameLayout, footer: JSONObject, generation: Int) {
        val widgets = footer.optJSONArray("widgets") ?: JSONArray()
        val orderedWidgets = (0 until widgets.length()).mapNotNull { widgets.optString(it).takeIf(String::isNotBlank) }
            .ifEmpty { listOf("clock", "quotes", "weather", "logo") }
        val background = safeColor(footer.optString("backgroundColor"), Color.rgb(11, 75, 40))
        val foreground = safeColor(footer.optString("textColor"), Color.WHITE)
        val accent = safeColor(footer.optString("accentColor"), Color.rgb(116, 195, 68))
        val barHeightPx = when {
            container.height > 0 -> container.height
            (container.layoutParams?.height ?: 0) > 0 -> container.layoutParams.height
            else -> (resources.displayMetrics.heightPixels * 0.12f).toInt()
        }.coerceAtLeast(dp(56))
        val h = barHeightPx.toFloat()
        // Tamanhos escolhidos no painel (1 = normal).
        val ts = footer.optDouble("textScale", 1.0).toFloat().coerceIn(0.85f, 1.3f)
        val ls = footer.optDouble("logoScale", 1.0).toFloat().coerceIn(0.85f, 1.3f)
        // Separador: seta (padrão) ou barra diagonal na altura inteira da faixa; cor própria ou a de destaque.
        val slashSeparator = footer.optString("separatorStyle") == "slash"
        // Idioma dos textos do rodapé (escolhido no painel): pt, en ou es.
        val footerLang = footer.optString("language", "pt").takeIf { it in setOf("pt", "en", "es") } ?: "pt"
        val footerLocale = when (footerLang) { "en" -> Locale.US; "es" -> Locale("es", "ES"); else -> Locale("pt", "BR") }
        val footerWords = when (footerLang) {
            "en" -> mapOf("today" to "Today", "USD" to "Dollar", "EUR" to "Euro", "GBP" to "Pound", "noRates" to "Rates unavailable")
            "es" -> mapOf("today" to "Hoy", "USD" to "Dólar", "EUR" to "Euro", "GBP" to "Libra", "noRates" to "Cotizaciones no disponibles")
            else -> mapOf("today" to "Hoje", "USD" to "Dólar", "EUR" to "Euro", "GBP" to "Libra", "noRates" to "Cotações indisponíveis")
        }
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding((h * 0.20f).toInt(), if (slashSeparator) 0 else (h * 0.06f).toInt(), (h * 0.16f).toInt(), if (slashSeparator) 0 else (h * 0.06f).toInt())
            setBackgroundColor(background)
        }
        container.removeAllViews()
        container.addView(row, FrameLayout.LayoutParams(-1, -1))
        val dividerW = (h * 0.12f).toInt().coerceAtLeast(dp(10))
        val dividerH = (h * 0.62f).toInt()
        val dividerMargin = (h * 0.08f).toInt()
        val addDivider = {
            val separatorColor = safeColor(footer.optString("separatorColor"), accent)
            val divider = FooterAccentDividerView(separatorColor, slashSeparator)
            val params = if (slashSeparator) LinearLayout.LayoutParams((h * 0.09f).toInt().coerceAtLeast(dp(6)), -1) else LinearLayout.LayoutParams(dividerW, dividerH)
            row.addView(divider, params.apply {
                val margin = if (slashSeparator) (h * 0.07f).toInt() else dividerMargin
                setMargins(margin, 0, margin, 0)
            })
        }
        orderedWidgets.forEachIndexed { widgetIndex, key ->
            if (widgetIndex > 0 && key != "logo") addDivider()
            when (key) {
                "clock" -> {
                    // Hora grande; ao lado, dia da semana em cima e data embaixo.
                    val clockView = fitFooterText(footerTextViewPx("--:--", foreground, h * 0.46f * ts, true), h * 0.46f * ts)
                    val weekdayView = fitFooterText(footerTextViewPx("", foreground, h * 0.21f * ts, true), h * 0.21f * ts)
                    val dateView = fitFooterText(footerTextViewPx("", accent, h * 0.21f * ts, true), h * 0.21f * ts)
                    val dateColumn = LinearLayout(this).apply {
                        orientation = LinearLayout.VERTICAL
                        gravity = Gravity.CENTER_VERTICAL
                        addView(weekdayView, LinearLayout.LayoutParams(-1, (h * 0.29f).toInt()))
                        addView(dateView, LinearLayout.LayoutParams(-1, (h * 0.29f).toInt()))
                    }
                    val clockBlock = LinearLayout(this).apply {
                        orientation = LinearLayout.HORIZONTAL
                        gravity = Gravity.CENTER_VERTICAL
                        addView(clockView, LinearLayout.LayoutParams(0, (h * 0.80f).toInt(), 1.15f))
                        addView(dateColumn, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = (h * 0.14f).toInt() })
                    }
                    row.addView(clockBlock, LinearLayout.LayoutParams(0, -1, 1.45f))
                    val ptBr = footerLocale
                    val updateClock = object : Runnable {
                        override fun run() {
                            if (generation != footerGeneration) return
                            val timezone = footer.optString("timezone", "America/Sao_Paulo")
                            val zone = try { TimeZone.getTimeZone(timezone) } catch (_: Exception) { TimeZone.getDefault() }
                            val now = Date()
                            clockView.text = SimpleDateFormat("HH:mm", Locale.getDefault()).apply { timeZone = zone }.format(now)
                            weekdayView.text = SimpleDateFormat("EEEE", ptBr).apply { timeZone = zone }.format(now)
                                .replace("-feira", "", ignoreCase = true)
                                .replaceFirstChar { ch -> if (ch.isLowerCase()) ch.titlecase(ptBr) else ch.toString() }
                            dateView.text = SimpleDateFormat(if (footerLang == "en") "MM/dd" else "dd/MM", ptBr).apply { timeZone = zone }.format(now)
                            mainHandler.postDelayed(this, 1_000)
                        }
                    }
                    frameZoneTimers["footer-clock"]?.let(mainHandler::removeCallbacks)
                    frameZoneTimers["footer-clock"] = updateClock
                    updateClock.run()
                }
                "quotes" -> {
                    val rates = footer.optJSONArray("rates") ?: JSONArray()
                    val currencyNames = mapOf("USD" to footerWords.getValue("USD"), "EUR" to footerWords.getValue("EUR"), "GBP" to footerWords.getValue("GBP"))
                    val quoteRow = LinearLayout(this).apply {
                        orientation = LinearLayout.HORIZONTAL
                        gravity = Gravity.CENTER
                    }
                    var addedPairs = 0
                    for (idx in 0 until rates.length()) {
                        val rate = rates.optJSONObject(idx) ?: continue
                        val amount = rate.optDouble("rate", Double.NaN)
                        if (!amount.isFinite()) continue
                        val base = rate.optString("base").uppercase(Locale.ROOT)
                        val title = currencyNames[base] ?: base
                        val formatted = "R$ ${String.format(Locale.US, "%.2f", amount).let { if (footerLang == "en") it else it.replace('.', ',') }}"
                        val pairCol = LinearLayout(this).apply {
                            orientation = LinearLayout.VERTICAL
                            gravity = Gravity.CENTER
                            addView(fitFooterText(footerTextViewPx(title, accent, h * 0.19f * ts, true), h * 0.19f * ts).apply { gravity = Gravity.CENTER }, LinearLayout.LayoutParams(-1, (h * 0.27f).toInt()))
                            addView(fitFooterText(footerTextViewPx(formatted, foreground, h * 0.23f * ts, true), h * 0.23f * ts).apply { gravity = Gravity.CENTER }, LinearLayout.LayoutParams(-1, (h * 0.31f).toInt()))
                        }
                        quoteRow.addView(pairCol, LinearLayout.LayoutParams(0, -2, 1f).apply {
                            if (addedPairs > 0) marginStart = (h * 0.12f).toInt()
                        })
                        addedPairs += 1
                    }
                    if (addedPairs == 0) {
                        quoteRow.addView(fitFooterText(footerTextViewPx(footerWords.getValue("noRates"), foreground, h * 0.22f * ts, false), h * 0.22f * ts).apply { alpha = .75f; gravity = Gravity.CENTER }, LinearLayout.LayoutParams(-1, (h * 0.40f).toInt()))
                    }
                    row.addView(quoteRow, LinearLayout.LayoutParams(0, -1, 1.1f))
                }
                "weather" -> {
                    // Cada dia: ícone à esquerda; nome do dia em cima e temperaturas embaixo, sem encostar na borda.
                    val weather = footer.optJSONObject("weather") ?: JSONObject()
                    val days = weather.optJSONObject("forecast")?.optJSONArray("days")
                    val timezone = footer.optString("timezone", "America/Sao_Paulo")
                    val zone = try { TimeZone.getTimeZone(timezone) } catch (_: Exception) { TimeZone.getDefault() }
                    val weatherRow = LinearLayout(this).apply {
                        orientation = LinearLayout.HORIZONTAL
                        gravity = Gravity.CENTER
                    }
                    val isoFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = zone }
                    val dayFormat = SimpleDateFormat("EEE", footerLocale).apply { timeZone = zone }
                    val iconSize = (h * 0.46f * ts.coerceAtMost(1.15f)).toInt()
                    for (offset in 0..1) {
                        val dayObj = days?.optJSONObject(offset)
                        val code = dayObj?.optInt("code", if (offset == 0) 3 else 0) ?: if (offset == 0) 3 else 0
                        val dateObj = dayObj?.optString("date")?.takeIf(String::isNotBlank)?.let {
                            try { isoFormat.parse(it) } catch (_: Exception) { null }
                        } ?: Calendar.getInstance(zone).apply { add(Calendar.DAY_OF_YEAR, offset) }.time
                        val rawShort = dayFormat.format(dateObj).replace(".", "")
                        val label = if (offset == 0) footerWords.getValue("today") else rawShort.replaceFirstChar { ch -> if (ch.isLowerCase()) ch.titlecase(footerLocale) else ch.toString() }
                        val max = dayObj?.optDouble("max", Double.NaN) ?: Double.NaN
                        val min = dayObj?.optDouble("min", Double.NaN) ?: Double.NaN
                        val temp = when {
                            max.isFinite() && min.isFinite() -> "${min.roundToInt()}° ${max.roundToInt()}°"
                            max.isFinite() -> "${max.roundToInt()}°"
                            else -> "--°"
                        }
                        val texts = LinearLayout(this).apply {
                            orientation = LinearLayout.VERTICAL
                            gravity = Gravity.CENTER_VERTICAL
                            addView(fitFooterText(footerTextViewPx(label, accent, h * 0.19f * ts, true), h * 0.19f * ts), LinearLayout.LayoutParams(-1, (h * 0.27f).toInt()))
                            addView(fitFooterText(footerTextViewPx(temp, foreground, h * 0.22f * ts, true), h * 0.22f * ts), LinearLayout.LayoutParams(-1, (h * 0.31f).toInt()))
                        }
                        val slot = LinearLayout(this).apply {
                            orientation = LinearLayout.HORIZONTAL
                            gravity = Gravity.CENTER_VERTICAL
                            addView(WeatherIconView(code), LinearLayout.LayoutParams(iconSize, iconSize))
                            addView(texts, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = (h * 0.08f).toInt() })
                        }
                        weatherRow.addView(slot, LinearLayout.LayoutParams(0, -2, 1f).apply {
                            if (offset > 0) marginStart = (h * 0.10f).toInt()
                        })
                    }
                    row.addView(weatherRow, LinearLayout.LayoutParams(0, -1, 1.4f))
                }
                "logo" -> {
                    // A logo ocupa quase toda a altura da faixa; o tamanho escolhido no painel muda a largura reservada.
                    val logoUrl = footer.optString("logo_url")
                    val logo = ImageView(this).apply { scaleType = ImageView.ScaleType.FIT_CENTER; adjustViewBounds = true }
                    val logoHeight = (h * 0.86f * ls).coerceAtMost(h * 0.94f).toInt()
                    row.addView(logo, LinearLayout.LayoutParams(0, logoHeight, 1.6f * ls).apply { gravity = Gravity.CENTER_VERTICAL; marginStart = (h * 0.10f).toInt() })
                    if (logoUrl.isNotBlank()) {
                        submit(mediaExecutor) {
                            try {
                                val bitmap = downloadBitmap("$baseUrl$logoUrl", offlineStore.file(OfflineStore.key("", logoUrl)))
                                mainHandler.post { if (generation == footerGeneration) logo.setImageBitmap(bitmap) else bitmap.recycle() }
                            } catch (error: Exception) { PlayerLog.w("TecPlayer", "Footer logo unavailable", error) }
                        }
                    }
                }
            }
        }
        isPlayingMedia = true
    }

    private inner class FooterAccentDividerView(private val accentColor: Int, private val slash: Boolean = false) : View(this) {
        private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = accentColor; style = Paint.Style.FILL }
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = accentColor
            style = Paint.Style.STROKE
            strokeWidth = dp(2).toFloat().coerceAtLeast(2f)
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }
        private val path = Path()
        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            if (slash) {
                // Linha diagonal fina de cima a baixo.
                path.reset()
                path.moveTo(width * 0.84f, 0f)
                path.lineTo(width.toFloat(), 0f)
                path.lineTo(width * 0.16f, height.toFloat())
                path.lineTo(0f, height.toFloat())
                path.close()
                canvas.drawPath(path, fillPaint)
                return
            }
            val cx = width * 0.42f
            val h = height.toFloat()
            val mid = h * 0.5f
            val tip = width * 0.78f
            path.reset()
            path.moveTo(cx, h * 0.08f)
            path.lineTo(cx, mid - h * 0.14f)
            path.lineTo(tip, mid)
            path.lineTo(cx, mid + h * 0.14f)
            path.lineTo(cx, h * 0.92f)
            canvas.drawPath(path, paint)
        }
    }

    private inner class WeatherIconView(private val weatherCode: Int) : View(this) {
        private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            val w = width.toFloat()
            val h = height.toFloat()
            val cx = w * 0.5f
            val cy = h * 0.5f
            if (weatherCode <= 1) {
                val r = minOf(w, h) * 0.36f
                fillPaint.shader = RadialGradient(cx, cy, r * 1.25f, Color.rgb(255, 232, 95), Color.argb(40, 245, 166, 35), Shader.TileMode.CLAMP)
                canvas.drawCircle(cx, cy, r * 1.25f, fillPaint)
                fillPaint.shader = null
                fillPaint.color = Color.rgb(255, 206, 38)
                canvas.drawCircle(cx, cy, r * 0.82f, fillPaint)
                return
            }
            fillPaint.shader = null
            if (weatherCode == 2) {
                fillPaint.color = Color.rgb(255, 206, 38)
                canvas.drawCircle(w * 0.34f, h * 0.34f, minOf(w, h) * 0.18f, fillPaint)
            }
            fillPaint.color = Color.rgb(236, 243, 248)
            canvas.drawCircle(w * 0.44f, h * 0.44f, minOf(w, h) * 0.22f, fillPaint)
            canvas.drawCircle(w * 0.62f, h * 0.48f, minOf(w, h) * 0.19f, fillPaint)
            canvas.drawCircle(w * 0.32f, h * 0.54f, minOf(w, h) * 0.16f, fillPaint)
            canvas.drawRoundRect(w * 0.24f, h * 0.48f, w * 0.78f, h * 0.69f, minOf(w, h) * 0.14f, minOf(w, h) * 0.14f, fillPaint)
            if (weatherCode >= 51) {
                fillPaint.color = Color.rgb(120, 205, 255)
                for (dx in listOf(0.35f, 0.50f, 0.65f)) {
                    canvas.drawCircle(w * dx, h * 0.80f, minOf(w, h) * 0.055f, fillPaint)
                }
            }
        }
    }

    private fun footerTextView(value: String, color: Int, sizeSp: Float, bold: Boolean): TextView = TextView(this).apply {
        text = value
        setTextColor(color)
        textSize = sizeSp
        gravity = Gravity.CENTER_VERTICAL
        includeFontPadding = false
        maxLines = 1
        ellipsize = android.text.TextUtils.TruncateAt.END
        if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
    }

    private fun footerTextViewPx(value: String, color: Int, sizePx: Float, bold: Boolean): TextView = TextView(this).apply {
        text = value
        setTextColor(color)
        setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, sizePx)
        gravity = Gravity.CENTER_VERTICAL
        includeFontPadding = false
        maxLines = 1
        ellipsize = android.text.TextUtils.TruncateAt.END
        if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
    }

    // Encolhe o texto até caber na largura do bloco (Android 8+); abaixo disso fica no tamanho pedido.
    private fun fitFooterText(view: TextView, maxPx: Float): TextView = view.apply {
        ellipsize = null
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            setAutoSizeTextTypeUniformWithConfiguration((maxPx * 0.45f).toInt().coerceAtLeast(8), maxPx.toInt().coerceAtLeast(9), 1, android.util.TypedValue.COMPLEX_UNIT_PX)
        }
    }

    private fun safeColor(value: String, fallback: Int): Int = try { Color.parseColor(value) } catch (_: Exception) { fallback }
    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun playFrameZone(zoneId: String, container: FrameLayout, items: List<JSONObject>, index: Int, generation: Int) {
        if (generation != playbackGeneration || items.isEmpty()) return
        val item = items[index.mod(items.size)]
        val url = item.optString("url")
        if (url.isBlank()) {
            playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
            return
        }
        frameZoneTimers.remove(zoneId)?.let(mainHandler::removeCallbacks)
        frameZonePlayers.remove(zoneId)?.let { player ->
            try { if (player.isPlaying) player.stop() } catch (_: Exception) { }
            try { player.release() } catch (_: Exception) { }
        }
        container.removeAllViews()
        if (items.none(::isItemActive)) {
            // Área sem nada no horário: fica preta e confere de novo.
            mainHandler.postDelayed({ playFrameZone(zoneId, container, items, index, generation) }, SCHEDULE_CHECK_MS)
            return
        }
        if (!isItemActive(item)) {
            playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
            return
        }
        // Com rodapé, os blocos sequenciais compartilham a mesma área física.
        item.optString("zone_fit").takeIf { it.isNotBlank() }?.let { fit ->
            frameZoneFit[zoneId] = fit
            val position = item.optJSONObject("zone_position")
            frameZonePosition[zoneId] = ((position?.optDouble("x", 50.0) ?: 50.0).coerceIn(0.0, 100.0) / 100).toFloat() to
                ((position?.optDouble("y", 50.0) ?: 50.0).coerceIn(0.0, 100.0) / 100).toFloat()
        }
        if (item.optString("type").equals("VIDEO", ignoreCase = true)) {
            var framePlayer: MediaPlayer? = null
            var frameSurface: Surface? = null
            val backdrop = if (frameZoneFit[zoneId] == "contain") framingBackdrop() else null
            backdrop?.let { container.addView(it, FrameLayout.LayoutParams(-1, -1)) }
            val texture = TextureView(this).apply {
                isOpaque = backdrop == null
                surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                    override fun onSurfaceTextureAvailable(surfaceTexture: SurfaceTexture, width: Int, height: Int) {
                        if (generation != playbackGeneration) return
                        val player = MediaPlayer()
                        framePlayer = player
                        frameZonePlayers[zoneId] = player
                        try {
                            frameSurface = Surface(surfaceTexture)
                            player.setSurface(frameSurface)
                            mediaSource(item).let { (uri, headers) -> player.setDataSource(this@MainActivity, uri, headers) }
                            player.setOnPreparedListener { prepared ->
                                if (generation != playbackGeneration || frameZonePlayers[zoneId] !== prepared) return@setOnPreparedListener
                                if (item.optInt("muted", item.optInt("item_muted", 0)) == 1) prepared.setVolume(0f, 0f)
                                fitVideo(this@apply, prepared, zoneId)
                                isPlayingMedia = true
                                prepared.start()
                                recordPlayback(item, -1)
                            }
                            player.setOnCompletionListener {
                                if (generation == playbackGeneration) playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
                            }
                            player.setOnErrorListener { _, what, extra ->
                                PlayerLog.e("TecPlayer", "Frame video playback failed: what=$what extra=$extra")
                                mainHandler.postDelayed({ playFrameZone(zoneId, container, items, (index + 1) % items.size, generation) }, 2_000)
                                true
                            }
                            player.prepareAsync()
                        } catch (error: Exception) {
                            PlayerLog.e("TecPlayer", "Frame video setup failed", error)
                            frameZonePlayers.remove(zoneId, player)
                            try { player.release() } catch (_: Exception) { }
                            mainHandler.postDelayed({ playFrameZone(zoneId, container, items, (index + 1) % items.size, generation) }, 2_000)
                        }
                    }

                    override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
                        framePlayer?.let { fitVideo(this@apply, it, zoneId) }
                    }

                    override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {
                        updateVideoBackdrop(this@apply, backdrop, framePlayer)
                    }

                    override fun onSurfaceTextureDestroyed(surfaceTexture: SurfaceTexture): Boolean {
                        val player = framePlayer
                        if (player != null && frameZonePlayers[zoneId] === player) {
                            frameZonePlayers.remove(zoneId)
                            try { player.setSurface(null) } catch (_: Exception) { }
                            try { player.release() } catch (_: Exception) { }
                        }
                        framePlayer = null
                        frameSurface?.release()
                        frameSurface = null
                        return true
                    }
                }
            }
            container.addView(texture, FrameLayout.LayoutParams(-1, -1))
        } else {
            val backdrop = if (frameZoneFit[zoneId] == "contain") framingBackdrop() else null
            backdrop?.let { container.addView(it, FrameLayout.LayoutParams(-1, -1)) }
            val image = ImageView(this).apply {
                scaleType = imageScaleFor(zoneId)
                if (backdrop == null) setBackgroundColor(Color.BLACK)
            }
            container.addView(image, FrameLayout.LayoutParams(-1, -1))
            submit(mediaExecutor) {
                try {
                    val bitmap = downloadBitmap("$baseUrl$url", offlineStore.file(cacheKey(item)))
                    mainHandler.post {
                        if (generation != playbackGeneration) { bitmap.recycle(); return@post }
                        image.setImageBitmap(bitmap)
                        backdrop?.let { updateFramingBackdrop(it, bitmap) }
                        positionFrameImage(image, bitmap, zoneId)
                        isPlayingMedia = true
                        val duration = item.optInt("duration", 10).let { if (it <= 0) 10 else it.coerceAtMost(86_400) }
                        recordPlayback(item, duration)
                        val timer = Runnable { if (generation == playbackGeneration) playFrameZone(zoneId, container, items, (index + 1) % items.size, generation) }
                        frameZoneTimers[zoneId] = timer
                        mainHandler.postDelayed(timer, duration * 1_000L)
                    }
                } catch (error: Exception) {
                    PlayerLog.e("TecPlayer", "Frame image playback failed", error)
                    mainHandler.postDelayed({ playFrameZone(zoneId, container, items, (index + 1) % items.size, generation) }, 2_000)
                }
            }
        }
    }

    private fun downloadBytes(url: String): ByteArray {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 30_000
            instanceFollowRedirects = true
            if (url.startsWith("$baseUrl/")) authHeaders().forEach { (name, value) -> setRequestProperty(name, value) }
        }
        try {
            if (connection.responseCode !in 200..299) throw IOException("HTTP ${connection.responseCode}")
            return connection.inputStream.use { it.readBytes() }
        } finally {
            connection.disconnect()
        }
    }

    private fun downloadBitmap(url: String, local: File?): Bitmap {
        val bytes = local?.readBytes() ?: downloadBytes(url)
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        val screenWidth = resources.displayMetrics.widthPixels.coerceAtLeast(1280)
        val screenHeight = resources.displayMetrics.heightPixels.coerceAtLeast(720)
        var sample = 1
        while (bounds.outWidth / sample > screenWidth * 2 || bounds.outHeight / sample > screenHeight * 2) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) ?: throw IOException("Imagem inválida")
    }

    private fun advanceToNextItem() {
        if (currentFrame?.optBoolean("sequence_mode", false) == true || currentPlaybackSlots.isEmpty()) {
            if (currentItems.isEmpty()) return
            currentItemIndex = (currentItemIndex + 1) % currentItems.size
        } else {
            val slot = currentPlaybackSlots[currentPlaybackSlotIndex.coerceIn(0, currentPlaybackSlots.lastIndex)]
            val choices = slot.optJSONArray("items") ?: JSONArray()
            val slotId = slot.optString("slot_id", currentPlaybackSlotIndex.toString())
            if (slot.optString("playback_mode") == "ONE_PER_TURN" && choices.length() > 0) {
                val perTurn = slot.optInt("items_per_turn", 1).coerceIn(1, choices.length())
                currentPlaybackSlotItemOffset += 1
                if (currentPlaybackSlotItemOffset >= perTurn) {
                    val cursor = playbackSlotCursors[slotId] ?: 0
                    playbackSlotCursors[slotId] = (cursor + perTurn) % choices.length()
                    currentPlaybackSlotItemOffset = 0
                    currentPlaybackSlotIndex = (currentPlaybackSlotIndex + 1) % currentPlaybackSlots.size
                }
            } else {
                currentPlaybackSlotItemOffset = 0
                currentPlaybackSlotIndex = (currentPlaybackSlotIndex + 1) % currentPlaybackSlots.size
            }
        }
        playCurrentItem()
    }

    private fun activePlaybackItem(): JSONObject? {
        if (currentFrame?.optBoolean("sequence_mode", false) == true || currentPlaybackSlots.isEmpty()) {
            return currentItems.getOrNull(currentItemIndex.coerceIn(0, (currentItems.size - 1).coerceAtLeast(0)))
        }
        val slot = currentPlaybackSlots.getOrNull(currentPlaybackSlotIndex) ?: return null
        val items = slot.optJSONArray("items") ?: return null
        if (items.length() == 0) return null
        val slotId = slot.optString("slot_id", currentPlaybackSlotIndex.toString())
        val cursor = playbackSlotCursors[slotId] ?: 0
        val offset = if (slot.optString("playback_mode") == "ONE_PER_TURN") currentPlaybackSlotItemOffset else 0
        return items.optJSONObject((cursor + offset) % items.length())
    }

    private fun recordPlayback(item: JSONObject, durationSeconds: Int) {
        val itemId = item.optString("playlist_item_id")
        val assetId = item.optString("media_id")
        if (itemId.isBlank() || assetId.isBlank()) return
        val eventId = UUID.randomUUID().toString()
        val playedAt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }.format(Date())
        val event = JSONObject()
            .put("deviceUuid", deviceUuid)
            .put("playlistItemId", itemId)
            .put("mediaAssetId", assetId)
            .put("durationSeconds", durationSeconds)
            .put("playedAt", playedAt)
            .put("eventId", eventId)
        val queue = readPlaybackEvents()
        if (queue.length() >= MAX_PENDING_PLAYBACK_EVENTS) {
            queue.remove(0)
            PlayerLog.w("TecPlayer", "Playback event queue reached its limit; oldest event was discarded")
        }
        queue.put(event)
        prefs.edit().putString(PENDING_PLAYBACK_EVENTS_KEY, queue.toString()).apply()
        flushPlaybackEvents()
    }

    private fun readPlaybackEvents(): JSONArray = try {
        JSONArray(prefs.getString(PENDING_PLAYBACK_EVENTS_KEY, "[]") ?: "[]")
    } catch (_: Exception) {
        JSONArray()
    }

    private fun flushPlaybackEvents() {
        if (!heartbeatStarted || playbackEventFlushInFlight || System.currentTimeMillis() < playbackEventRetryAtMillis) return
        val queue = readPlaybackEvents()
        val event = queue.optJSONObject(0) ?: run {
            if (queue.length() == 0) prefs.edit().remove(PENDING_PLAYBACK_EVENTS_KEY).apply()
            return
        }
        playbackEventFlushInFlight = true
        apiRequest("POST", "/api/player/playback", event,
            onSuccess = {
                val eventId = event.optString("eventId")
                val remaining = readPlaybackEvents()
                val updated = JSONArray()
                for (index in 0 until remaining.length()) {
                    val queued = remaining.optJSONObject(index) ?: continue
                    if (queued.optString("eventId") != eventId) updated.put(queued)
                }
                if (updated.length() == 0) prefs.edit().remove(PENDING_PLAYBACK_EVENTS_KEY).apply()
                else prefs.edit().putString(PENDING_PLAYBACK_EVENTS_KEY, updated.toString()).apply()
                playbackEventRetryAtMillis = 0L
                playbackEventFlushInFlight = false
                flushPlaybackEvents()
            },
            onFailure = {
                playbackEventFlushInFlight = false
                playbackEventRetryAtMillis = System.currentTimeMillis() + PLAYBACK_EVENT_RETRY_DELAY_MS
                PlayerLog.w("TecPlayer", "Playback event queued until the connection is restored")
            })
    }

    private fun apiRequest(
        method: String,
        path: String,
        body: JSONObject?,
        onSuccess: (JSONObject) -> Unit,
        onFailure: (Exception) -> Unit
    ) {
        val generation = requestGeneration
        submit(httpExecutor) {
            var connection: HttpURLConnection? = null
            try {
                connection = (URL("$baseUrl$path").openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    connectTimeout = 8_000
                    readTimeout = 15_000
                    setRequestProperty("Content-Type", "application/json")
                    authHeaders().forEach { (name, value) -> setRequestProperty(name, value) }
                    if (body != null) {
                        doOutput = true
                        outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                    }
                }
                val statusCode = connection.responseCode
                val stream = if (statusCode in 200..299) connection.inputStream else connection.errorStream
                val responseBody = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
                if (statusCode !in 200..299) throw IOException("HTTP $statusCode: $responseBody")
                val response = if (responseBody.isBlank()) JSONObject() else JSONObject(responseBody)
                mainHandler.post { if (!isDestroyed && generation == requestGeneration) onSuccess(response) }
            } catch (error: Exception) {
                PlayerLog.e("TecPlayer", "HTTP failure $method", error)
                mainHandler.post { if (!isDestroyed && generation == requestGeneration) onFailure(error) }
            } finally {
                connection?.disconnect()
            }
        }
    }

    private companion object {
        const val PENDING_PLAYBACK_EVENTS_KEY = "pending_playback_events"
        const val MAX_PENDING_PLAYBACK_EVENTS = 500
        const val PLAYBACK_EVENT_RETRY_DELAY_MS = 30_000L
        const val SCHEDULE_CHECK_MS = 15_000L
    }
}
