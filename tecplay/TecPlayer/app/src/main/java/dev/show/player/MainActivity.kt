package dev.show.player

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.zIndex
import androidx.media3.ui.PlayerView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.util.Locale
import java.net.URL

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility =
            View.SYSTEM_UI_FLAG_FULLSCREEN or
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        setContent { ShowPlayerApp() }
    }
}

private fun flushPlaybackEvents(
    api: PlayerApi,
    eventStore: PlaybackEventStore,
    deviceId: String,
    deviceSecret: String,
) {
    repeat(20) {
        val batch = eventStore.pending(100)
        if (batch.isEmpty()) return
        api.playbackEvents(deviceId, deviceSecret, batch)
        eventStore.acknowledge(batch.mapTo(mutableSetOf()) { it.id })
    }
}

@Composable
private fun ShowPlayerApp() {
    val context = LocalContext.current.applicationContext
    val deviceStore = remember { DeviceStore(context) }
    val contentStore = remember { ContentStore(context) }
    val playbackEventStore = remember { PlaybackEventStore(context) }
    val playbackEventScope = rememberCoroutineScope()
    var functionsBaseUrl by remember { mutableStateOf(deviceStore.functionsBaseUrl) }
    val api = remember(functionsBaseUrl) { PlayerApi(functionsBaseUrl.orEmpty()) }
    var state by remember {
        mutableStateOf<PlayerState>(
            contentStore.activeManifest()?.let { PlayerState.Playing(it, offline = true) }
                ?: if (api.isConfigured) PlayerState.Pairing(deviceStore.activationCode)
                else PlayerState.SetupRequired("Informe a URL da API local do Tec Play."),
        )
    }

    fun recordPlaybackEvent(
        manifest: PlayerManifest,
        item: ManifestItem,
        eventType: String,
        errorCode: String? = null,
        errorMessage: String? = null,
    ) {
        playbackEventScope.launch(Dispatchers.IO) {
            playbackEventStore.enqueue(
                revision = manifest.revision,
                item = item,
                eventType = eventType,
                errorCode = errorCode,
                errorMessage = errorMessage,
            )
            val secret = deviceStore.deviceSecret
            if (!secret.isNullOrBlank() && api.isConfigured) {
                runCatching {
                    flushPlaybackEvents(api, playbackEventStore, deviceStore.deviceId, secret)
                }
            }
        }
    }

    LaunchedEffect(functionsBaseUrl) {
        if (!api.isConfigured) {
            state = PlayerState.SetupRequired("Informe a URL da API local do Tec Play.")
            return@LaunchedEffect
        }

        while (currentCoroutineContext().isActive) {
            var secretForTelemetry = deviceStore.deviceSecret
            var targetRevision: Long? = null
            try {
                val secret = deviceStore.deviceSecret
                    ?.takeIf { it.isNotBlank() }
                    ?: run {
                        val candidate = deviceStore.newDeviceSecret()
                        val registration = withContext(Dispatchers.IO) {
                            api.register(deviceStore.deviceId, deviceStore.activationCode, candidate)
                        }
                        registration.activationCode?.let { deviceStore.activationCode = it }
                        deviceStore.deviceSecret = candidate
                        candidate
                    }
                secretForTelemetry = secret

                withContext(Dispatchers.IO) {
                    runCatching {
                        flushPlaybackEvents(api, playbackEventStore, deviceStore.deviceId, secret)
                    }
                }

                val response = withContext(Dispatchers.IO) {
                    api.manifest(deviceStore.deviceId, secret)
                }

                when {
                    response.status == "unpaired" -> {
                        response.activationCode?.let { deviceStore.activationCode = it }
                        val cached = withContext(Dispatchers.IO) { contentStore.activeManifest() }
                        withContext(Dispatchers.IO) {
                            runCatching {
                                api.heartbeat(
                                    deviceStore.deviceId,
                                    secret,
                                    cached?.revision,
                                    null,
                                    "IDLE",
                                    "PAIRING",
                                    contentStore.storageFreeBytes(),
                                    contentStore.storageTotalBytes(),
                                )
                            }
                        }
                        state = PlayerState.Pairing(deviceStore.activationCode)
                    }
                    response.manifest == null -> {
                        val cached = withContext(Dispatchers.IO) { contentStore.activeManifest() }
                        withContext(Dispatchers.IO) {
                            runCatching {
                                api.heartbeat(
                                    deviceStore.deviceId,
                                    secret,
                                    cached?.revision,
                                    null,
                                    "IDLE",
                                    "WAITING",
                                    contentStore.storageFreeBytes(),
                                    contentStore.storageTotalBytes(),
                                )
                            }
                        }
                        state = if (response.status == "blocked") {
                            PlayerState.Error(
                                response.reason?.let { "Player bloqueado: $it" } ?: "Player bloqueado",
                                response.reason ?: "PLAYER_BLOCKED",
                            )
                        } else {
                            cached?.let { PlayerState.Playing(it, offline = false) }
                                ?: PlayerState.WaitingForContent
                        }
                    }
                    else -> {
                        val remote = response.manifest
                        targetRevision = remote.revision
                        val active = withContext(Dispatchers.IO) { contentStore.activeManifest() }
                        val activeRevision = active?.revision

                        if (activeRevision != remote.revision) {
                            state = PlayerState.Syncing(remote.revision)
                            withContext(Dispatchers.IO) {
                                runCatching {
                                    api.heartbeat(
                                        deviceStore.deviceId,
                                        secret,
                                        activeRevision,
                                        remote.revision,
                                        "PREPARING",
                                        "SYNCING",
                                        contentStore.storageFreeBytes(),
                                        contentStore.storageTotalBytes(),
                                    )
                                }
                                contentStore.sync(remote) { phase, _ ->
                                    runCatching {
                                        api.heartbeat(
                                            deviceStore.deviceId,
                                            secret,
                                            activeRevision,
                                            remote.revision,
                                            phase,
                                            "SYNCING",
                                            contentStore.storageFreeBytes(),
                                            contentStore.storageTotalBytes(),
                                        )
                                    }
                                }
                            }
                        }

                        withContext(Dispatchers.IO) {
                            runCatching {
                                api.heartbeat(
                                    deviceStore.deviceId,
                                    secret,
                                    remote.revision,
                                    remote.revision,
                                    "ACTIVE",
                                    "PLAYING",
                                    contentStore.storageFreeBytes(),
                                    contentStore.storageTotalBytes(),
                                )
                            }
                        }
                        state = PlayerState.Playing(remote, offline = false)
                    }
                }
            } catch (error: Exception) {
                val cached = withContext(Dispatchers.IO) { contentStore.activeManifest() }
                val failure = if (error is SyncFailure) {
                    error
                } else {
                    SyncFailure("SYNC_FAILED", null, error.message ?: "Falha de sincronização", error)
                }

                secretForTelemetry?.let { secret ->
                    withContext(Dispatchers.IO) {
                        runCatching {
                            api.heartbeat(
                                deviceStore.deviceId,
                                secret,
                                cached?.revision,
                                targetRevision,
                                "FAILED",
                                if (cached != null) "PLAYING_OFFLINE" else "ERROR",
                                contentStore.storageFreeBytes(),
                                contentStore.storageTotalBytes(),
                                failure,
                            )
                        }
                    }
                }

                state = cached?.let { PlayerState.Playing(it, offline = true) }
                    ?: PlayerState.Error(failure.message ?: "Falha de sincronização", failure.code)
            }
            delay(20_000)
        }
    }

    fun openServerSetup() {
        state = PlayerState.SetupRequired("Configure o servidor usado por este player.")
    }

    TecPlayTheme {
        Surface(color = brandBackgroundColor(), modifier = Modifier.fillMaxSize()) {
            when (val current = state) {
                is PlayerState.Playing -> key(current.manifest.revision) {
                    val playbackEvent: (ManifestItem, String, String?, String?) -> Unit = { item, eventType, errorCode, errorMessage ->
                        recordPlaybackEvent(current.manifest, item, eventType, errorCode, errorMessage)
                    }
                    if (current.manifest.template != null) {
                        TemplatePlaybackSurface(current.manifest, contentStore, current.offline, playbackEvent, api, deviceStore)
                    } else {
                        PlaybackSurface(current.manifest, contentStore, current.offline, playbackEvent)
                    }
                }
                is PlayerState.Pairing -> PairingScreen(current.code, onConfigureServer = ::openServerSetup)
                PlayerState.WaitingForContent -> StatusScreen(
                    "Tela conectada",
                    "Publique uma playlist no Tec Play Studio.",
                    "AGUARDANDO CONTEÚDO",
                )
                is PlayerState.Syncing -> StatusScreen(
                    "Sincronizando",
                    "Preparando revision ${current.revision}. A programação atual só muda depois da validação.",
                    "DOWNLOAD + SHA-256",
                )
                is PlayerState.SetupRequired -> ServerSetupScreen(
                    initialUrl = functionsBaseUrl.orEmpty(),
                    message = current.message,
                    onSave = { url ->
                        val previousUrl = functionsBaseUrl
                        deviceStore.configureFunctionsBaseUrl(url)
                        functionsBaseUrl = deviceStore.functionsBaseUrl
                        if (previousUrl != functionsBaseUrl) playbackEventStore.clear()
                        state = contentStore.activeManifest()?.let { PlayerState.Playing(it, offline = true) }
                            ?: PlayerState.Pairing(deviceStore.activationCode)
                    },
                )
                is PlayerState.Error -> StatusScreen("Sem conteúdo válido", current.message, current.code)
            }
        }
    }
}

private fun colorFromHex(value: String, fallback: Color): Color = runCatching {
    Color(android.graphics.Color.parseColor(value))
}.getOrDefault(fallback)

private fun brandPrimaryColor(): Color = colorFromHex(BuildConfig.WL_PRIMARY_COLOR, Color(0xFFE31B23))

private fun brandBackgroundColor(): Color = colorFromHex(BuildConfig.WL_BACKGROUND_COLOR, Color(0xFF101114))

private fun contrastColor(color: Color): Color {
    val luminance = (0.299f * color.red) + (0.587f * color.green) + (0.114f * color.blue)
    return if (luminance > 0.58f) Color(0xFF101114) else Color.White
}

@Composable
private fun TecPlayTheme(content: @Composable () -> Unit) {
    val primary = remember { brandPrimaryColor() }
    val background = remember { brandBackgroundColor() }
    val onPrimary = remember(primary) { contrastColor(primary) }
    val onBackground = remember(background) { contrastColor(background) }
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = primary,
            onPrimary = onPrimary,
            secondary = primary,
            onSecondary = onPrimary,
            background = background,
            onBackground = onBackground,
            surface = background,
            onSurface = onBackground,
        ),
        content = content,
    )
}

@Composable
private fun TemplatePlaybackSurface(
    manifest: PlayerManifest,
    contentStore: ContentStore,
    offline: Boolean,
    onPlaybackEvent: (ManifestItem, String, String?, String?) -> Unit,
    api: PlayerApi,
    deviceStore: DeviceStore,
) {
    val template = manifest.template ?: return PlaybackSurface(manifest, contentStore, offline, onPlaybackEvent)
    val context = LocalContext.current
    BoxWithConstraints(modifier = Modifier.fillMaxSize().background(Color.Black), contentAlignment = Alignment.Center) {
        val ratio = template.width.toFloat() / template.height.coerceAtLeast(1).toFloat()
        val canvasWidth = minOf(maxWidth, maxHeight * ratio)
        val canvasHeight = canvasWidth / ratio
        Box(
            modifier = Modifier
                .width(canvasWidth)
                .height(canvasHeight)
                .background(colorFromHex(template.backgroundColor, Color(0xFF0B1320))),
        ) {
            template.frames.forEach { frame ->
                key(frame.id) {
                    val frameWidth = canvasWidth * (frame.width.toFloat() / template.width.coerceAtLeast(1).toFloat())
                    val frameHeight = canvasHeight * (frame.height.toFloat() / template.height.coerceAtLeast(1).toFloat())
                    val frameLeft = canvasWidth * (frame.x.toFloat() / template.width.coerceAtLeast(1).toFloat())
                    val frameTop = canvasHeight * (frame.y.toFloat() / template.height.coerceAtLeast(1).toFloat())
                    val controller = if (frame.playlist.isNotEmpty()) {
                        val frameManifest = remember(manifest.revision, frame.id) { manifest.forFrame(frame) }
                        remember(manifest.revision, frame.id) {
                            SeamlessPlaybackController(
                                context = context,
                                manifest = frameManifest,
                                contentStore = contentStore,
                                initialOffline = offline,
                                onPlaybackEvent = onPlaybackEvent,
                            )
                        }
                    } else null
                    controller?.let { playbackController ->
                        LaunchedEffect(playbackController, offline) { playbackController.setOffline(offline) }
                        DisposableEffect(playbackController) {
                            playbackController.start()
                            onDispose { playbackController.release() }
                        }
                    }
                    Box(
                        modifier = Modifier
                            .offset(x = frameLeft, y = frameTop)
                            .size(frameWidth, frameHeight)
                            .zIndex(frame.zIndex.toFloat())
                            .graphicsLayer { alpha = frame.opacity.coerceIn(0f, 1f) }
                            .clipToBounds()
                            .background(colorFromHex(frame.backgroundColor, Color(0xFF172235))),
                    ) {
                        if (frame.playlist.isNotEmpty()) {
                            // Keep both players attached to a surface. The inactive
                            // player is preloaded off-screen, so the next video can
                            // render its first frame before the slot is switched.
                            // Mounting only the visible player creates a deadlock:
                            // activateVideo waits for onRenderedFirstFrame while
                            // the next player's surface does not exist yet.
                            for (slot in 0..1) {
                                // Slot 0 is the bootstrap surface. Without this
                                // fallback both surfaces start at alpha 0 while
                                // activateVideo waits for its first frame.
                                val visible = controller?.visibleVideoSlot?.let { it == slot } ?: (slot == 0)
                                AndroidView(
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .graphicsLayer { alpha = if (visible) 1f else 0f },
                                    factory = { viewContext ->
                                        (LayoutInflater.from(viewContext).inflate(R.layout.player_slot, null, false) as PlayerView).apply {
                                            player = controller?.playerForSlot(slot)
                                        }
                                    },
                                    update = { view ->
                                        val player = controller?.playerForSlot(slot)
                                        if (view.player !== player) view.player = player
                                    },
                                )
                            }
                            controller?.imageBitmap?.let { bitmap ->
                                Image(
                                    bitmap = bitmap.asImageBitmap(),
                                    contentDescription = frame.name,
                                    modifier = Modifier.fillMaxSize(),
                                    contentScale = ContentScale.Crop,
                                )
                            }
                        } else if (frame.frameType != "EMPTY" || frame.modules.isNotEmpty()) {
                            TemplateFrameContent(frame, api, deviceStore)
                        }
                        controller?.fatalMessage?.let { message ->
                            Text(message, color = Color(0xFFE68A8A), modifier = Modifier.align(Alignment.Center), fontSize = 10.sp)
                        }
                    }
                }
            }
        }
        if (offline) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(16.dp)
                    .background(Color(0xCC10161D), RoundedCornerShape(999.dp))
                    .padding(horizontal = 11.dp, vertical = 7.dp),
            ) {
                Text("OFFLINE · revision ${manifest.revision}", color = Color(0xFFB8C2CE), fontSize = 10.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
private fun TemplateFrameContent(frame: TemplateFrame, api: PlayerApi, deviceStore: DeviceStore) {
    val module = frame.modules.firstOrNull()
    val config = module?.config ?: frame.config
    val moduleKey = module?.moduleKey?.uppercase(Locale.ROOT) ?: frame.frameType.uppercase(Locale.ROOT)
    val resourceName = module?.name?.takeIf { it.isNotBlank() } ?: frame.name

    if (frame.role.equals("FOOTER", ignoreCase = true)) {
        FooterFrameContent(frame, config, api, deviceStore)
        return
    }

    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        when (moduleKey) {
        "CLOCK" -> {
            val zone = remember(config["timezone"], config["identifier"]) {
                runCatching {
                    ZoneId.of(config["timezone"] ?: config["identifier"] ?: ZoneId.systemDefault().id)
                }.getOrDefault(ZoneId.systemDefault())
            }
            val format = remember(config["format"]) {
                config["format"]?.takeIf { it.isNotBlank() } ?: "HH:mm:ss"
            }
            var now by remember { mutableStateOf(Instant.now()) }
            LaunchedEffect(zone, format) {
                while (true) {
                    now = Instant.now()
                    delay(1000)
                }
            }
            val formatted = runCatching {
                DateTimeFormatter.ofPattern(format, Locale.getDefault()).withZone(zone).format(now)
            }.getOrElse { DateTimeFormatter.ofPattern("HH:mm:ss").withZone(zone).format(now) }
            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.align(Alignment.Center)) {
                Text(formatted, color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Bold)
                Text(zone.id, color = Color.White.copy(alpha = .68f), fontSize = 11.sp)
            }
        }
        "TEXT" -> Text(
            text = config["text"] ?: config["content"] ?: resourceName,
            color = Color.White,
            modifier = Modifier.align(Alignment.Center).padding(16.dp),
            fontSize = 22.sp,
            fontWeight = FontWeight.SemiBold,
        )
        "NEWS" -> Column(
            horizontalAlignment = Alignment.Start,
            modifier = Modifier.align(Alignment.Center).padding(20.dp),
        ) {
            Text("NOTÍCIA", color = Color(0xFF70B300), fontSize = 11.sp, fontWeight = FontWeight.Bold)
            Text(
                text = config["title"] ?: config["rssTitle"] ?: resourceName,
                color = Color.White,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
            )
            config["subtitle"]?.takeIf { it.isNotBlank() }?.let { subtitle ->
                Text(subtitle, color = Color.White.copy(alpha = .78f), fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp))
            }
        }
        else -> Text(
            text = resourceName,
            color = Color.White.copy(alpha = .78f),
            modifier = Modifier.align(Alignment.Center).padding(16.dp),
            fontSize = 16.sp,
        )
        }
    }
}

private data class FooterPlacement(val x: Float, val y: Float, val width: Float, val height: Float)

private fun footerPlacements(raw: String?): Map<String, FooterPlacement> {
    val defaults = mapOf(
        "phrase" to FooterPlacement(4f, 7f, 64f, 17f),
        "secondaryPhrase" to FooterPlacement(4f, 25f, 64f, 11f),
        "logo" to FooterPlacement(79f, 7f, 17f, 18f),
        "date" to FooterPlacement(8f, 71f, 23f, 17f),
        "time" to FooterPlacement(32f, 71f, 20f, 17f),
        "temperature" to FooterPlacement(54f, 71f, 24f, 17f),
        "weather" to FooterPlacement(78f, 71f, 20f, 17f),
    )
    val root = runCatching { JSONObject(raw.orEmpty()) }.getOrNull()
    return defaults.mapValues { (key, fallback) ->
        val item = root?.optJSONObject(key)
        FooterPlacement(
            x = item?.optDouble("x", fallback.x.toDouble())?.toFloat()?.coerceIn(0f, 100f) ?: fallback.x,
            y = item?.optDouble("y", fallback.y.toDouble())?.toFloat()?.coerceIn(0f, 100f) ?: fallback.y,
            width = item?.optDouble("width", fallback.width.toDouble())?.toFloat()?.coerceIn(1f, 100f) ?: fallback.width,
            height = item?.optDouble("height", fallback.height.toDouble())?.toFloat()?.coerceIn(1f, 100f) ?: fallback.height,
        )
    }
}

@Composable
private fun FooterPositionedElement(placement: FooterPlacement, canvasWidth: Dp, canvasHeight: Dp, content: @Composable BoxScope.() -> Unit) {
    Box(
        modifier = Modifier
            .offset(x = canvasWidth * (placement.x / 100f), y = canvasHeight * (placement.y / 100f))
            .width(canvasWidth * (placement.width / 100f))
            .height(canvasHeight * (placement.height / 100f)),
        content = content,
    )
}

@Composable
private fun FooterFrameContent(frame: TemplateFrame, config: Map<String, String>, api: PlayerApi, deviceStore: DeviceStore) {
    val zone = remember(config["timezone"]) {
        runCatching { ZoneId.of(config["timezone"] ?: ZoneId.systemDefault().id) }.getOrDefault(ZoneId.systemDefault())
    }
    val dateFormat = config["dateFormat"]?.takeIf { it.isNotBlank() } ?: "dd MMMM"
    val timeFormat = config["timeFormat"]?.takeIf { it.isNotBlank() } ?: "HH:mm"
    var now by remember(zone) { mutableStateOf(ZonedDateTime.now(zone)) }
    var weather by remember(frame.id, config["weatherLatitude"], config["weatherLongitude"], config["temperatureUnit"]) { mutableStateOf<WeatherSnapshot?>(null) }
    val latitude = config["weatherLatitude"]?.toDoubleOrNull()
    val longitude = config["weatherLongitude"]?.toDoubleOrNull()
    val unit = if (config["temperatureUnit"]?.lowercase(Locale.ROOT) == "fahrenheit") "fahrenheit" else "celsius"

    LaunchedEffect(zone) {
        while (isActive) {
            now = ZonedDateTime.now(zone)
            delay(1000)
        }
    }
    LaunchedEffect(latitude, longitude, unit, deviceStore.deviceSecret, api.isConfigured) {
        if (latitude == null || longitude == null || !api.isConfigured) return@LaunchedEffect
        while (isActive) {
            val secret = deviceStore.deviceSecret
            if (!secret.isNullOrBlank()) {
                weather = withContext(Dispatchers.IO) {
                    runCatching { api.weather(deviceStore.deviceId, secret, latitude, longitude, unit) }.getOrNull()
                } ?: weather
            }
            delay(5 * 60 * 1000L)
        }
    }

    val placements = remember(config["footerLayout"]) { footerPlacements(config["footerLayout"]) }
    val background = colorFromHex(config["backgroundColor"] ?: frame.backgroundColor, Color(0xFFC91116))
    val accent = colorFromHex(config["accentColor"] ?: "#FFDA1A", Color(0xFFFFDA1A))
    val textColor = colorFromHex(config["textColor"] ?: "#FFFFFF", Color.White)
    val secondaryColor = colorFromHex(config["secondaryTextColor"] ?: "#FFE8E8", textColor.copy(alpha = .78f))
    val phrase = config["phrase"]?.takeIf { it.isNotBlank() } ?: "Informação atualizada"
    val secondaryPhrase = config["secondaryPhrase"]?.takeIf { it.isNotBlank() }
    val logoText = config["logoText"]?.takeIf { it.isNotBlank() } ?: "TEC PLAY"
    val showDate = config["showDate"]?.toBooleanStrictOrNull() ?: true
    val showTime = config["showTime"]?.toBooleanStrictOrNull() ?: true
    val showTemperature = config["showTemperature"]?.toBooleanStrictOrNull() ?: true
    val showWeather = config["showWeather"]?.toBooleanStrictOrNull() ?: true
    val date = runCatching { DateTimeFormatter.ofPattern(dateFormat, Locale("pt", "BR")).format(now).replaceFirstChar { it.uppercase() } }.getOrDefault("—")
    val time = runCatching { DateTimeFormatter.ofPattern(timeFormat, Locale("pt", "BR")).format(now) }.getOrDefault("—")
    val temperature = weather?.temperature?.let { value -> "${value.toInt()}°" } ?: "—"
    val weatherDescription = weather?.description ?: "Clima indisponível"

    BoxWithConstraints(modifier = Modifier.fillMaxSize().background(background)) {
        FooterPositionedElement(placements.getValue("phrase"), maxWidth, maxHeight) {
            Text(phrase, color = textColor, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, modifier = Modifier.fillMaxSize().padding(4.dp))
        }
        if (!secondaryPhrase.isNullOrBlank()) FooterPositionedElement(placements.getValue("secondaryPhrase"), maxWidth, maxHeight) {
            Text(secondaryPhrase, color = secondaryColor, fontSize = 11.sp, maxLines = 2, modifier = Modifier.fillMaxSize().padding(4.dp))
        }
        FooterPositionedElement(placements.getValue("logo"), maxWidth, maxHeight) {
            FooterLogo(config["logoUrl"], logoText, accent, Modifier.fillMaxSize())
        }
        if (showDate) FooterPositionedElement(placements.getValue("date"), maxWidth, maxHeight) {
            FooterMetric(date, "Data", textColor, accent, modifier = Modifier.fillMaxSize())
        }
        if (showTime) FooterPositionedElement(placements.getValue("time"), maxWidth, maxHeight) {
            FooterMetric(time, "Hora", textColor, accent, modifier = Modifier.fillMaxSize())
        }
        if (showTemperature) FooterPositionedElement(placements.getValue("temperature"), maxWidth, maxHeight) {
            FooterMetric(temperature, "Temperatura", textColor, accent, modifier = Modifier.fillMaxSize())
        }
        if (showWeather) FooterPositionedElement(placements.getValue("weather"), maxWidth, maxHeight) {
            FooterMetric(weatherDescription, config["weatherLocation"] ?: "Clima", textColor, accent, compact = true, modifier = Modifier.fillMaxSize())
        }
    }
}

@Composable
private fun FooterFrameContentLegacy(frame: TemplateFrame, config: Map<String, String>, api: PlayerApi, deviceStore: DeviceStore) {
    val zone = remember(config["timezone"]) {
        runCatching { ZoneId.of(config["timezone"] ?: ZoneId.systemDefault().id) }.getOrDefault(ZoneId.systemDefault())
    }
    val dateFormat = config["dateFormat"]?.takeIf { it.isNotBlank() } ?: "dd MMMM"
    val timeFormat = config["timeFormat"]?.takeIf { it.isNotBlank() } ?: "HH:mm"
    var now by remember(zone) { mutableStateOf(ZonedDateTime.now(zone)) }
    var weather by remember(frame.id, config["weatherLatitude"], config["weatherLongitude"], config["temperatureUnit"]) { mutableStateOf<WeatherSnapshot?>(null) }
    val latitude = config["weatherLatitude"]?.toDoubleOrNull()
    val longitude = config["weatherLongitude"]?.toDoubleOrNull()
    val unit = if (config["temperatureUnit"]?.lowercase(Locale.ROOT) == "fahrenheit") "fahrenheit" else "celsius"

    LaunchedEffect(zone) {
        while (isActive) {
            now = ZonedDateTime.now(zone)
            delay(1000)
        }
    }
    LaunchedEffect(latitude, longitude, unit, deviceStore.deviceSecret, api.isConfigured) {
        if (latitude == null || longitude == null || !api.isConfigured) return@LaunchedEffect
        while (isActive) {
            val secret = deviceStore.deviceSecret
            if (!secret.isNullOrBlank()) {
                weather = withContext(Dispatchers.IO) {
                    runCatching { api.weather(deviceStore.deviceId, secret, latitude, longitude, unit) }.getOrNull()
                } ?: weather
            }
            delay(5 * 60 * 1000L)
        }
    }

    val background = colorFromHex(config["backgroundColor"] ?: frame.backgroundColor, Color(0xFFC91116))
    val accent = colorFromHex(config["accentColor"] ?: "#FFDA1A", Color(0xFFFFDA1A))
    val textColor = colorFromHex(config["textColor"] ?: "#FFFFFF", Color.White)
    val secondaryColor = colorFromHex(config["secondaryTextColor"] ?: "#FFE8E8", textColor.copy(alpha = .78f))
    val phrase = config["phrase"]?.takeIf { it.isNotBlank() } ?: "Informação atualizada"
    val secondaryPhrase = config["secondaryPhrase"]?.takeIf { it.isNotBlank() }
    val logoText = config["logoText"]?.takeIf { it.isNotBlank() } ?: "TEC PLAY"
    val showDate = config["showDate"]?.toBooleanStrictOrNull() ?: true
    val showTime = config["showTime"]?.toBooleanStrictOrNull() ?: true
    val showTemperature = config["showTemperature"]?.toBooleanStrictOrNull() ?: true
    val showWeather = config["showWeather"]?.toBooleanStrictOrNull() ?: true
    val date = runCatching { DateTimeFormatter.ofPattern(dateFormat, Locale("pt", "BR")).format(now).replaceFirstChar { it.uppercase() } }.getOrDefault("—")
    val time = runCatching { DateTimeFormatter.ofPattern(timeFormat, Locale("pt", "BR")).format(now) }.getOrDefault("—")
    val temperature = weather?.temperature?.let { value -> "${value.toInt()}°" } ?: "—"
    val weatherDescription = weather?.description ?: "Clima indisponível"

    Box(
        modifier = Modifier.fillMaxSize().background(background).padding(horizontal = 18.dp, vertical = 12.dp),
    ) {
        Column(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.SpaceBetween) {
            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(phrase, color = textColor, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 2)
                    secondaryPhrase?.let { Text(it, color = secondaryColor, fontSize = 11.sp, maxLines = 2, modifier = Modifier.padding(top = 2.dp)) }
                }
                FooterLogo(config["logoUrl"], logoText, accent)
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.Bottom,
            ) {
                if (showDate) FooterMetric(date, "Data", textColor, accent)
                if (showTime) FooterMetric(time, "Hora", textColor, accent)
                if (showTemperature) FooterMetric(temperature, "Temperatura", textColor, accent)
                if (showWeather) FooterMetric(weatherDescription, config["weatherLocation"] ?: "Clima", textColor, accent, compact = true)
            }
        }
    }
}

@Composable
private fun FooterMetric(value: String, label: String, textColor: Color, accentColor: Color, compact: Boolean = false, modifier: Modifier = Modifier) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = modifier.padding(horizontal = 4.dp), horizontalArrangement = Arrangement.Center) {
        Text(footerMetricIcon(label), color = accentColor.copy(alpha = .96f), fontSize = if (compact) 17.sp else 19.sp, maxLines = 1)
        Spacer(modifier = Modifier.width(5.dp))
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(value, color = textColor, fontSize = if (compact) 13.sp else 17.sp, fontWeight = FontWeight.Bold, maxLines = 1)
            Text(label, color = accentColor.copy(alpha = .94f), fontSize = 9.sp, maxLines = 1)
        }
    }
}

private fun footerMetricIcon(label: String): String = when (label) {
    "Data" -> "▣"
    "Hora" -> "◷"
    "Temperatura" -> "☀"
    else -> "☁"
}

@Composable
private fun FooterLogo(url: String?, text: String, accent: Color, modifier: Modifier = Modifier) {
    var bitmap by remember(url) { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(url) {
        bitmap = if (url.isNullOrBlank()) null else withContext(Dispatchers.IO) {
            runCatching { URL(url).openStream().use { BitmapFactory.decodeStream(it) } }.getOrNull()
        }
    }
    if (bitmap != null) {
        Image(bitmap = bitmap!!.asImageBitmap(), contentDescription = text, modifier = modifier, contentScale = ContentScale.Fit)
    } else if (url.isNullOrBlank()) {
        BrandLogo(modifier = modifier, contentDescription = text)
    } else {
        Box(modifier = modifier.background(Color.White, RoundedCornerShape(8.dp)).padding(horizontal = 10.dp, vertical = 7.dp), contentAlignment = Alignment.Center) {
            Text(text, color = Color(0xFFC91116), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold, maxLines = 2)
        }
    }
}

@Composable
private fun PlaybackSurface(
    manifest: PlayerManifest,
    contentStore: ContentStore,
    offline: Boolean,
    onPlaybackEvent: (ManifestItem, String, String?, String?) -> Unit,
) {
    val context = LocalContext.current
    val controller = remember(manifest.revision) {
        SeamlessPlaybackController(
            context = context,
            manifest = manifest,
            contentStore = contentStore,
            initialOffline = offline,
            onPlaybackEvent = onPlaybackEvent,
        )
    }

    LaunchedEffect(controller, offline) {
        controller.setOffline(offline)
    }

    DisposableEffect(controller) {
        controller.start()
        onDispose { controller.release() }
    }

    Box(modifier = Modifier.fillMaxSize().background(Color.Black)) {
        for (slot in 0..1) {
            val visible = controller.visibleVideoSlot == slot
            AndroidView(
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer { alpha = if (visible) 1f else 0f },
                factory = { viewContext ->
                    (LayoutInflater.from(viewContext)
                        .inflate(R.layout.player_slot, null, false) as PlayerView).apply {
                        player = controller.playerForSlot(slot)
                    }
                },
                update = { view ->
                    if (view.player !== controller.playerForSlot(slot)) {
                        view.player = controller.playerForSlot(slot)
                    }
                },
            )
        }

        controller.imageBitmap?.let { bitmap ->
            Image(
                bitmap = bitmap.asImageBitmap(),
                contentDescription = null,
                modifier = Modifier.fillMaxSize().background(Color.Black),
                contentScale = ContentScale.Fit,
            )
        }

        controller.fatalMessage?.let { message ->
            StatusScreen("Sem mídia reproduzível", message, "PLAYBACK_FAILED")
        }

        if (offline) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(16.dp)
                    .background(Color(0xCC10161D), RoundedCornerShape(999.dp))
                    .padding(horizontal = 11.dp, vertical = 7.dp),
            ) {
                Text(
                    "OFFLINE · revision ${manifest.revision}",
                    color = Color(0xFFB8C2CE),
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}

@Composable
private fun ServerSetupScreen(initialUrl: String, message: String, onSave: (String) -> Unit) {
    var url by remember(initialUrl) { mutableStateOf(initialUrl) }
    var error by remember { mutableStateOf<String?>(null) }
    val looksValid = url.trim().startsWith("https://") || url.trim().startsWith("http://")
    val colors = MaterialTheme.colorScheme

    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(
            modifier = Modifier.width(620.dp).padding(horizontal = 36.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            ShowMark()
            Spacer(Modifier.height(22.dp))
            Text("Configurar servidor", color = colors.onBackground, fontSize = 28.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Text(message, color = colors.onBackground.copy(alpha = .64f), fontSize = 14.sp)
            Spacer(Modifier.height(22.dp))
            OutlinedTextField(
                value = url,
                onValueChange = { url = it; error = null },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("URL base da API local") },
                placeholder = { Text("http://10.0.2.2:3100/api/player/show") },
            )
            Spacer(Modifier.height(10.dp))
            Text(
                "Para o emulador use 10.0.2.2; no aparelho físico use o IP local do computador.",
                color = colors.onBackground.copy(alpha = .52f),
                fontSize = 11.sp,
            )
            if (error != null) {
                Spacer(Modifier.height(10.dp))
                Text(error.orEmpty(), color = colors.error, fontSize = 12.sp)
            }
            Spacer(Modifier.height(20.dp))
            Button(
                enabled = looksValid,
                onClick = {
                    runCatching { onSave(url) }
                        .onFailure { error = it.message ?: "URL inválida" }
                },
            ) {
                Text("Salvar e conectar")
            }
        }
        PlayerFooter("v${BuildConfig.VERSION_NAME} · configuração local")
    }
}

@Composable
private fun PairingScreen(code: String, onConfigureServer: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            ShowMark()
            Spacer(Modifier.height(24.dp))
            Text(BuildConfig.WL_DISPLAY_NAME, color = colors.onBackground, fontSize = 30.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Text("Conecte esta tela ao ${BuildConfig.WL_DISPLAY_NAME} Studio", color = colors.onBackground.copy(alpha = .64f), fontSize = 15.sp)
            Spacer(Modifier.height(30.dp))
            Text(
                code.chunked(3).joinToString(" "),
                color = colors.onBackground,
                fontSize = 46.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 5.sp,
            )
            Spacer(Modifier.height(22.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.width(8.dp).height(8.dp).background(colors.secondary, RoundedCornerShape(8.dp)))
                Spacer(Modifier.width(9.dp))
                Text("Use este código no Studio", color = colors.onBackground.copy(alpha = .68f), fontSize = 13.sp)
            }
            Spacer(Modifier.height(16.dp))
            TextButton(onClick = onConfigureServer) { Text("Alterar servidor") }
        }
        PlayerFooter("v${BuildConfig.VERSION_NAME} · aguardando pareamento")
    }
}

@Composable
private fun StatusScreen(title: String, message: String, badge: String) {
    val colors = MaterialTheme.colorScheme
    Box(modifier = Modifier.fillMaxSize().background(colors.background), contentAlignment = Alignment.Center) {
        Column(modifier = Modifier.padding(horizontal = 48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            ShowMark()
            Spacer(Modifier.height(24.dp))
            Text(title, color = colors.onBackground, fontSize = 28.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(9.dp))
            Text(message, color = colors.onBackground.copy(alpha = .64f), fontSize = 14.sp)
            Spacer(Modifier.height(22.dp))
            Box(
                modifier = Modifier
                    .background(colors.surface.copy(alpha = .92f), RoundedCornerShape(999.dp))
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            ) {
                Text(badge, color = colors.onSurface.copy(alpha = .68f), fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
            }
        }
        PlayerFooter("v${BuildConfig.VERSION_NAME}")
    }
}

@Composable
private fun ShowMark() {
    Box(
        modifier = Modifier
            .background(MaterialTheme.colorScheme.surface, RoundedCornerShape(18.dp))
            .padding(12.dp)
            .size(width = 220.dp, height = 120.dp),
        contentAlignment = Alignment.Center,
    ) {
        BrandLogo(
            modifier = Modifier.fillMaxSize(),
            contentDescription = BuildConfig.WL_DISPLAY_NAME,
        )
    }
}

@Composable
private fun BrandLogo(modifier: Modifier = Modifier, contentDescription: String? = null) {
    Image(
        painter = painterResource(R.drawable.logo),
        contentDescription = contentDescription,
        modifier = modifier,
        contentScale = ContentScale.Fit,
    )
}

@Composable
private fun BoxScope.PlayerFooter(text: String) {
    Text(
        text,
        modifier = Modifier.align(Alignment.BottomCenter).padding(24.dp),
        color = MaterialTheme.colorScheme.onBackground.copy(alpha = .34f),
        fontSize = 11.sp,
    )
}
