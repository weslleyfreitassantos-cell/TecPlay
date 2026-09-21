package dev.show.player

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.SystemClock
import android.view.Choreographer
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume

internal class SeamlessPlaybackController(
    context: Context,
    private val manifest: PlayerManifest,
    private val contentStore: ContentStore,
    initialOffline: Boolean,
    private val onPlaybackEvent: (ManifestItem, String, String?, String?) -> Unit,
) {
    companion object {
        private const val STREAM_STALL_MS = 12_000L
        private const val MAX_STREAM_RECOVERIES = 3
    }

    private val appContext = context.applicationContext
    private val httpFactory = DefaultHttpDataSource.Factory()
        // Transitional UA keeps compatibility with old TecLive links while the
        // native Show Stream endpoint itself is player-agnostic.
        .setUserAgent("ShowPlayer Android/${BuildConfig.VERSION_NAME} NeoNews ExoMedia")
        .setConnectTimeoutMs(12_000)
        .setReadTimeoutMs(20_000)
        .setAllowCrossProtocolRedirects(true)
    private val dataSourceFactory = DefaultDataSource.Factory(appContext, httpFactory)
    private val mediaSourceFactory = DefaultMediaSourceFactory(dataSourceFactory)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val players = arrayOf(
        ExoPlayer.Builder(appContext).setMediaSourceFactory(mediaSourceFactory).build(),
        ExoPlayer.Builder(appContext).setMediaSourceFactory(mediaSourceFactory).build(),
    )

    var visibleVideoSlot: Int? by mutableStateOf(null)
        private set
    var imageBitmap: Bitmap? by mutableStateOf(null)
        private set
    var fatalMessage: String? by mutableStateOf(null)
        private set

    @Volatile private var offlineMode = initialOffline
    private var activeVideoSlot = 0
    private var playbackSequence = 0L
    private var currentItem: ManifestItem? = null
    private var currentItemStartedAtMs = 0L
    private var activeStreamRecoveries = 0
    private var endJob: Job? = null
    private var preloadJob: Job? = null
    private var streamWatchdogJob: Job? = null
    private var preparedNext: Prepared? = null
    private val transitioning = AtomicBoolean(false)
    private var released = false

    private sealed interface Prepared {
        val sequence: Long
        val item: ManifestItem
        data class Image(override val sequence: Long, override val item: ManifestItem, val bitmap: Bitmap) : Prepared
        data class Video(override val sequence: Long, override val item: ManifestItem, val slot: Int) : Prepared
    }

    init {
        players.forEachIndexed { slot, player ->
            player.addListener(object : Player.Listener {
                override fun onPlaybackStateChanged(playbackState: Int) {
                    val item = currentItem ?: return
                    if (slot != activeVideoSlot) return

                    if (item.isStream) {
                        when (playbackState) {
                            Player.STATE_READY -> streamWatchdogJob?.cancel()
                            Player.STATE_BUFFERING -> armStreamWatchdog(slot, item)
                            Player.STATE_ENDED -> scope.launch { recoverActiveStream("STREAM_ENDED", "A transmissão encerrou inesperadamente") }
                        }
                        return
                    }

                    if (
                        playbackState == Player.STATE_ENDED &&
                        item.type == "video" &&
                        item.durationSeconds == null &&
                        !transitioning.get()
                    ) {
                        scope.launch { advance(completed = true) }
                    }
                }

                override fun onPlayerError(error: PlaybackException) {
                    val item = currentItem ?: return
                    if (slot != activeVideoSlot) return
                    val code = "MEDIA3_${error.errorCode}"
                    val message = error.message ?: "Falha ao reproduzir ${if (item.isStream) "transmissão" else "vídeo"}"
                    onPlaybackEvent(item, "PLAY_FAILED", code, message)
                    if (item.isStream) {
                        scope.launch { recoverActiveStream(code, message) }
                    } else {
                        scope.launch { advance(completed = false) }
                    }
                }
            })
        }
    }

    fun playerForSlot(slot: Int): ExoPlayer = players[slot]
    fun setOffline(value: Boolean) { offlineMode = value }

    fun start() {
        if (manifest.playlist.isEmpty()) {
            fatalMessage = "A revision ${manifest.revision} não contém itens."
            return
        }
        scope.launch {
            val first = prepareCandidate(0L)
            if (first == null) {
                fatalMessage = "Nenhuma mídia reproduzível foi encontrada na playlist."
                return@launch
            }
            activate(first, initial = true)
        }
    }

    fun release() {
        if (released) return
        released = true
        endJob?.cancel()
        preloadJob?.cancel()
        streamWatchdogJob?.cancel()
        scope.cancel()
        players.forEach { player -> runCatching { player.release() } }
    }

    private fun itemAt(sequence: Long): ManifestItem = manifest.playlist[(sequence % manifest.playlist.size).toInt()]
    private fun fileFor(item: ManifestItem): File = contentStore.fileFor(item)

    private fun streamUri(item: ManifestItem): Uri {
        val uri = Uri.parse(item.url)
        val isTecLiveToken = uri.host.equals("livemonitor.vps-kinghost.net", ignoreCase = true) &&
            uri.path?.startsWith("/neonews/t/") == true
        if (!isTecLiveToken || uri.getQueryParameter("segmentProxy") != null) return uri
        return uri.buildUpon().appendQueryParameter("segmentProxy", "1").build()
    }

    private suspend fun awaitUiFrame() {
        suspendCancellableCoroutine { continuation ->
            val choreographer = Choreographer.getInstance()
            val callback = Choreographer.FrameCallback { if (continuation.isActive) continuation.resume(Unit) }
            continuation.invokeOnCancellation { choreographer.removeFrameCallback(callback) }
            choreographer.postFrameCallback(callback)
        }
    }

    private fun armStreamWatchdog(slot: Int, item: ManifestItem) {
        if (transitioning.get()) return
        streamWatchdogJob?.cancel()
        streamWatchdogJob = scope.launch {
            delay(STREAM_STALL_MS)
            val stillCurrent = currentItem?.id == item.id && activeVideoSlot == slot
            if (stillCurrent && players[slot].playbackState == Player.STATE_BUFFERING && !transitioning.get()) {
                onPlaybackEvent(item, "PLAY_FAILED", "STREAM_STALLED", "A transmissão ficou sem novos frames")
                recoverActiveStream("STREAM_STALLED", "A transmissão ficou sem novos frames")
            }
        }
    }

    private suspend fun prepareCandidate(startSequence: Long): Prepared? {
        var candidateSequence = startSequence
        repeat(manifest.playlist.size) {
            val item = itemAt(candidateSequence)
            val result = runCatching { prepare(candidateSequence, item) }
            if (result.isSuccess) return result.getOrNull()
            val error = result.exceptionOrNull()
            val code = when {
                item.isStream && offlineMode -> "STREAM_OFFLINE"
                item.isStream -> "STREAM_PREPARE_FAILED"
                else -> "PREPARE_FAILED"
            }
            onPlaybackEvent(item, "PLAY_FAILED", code, error?.message ?: "Falha ao preparar mídia")
            candidateSequence += 1L
        }
        return null
    }

    private suspend fun prepare(sequence: Long, item: ManifestItem): Prepared = when (item.type) {
        "image" -> {
            val bitmap = withContext(Dispatchers.IO) { BitmapFactory.decodeFile(fileFor(item).absolutePath) }
                ?: throw IllegalStateException("Imagem local não pôde ser decodificada")
            Prepared.Image(sequence, item, bitmap)
        }
        "video", "live" -> {
            if (item.isStream && offlineMode) throw IllegalStateException("Transmissão ignorada: player está offline")
            val slot = if (currentItem == null) activeVideoSlot else 1 - activeVideoSlot
            prepareVideo(slot, item)
            Prepared.Video(sequence, item, slot)
        }
        else -> throw IllegalStateException("Formato não suportado: ${item.type}")
    }

    private suspend fun prepareVideo(slot: Int, item: ManifestItem) {
        val player = players[slot]
        player.pause()
        player.volume = 0f
        player.stop()
        player.clearMediaItems()

        val uri = if (item.isStream) streamUri(item) else Uri.fromFile(fileFor(item))
        val builder = MediaItem.Builder().setUri(uri)
        if (item.isStream) builder.setMimeType(MimeTypes.APPLICATION_M3U8)
        else if (!item.mimeType.isNullOrBlank()) builder.setMimeType(item.mimeType)
        player.setMediaItem(builder.build())
        // A single local video must loop inside the same ExoPlayer instance.
        // When durationSeconds is absent, waiting for STATE_ENDED and then
        // rebuilding the second player creates a visible pause and can leave
        // the frame stuck if the preload is late. Multi-item playlists keep
        // REPEAT_MODE_OFF so STATE_ENDED can advance to the next item.
        val shouldLoopCurrentVideo = !item.isStream && manifest.playlist.size == 1
        player.repeatMode = if (shouldLoopCurrentVideo || (!item.isStream && item.durationSeconds != null)) {
            Player.REPEAT_MODE_ONE
        } else {
            Player.REPEAT_MODE_OFF
        }
        player.playWhenReady = false

        val ready = CompletableDeferred<Unit>()
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_READY && !ready.isCompleted) ready.complete(Unit)
            }
            override fun onPlayerError(error: PlaybackException) {
                if (!ready.isCompleted) ready.completeExceptionally(error)
            }
        }
        player.addListener(listener)
        try {
            player.prepare()
            withTimeout(if (item.isStream) 15_000 else 8_000) { ready.await() }
        } finally {
            player.removeListener(listener)
        }
    }

    private suspend fun activate(prepared: Prepared, initial: Boolean = false) {
        if (released) return
        when (prepared) {
            is Prepared.Image -> activateImage(prepared)
            is Prepared.Video -> activateVideo(prepared, initial)
        }
        preloadFollowing()
        scheduleEnd()
    }

    private suspend fun activateImage(prepared: Prepared.Image) {
        imageBitmap = prepared.bitmap
        awaitUiFrame()
        players[activeVideoSlot].pause()
        streamWatchdogJob?.cancel()
        playbackSequence = prepared.sequence
        currentItem = prepared.item
        currentItemStartedAtMs = SystemClock.elapsedRealtime()
        activeStreamRecoveries = 0
        onPlaybackEvent(prepared.item, "PLAY_STARTED", null, null)
    }

    private suspend fun activateVideo(prepared: Prepared.Video, initial: Boolean) {
        val player = players[prepared.slot]
        val previousSlot = visibleVideoSlot
        val previousBitmap = imageBitmap
        val sameExecution = currentItem?.id == prepared.item.id && playbackSequence == prepared.sequence
        player.volume = 0f

        val firstFrame = CompletableDeferred<Unit>()
        val listener = object : Player.Listener {
            override fun onRenderedFirstFrame() { if (!firstFrame.isCompleted) firstFrame.complete(Unit) }
            override fun onPlayerError(error: PlaybackException) { if (!firstFrame.isCompleted) firstFrame.completeExceptionally(error) }
        }
        player.addListener(listener)
        try {
            // On the first video there is no previous visual to preserve. On
            // later video-to-video changes, keep the current slot visible
            // until the candidate has rendered its first frame; switching the
            // slot before that frame is what produced the black flash.
            if (previousSlot == null) {
                visibleVideoSlot = prepared.slot
                awaitUiFrame()
            }
            if (prepared.item.isStream) player.seekToDefaultPosition() else player.seekTo(0)
            player.playWhenReady = true
            player.play()
            // A preloaded player may have rendered its first frame before this
            // activation listener was attached. A known video size means the
            // surface already has a decoded format and can be switched in
            // without waiting forever for a callback that already happened.
            if (player.videoSize.width > 0 && player.videoSize.height > 0 && !firstFrame.isCompleted) {
                firstFrame.complete(Unit)
            }
            // Wait for every video, including local files. The player may be
            // STATE_READY while its surface is still blank, so switching on
            // STATE_READY creates a visible gap at the loop boundary.
            withTimeout(if (prepared.item.isStream) 20_000L else 8_000L) { firstFrame.await() }
        } catch (error: Exception) {
            player.pause()
            player.volume = 0f
            visibleVideoSlot = previousSlot
            imageBitmap = previousBitmap
            throw error
        } finally {
            player.removeListener(listener)
        }

        // The new surface is only exposed after the first decoded frame is
        // ready. This keeps the previous video visible during the handoff.
        visibleVideoSlot = prepared.slot
        imageBitmap = null
        awaitUiFrame()
        player.volume = if (prepared.item.muted) 0f else 1f
        if (previousSlot != null && previousSlot != prepared.slot) {
            players[previousSlot].pause()
            players[previousSlot].volume = 0f
        }

        activeVideoSlot = prepared.slot
        playbackSequence = prepared.sequence
        currentItem = prepared.item
        if (!sameExecution) {
            currentItemStartedAtMs = SystemClock.elapsedRealtime()
            activeStreamRecoveries = 0
        }
        onPlaybackEvent(prepared.item, "PLAY_STARTED", if (sameExecution) "STREAM_RECOVERED" else null, null)
    }

    private fun preloadFollowing() {
        preloadJob?.cancel()
        preparedNext = null
        val nextSequence = playbackSequence + 1L
        preloadJob = scope.launch { preparedNext = prepareCandidate(nextSequence) }
    }

    private fun scheduleEnd() {
        endJob?.cancel()
        val item = currentItem ?: return
        val seconds = when (item.type) {
            "image" -> item.durationSeconds ?: 10
            "video", "live" -> item.durationSeconds
            else -> null
        }
        if (seconds != null) {
            val totalMs = seconds.coerceAtLeast(1) * 1_000L
            val elapsedMs = (SystemClock.elapsedRealtime() - currentItemStartedAtMs).coerceAtLeast(0L)
            val remainingMs = (totalMs - elapsedMs).coerceAtLeast(1L)
            endJob = scope.launch {
                delay(remainingMs)
                advance(completed = true)
            }
        }
    }

    private suspend fun recoverActiveStream(code: String, message: String) {
        val item = currentItem ?: return
        if (!item.isStream || released) return
        if (!transitioning.compareAndSet(false, true)) return

        endJob?.cancel()
        streamWatchdogJob?.cancel()
        var retry = false
        try {
            if (activeStreamRecoveries >= MAX_STREAM_RECOVERIES) {
                onPlaybackEvent(item, "PLAY_FAILED", "STREAM_RECOVERY_EXHAUSTED", "A transmissão não se recuperou após $MAX_STREAM_RECOVERIES tentativas")
                retry = false
            } else {
                activeStreamRecoveries += 1
                onPlaybackEvent(item, "PLAY_FAILED", code, "$message; reconectando ${activeStreamRecoveries}/$MAX_STREAM_RECOVERIES")
                delay((activeStreamRecoveries * 500L).coerceAtMost(1_500L))
                val prepared = runCatching { prepare(playbackSequence, item) }.getOrNull()
                if (prepared is Prepared.Video) {
                    val error = runCatching { activateVideo(prepared, initial = false) }.exceptionOrNull()
                    if (error == null) {
                        preloadFollowing()
                        scheduleEnd()
                        return
                    }
                    onPlaybackEvent(item, "PLAY_FAILED", "STREAM_RECONNECT_FAILED", error.message ?: "Falha ao reabrir transmissão")
                }
                retry = activeStreamRecoveries < MAX_STREAM_RECOVERIES
            }
        } finally {
            transitioning.set(false)
        }

        if (retry && !released) {
            recoverActiveStream("STREAM_RETRY", "Nova tentativa de reconexão")
        } else if (!released) {
            activeStreamRecoveries = 0
            advance(completed = false)
        }
    }

    private suspend fun advance(completed: Boolean) {
        if (!transitioning.compareAndSet(false, true)) return
        endJob?.cancel()
        streamWatchdogJob?.cancel()
        var retryAfterFailure = false
        try {
            val previous = currentItem
            if (completed && previous != null) onPlaybackEvent(previous, "PLAY_COMPLETED", null, null)
            preloadJob?.join()
            var next = preparedNext
            if (next == null) next = prepareCandidate(playbackSequence + 1L)
            if (next == null) {
                fatalMessage = null
                delay(1_000)
                preloadFollowing()
                scheduleEnd()
                return
            }
            val activationError = runCatching { activate(next) }.exceptionOrNull()
            if (activationError != null) {
                onPlaybackEvent(next.item, "PLAY_FAILED", if (next.item.isStream) "STREAM_ACTIVATION_FAILED" else "ACTIVATION_FAILED", activationError.message ?: "Falha ao ativar mídia")
                preparedNext = prepareCandidate(next.sequence + 1L)
                retryAfterFailure = true
            }
        } finally {
            transitioning.set(false)
        }
        if (retryAfterFailure && !released) advance(completed = false)
    }
}
