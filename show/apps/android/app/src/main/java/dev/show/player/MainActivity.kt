package dev.show.player

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.ui.PlayerView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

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

    MaterialTheme {
        Surface(color = Color(0xFF080B0F), modifier = Modifier.fillMaxSize()) {
            when (val current = state) {
                is PlayerState.Playing -> key(current.manifest.revision) {
                    PlaybackSurface(
                        manifest = current.manifest,
                        contentStore = contentStore,
                        offline = current.offline,
                        onPlaybackEvent = { item, eventType, errorCode, errorMessage ->
                            recordPlaybackEvent(
                                manifest = current.manifest,
                                item = item,
                                eventType = eventType,
                                errorCode = errorCode,
                                errorMessage = errorMessage,
                            )
                        },
                    )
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

    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(
            modifier = Modifier.width(620.dp).padding(horizontal = 36.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            ShowMark()
            Spacer(Modifier.height(22.dp))
            Text("Configurar servidor", color = Color(0xFFF2F5F9), fontSize = 28.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Text(message, color = Color(0xFF7F8B9C), fontSize = 14.sp)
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
                color = Color(0xFF657286),
                fontSize = 11.sp,
            )
            if (error != null) {
                Spacer(Modifier.height(10.dp))
                Text(error.orEmpty(), color = Color(0xFFE68A8A), fontSize = 12.sp)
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
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            ShowMark()
            Spacer(Modifier.height(24.dp))
            Text("Tec Play Player", color = Color(0xFFF2F5F9), fontSize = 30.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Text("Conecte esta tela ao Tec Play Studio", color = Color(0xFF7F8B9C), fontSize = 15.sp)
            Spacer(Modifier.height(30.dp))
            Text(
                code.chunked(3).joinToString(" "),
                color = Color.White,
                fontSize = 46.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 5.sp,
            )
            Spacer(Modifier.height(22.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.width(8.dp).height(8.dp).background(Color(0xFF62D394), RoundedCornerShape(8.dp)))
                Spacer(Modifier.width(9.dp))
                Text("Use este código no Studio", color = Color(0xFF9AA8B9), fontSize = 13.sp)
            }
            Spacer(Modifier.height(16.dp))
            TextButton(onClick = onConfigureServer) { Text("Alterar servidor") }
        }
        PlayerFooter("v${BuildConfig.VERSION_NAME} · aguardando pareamento")
    }
}

@Composable
private fun StatusScreen(title: String, message: String, badge: String) {
    Box(modifier = Modifier.fillMaxSize().background(Color(0xFF080B0F)), contentAlignment = Alignment.Center) {
        Column(modifier = Modifier.padding(horizontal = 48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            ShowMark()
            Spacer(Modifier.height(24.dp))
            Text(title, color = Color(0xFFF2F5F9), fontSize = 28.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(9.dp))
            Text(message, color = Color(0xFF7F8B9C), fontSize = 14.sp)
            Spacer(Modifier.height(22.dp))
            Box(
                modifier = Modifier
                    .background(Color(0xFF111821), RoundedCornerShape(999.dp))
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            ) {
                Text(badge, color = Color(0xFF8796AA), fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
            }
        }
        PlayerFooter("v${BuildConfig.VERSION_NAME}")
    }
}

@Composable
private fun ShowMark() {
    Box(
        modifier = Modifier
            .background(Color(0xFFF1F5FA), RoundedCornerShape(18.dp))
            .padding(horizontal = 18.dp, vertical = 12.dp),
    ) {
        Text("S", color = Color(0xFF090D12), fontSize = 28.sp, fontWeight = FontWeight.Black)
    }
}

@Composable
private fun BoxScope.PlayerFooter(text: String) {
    Text(
        text,
        modifier = Modifier.align(Alignment.BottomCenter).padding(24.dp),
        color = Color(0xFF4E5968),
        fontSize = 11.sp,
    )
}
