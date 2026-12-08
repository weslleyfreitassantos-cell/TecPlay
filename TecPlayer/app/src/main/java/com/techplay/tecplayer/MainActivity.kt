package com.techplay.tecplayer

import android.app.Activity
import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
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
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val httpExecutor = Executors.newSingleThreadExecutor()
    private val mediaExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val prefs by lazy { getSharedPreferences("tecplayer", 0) }
    private val baseUrl by lazy { BuildConfig.API_BASE_URL.trimEnd('/') }
    private val deviceUuid by lazy {
        prefs.getString("device_uuid", null) ?: UUID.randomUUID().toString().also {
            prefs.edit().putString("device_uuid", it).apply()
        }
    }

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
    private val frameZoneTimers = mutableMapOf<String, Runnable>()
    private val frameZonePlayers = mutableMapOf<String, MediaPlayer>()
    private var currentPlaylistId: String? = null
    private var currentPlaylistVersion: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestedOrientation = prefs.getInt("playback_orientation", ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        applyImmersiveMode()
        showStatus("Conectando ao servidor local…")
        registerDevice()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) applyImmersiveMode()
    }

    override fun onDestroy() {
        mainHandler.removeCallbacksAndMessages(null)
        stopCurrentMedia()
        httpExecutor.shutdownNow()
        mediaExecutor.shutdownNow()
        super.onDestroy()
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
                handleDeviceState(response.optJSONObject("state") ?: JSONObject())
                scheduleActivationPoll(5_000)
            },
            onFailure = {
                registrationInFlight = false
                if (!isPlayingMedia) showStatus("Sem conexão com o servidor local\n\nTentando novamente…")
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
                handleDeviceState(response.optJSONObject("state") ?: JSONObject())
                scheduleActivationPoll(if (heartbeatStarted) 30_000 else 5_000)
            },
            onFailure = {
                if (!isPlayingMedia) showStatus("Sem conexão com o servidor local\n\nTentando novamente…")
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
                val code = listOf("activationCode", "activation_code", "code")
                    .firstNotNullOfOrNull { key -> state.optString(key).takeIf { it.matches(Regex("\\d{6}")) } }
                showStatus(if (code == null) "Aguardando ativação…" else
                    "ESTA TV AINDA NÃO ESTÁ ATIVADA\n\nCÓDIGO DE ATIVAÇÃO\n\n${code.chunked(3).joinToString(" ")}\n\nInforme este código no TecPlay local.")
            }
            "CUSTOMER_SUSPENDED", "LICENSE_SUSPENDED", "LICENSE_EXPIRED" -> showStatus("PLAYER TEMPORARIAMENTE INDISPONÍVEL")
            "REVOKED" -> showStatus("DISPOSITIVO NÃO AUTORIZADO\n\nAtive novamente no TecPlay.")
            else -> if (!isPlayingMedia) showStatus("Conectando ao TecPlay local…")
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
                val state = response.optJSONObject("state") ?: JSONObject()
                if (state.optString("status") == "AUTHORIZED") {
                    heartbeatStarted = true
                    flushPlaybackEvents()
                    mainHandler.postDelayed({ sendHeartbeat() }, 15_000)
                    refreshManifest()
                } else {
                    heartbeatStarted = false
                    handleDeviceState(state)
                }
            },
            onFailure = {
                if (!isPlayingMedia) showStatus("Sem conexão com o servidor local\n\nTentando novamente…")
                mainHandler.postDelayed({ sendHeartbeat() }, 5_000)
            })
    }

    private fun refreshManifest() {
        if (manifestRequestInFlight) return
        manifestRequestInFlight = true
        apiRequest("GET", "/api/player/manifest/$deviceUuid", null,
            onSuccess = { response ->
                manifestRequestInFlight = false
                val manifest = response.optJSONObject("manifest")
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
                    val itemSignature = items.joinToString("|") { "${it.optString("playlist_item_id")}:${it.optString("zone_id", "main")}" } + "|" + (frame?.toString() ?: "")
                    val currentSignature = currentItems.joinToString("|") { "${it.optString("playlist_item_id")}:${it.optString("zone_id", "main")}" } + "|" + (currentFrame?.toString() ?: "")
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
                mainHandler.postDelayed({ refreshManifest() }, 15_000)
            },
            onFailure = {
                manifestRequestInFlight = false
                if (!isPlayingMedia) showStatus("PLAYER ATIVO\n\nAguardando playlist…")
                mainHandler.postDelayed({ refreshManifest() }, 10_000)
            })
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
        if (requestedOrientation != orientation) requestedOrientation = orientation
    }

    private fun stopCurrentMedia() {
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
        stopCurrentMedia()
        val generation = ++playbackGeneration
        val item = activePlaybackItem() ?: return
        val url = item.optString("url")
        val mediaType = item.optString("type").uppercase()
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
                audioPlayer.setDataSource("$baseUrl$url")
                audioPlayer.setOnPreparedListener { prepared ->
                    if (generation != playbackGeneration || currentAudioPlayer !== prepared) return@setOnPreparedListener
                    isPlayingMedia = true
                    prepared.start()
                    recordPlayback(item, -1)
                }
                audioPlayer.setOnCompletionListener { if (generation == playbackGeneration) advanceToNextItem() }
                audioPlayer.setOnErrorListener { _, what, extra ->
                    Log.e("TecPlayer", "Audio playback failed: what=$what extra=$extra")
                    if (generation == playbackGeneration) advanceToNextItem()
                    true
                }
                audioPlayer.prepareAsync()
            } catch (error: Exception) {
                Log.e("TecPlayer", "Audio playback setup failed", error)
                if (generation == playbackGeneration) advanceToNextItem()
            }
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
                Log.e("TecPlayer", "Video playback failed: what=$what extra=$extra")
                if (generation == playbackGeneration) advanceToNextItem()
                true
            }
            video.setVideoURI(Uri.parse("$baseUrl$url"))
            video.requestFocus()
        } else {
            val image = ImageView(this).apply {
                scaleType = ImageView.ScaleType.CENTER_CROP
                setBackgroundColor(Color.BLACK)
            }
            currentMediaView = image
            showMediaView(image)
            mediaExecutor.execute {
                try {
                    val bitmap = downloadBitmap("$baseUrl$url")
                    mainHandler.post {
                        if (generation != playbackGeneration) {
                            bitmap.recycle()
                            return@post
                        }
                        image.setImageBitmap(bitmap)
                        isPlayingMedia = true
                        val duration = item.optInt("duration", 10).let { if (it <= 0) 10 else it.coerceAtMost(86_400) }
                        recordPlayback(item, duration)
                        playbackTimer = Runnable { if (generation == playbackGeneration) advanceToNextItem() }
                        mainHandler.postDelayed(playbackTimer!!, duration * 1_000L)
                    }
                } catch (error: Exception) {
                    Log.e("TecPlayer", "Image playback failed", error)
                    mainHandler.post { if (generation == playbackGeneration) advanceToNextItem() }
                }
            }
        }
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
        stopCurrentMedia()
        val generation = ++playbackGeneration
        val stage = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        val zones = (0 until zonesJson.length()).mapNotNull { zonesJson.optJSONObject(it) }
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
        setContentView(stage)
        applyImmersiveMode()
        zones.forEach { zone ->
            val id = zone.optString("id", "main")
            val itemsJson = zone.optJSONArray("items") ?: JSONArray()
            val items = (0 until itemsJson.length()).mapNotNull { itemsJson.optJSONObject(it) }
            val container = containers[id] ?: return@forEach
            val footer = frame.optJSONObject("footer")
            if (id == "footer" && footer?.optBoolean("enabled", false) == true) {
                showInteractiveFooter(container, footer, generation)
            } else if (items.isNotEmpty()) playFrameZone(id, container, items, 0, generation)
        }
    }

    private fun showInteractiveFooter(container: FrameLayout, footer: JSONObject, generation: Int) {
        val widgets = footer.optJSONArray("widgets") ?: JSONArray()
        val enabled = (0 until widgets.length()).map { widgets.optString(it) }.toSet()
        val background = safeColor(footer.optString("backgroundColor"), Color.rgb(16, 32, 51))
        val foreground = safeColor(footer.optString("textColor"), Color.WHITE)
        val accent = safeColor(footer.optString("accentColor"), Color.rgb(38, 194, 129))
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(20), dp(8), dp(20), dp(8))
            setBackgroundColor(background)
        }
        container.removeAllViews()
        container.addView(row, FrameLayout.LayoutParams(-1, -1))
        if ("logo" in enabled) {
            val logoUrl = footer.optString("logo_url")
            if (logoUrl.isNotBlank()) {
                val logo = ImageView(this).apply { scaleType = ImageView.ScaleType.FIT_CENTER; setPadding(dp(6), dp(4), dp(14), dp(4)) }
                row.addView(logo, LinearLayout.LayoutParams(dp(130), -1))
                mediaExecutor.execute {
                    try {
                        val bitmap = downloadBitmap("$baseUrl$logoUrl")
                        mainHandler.post { if (generation == playbackGeneration) logo.setImageBitmap(bitmap) else bitmap.recycle() }
                    } catch (error: Exception) { Log.w("TecPlayer", "Footer logo unavailable", error) }
                }
            }
        }
        if ("clock" in enabled) {
            val clock = footerTextView("--:--", foreground, 28f, true)
            val date = footerTextView("", foreground, 13f, false).apply { alpha = .78f }
            val clockBlock = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_VERTICAL; addView(clock); addView(date) }
            row.addView(clockBlock, LinearLayout.LayoutParams(0, -1, 1f))
            val updateClock = object : Runnable {
                override fun run() {
                    if (generation != playbackGeneration) return
                    val timezone = footer.optString("timezone", "America/Sao_Paulo")
                    val zone = try { TimeZone.getTimeZone(timezone) } catch (_: Exception) { TimeZone.getDefault() }
                    clock.text = SimpleDateFormat("HH:mm", Locale.getDefault()).apply { timeZone = zone }.format(Date())
                    date.text = SimpleDateFormat("EEE, dd MMM", Locale("pt", "BR")).apply { timeZone = zone }.format(Date())
                    mainHandler.postDelayed(this, 1_000)
                }
            }
            frameZoneTimers["footer-clock"]?.let(mainHandler::removeCallbacks)
            frameZoneTimers["footer-clock"] = updateClock
            updateClock.run()
        }
        if ("weather" in enabled) {
            val weather = footer.optJSONObject("weather") ?: JSONObject()
            val city = weather.optString("city", "Previsão")
            val day = weather.optJSONObject("forecast")?.optJSONArray("days")?.optJSONObject(0)
            val unit = if (weather.optString("unit").equals("FAHRENHEIT", true)) "°F" else "°C"
            val summary = if (day != null) "${day.optDouble("max").toInt()}$unit  /  ${day.optDouble("min").toInt()}$unit" else if (weather.optBoolean("unavailable")) "Indisponível" else "Carregando…"
            val weatherBlock = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_VERTICAL; addView(footerTextView(city, foreground, 18f, true)); addView(footerTextView(summary, foreground, 14f, false).apply { alpha = .84f }) }
            row.addView(weatherBlock, LinearLayout.LayoutParams(0, -1, 1f))
        }
        if ("quotes" in enabled) {
            val rates = footer.optJSONArray("rates") ?: JSONArray()
            val quoteText = (0 until rates.length()).mapNotNull { index ->
                val rate = rates.optJSONObject(index) ?: return@mapNotNull null
                val amount = rate.optDouble("rate", Double.NaN)
                if (!amount.isFinite()) null else "${rate.optString("base")}  ${String.format(Locale("pt", "BR"), "%.2f", amount)}"
            }.joinToString("     ")
            val dates = (0 until rates.length()).mapNotNull { rates.optJSONObject(it)?.optString("date")?.takeIf(String::isNotBlank) }.distinct()
            val quoteMeta = if (dates.isEmpty()) "Taxas de referência" else "Referência: ${dates.first()}"
            val quoteTitle = footerTextView(if (quoteText.isBlank()) "Cotações indisponíveis" else quoteText, accent, 16f, true)
            val quoteBlock = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER_VERTICAL
                addView(quoteTitle)
                addView(footerTextView(quoteMeta, foreground, 12f, false).apply { alpha = .74f })
            }
            row.addView(quoteBlock, LinearLayout.LayoutParams(0, -1, 1f))
        }
        isPlayingMedia = true
    }

    private fun footerTextView(value: String, color: Int, sizeSp: Float, bold: Boolean): TextView = TextView(this).apply {
        text = value
        setTextColor(color)
        textSize = sizeSp
        gravity = Gravity.CENTER_VERTICAL
        maxLines = 1
        ellipsize = android.text.TextUtils.TruncateAt.END
        if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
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
        if (item.optString("type").equals("VIDEO", ignoreCase = true)) {
            var framePlayer: MediaPlayer? = null
            var frameSurface: Surface? = null
            val texture = TextureView(this).apply {
                isOpaque = true
                surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                    override fun onSurfaceTextureAvailable(surfaceTexture: SurfaceTexture, width: Int, height: Int) {
                        if (generation != playbackGeneration) return
                        val player = MediaPlayer()
                        framePlayer = player
                        frameZonePlayers[zoneId] = player
                        try {
                            frameSurface = Surface(surfaceTexture)
                            player.setSurface(frameSurface)
                            player.setDataSource("$baseUrl$url")
                            player.setOnPreparedListener { prepared ->
                                if (generation != playbackGeneration || frameZonePlayers[zoneId] !== prepared) return@setOnPreparedListener
                                if (item.optInt("muted", item.optInt("item_muted", 0)) == 1) prepared.setVolume(0f, 0f)
                                isPlayingMedia = true
                                prepared.start()
                                recordPlayback(item, -1)
                            }
                            player.setOnCompletionListener {
                                if (generation == playbackGeneration) playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
                            }
                            player.setOnErrorListener { _, what, extra ->
                                Log.e("TecPlayer", "Frame video playback failed: what=$what extra=$extra")
                                if (generation == playbackGeneration) playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
                                true
                            }
                            player.prepareAsync()
                        } catch (error: Exception) {
                            Log.e("TecPlayer", "Frame video setup failed", error)
                            frameZonePlayers.remove(zoneId, player)
                            try { player.release() } catch (_: Exception) { }
                            if (generation == playbackGeneration) playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
                        }
                    }

                    override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) = Unit

                    override fun onSurfaceTextureUpdated(surface: SurfaceTexture) = Unit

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
            val image = ImageView(this).apply {
                scaleType = ImageView.ScaleType.CENTER_CROP
                setBackgroundColor(Color.BLACK)
            }
            container.addView(image, FrameLayout.LayoutParams(-1, -1))
            mediaExecutor.execute {
                try {
                    val bitmap = downloadBitmap("$baseUrl$url")
                    mainHandler.post {
                        if (generation != playbackGeneration) { bitmap.recycle(); return@post }
                        image.setImageBitmap(bitmap)
                        isPlayingMedia = true
                        val duration = item.optInt("duration", 10).let { if (it <= 0) 10 else it.coerceAtMost(86_400) }
                        recordPlayback(item, duration)
                        val timer = Runnable { if (generation == playbackGeneration) playFrameZone(zoneId, container, items, (index + 1) % items.size, generation) }
                        frameZoneTimers[zoneId] = timer
                        mainHandler.postDelayed(timer, duration * 1_000L)
                    }
                } catch (error: Exception) {
                    Log.e("TecPlayer", "Frame image playback failed", error)
                    mainHandler.post { if (generation == playbackGeneration) playFrameZone(zoneId, container, items, (index + 1) % items.size, generation) }
                }
            }
        }
    }

    private fun downloadBitmap(url: String): Bitmap {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 30_000
            instanceFollowRedirects = true
        }
        try {
            if (connection.responseCode !in 200..299) throw IOException("HTTP ${connection.responseCode}")
            val bytes = connection.inputStream.use { it.readBytes() }
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
            val screenWidth = resources.displayMetrics.widthPixels.coerceAtLeast(1280)
            val screenHeight = resources.displayMetrics.heightPixels.coerceAtLeast(720)
            var sample = 1
            while (bounds.outWidth / sample > screenWidth * 2 || bounds.outHeight / sample > screenHeight * 2) sample *= 2
            val options = BitmapFactory.Options().apply { inSampleSize = sample }
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) ?: throw IOException("Imagem inválida")
        } finally {
            connection.disconnect()
        }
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
            Log.w("TecPlayer", "Playback event queue reached its limit; oldest event was discarded")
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
                Log.w("TecPlayer", "Playback event queued until the connection is restored: ${it.message}")
            })
    }

    private fun apiRequest(
        method: String,
        path: String,
        body: JSONObject?,
        onSuccess: (JSONObject) -> Unit,
        onFailure: (Exception) -> Unit
    ) {
        httpExecutor.execute {
            var connection: HttpURLConnection? = null
            try {
                connection = (URL("$baseUrl$path").openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    connectTimeout = 8_000
                    readTimeout = 15_000
                    setRequestProperty("Content-Type", "application/json")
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
                mainHandler.post { onSuccess(response) }
            } catch (error: Exception) {
                Log.e("TecPlayer", "HTTP failure $method $path", error)
                mainHandler.post { onFailure(error) }
            } finally {
                connection?.disconnect()
            }
        }
    }

    private companion object {
        const val PENDING_PLAYBACK_EVENTS_KEY = "pending_playback_events"
        const val MAX_PENDING_PLAYBACK_EVENTS = 500
        const val PLAYBACK_EVENT_RETRY_DELAY_MS = 30_000L
    }
}
