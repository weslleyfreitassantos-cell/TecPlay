package com.techplay.tecplayer

import android.app.Activity
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Intent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.content.res.Configuration
import android.os.PowerManager
import android.hardware.display.DisplayManager
import android.view.Display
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
import android.media.MediaMetadataRetriever
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import android.Manifest
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.os.CancellationSignal
import android.os.SystemClock
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.util.LruCache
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
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.concurrent.RejectedExecutionException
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
    private fun screenPowerState(): String {
        val power = getSystemService(POWER_SERVICE) as PowerManager
        val displays = getSystemService(DISPLAY_SERVICE) as DisplayManager
        val isTvDevice = packageManager.hasSystemFeature("android.hardware.type.television") ||
            packageManager.hasSystemFeature("android.software.leanback")
        val defaultState = displays.getDisplay(Display.DEFAULT_DISPLAY)?.state
        if (defaultState == Display.STATE_OFF) return "OFF"
        if (isTvDevice) {
            // A running TV box does not establish the power state of the connected TV.
            // Only report an external display when Android exposes its state separately.
            val external = displays.getDisplays().filter { it.displayId != Display.DEFAULT_DISPLAY }
            if (external.isEmpty()) return "UNKNOWN"
            val states = external.map { it.state }
            return when {
                states.any { it == Display.STATE_ON } -> "ON"
                states.all { it == Display.STATE_OFF || it == Display.STATE_DOZE || it == Display.STATE_DOZE_SUSPEND } -> "OFF"
                else -> "UNKNOWN"
            }
        }
        val state = displays.getDisplay(Display.DEFAULT_DISPLAY)?.state
        if (state == Display.STATE_OFF || state == Display.STATE_DOZE || state == Display.STATE_DOZE_SUSPEND || !power.isInteractive) return "OFF"
        return if (state == Display.STATE_ON) "ON" else "UNKNOWN"
    }
    private val displayReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action != Intent.ACTION_SCREEN_OFF && intent.action != Intent.ACTION_SCREEN_ON) return
            reportDisplayState()
        }
    }
    private var lastReportedDisplayState: String? = null
    private fun reportDisplayState() {
        if (!playerAuthorized || prefs.getString("device_secret", null) == null) return
        val state = screenPowerState()
        if (state == lastReportedDisplayState) return
        lastReportedDisplayState = state
        apiRequest("POST", "/api/player/display-status/$deviceUuid",
            JSONObject().put("screenPowerState", state), onSuccess = {}, onFailure = { lastReportedDisplayState = null })
    }
    private val displayListener = object : DisplayManager.DisplayListener {
        override fun onDisplayAdded(displayId: Int) { reportDisplayState() }
        override fun onDisplayRemoved(displayId: Int) { reportDisplayState() }
        override fun onDisplayChanged(displayId: Int) { reportDisplayState() }
    }
    private val locationManager by lazy { getSystemService(LOCATION_SERVICE) as LocationManager }
    private val footerLogoBitmapCache = object : LruCache<String, Bitmap>(32 * 1024) {
        override fun sizeOf(key: String, value: Bitmap) = (value.byteCount / 1024).coerceAtLeast(1)
    }
    private val fusedLocationClient by lazy { LocationServices.getFusedLocationProviderClient(this) }
    private var lastDeviceLocation: Location? = null
    private var lastPreciseLocation: Location? = null
    private var playerAuthorized = false
    private var activityResumed = false
    private val locationRequests = mutableListOf<CancellationSignal>()
    private val fusedLocationRequests = mutableListOf<CancellationTokenSource>()
    private val activeLocationProviders = mutableSetOf<String>()
    private var fusedLocationCallback: LocationCallback? = null
    private fun locationAge(location: Location): Long =
        (SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos) / 1_000_000L
    private val locationListener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            val age = locationAge(location)
            if (age !in 0..300_000L) return
            val supported = location.provider in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, "fused")
            val precise = lastPreciseLocation
            val preferGps = precise?.provider == LocationManager.GPS_PROVIDER && location.provider != LocationManager.GPS_PROVIDER && locationAge(precise) in 0..300_000L
            if (supported && !preferGps && location.hasAccuracy() && location.accuracy > 0 && location.accuracy <= 50 &&
                (precise == null || location.elapsedRealtimeNanos > precise.elapsedRealtimeNanos)) {
                lastPreciseLocation = location
            }
            val previous = lastDeviceLocation
            if (previous == null || locationAge(previous) !in 0..300_000L ||
                (location.hasAccuracy() && (!previous.hasAccuracy() || location.accuracy < previous.accuracy)) ||
                (location.elapsedRealtimeNanos > previous.elapsedRealtimeNanos &&
                    (!previous.hasAccuracy() || !location.hasAccuracy() || location.accuracy <= previous.accuracy * 1.5f))) {
                lastDeviceLocation = location
            }
        }
        @Deprecated("Legacy callback")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
        override fun onProviderEnabled(provider: String) {
            if (provider == LocationManager.GPS_PROVIDER || provider == LocationManager.NETWORK_PROVIDER) startDeviceLocation()
        }
        override fun onProviderDisabled(provider: String) {
            activeLocationProviders.remove(provider)
        }
    }
    private fun hasLocationPermission() = checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
    private var lastLocationPollAtMs = 0L
    private fun startDeviceLocation() {
        if (!playerAuthorized || !activityResumed || !hasLocationPermission()) return
        val nowElapsed = SystemClock.elapsedRealtime()
        val hasRecentFix = lastDeviceLocation != null && locationAge(lastDeviceLocation!!) in 0..LOCATION_REFRESH_INTERVAL_MS
        if (fusedLocationCallback != null && (hasRecentFix || nowElapsed - lastLocationPollAtMs < LOCATION_REFRESH_INTERVAL_MS)) return
        lastLocationPollAtMs = nowElapsed
        // Request a fresh precise fix when GPS and fine permission are available.
        try {
            fusedLocationClient.lastLocation.addOnSuccessListener { location ->
                if (location != null && activityResumed) locationListener.onLocationChanged(location)
            }
            if (!hasRecentFix) {
                val token = CancellationTokenSource()
                fusedLocationRequests.add(token)
                fusedLocationClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, token.token)
                    .addOnCompleteListener { result ->
                        fusedLocationRequests.remove(token)
                        if (result.isSuccessful && activityResumed) result.result?.let(locationListener::onLocationChanged)
                    }
            }
            if (fusedLocationCallback == null) {
                fusedLocationCallback = object : LocationCallback() {
                    override fun onLocationResult(result: LocationResult) {
                        result.lastLocation?.let { if (activityResumed) locationListener.onLocationChanged(it) }
                    }
                }
                val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, LOCATION_REFRESH_INTERVAL_MS)
                    .setMinUpdateIntervalMillis(LOCATION_REFRESH_INTERVAL_MS)
                    .setMinUpdateDistanceMeters(0f)
                    .build()
                val callback = fusedLocationCallback!!
                fusedLocationClient.requestLocationUpdates(request, callback, mainLooper)
                    .addOnFailureListener {
                        if (fusedLocationCallback === callback) fusedLocationCallback = null
                    }
            }
        } catch (_: Exception) {}
        val finePermission = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val providers = if (finePermission) listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
            else listOf(LocationManager.NETWORK_PROVIDER)
        for (provider in providers) {
            try {
                if (!locationManager.isProviderEnabled(provider)) {
                    activeLocationProviders.remove(provider)
                    continue
                }
                if (!activeLocationProviders.add(provider)) continue
                locationManager.getLastKnownLocation(provider)?.let { locationListener.onLocationChanged(it) }
                locationManager.requestLocationUpdates(provider, LOCATION_REFRESH_INTERVAL_MS, 0f, locationListener)
            } catch (_: SecurityException) { activeLocationProviders.remove(provider) }
            catch (_: IllegalArgumentException) { activeLocationProviders.remove(provider) }
        }
    }
    private fun enableDeviceLocation() {
        if (playerAuthorized) return
        playerAuthorized = true
        if (!hasLocationPermission() && !prefs.getBoolean("location_permission_asked", false)) {
            prefs.edit().putBoolean("location_permission_asked", true).apply()
            requestPermissions(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION), 701)
        } else startDeviceLocation()
    }
    override fun onResume() {
        super.onResume()
        activityResumed = true
        settingsOpened = false
        prefs.edit().putBoolean("guard_armed", true).putBoolean("guard_suspended", false).apply()
        enterManagedLock()
        applyImmersiveMode()
        startDeviceLocation()
        resumeActivePlaybackSurfaces()
    }
    override fun onPause() {
        activityResumed = false
        pauseActivePlaybackSurfaces()
        locationRequests.forEach { it.cancel() }
        locationRequests.clear()
        fusedLocationRequests.forEach { it.cancel() }
        fusedLocationRequests.clear()
        activeLocationProviders.clear()
        fusedLocationCallback?.let { callback ->
            try { fusedLocationClient.removeLocationUpdates(callback) } catch (_: Exception) {}
        }
        fusedLocationCallback = null
        try { locationManager.removeUpdates(locationListener) } catch (_: SecurityException) {}
        super.onPause()
    }
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        applyImmersiveMode()
        currentFrame?.let { frame ->
            mainHandler.post {
                if (!isDestroyed && currentFrame === frame) {
                    currentFooterSignature = null
                    refreshInteractiveFrameFooter(frame)
                }
            }
        }
    }
    private fun setTickersPaused(root: View?, paused: Boolean) {
        if (root is ScrollingBannerView) {
            root.setTickerPaused(paused)
            return
        }
        if (root is android.view.ViewGroup) {
            for (i in 0 until root.childCount) setTickersPaused(root.getChildAt(i), paused)
        }
    }
    private fun pauseActivePlaybackSurfaces() {
        frameZonePlayers.values.forEach { runCatching { it.playWhenReady = false } }
        currentAudioPlayer?.let { runCatching { if (it.isPlaying) it.pause() } }
        frameZoneWebViews.values.forEach { runCatching { it.onPause() } }
        setTickersPaused(window?.decorView, true)
    }
    private fun resumeActivePlaybackSurfaces() {
        frameZonePlayers.values.forEach { runCatching { it.playWhenReady = true } }
        currentAudioPlayer?.let { runCatching { if (!it.isPlaying) it.start() } }
        frameZoneWebViews.values.forEach { runCatching { it.onResume() } }
        setTickersPaused(window?.decorView, false)
    }
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 701) startDeviceLocation()
        if (requestCode == 702) {
            prefs.edit().putBoolean("guard_suspended", false).apply()
            mainHandler.postDelayed({ if (hasWindowFocus()) playerSetup.show() }, 500L)
        }
    }
    private fun deviceLocationPayload(): JSONObject? {
        val location = lastPreciseLocation ?: return null
        val age = locationAge(location)
        if (!hasLocationPermission() || !isDeviceLocationEnabled() || age !in 0..300_000L) return null
        return JSONObject().put("latitude", location.latitude).put("longitude", location.longitude)
            .put("capturedAt", System.currentTimeMillis() - age).put("ageMs", age)
            .put("provider", if (location.provider == LocationManager.GPS_PROVIDER) "gps" else "fused").put("accuracy", location.accuracy.toDouble())
    }
    private fun isDeviceLocationEnabled(): Boolean = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) locationManager.isLocationEnabled
        else locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER) || locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
    } catch (_: Exception) { false }
    private val httpExecutor = Executors.newSingleThreadExecutor()
    // Heartbeats must not wait behind manifest downloads or playback reports.
    private val captureExecutor = Executors.newSingleThreadExecutor()
    private val liveExecutor = Executors.newSingleThreadExecutor()
    private var livePolling = false
    private var liveRequested = false
    private var liveFrameInFlight = false
    private var captureInFlight = false
    private var lastCaptureAttempt = 0L
    private val heartbeatExecutor = Executors.newSingleThreadExecutor()
    private val mediaExecutor = Executors.newSingleThreadExecutor()
    private val fallbackVideoExecutor = Executors.newFixedThreadPool(2)
    private val fallbackVideos = mutableMapOf<String, AtomicBoolean>()
    private val downloadExecutor = Executors.newSingleThreadExecutor()
    private val videoPreparationExecutor = Executors.newFixedThreadPool(3)
    private val videoBackdropCache = LruCache<String, Bitmap>(256)
    private val downloadLocks = Array(64) { Any() }
    private val mainHandler = Handler(Looper.getMainLooper())
    @Volatile private var serverClockAnchorMs = 0L
    @Volatile private var serverClockAnchorElapsedMs = 0L
    private fun updateServerClock(serverTimeMs: Long) {
        if (serverTimeMs < 1_700_000_000_000L) return
        serverClockAnchorMs = serverTimeMs
        serverClockAnchorElapsedMs = SystemClock.elapsedRealtime()
        prefs.edit().putLong(LAST_SERVER_TIME_MS_KEY, serverTimeMs).apply()
    }
    private fun syncedNowMs(): Long {
        val anchor = serverClockAnchorMs
        if (anchor > 0L) return anchor + (SystemClock.elapsedRealtime() - serverClockAnchorElapsedMs).coerceAtLeast(0L)
        val systemNow = System.currentTimeMillis()
        if (systemNow >= 1_700_000_000_000L) return systemNow
        return prefs.getLong(LAST_SERVER_TIME_MS_KEY, systemNow).coerceAtLeast(systemNow)
    }
    private val offlineStore by lazy { OfflineStore(File(filesDir, "offline"), OfflineStore.DEFAULT_MIN_FREE_BYTES) { syncedNowMs() } }
    private val playbackEventStore by lazy { PlaybackEventStore(File(filesDir, "playback_events.ndjson")) }
    private val syncInFlight = AtomicBoolean(false)
    private val remoteDiagnostics by lazy { RemoteDiagnostics(this) }
    private var remoteEnabled = false
    private var remotePollInFlight = false
    private var remoteEndpointRetryAfterMs = 0L
    private var lastRemotePollAtMs = 0L
    private var lastManifestHint: String? = null
    private var heartbeatFailureCount = 0
    private var lastPlaybackFlushAtMs = 0L
    private var lastManifestEtag: String? = null
    private var batchPlaybackSupported = true
    @Volatile private var lastPlaybackActivityElapsedMs = SystemClock.elapsedRealtime()
    private val heartbeatTask = Runnable { sendHeartbeat() }
    private val watchdogTask = object : Runnable {
        override fun run() {
            if (isDestroyed) return
            if (activityResumed && (isPlayingMedia || currentItems.isNotEmpty())) {
                val stalledMs = SystemClock.elapsedRealtime() - lastPlaybackActivityElapsedMs
                if (stalledMs > WATCHDOG_STALL_THRESHOLD_MS) {
                    Log.w("TecPlayer", "Watchdog detected stalled playback (${stalledMs}ms); recovering")
                    lastPlaybackActivityElapsedMs = SystemClock.elapsedRealtime()
                    playCurrentItem()
                }
            }
            mainHandler.postDelayed(this, WATCHDOG_INTERVAL_MS)
        }
    }
    private var leavingPlayer = false
    private var settingsOpened = false
    private var activationCode: String? = null
    private val playerSetup by lazy { PlayerSetup(this) }
    private var returnToSetup = false
    fun openSetupSettings(intent: Intent) {
        returnToSetup = true
        prefs.edit().putBoolean("guard_suspended", true).apply()
        try { startActivityForResult(intent, 703) }
        catch (error: Exception) {
            returnToSetup = false
            prefs.edit().putBoolean("guard_suspended", false).apply()
            Log.w("TecPlayer", "Setup settings unavailable", error)
            android.widget.Toast.makeText(this, "Configuração indisponível neste aparelho", android.widget.Toast.LENGTH_LONG).show()
        }
    }
    @Deprecated("Android activity result")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 703) {
            returnToSetup = true
            prefs.edit().putBoolean("guard_suspended", false).apply()
        }
    }
    fun requestSetupLocation() {
        prefs.edit().putBoolean("guard_suspended", true).apply()
        requestPermissions(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION), 702)
    }
    fun requestScreenPinning() {
        val manager = getSystemService(android.app.ActivityManager::class.java)
        if (manager.lockTaskModeState != android.app.ActivityManager.LOCK_TASK_MODE_NONE) return
        try {
            // Android displays its own confirmation for an unmanaged device.
            startLockTask()
        } catch (error: Exception) {
            Log.w("TecPlayer", "Screen pinning unavailable", error)
            android.widget.Toast.makeText(this, "Fixação indisponível neste aparelho", android.widget.Toast.LENGTH_LONG).show()
        }
    }
    private var activationDialog: InactivityDialog? = null
    private val connectionRecovery by lazy { ConnectionRecovery(applicationContext) }
    private val remoteMenu by lazy {
        RemoteMenu(this, { activeLocalIp() }, { openSystemSettings() }, { showActivationEnrollment() }, {
            leavingPlayer = true
            prefs.edit().putBoolean("guard_armed", false).putBoolean("guard_suspended", false).apply()
            releaseManagedLock()
            returnToSystemLauncher()
            finishAndRemoveTask()
        }, { playerSetup.show() })
    }

    // When selected as the Home app, exit explicitly opens the device's other launcher.
    private fun returnToSystemLauncher() {
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val candidates = packageManager.queryIntentActivities(home, android.content.pm.PackageManager.MATCH_DEFAULT_ONLY)
            .filter { it.activityInfo.packageName != packageName && it.activityInfo.exported }
            .sortedByDescending { (it.activityInfo.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0 }
        val launcher = candidates.firstOrNull()?.activityInfo ?: return
        try {
            startActivity(Intent(home).setComponent(android.content.ComponentName(launcher.packageName, launcher.name))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (error: Exception) { Log.w("TecPlayer", "System launcher unavailable", error) }
    }

    private fun enterManagedLock() {
        if (leavingPlayer || settingsOpened) return
        try {
            val policy = getSystemService(android.app.admin.DevicePolicyManager::class.java)
            if (policy.isDeviceOwnerApp(packageName)) {
                val admin = android.content.ComponentName(this, PlayerDeviceAdmin::class.java)
                policy.setLockTaskPackages(admin, arrayOf(packageName))
            }
            // Calling startLockTask without authorization opens screen pinning.
            if (policy.isLockTaskPermitted(packageName)) startLockTask()
        } catch (error: Exception) { Log.w("TecPlayer", "Managed lock unavailable", error) }
    }

    private fun releaseManagedLock() {
        try { stopLockTask() } catch (_: Exception) {}
    }

    private fun openSystemSettings() {
        settingsOpened = true
        prefs.edit().putBoolean("guard_suspended", true).apply()
        releaseManagedLock()
        try {
            startActivity(Intent(Settings.ACTION_SETTINGS))
        } catch (error: Exception) {
            settingsOpened = false
            prefs.edit().putBoolean("guard_suspended", false).apply()
            enterManagedLock()
            Log.w("TecPlayer", "System settings unavailable", error)
        }
    }

    private fun showActivationEnrollment() {
        if (activationDialog?.isShowing == true) return
        val dialog = InactivityDialog(this)
        dialog.setTitle(R.string.player_activate_screen)
        dialog.setMessage(getString(R.string.player_activation_loading))
        dialog.setButton(android.app.AlertDialog.BUTTON_NEGATIVE, getString(android.R.string.cancel), null as android.content.DialogInterface.OnClickListener?)
        activationDialog = dialog
        dialog.setOnDismissListener { if (activationDialog === dialog) activationDialog = null }
        dialog.show()
        if (!heartbeatStarted && activationCode != null) {
            dialog.setMessage(getString(R.string.player_activation_code, activationCode!!.chunked(3).joinToString(" ")))
            return
        }
        registerEnrollment(dialog)
    }

    // A separate pending identity keeps the current programming intact until a new screen is authorized.
    private fun registerEnrollment(dialog: InactivityDialog) {
        val uuid = prefs.getString("enrollment_uuid", null) ?: UUID.randomUUID().toString().also {
            prefs.edit().putString("enrollment_uuid", it).apply()
        }
        val secret = prefs.getString("enrollment_secret", null)
        val credentials = secret?.let { mapOf("Authorization" to "Device $it") } ?: emptyMap()
        apiRequest("POST", "/api/player/register", telemetry()
            .put("deviceUuid", uuid).put("manufacturer", Build.MANUFACTURER)
            .put("model", Build.MODEL).put("androidVersion", Build.VERSION.RELEASE),
            onSuccess = { response ->
                response.optString("deviceSecret").takeIf { it.isNotBlank() }?.let {
                    prefs.edit().putString("enrollment_secret", it).apply()
                }
                if (activationDialog === dialog && dialog.isShowing)
                    handleEnrollmentState(dialog, uuid, response.optJSONObject("state") ?: JSONObject())
            }, onFailure = { error ->
                if (error is HttpStatusException && error.deviceAuthRequired)
                    prefs.edit().remove("enrollment_uuid").remove("enrollment_secret").apply()
                if (activationDialog === dialog && dialog.isShowing)
                    dialog.setMessage(getString(R.string.player_activation_error))
            }, credentials = credentials)
    }

    private fun handleEnrollmentState(dialog: InactivityDialog, uuid: String, state: JSONObject) {
        if (state.optString("status") == "AUTHORIZED") {
            val secret = prefs.getString("enrollment_secret", null) ?: return
            dialog.dismiss()
            leavingPlayer = true
            heartbeatStarted = false
            playbackGeneration++
            mainHandler.removeCallbacksAndMessages(null)
            clearPlaybackEvents()
            forgetPlaylist()
            prefs.edit().putString("device_uuid", uuid).putString("device_secret", secret)
                .remove("enrollment_uuid").remove("enrollment_secret").apply()
            recreate()
            return
        }
        val code = state.optString("activationCode").takeIf { it.matches(Regex("\\d{6}")) }
        dialog.setMessage(if (code != null) getString(R.string.player_activation_code, code.chunked(3).joinToString(" "))
            else getString(R.string.player_activation_error))
        val secret = prefs.getString("enrollment_secret", null) ?: return
        mainHandler.postDelayed({
            if (activationDialog === dialog && dialog.isShowing) {
                apiRequest("GET", "/api/player/activation/$uuid", null,
                    onSuccess = { response ->
                        if (activationDialog === dialog && dialog.isShowing) {
                            val next = response.optJSONObject("state") ?: JSONObject()
                            if (next.optString("status") == "PENDING" && next.isNull("activationCode")) registerEnrollment(dialog)
                            else handleEnrollmentState(dialog, uuid, next)
                        }
                    }, onFailure = {
                        if (activationDialog === dialog && dialog.isShowing) registerEnrollment(dialog)
                    }, credentials = mapOf("Authorization" to "Device $secret"))
            }
        }, 3_000L)
    }
    private fun offerAccessibilityGuard() {
        if (leavingPlayer || !hasWindowFocus() || prefs.getBoolean("guard_setup_asked", false)) return
        val policy = getSystemService(android.app.admin.DevicePolicyManager::class.java)
        if (policy.isDeviceOwnerApp(packageName)) return
        val accessibility = getSystemService(android.view.accessibility.AccessibilityManager::class.java)
        val enabled = accessibility.getEnabledAccessibilityServiceList(
            android.accessibilityservice.AccessibilityServiceInfo.FEEDBACK_ALL_MASK
        ).any { it.resolveInfo.serviceInfo.packageName == packageName &&
            it.resolveInfo.serviceInfo.name == PlayerAccessibilityGuard::class.java.name }
        if (enabled) return
        prefs.edit().putBoolean("guard_setup_asked", true).apply()
        android.app.AlertDialog.Builder(this)
            .setTitle(R.string.player_guard_title)
            .setMessage(R.string.player_guard_description)
            .setNegativeButton(android.R.string.cancel, null)
            .setPositiveButton(R.string.player_guard_enable) { _, _ ->
                prefs.edit().putBoolean("guard_suspended", true).apply()
                try { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
                catch (_: Exception) { prefs.edit().putBoolean("guard_suspended", false).apply() }
            }.show()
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
            if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                remoteMenu.show()
            }
            return true
        }
        if (event.keyCode == KeyEvent.KEYCODE_BACK) return true
        return super.dispatchKeyEvent(event)
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (!leavingPlayer) applyImmersiveMode() else super.onBackPressed()
    }
    private fun remoteSnapshot() = remoteDiagnostics.snapshot(isPlayingMedia || currentStage != null,
        resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_PORTRAIT)

    private fun pollRemoteTools() {
        val now = SystemClock.elapsedRealtime()
        if (remotePollInFlight || now < remoteEndpointRetryAfterMs) return
        if (lastRemotePollAtMs != 0L && now - lastRemotePollAtMs < REMOTE_POLL_INTERVAL_MS) return
        lastRemotePollAtMs = now
        remotePollInFlight = true
        val body = JSONObject().put("deviceUuid", deviceUuid)
        if (remoteEnabled) body.put("telemetry", remoteSnapshot())
        apiRequest("POST", "/api/player/remote/poll", body, onSuccess = { response ->
            remotePollInFlight = false
            remoteEndpointRetryAfterMs = 0L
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
            if ((error as? HttpStatusException)?.statusCode == 404) {
                remoteEndpointRetryAfterMs = SystemClock.elapsedRealtime() + REMOTE_ENDPOINT_COOLDOWN_MS
            }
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
    private var transitionBitmap: Bitmap? = null
    private var transitionCover: ImageView? = null
    private var pendingFrameZones: MutableSet<String>? = null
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
    private val frameZoneFailureCount = mutableMapOf<String, Int>()
    private var transitionSafetyTimer: Runnable? = null
    private val frameZonePlayers = mutableMapOf<String, ExoPlayer>()
    private val frameZoneWebViews = mutableMapOf<String, android.webkit.WebView>()
    private val zoneProgressAnimators = mutableMapOf<String, android.animation.ValueAnimator>()
    private val zoneProgressViews = mutableMapOf<String, View>()
    private val frameZoneFit = mutableMapOf<String, String>()
    private val frameZonePosition = mutableMapOf<String, Pair<Float, Float>>()
    private var currentPlaylistId: String? = null
    private var currentPlaylistVersion: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        connectionRecovery.start()
        showStatus("Conectando ao servidor…")
        installCrashRecoveryHandler()
        migrateLegacyPlaybackEvents()
        val displayFilter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
        }
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(displayReceiver, displayFilter, Context.RECEIVER_NOT_EXPORTED)
        else registerReceiver(displayReceiver, displayFilter)
        (getSystemService(DISPLAY_SERVICE) as DisplayManager).registerDisplayListener(displayListener, mainHandler)
        requestedOrientation = prefs.getInt("local_orientation", -1).takeIf { it != -1 }
            ?: prefs.getInt("playback_orientation", ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE)
        window.attributes = window.attributes.apply { screenBrightness = prefs.getFloat("local_brightness", -1f) }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        applyImmersiveMode()
        restoreOfflinePlaylist()
        registerDevice()
        mainHandler.postDelayed(watchdogTask, WATCHDOG_INTERVAL_MS)
    }

    private fun installCrashRecoveryHandler() {
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        if (previous?.javaClass?.name?.startsWith("com.techplay.tecplayer.") == true) return
        val appContext = applicationContext
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            try {
                val now = System.currentTimeMillis()
                val lastCrash = prefs.getLong(LAST_CRASH_RESTART_KEY, 0L)
                prefs.edit()
                    .putString("last_crash_message", "${throwable.javaClass.simpleName}: ${throwable.message}".take(240))
                    .putLong(LAST_CRASH_RESTART_KEY, now)
                    .commit()
                if (now - lastCrash > 15_000L) {
                    val restartIntent = Intent(appContext, MainActivity::class.java).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                    }
                    val flags = PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE
                    val pending = PendingIntent.getActivity(appContext, 9911, restartIntent, flags)
                    val alarm = appContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
                    alarm?.set(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + 3_000L, pending)
                }
            } catch (_: Exception) {}
            previous?.uncaughtException(thread, throwable)
        }
    }

    private fun migrateLegacyPlaybackEvents() {
        val raw = prefs.getString(PENDING_PLAYBACK_EVENTS_KEY, null) ?: return
        runCatching {
            val legacy = JSONArray(raw)
            if (legacy.length() > 0) playbackEventStore.migrateFromLegacy(legacy)
            prefs.edit().remove(PENDING_PLAYBACK_EVENTS_KEY).apply()
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            applyImmersiveMode()
            mainHandler.postDelayed({
                if (!isFinishing && !isDestroyed && hasWindowFocus()) {
                    if (returnToSetup || !prefs.getBoolean("guided_setup_offered", false)) {
                        returnToSetup = false
                        prefs.edit().putBoolean("guided_setup_offered", true).putBoolean("guard_suspended", false).apply()
                        playerSetup.show()
                    }
                }
            }, 800L)
        }
    }

    override fun onDestroy() {
        connectionRecovery.stop()
        unregisterReceiver(displayReceiver)
        (getSystemService(DISPLAY_SERVICE) as DisplayManager).unregisterDisplayListener(displayListener)
        activationDialog?.dismiss()
        activationDialog = null
        playerSetup.close()
        remoteMenu.close()
        playbackGeneration++
        mainHandler.removeCallbacksAndMessages(null)
        stopCurrentMedia()
        httpExecutor.shutdownNow()
        heartbeatExecutor.shutdownNow()
        captureExecutor.shutdownNow()
        liveExecutor.shutdownNow()
        mediaExecutor.shutdownNow()
        fallbackVideoExecutor.shutdownNow()
        downloadExecutor.shutdownNow()
        videoPreparationExecutor.shutdownNow()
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
            Log.w("TecPlayer", "Autostart permission screen unavailable", error)
        }
    }

    // Respostas que chegam depois do encerramento não podem usar um executor já desligado.
    private fun submit(executor: ExecutorService, task: () -> Unit) {
        if (executor.isShutdown || executor.isTerminated) return
        try {
            executor.execute { task() }
        } catch (_: RejectedExecutionException) {
            // Ignora submissões tardias durante o shutdown da Activity.
        }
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
                .put("localIpAddress", activeLocalIp() ?: JSONObject.NULL)
                .put("manufacturer", android.os.Build.MANUFACTURER)
                .put("model", android.os.Build.MODEL)
                .put("androidVersion", android.os.Build.VERSION.RELEASE),
            onSuccess = { response ->
                registrationInFlight = false
                response.optString("deviceSecret").takeIf { it.isNotBlank() }
                    ?.let { prefs.edit().putString("device_secret", it).apply() }
                handleDeviceState(response.optJSONObject("state") ?: JSONObject())
                scheduleActivationPoll(5_000)
            },
            onFailure = { error ->
                registrationInFlight = false
                if (error is HttpStatusException && error.deviceAuthRequired) {
                    // O servidor nao reconhece mais a credencial: recomeca como dispositivo novo.
                    prefs.edit().remove("device_uuid").remove("device_secret").apply()
                    clearPlaybackEvents()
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
                handleDeviceState(response.optJSONObject("state") ?: JSONObject())
                scheduleActivationPoll(if (heartbeatStarted) 30_000 else 5_000)
            },
            onFailure = {
                showOfflineNotice()
                scheduleActivationPoll(5_000)
            })
    }

    // As exibicoes ainda nao enviadas ficam guardadas: ja aconteceram e seguem quando a TV voltar a ser autorizada.
    private fun handleDeviceState(state: JSONObject) {
        when (state.optString("status")) {
            "AUTHORIZED" -> {
                activationCode = null
                enableDeviceLocation()
                if (!heartbeatStarted) sendHeartbeat()
                refreshManifest()
            }
            "PENDING" -> {
                forgetPlaylist()
                val code = listOf("activationCode", "activation_code", "code")
                    .firstNotNullOfOrNull { key -> state.optString(key).takeIf { it.matches(Regex("\\d{6}")) } }
                activationCode = code
                showStatus("Ative sua tela")
            }
            "CUSTOMER_SUSPENDED", "LICENSE_SUSPENDED", "LICENSE_EXPIRED", "LICENSE_REVOKED" -> {
                forgetPlaylist()
                showStatus("PLAYER TEMPORARIAMENTE INDISPONÍVEL")
            }
            "REVOKED" -> {
                forgetPlaylist()
                showStatus("Ative sua tela")
            }
            else -> if (!isPlayingMedia && currentItems.isEmpty()) showStatus("Conectando ao sistema…")
        }
    }

    // Periodic low-cost snapshots (every 5 min) replace continuous MJPEG live streaming.
    private fun startLivePreviewPolling() {
        livePolling = false
        liveRequested = false
    }

    private fun pollLivePreview() {
        if (isDestroyed || !activityResumed || !playerAuthorized) {
            livePolling = false
            liveRequested = false
            return
        }
        apiRequest("GET", "/api/player/live-status/$deviceUuid", null,
            onSuccess = { response ->
                liveRequested = response.optBoolean("requested", false)
                if (liveRequested) uploadLiveFrame()
                mainHandler.postDelayed({ pollLivePreview() }, if (liveRequested) 3000L else 5000L)
            },
            onFailure = {
                liveRequested = false
                mainHandler.postDelayed({ pollLivePreview() }, 8000L)
            })
    }

    private fun uploadLiveFrame() {
        if (isDestroyed || !activityResumed || !playerAuthorized || !liveRequested ||
            Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val decor = window.decorView
        if (!liveFrameInFlight && decor.width > 0 && decor.height > 0) {
            val scale = minOf(1.0, 800.0 / maxOf(decor.width, decor.height))
            val bitmap = Bitmap.createBitmap(maxOf(1, (decor.width * scale).toInt()),
                maxOf(1, (decor.height * scale).toInt()), Bitmap.Config.ARGB_8888)
            liveFrameInFlight = true
            try {
                android.view.PixelCopy.request(window, bitmap, { result ->
                    if (result != android.view.PixelCopy.SUCCESS || isDestroyed || !activityResumed) {
                        bitmap.recycle()
                        liveFrameInFlight = false
                        if (liveRequested) mainHandler.postDelayed({ uploadLiveFrame() }, 250L)
                    } else {
                        val uuid = deviceUuid
                        val headers = authHeaders()
                        submit(liveExecutor) {
                            var connection: HttpURLConnection? = null
                            try {
                                val bytes = java.io.ByteArrayOutputStream().use { output ->
                                    bitmap.compress(Bitmap.CompressFormat.JPEG, 72, output)
                                    output.toByteArray()
                                }
                                bitmap.recycle()
                                connection = (URL("$baseUrl/api/player/live-frame/$uuid").openConnection() as HttpURLConnection).apply {
                                    requestMethod = "POST"
                                    connectTimeout = 3000
                                    readTimeout = 3000
                                    doOutput = true
                                    setRequestProperty("Content-Type", "image/jpeg")
                                    headers.forEach { (name, value) -> setRequestProperty(name, value) }
                                    setFixedLengthStreamingMode(bytes.size)
                                    outputStream.use { it.write(bytes) }
                                }
                                connection.responseCode
                            } catch (_: Exception) {
                                if (!bitmap.isRecycled) bitmap.recycle()
                            } finally {
                                connection?.disconnect()
                                mainHandler.post {
                                    liveFrameInFlight = false
                                    if (liveRequested) mainHandler.postDelayed({ uploadLiveFrame() }, 140L)
                                }
                            }
                        }
                    }
                }, mainHandler)
            } catch (_: Exception) {
                bitmap.recycle()
                liveFrameInFlight = false
                mainHandler.postDelayed({ uploadLiveFrame() }, 500L)
            }
        }
    }

    // PixelCopy reads the composed window, including TextureView video surfaces.
    // Captures a single lightweight JPEG snapshot every 5 minutes to keep CPU and bandwidth minimal.
    private fun maybeUploadScreenCapture() {
        val now = SystemClock.elapsedRealtime()
        if (!playerAuthorized || !activityResumed || captureInFlight ||
            (lastCaptureAttempt != 0L && now - lastCaptureAttempt < SCREEN_CAPTURE_INTERVAL_MS) ||
            Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
            prefs.getString("device_secret", null) == null) return
        val decor = window.decorView
        if (decor.width <= 0 || decor.height <= 0) return
        val scale = minOf(1.0, 720.0 / maxOf(decor.width, decor.height))
        val bitmap = Bitmap.createBitmap(maxOf(1, (decor.width * scale).toInt()),
            maxOf(1, (decor.height * scale).toInt()), Bitmap.Config.ARGB_8888)
        captureInFlight = true
        lastCaptureAttempt = now
        try {
            android.view.PixelCopy.request(window, bitmap, { result ->
                if (result != android.view.PixelCopy.SUCCESS || isDestroyed || !activityResumed) {
                    bitmap.recycle()
                    captureInFlight = false
                } else {
                    val uuid = deviceUuid
                    val headers = authHeaders()
                    submit(captureExecutor) {
                        var connection: HttpURLConnection? = null
                        try {
                            val bytes = java.io.ByteArrayOutputStream().use { output ->
                                bitmap.compress(Bitmap.CompressFormat.JPEG, 65, output)
                                output.toByteArray()
                            }
                            bitmap.recycle()
                            connection = (URL("$baseUrl/api/player/capture/$uuid").openConnection() as HttpURLConnection).apply {
                                requestMethod = "POST"
                                connectTimeout = 8_000
                                readTimeout = 15_000
                                doOutput = true
                                setRequestProperty("Content-Type", "image/jpeg")
                                headers.forEach { (name, value) -> setRequestProperty(name, value) }
                                setFixedLengthStreamingMode(bytes.size)
                                outputStream.use { it.write(bytes) }
                            }
                            if (connection.responseCode !in 200..299) Log.w("TecPlayer", "Screen capture upload HTTP ${connection.responseCode}")
                        } catch (error: Exception) {
                            if (!bitmap.isRecycled) bitmap.recycle()
                            Log.w("TecPlayer", "Screen capture upload failed", error)
                        } finally {
                            connection?.disconnect()
                            mainHandler.post { captureInFlight = false }
                        }
                    }
                }
            }, mainHandler)
        } catch (error: Exception) {
            bitmap.recycle()
            captureInFlight = false
            Log.w("TecPlayer", "Screen capture unavailable", error)
        }
    }

    private fun scheduleHeartbeat(delayMs: Long) {
        mainHandler.removeCallbacks(heartbeatTask)
        if (!isDestroyed) mainHandler.postDelayed(heartbeatTask, delayMs)
    }

    private fun sendHeartbeat() {
        mainHandler.removeCallbacks(heartbeatTask)
        // Recheck provider state so enabling Android location while the player is open starts collection.
        startDeviceLocation()
        apiRequest("POST", "/api/player/heartbeat",
            telemetry()
                .put("deviceUuid", deviceUuid)
                .put("localIpAddress", activeLocalIp() ?: JSONObject.NULL)
                .put("location", deviceLocationPayload())
                .put("locationPermission", hasLocationPermission() && isDeviceLocationEnabled())
                .put("screenPowerState", screenPowerState())
                .put("manufacturer", android.os.Build.MANUFACTURER)
                .put("model", android.os.Build.MODEL)
                .put("androidVersion", android.os.Build.VERSION.RELEASE),
            onSuccess = { response ->
                heartbeatFailureCount = 0
                connectionRecovery.serverConnected()
                val serverTimeMs = response.optLong("server_time_ms", 0L)
                if (serverTimeMs > 0L) updateServerClock(serverTimeMs)
                val state = response.optJSONObject("state") ?: JSONObject()
                if (state.optString("status") == "AUTHORIZED") {
                    heartbeatStarted = true
                    startLivePreviewPolling()
                    maybeUploadScreenCapture()
                    pollRemoteTools()
                    val hint = response.optString("manifest_hint").takeIf { it.isNotBlank() }
                    if (hint != null && lastManifestHint != null && hint != lastManifestHint) {
                        lastManifestHint = hint
                        refreshManifest()
                    } else if (hint != null) {
                        lastManifestHint = hint
                    }
                    val nowMs = SystemClock.elapsedRealtime()
                    if (lastPlaybackFlushAtMs == 0L || nowMs - lastPlaybackFlushAtMs >= PLAYBACK_BATCH_FLUSH_INTERVAL_MS) {
                        lastPlaybackFlushAtMs = nowMs
                        flushPlaybackEvents()
                    }
                    val jitterMs = (-HEARTBEAT_JITTER_MS..HEARTBEAT_JITTER_MS).random()
                    scheduleHeartbeat(HEARTBEAT_INTERVAL_MS + jitterMs)
                } else {
                    heartbeatStarted = false
                    handleDeviceState(state)
                }
            },
            onFailure = {
                showOfflineNotice()
                heartbeatFailureCount = (heartbeatFailureCount + 1).coerceAtMost(3)
                val retryMs = (15_000L * (1L shl (heartbeatFailureCount - 1))).coerceAtMost(60_000L)
                scheduleHeartbeat(retryMs)
            })
    }

    private fun activeLocalIp(): String? {
        fun usable(address: java.net.InetAddress) = !address.isLoopbackAddress &&
            !address.isLinkLocalAddress && !address.isAnyLocalAddress && !address.isMulticastAddress
        val active = try {
            val manager = getSystemService(Context.CONNECTIVITY_SERVICE) as? android.net.ConnectivityManager
            manager?.activeNetwork?.let { manager?.getLinkProperties(it) }?.linkAddresses
                ?.map { it.address }?.filter(::usable).orEmpty()
        } catch (_: Exception) { emptyList() }
        fun preferred(addresses: List<java.net.InetAddress>) =
            (addresses.firstOrNull { it is java.net.Inet4Address }
                ?: addresses.firstOrNull { it is java.net.Inet6Address })?.hostAddress?.substringBefore('%')
        preferred(active)?.let { return it }
        // Some TV firmware does not expose an active default network even with Ethernet connected.
        return try {
            val interfaces = java.util.Collections.list(java.net.NetworkInterface.getNetworkInterfaces())
                .filter { it.isUp && !it.isLoopback && !it.isVirtual }
                .filter { it.name.matches(Regex("^(wlan|wifi|eth|en|usb|ap)[a-zA-Z0-9_.-]*$", RegexOption.IGNORE_CASE)) }
                .sortedBy { if (it.name.startsWith("wlan", true) || it.name.startsWith("eth", true)) 0 else 1 }
            preferred(interfaces.flatMap { java.util.Collections.list(it.inetAddresses) }.filter(::usable))
        } catch (_: Exception) { null }
    }

    private fun refreshManifest() {
        if (manifestRequestInFlight) return
        manifestRequestInFlight = true
        val extraHeaders = lastManifestEtag?.takeIf { currentItems.isNotEmpty() }?.let { mapOf("If-None-Match" to it) } ?: emptyMap()
        apiRequest("GET", "/api/player/manifest/$deviceUuid", null,
            onSuccess = { response ->
                manifestRequestInFlight = false
                val serverTimeMs = response.optLong("server_time_ms", 0L)
                if (serverTimeMs > 0L) updateServerClock(serverTimeMs)
                if (response.optBoolean("_not_modified", false)) {
                    offlineStore.touchManifest()
                    scheduleRefresh(MANIFEST_SYNC_INTERVAL_MS + (-15_000L..15_000L).random())
                    return@apiRequest
                }
                response.optString("manifest_etag").takeIf { it.isNotBlank() }?.let { lastManifestEtag = it }
                val manifest = response.optJSONObject("manifest")
                if (manifest != null) {
                    val pid = manifest.optString("playlist_id")
                    val pver = manifest.optString("playlist_version")
                    val pupd = manifest.optString("updated_at")
                    if (pid.isNotBlank()) lastManifestHint = "$pid:$pver:$pupd"
                } else {
                    lastManifestHint = "empty"
                }
                applyManifest(manifest)
                keepOfflineCopy(manifest)
                scheduleRefresh(MANIFEST_SYNC_INTERVAL_MS + (-15_000L..15_000L).random())
            },
            onFailure = { error ->
                manifestRequestInFlight = false
                if (error is HttpStatusException && error.statusCode == 403) {
                    forgetPlaylist()
                    showStatus("PLAYER NÃO AUTORIZADO")
                }
                if (!isPlayingMedia && currentItems.isEmpty()) showStatus("PLAYER ATIVO\n\nAguardando playlist…")
                scheduleRefresh(MANIFEST_RETRY_INTERVAL_MS)

            },
            extraHeaders = extraHeaders)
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
            prefs.edit().putString("playlist_name", manifest.optString("playlist_name")).apply()
            val itemSignature = items.joinToString("|") { "${it.optString("playlist_item_id")}:${it.optString("zone_id", "main")}:${it.optString("sha256")}:${it.optString("schedule")}" } + "|" + framePlaybackSignature(frame)
            val currentSignature = currentItems.joinToString("|") { "${it.optString("playlist_item_id")}:${it.optString("zone_id", "main")}:${it.optString("sha256")}:${it.optString("schedule")}" } + "|" + framePlaybackSignature(currentFrame)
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
            } else if (frame?.toString() != currentFrame?.toString()) {
                // Weather and currency values can change while playlist geometry stays the same.
                // Refresh only the footer so the main video surface is never torn down for telemetry.
                currentFrame = frame
                refreshInteractiveFrameFooter(frame)
            }
        }
    }

    private fun framePlaybackSignature(frame: JSONObject?): String {
        if (frame == null) return ""
        return try {
            val stable = JSONObject(frame.toString())
            stable.optJSONObject("footer")?.let { footer ->
                footer.remove("rates")
                footer.remove("qr_data_url")
                footer.optJSONObject("weather")?.let { weather ->
                    weather.remove("forecast")
                    weather.remove("unavailable")
                }
                (footer.optJSONArray("blocks") ?: JSONArray()).let { blocks ->
                    for (index in 0 until blocks.length()) blocks.optJSONObject(index)?.remove("qr_data_url")
                }
                (footer.optJSONArray("canvasLayers") ?: JSONArray()).let { layers ->
                    for (index in 0 until layers.length()) layers.optJSONObject(index)?.remove("qr_data_url")
                }
            }
            stable.toString()
        } catch (_: Exception) { frame.toString() }
    }

    private fun refreshInteractiveFrameFooter(frame: JSONObject?) {
        val zones = frame?.optJSONArray("zones") ?: return
        val geometrySignature = (0 until zones.length()).mapNotNull { zones.optJSONObject(it) }.joinToString("|") { zone ->
            "${zone.optString("id", "main")}:${zone.optDouble("x", 0.0)}:${zone.optDouble("y", 0.0)}:${zone.optDouble("width", 100.0)}:${zone.optDouble("height", 100.0)}"
        }
        val footer = frame.optJSONObject("footer") ?: return
        if (footer.optBoolean("enabled", false).not() || geometrySignature != currentFrameGeometrySignature) return
        val container = currentZoneContainers["footer"] ?: return
        val signature = footer.toString()
        if (signature == currentFooterSignature) return
        val generation = ++footerGeneration
        val parent = container.parent as? android.view.ViewGroup
        val childIndex = parent?.indexOfChild(container) ?: -1
        val replacement = FrameLayout(this)
        replacement.alpha = 0f
        val layoutParams = container.layoutParams
        replacement.layoutParams = layoutParams
        showInteractiveFooter(replacement, footer, generation)
        if (parent != null && childIndex >= 0) {
            parent.addView(replacement, (childIndex + 1).coerceAtMost(parent.childCount), layoutParams)
            currentZoneContainers = currentZoneContainers + ("footer" to replacement)
            replacement.animate().cancel()
            replacement.animate().alpha(1f).setDuration(420L).withLayer().start()
            container.animate().cancel()
            container.animate().alpha(0f).setDuration(420L).withLayer().withEndAction {
                if (container.parent === parent) parent.removeView(container)
            }.start()
        } else {
            showInteractiveFooter(container, footer, generation)
        }
        currentFooterSignature = signature
    }

    private fun restoreOfflinePlaylist() {
        if (prefs.getString("device_secret", null) == null) return
        try {
            val manifest = JSONObject(offlineStore.loadManifest() ?: return)
            applyManifest(manifest)
        } catch (error: Exception) {
            Log.w("TecPlayer", "Offline playlist unavailable", error)
            offlineStore.clearManifest()
        }
    }

    private fun showOfflineNotice() {
        if (!isPlayingMedia && currentItems.isEmpty()) showStatus("Sem conexão com o servidor\n\nTentando novamente…")
    }

    private fun forgetPlaylist() {
        currentItems = emptyList()
        currentPlaybackSlots = emptyList()
        currentFrame = null
        currentPlaylistId = null
        currentPlaylistVersion = null
        lastManifestEtag = null
        offlineStore.clearAll()
    }

    private fun cacheKey(item: JSONObject) = OfflineStore.key(item.optString("sha256"), item.optString("media_id"))

    /** Arquivos da playlist atual: chave local -> par (caminho no servidor, sha256 esperado). */
    private fun offlineFiles(manifest: JSONObject): Map<String, Pair<String, String?>> {
        val files = linkedMapOf<String, Pair<String, String?>>()
        val items = manifest.optJSONArray("items") ?: JSONArray()
        for (index in 0 until items.length()) {
            val item = items.optJSONObject(index) ?: continue
            val url = item.optString("url")
            val sha = item.optString("sha256").takeIf { it.isNotBlank() }
            if (url.isNotBlank()) files[cacheKey(item)] = url to sha
        }
        val logo = manifest.optJSONObject("frame")?.optJSONObject("footer")?.optString("logo_url").orEmpty()
        if (logo.startsWith("/")) files[OfflineStore.key("", logo)] = logo to null
        return files
    }

    private fun keepOfflineCopy(manifest: JSONObject?) {
        if (manifest == null || currentItems.isEmpty()) {
            offlineStore.clearManifest()
            return
        }
        try { offlineStore.saveManifest(manifest.toString()) } catch (error: Exception) { Log.w("TecPlayer", "Could not save playlist", error) }
        val files = offlineFiles(manifest)
        if (!syncInFlight.compareAndSet(false, true)) return
        submit(downloadExecutor) {
            try {
                var complete = true
                for ((key, entry) in files) {
                    val (path, expectedSha) = entry
                    if (offlineStore.file(key) != null) continue
                    if (runCatching { download(key, path, expectedSha) }.isSuccess) continue
                    // Pouco espaço: apaga o que saiu da playlist e tenta mais uma vez.
                    offlineStore.prune(files.keys)
                    runCatching { download(key, path, expectedSha) }.onFailure {
                        complete = false
                        Log.w("TecPlayer", "Offline copy failed for $path", it)
                    }
                }
                if (complete) offlineStore.prune(files.keys)
            } finally {
                syncInFlight.set(false)
            }
        }
    }

    private fun download(key: String, path: String, expectedSha256: String? = null) {
        // A playlist may use the same video in several regions while the
        // offline sync is downloading it. Serialize writes to its .part file.
        synchronized(downloadLocks[(key.hashCode() and Int.MAX_VALUE) % downloadLocks.size]) {
            if (offlineStore.file(key) != null) return
            downloadMediaFile(key, path, expectedSha256)
        }
    }

    private fun downloadMediaFile(key: String, path: String, expectedSha256: String? = null) {
        val connection = (URL("$baseUrl$path").openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 60_000
            authHeaders().forEach { (name, value) -> setRequestProperty(name, value) }
        }
        try {
            if (connection.responseCode !in 200..299) throw IOException("HTTP ${connection.responseCode}")
            val expected = connection.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
            connection.inputStream.use { offlineStore.save(key, it, expected, expectedSha256) }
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

    private fun shouldShowProgressBar(item: JSONObject?): Boolean {
        if (item != null && item.has("show_progress_bar") && !item.isNull("show_progress_bar")) {
            return item.optBoolean("show_progress_bar", false) || item.optInt("show_progress_bar", 0) == 1
        }
        return currentFrame?.optBoolean("show_progress_bar", false) == true
    }

    private fun clearZoneProgressBar(zoneKey: String) {
        zoneProgressAnimators.remove(zoneKey)?.cancel()
        zoneProgressViews.remove(zoneKey)?.let { bar ->
            (bar.parent as? android.view.ViewGroup)?.removeView(bar)
        }
    }

    private fun startZoneProgressBar(zoneKey: String, container: FrameLayout, durationMs: Long) {
        val safeMs = durationMs.coerceIn(1_000L, 86_400_000L)
        clearZoneProgressBar(zoneKey)
        val accentHex = currentFrame?.optJSONObject("footer")?.optString("accentColor").orEmpty()
        val fillColor = safeColor(accentHex, Color.rgb(234, 88, 12))
        val barHeight = dp(4).coerceAtLeast(3)
        val track = FrameLayout(this).apply {
            tag = "zone-progress-bar"
            setBackgroundColor(Color.argb(72, 15, 23, 42))
            elevation = 16f
        }
        val fill = View(this).apply {
            setBackgroundColor(fillColor)
            pivotX = 0f
            scaleX = 0f
        }
        track.addView(fill, FrameLayout.LayoutParams(-1, -1))
        container.addView(track, FrameLayout.LayoutParams(-1, barHeight, Gravity.BOTTOM))
        track.bringToFront()
        zoneProgressViews[zoneKey] = track
        val animator = android.animation.ValueAnimator.ofFloat(0f, 1f).apply {
            duration = safeMs
            interpolator = android.view.animation.LinearInterpolator()
            addUpdateListener { anim ->
                val value = (anim.animatedValue as? Float) ?: 0f
                fill.pivotX = 0f
                fill.scaleX = value.coerceIn(0f, 1f)
            }
            start()
        }
        zoneProgressAnimators[zoneKey] = animator
    }

    private fun stopFrameZone(zoneId: String) {
        clearZoneProgressBar(zoneId)
        fallbackVideos.remove(zoneId)?.set(true)
        frameZoneTimers.remove(zoneId)?.let(mainHandler::removeCallbacks)
        frameZonePlayers.remove(zoneId)?.let { player ->
            try { player.stop() } catch (_: Exception) { }
            try { player.release() } catch (_: Exception) { }
        }
        frameZoneWebViews.remove(zoneId)?.let { wv ->
            try { wv.stopLoading(); wv.loadUrl("about:blank"); wv.destroy() } catch (_: Exception) { }
        }
    }

    private fun stopCurrentMedia() {
        clearMediaTransition()
        pendingFrameZones = null
        footerGeneration++
        currentStage = null
        currentZoneContainers = emptyMap()
        currentFrameGeometrySignature = null
        currentFooterSignature = null
        playbackTimer?.let(mainHandler::removeCallbacks)
        playbackTimer = null
        currentMediaView = null
        currentAudioPlayer?.let { player ->
            try { if (player.isPlaying) player.stop() } catch (_: Exception) { }
            try { player.release() } catch (_: Exception) { }
        }
        currentAudioPlayer = null
        fallbackVideos.values.forEach { it.set(true) }
        fallbackVideos.clear()
        frameZoneTimers.values.forEach(mainHandler::removeCallbacks)
        frameZoneTimers.clear()
        frameZoneFailureCount.clear()
        frameZonePlayers.values.forEach { player ->
            try { player.stop() } catch (_: Exception) { }
            try { player.release() } catch (_: Exception) { }
        }
        frameZonePlayers.clear()
        frameZoneWebViews.values.forEach { wv ->
            try { wv.stopLoading(); wv.loadUrl("about:blank"); wv.destroy() } catch (_: Exception) { }
        }
        frameZoneWebViews.clear()
        zoneProgressAnimators.values.forEach { it.cancel() }
        zoneProgressAnimators.clear()
        zoneProgressViews.clear()
        isPlayingMedia = false
    }

    private fun showStatus(message: String) {
        playbackGeneration++
        stopCurrentMedia()
        val background = try { getColor(R.color.background_color) } catch (_: Exception) { Color.rgb(8, 11, 16) }
        val root = FrameLayout(this).apply { setBackgroundColor(background) }
        if (message == "Ative sua tela") {
            val density = resources.displayMetrics.density
            fun dp(value: Int) = (value * density + .5f).toInt()
            val brand = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
            }
            brand.addView(ImageView(this).apply {
                setImageResource(R.drawable.player_splash_logo)
                scaleType = ImageView.ScaleType.FIT_CENTER
                contentDescription = getString(R.string.app_name)
            }, LinearLayout.LayoutParams(minOf((resources.displayMetrics.widthPixels * .6f).toInt(), dp(480)), dp(140)))
            brand.addView(TextView(this).apply {
                text = "Ative sua tela"
                setTextColor(Color.WHITE)
                textSize = 22f
                gravity = Gravity.CENTER
            }, LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(16) })
            root.addView(brand, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER))
            setContentView(root)
            applyImmersiveMode()
            return
        }
        if (message.startsWith("Conectando")) {
            val density = resources.displayMetrics.density
            fun dp(value: Int) = (value * density + .5f).toInt()
            val width = minOf((resources.displayMetrics.widthPixels * .65f).toInt(), dp(520))
            val brand = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
            }
            val logo = ImageView(this).apply {
                setImageResource(R.drawable.player_splash_logo)
                scaleType = ImageView.ScaleType.FIT_CENTER
                contentDescription = getString(R.string.app_name)
            }
            brand.addView(logo, LinearLayout.LayoutParams(width, dp(150)))
            val loading = android.widget.ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
                isIndeterminate = true
                indeterminateTintList = android.content.res.ColorStateList.valueOf(getColor(R.color.primary_color))
                contentDescription = "Carregando"
            }
            brand.addView(loading, LinearLayout.LayoutParams(minOf(width, dp(190)), dp(4)).apply { topMargin = dp(14) })
            root.addView(brand, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER))
            setContentView(root)
            applyImmersiveMode()
            return
        }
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
        val lastFrame = captureCurrentMediaFrame()
        stopCurrentMedia()
        lastFrame?.let(::showTransitionCover)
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
            currentMediaView = audioStage
            showMediaView(audioStage)
            try {
                mediaSource(item).let { (uri, headers) -> audioPlayer.setDataSource(this, uri, headers) }
                audioPlayer.setOnPreparedListener { prepared ->
                    if (generation != playbackGeneration || currentAudioPlayer !== prepared) return@setOnPreparedListener
                    isPlayingMedia = true
                    prepared.start()
                }
                audioPlayer.setOnCompletionListener { if (generation == playbackGeneration) { recordPlayback(item, (audioPlayer.duration / 1000).takeIf { it > 0 }); advanceToNextItem() } }
                audioPlayer.setOnErrorListener { _, what, extra ->
                    Log.e("TecPlayer", "Audio playback failed: what=$what extra=$extra")
                    if (generation == playbackGeneration) skipFailedItem(generation)
                    true
                }
                audioPlayer.prepareAsync()
            } catch (error: Exception) {
                Log.e("TecPlayer", "Audio playback setup failed", error)
                skipFailedItem(generation)
            }
        } else if (mediaType == "VIDEO") {
            val hasCustomFit = currentFrame?.optBoolean("sequence_mode", false) == true && frameZoneFit.containsKey(zoneId)
            val backdrop = if (hasCustomFit && frameZoneFit[zoneId] == "contain") framingBackdrop() else null
            backdrop?.let { prepareVideoBackdrop(it, item, generation) }
            val texture = TextureView(this).apply { isOpaque = backdrop == null }
            var videoStage: View? = null
            var player: MediaPlayer? = null
            var surface: Surface? = null
            var firstFrameShown = false
            texture.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                override fun onSurfaceTextureAvailable(surfaceTexture: SurfaceTexture, width: Int, height: Int) {
                    if (generation != playbackGeneration) return
                    val nextPlayer = MediaPlayer()
                    player = nextPlayer
                    currentAudioPlayer = nextPlayer
                    try {
                        surface = Surface(surfaceTexture)
                        nextPlayer.setSurface(surface)
                        mediaSource(item).let { (uri, headers) -> nextPlayer.setDataSource(this@MainActivity, uri, headers) }
                        nextPlayer.setOnPreparedListener { prepared ->
                            if (generation != playbackGeneration || currentAudioPlayer !== prepared) return@setOnPreparedListener
                            val volume = if (item.optInt("muted", item.optInt("item_muted", 0)) == 1) 0f else item.optInt("volume_percent", 100).coerceIn(0, 100) / 100f
                                prepared.setVolume(volume, volume)
                            if (hasCustomFit) fitVideo(texture, prepared, zoneId)
                            isPlayingMedia = true
                            prepared.start()
                            val videoMs = prepared.duration.toLong().takeIf { it > 0L }
                                ?: (item.optInt("duration", 10).coerceAtLeast(1) * 1_000L)
                            (videoStage as? FrameLayout)?.let { st ->
                                if (shouldShowProgressBar(item)) startZoneProgressBar("fullscreen", st, videoMs)
                                else clearZoneProgressBar("fullscreen")
                            }
                        }
                        nextPlayer.setOnCompletionListener { if (generation == playbackGeneration) { recordPlayback(item, (nextPlayer.duration / 1000).takeIf { it > 0 }); advanceToNextItem() } }
                        nextPlayer.setOnErrorListener { _, what, extra ->
                            Log.e("TecPlayer", "Video playback failed: what=$what extra=$extra")
                            if (generation == playbackGeneration) skipFailedItem(generation)
                            true
                        }
                        nextPlayer.prepareAsync()
                    } catch (error: Exception) {
                        Log.e("TecPlayer", "Video playback setup failed", error)
                        if (generation == playbackGeneration) skipFailedItem(generation)
                    }
                }
                override fun onSurfaceTextureSizeChanged(surfaceTexture: SurfaceTexture, width: Int, height: Int) {
                    if (hasCustomFit) player?.let { fitVideo(texture, it, zoneId) }
                }
                override fun onSurfaceTextureUpdated(surfaceTexture: SurfaceTexture) {
                    updateVideoBackdrop(texture, backdrop, player)
                    if (!firstFrameShown && generation == playbackGeneration && player != null) {
                        firstFrameShown = true
                        finishMediaTransition(videoStage)
                    }
                }
                override fun onSurfaceTextureDestroyed(surfaceTexture: SurfaceTexture): Boolean {
                    player?.let { active ->
                        if (currentAudioPlayer === active) currentAudioPlayer = null
                        try { active.setSurface(null) } catch (_: Exception) { }
                        try { active.release() } catch (_: Exception) { }
                    }
                    player = null
                    surface?.release()
                    surface = null
                    return true
                }
            }
            val stage = FrameLayout(this).apply {
                setBackgroundColor(Color.BLACK)
                backdrop?.let { addView(it, FrameLayout.LayoutParams(-1, -1)) }
                addView(texture, FrameLayout.LayoutParams(-1, -1))
            }
            videoStage = stage
            currentMediaView = texture
            showMediaView(stage, waitForVideoFrame = true)
        } else {
            val backdrop = if (currentFrame?.optBoolean("sequence_mode", false) == true && frameZoneFit[zoneId] == "contain") framingBackdrop() else null
            val image = ImageView(this).apply {
                scaleType = if (currentFrame?.optBoolean("sequence_mode", false) == true) imageScaleFor(zoneId) else ImageView.ScaleType.CENTER_CROP
                if (backdrop == null) setBackgroundColor(Color.BLACK)
            }
            val stage = FrameLayout(this).apply {
                setBackgroundColor(Color.BLACK)
                backdrop?.let { addView(it, FrameLayout.LayoutParams(-1, -1)) }
                addView(image, FrameLayout.LayoutParams(-1, -1))
            }
            currentMediaView = stage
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
                        showMediaView(stage)
                        isPlayingMedia = true
                        val duration = item.optInt("duration", 10).let { if (it <= 0) 10 else it.coerceAtMost(86_400) }
                        if (shouldShowProgressBar(item)) startZoneProgressBar("fullscreen", stage, duration * 1_000L)
                        else clearZoneProgressBar("fullscreen")
                        playbackTimer = Runnable { if (generation == playbackGeneration) { recordPlayback(item, duration); advanceToNextItem() } }
                        mainHandler.postDelayed(playbackTimer!!, duration * 1_000L)
                    }
                } catch (error: Exception) {
                    Log.e("TecPlayer", "Image playback failed", error)
                    skipFailedItem(generation)
                }
            }
        }
    }

    /** Regra de datas, dias e horário da mídia, pelo relógio sincronizado com o servidor. */
    private fun isItemActive(item: JSONObject): Boolean {
        val rule = item.optJSONObject("schedule") ?: return true
        if (!rule.optBoolean("enabled", true)) return true
        fun cleanField(obj: JSONObject, key: String): String =
            if (obj.isNull(key)) "" else ItemSchedule.sanitizeField(obj.optString(key, ""))
        val days = rule.optJSONArray("days")
        val daySchedules = mutableMapOf<Int, List<ItemSchedule.TimeWindow>>()
        rule.optJSONObject("daySchedules")?.let { schedules ->
            val keys = schedules.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val day = ItemSchedule.dayIndex(key) ?: continue
                val windows = schedules.optJSONArray(key) ?: continue
                daySchedules[day] = (0 until windows.length()).mapNotNull { index ->
                    windows.optJSONObject(index)?.let { window ->
                        ItemSchedule.TimeWindow(cleanField(window, "startTime"), cleanField(window, "endTime"))
                    }
                }
            }
        }
        val parsedDays = (0 until (days?.length() ?: 0)).mapNotNull { idx ->
            if (days!!.isNull(idx)) null else ItemSchedule.dayIndex(days.optString(idx, ""))
        }.toSet()
        val now = Calendar.getInstance().apply { timeInMillis = syncedNowMs() }
        return ItemSchedule(
            startDate = cleanField(rule, "startDate"),
            endDate = cleanField(rule, "endDate"),
            days = parsedDays,
            startTime = cleanField(rule, "startTime"),
            endTime = cleanField(rule, "endTime"),
            daySchedules = daySchedules
        ).isActive(now)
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
        // Keep the backdrop opaque even before a decoder produces its first frame.
        setBackgroundColor(Color.rgb(45, 49, 57))
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    private fun prepareVideoBackdrop(view: ImageView, item: JSONObject, generation: Int) {
        val key = cacheKey(item)
        videoBackdropCache.get(key)?.let {
            view.setImageBitmap(it)
            view.tag = "poster"
            return
        }
        val file = offlineStore.file(key) ?: return
        view.tag = "poster-pending"
        submit(videoPreparationExecutor) {
            val retriever = MediaMetadataRetriever()
            var poster: Bitmap? = null
            try {
                retriever.setDataSource(file.absolutePath)
                val width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 48
                val height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 48
                val ratio = 48f / maxOf(width, height, 1)
                var frame: Bitmap? = null
                for (time in longArrayOf(1_000_000L, 0L, 3_000_000L)) {
                    val candidate = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1)
                        retriever.getScaledFrameAtTime(time, MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
                            maxOf(1, (width * ratio).roundToInt()), maxOf(1, (height * ratio).roundToInt()))
                    else retriever.getFrameAtTime(time, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                    if (candidate != null && hasBackdropPixels(candidate)) { frame = candidate; break }
                    candidate?.recycle()
                }
                if (frame != null) {
                    val scale = 24f / maxOf(frame.width, frame.height)
                    poster = Bitmap.createScaledBitmap(frame, maxOf(1, (frame.width * scale).roundToInt()),
                        maxOf(1, (frame.height * scale).roundToInt()), true)
                    if (poster !== frame) frame.recycle()
                }
            } catch (error: Exception) {
                Log.w("TecPlayer", "Video backdrop unavailable", error)
            } finally {
                try { retriever.release() } catch (_: Exception) {}
            }
            val result = poster
            if (result != null) videoBackdropCache.put(key, result)
            mainHandler.post {
                if (generation != playbackGeneration || isDestroyed) return@post
                if (result != null) {
                    view.setImageBitmap(result)
                    view.tag = "poster"
                } else view.tag = null
            }
        }
    }

    private fun hasBackdropPixels(bitmap: Bitmap): Boolean {
        val stepX = maxOf(1, bitmap.width / 8)
        val stepY = maxOf(1, bitmap.height / 8)
        for (y in 0 until bitmap.height step stepY) for (x in 0 until bitmap.width step stepX) {
            val color = bitmap.getPixel(x, y)
            if (Color.red(color) + Color.green(color) + Color.blue(color) > 30) return true
        }
        return false
    }

    private fun updateFramingBackdrop(view: ImageView, source: Bitmap) {
        if (source.width <= 0 || source.height <= 0 || !hasBackdropPixels(source)) return
        val scale = 24f / maxOf(source.width, source.height)
        val small = Bitmap.createScaledBitmap(source,
            maxOf(1, (source.width * scale).roundToInt()),
            maxOf(1, (source.height * scale).roundToInt()), true)
        view.setImageBitmap(small)
    }

    private fun updateVideoBackdrop(texture: TextureView, backdrop: ImageView?, player: MediaPlayer?) {
        if (backdrop == null || player == null || !texture.isAvailable) return
        try {
            updateVideoBackdropSize(texture, backdrop, player.videoWidth, player.videoHeight)
        } catch (_: IllegalStateException) { }
    }

    private fun updateVideoBackdropSize(texture: TextureView, backdrop: ImageView?, w: Int, h: Int) {
        if (backdrop == null || !texture.isAvailable) return
        if (backdrop.tag == "poster" || backdrop.tag == "poster-pending") return
        val now = android.os.SystemClock.elapsedRealtime()
        val last = (backdrop.tag as? Long) ?: 0L
        if (now - last < 1500) return
        try {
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
        try { fitVideoSize(view, player.videoWidth, player.videoHeight, zoneId) }
        catch (_: IllegalStateException) { return }
    }

    private fun fitVideoSize(view: TextureView, videoWidth: Int, videoHeight: Int, zoneId: String) {
        val (scaleX, scaleY) = videoScale(frameZoneFit[zoneId] ?: "fill", view.width, view.height, videoWidth, videoHeight)
        val (x, y) = frameZonePosition[zoneId] ?: (0.5f to 0.5f)
        view.setTransform(Matrix().apply {
            setScale(scaleX, scaleY, view.width / 2f, view.height / 2f)
            if (frameZoneFit[zoneId] == null || frameZoneFit[zoneId] == "fill") {
                postTranslate(view.width * (1 - scaleX) * (x - 0.5f), view.height * (1 - scaleY) * (y - 0.5f))
            }
        })
    }

    private fun captureCurrentMediaFrame(): Bitmap? {
        val held = transitionBitmap
        if (held != null && !held.isRecycled) return runCatching { held.copy(Bitmap.Config.ARGB_8888, false) }.getOrNull()
        currentStage?.takeIf { it.width > 0 && it.height > 0 }?.let { stage ->
            return try {
                // Freeze video surfaces before drawing the complete layout into the transition frame.
                currentZoneContainers.values.forEach { zone ->
                    frameZoneVideoSnapshot(zone)?.let { retainFrameZoneSnapshot(zone, it) }
                }
                Bitmap.createBitmap(stage.width, stage.height, Bitmap.Config.ARGB_8888).also { stage.draw(Canvas(it)) }
            } catch (error: Exception) {
                Log.w("TecPlayer", "Could not hold the current layout for a transition", error)
                null
            }
        }
        val view = currentMediaView ?: return null
        if (view.width <= 0 || view.height <= 0) return null
        return try {
            if (view is TextureView && view.isAvailable) {
                view.getBitmap(view.width, view.height)
            } else {
                Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { bitmap ->
                    view.draw(Canvas(bitmap))
                }
            }
        } catch (error: Exception) {
            Log.w("TecPlayer", "Could not hold the current frame for a transition", error)
            null
        }
    }

    private fun showTransitionCover(bitmap: Bitmap) {
        clearMediaTransition()
        transitionBitmap = bitmap
        val cover = ImageView(this).apply {
            scaleType = ImageView.ScaleType.FIT_XY
            setImageBitmap(bitmap)
            contentDescription = null
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        val stage = FrameLayout(this).apply {
            setBackgroundColor(try { getColor(R.color.background_color) } catch (_: Exception) { Color.rgb(8, 11, 16) })
            addView(cover, FrameLayout.LayoutParams(-1, -1))
        }
        transitionCover = cover
        setContentView(stage)
        applyImmersiveMode()
    }

    private fun clearMediaTransition() {
        transitionSafetyTimer?.let(mainHandler::removeCallbacks)
        transitionSafetyTimer = null
        transitionCover?.animate()?.cancel()
        transitionCover?.let { cover -> (cover.parent as? android.view.ViewGroup)?.removeView(cover) }
        transitionCover = null
        transitionBitmap?.let { if (!it.isRecycled) it.recycle() }
        transitionBitmap = null
    }

    private fun finishMediaTransition(revealView: View? = null) {
        transitionSafetyTimer?.let(mainHandler::removeCallbacks)
        transitionSafetyTimer = null
        val cover = transitionCover
        if (cover == null) {
            (revealView ?: currentMediaView)?.animate()?.alpha(1f)?.setDuration(420L)?.start()
            return
        }
        cover.animate().cancel()
        cover.animate()
            .alpha(0f)
            .setDuration(420L)
            .withEndAction {
                if (transitionCover !== cover) return@withEndAction
                (cover.parent as? android.view.ViewGroup)?.removeView(cover)
                transitionCover = null
                transitionBitmap?.let { if (!it.isRecycled) it.recycle() }
                transitionBitmap = null
            }
            .start()
    }

    private fun showMediaView(view: View, waitForVideoFrame: Boolean = false) {
        val heldFrame = transitionBitmap
        val stage = FrameLayout(this).apply {
            setBackgroundColor(try { getColor(R.color.background_color) } catch (_: Exception) { Color.rgb(8, 11, 16) })
        }
        if (waitForVideoFrame && heldFrame == null) view.alpha = 0f
        stage.addView(view, FrameLayout.LayoutParams(-1, -1))
        if (heldFrame != null && !heldFrame.isRecycled) {
            val cover = ImageView(this).apply {
                scaleType = ImageView.ScaleType.FIT_XY
                setImageBitmap(heldFrame)
                contentDescription = null
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }
            stage.addView(cover, FrameLayout.LayoutParams(-1, -1))
            transitionCover = cover
        }
        setContentView(stage)
        applyImmersiveMode()
        if (!waitForVideoFrame) finishMediaTransition()
    }

    private fun visualFrameZones(zones: List<JSONObject>, footerEnabled: Boolean): MutableSet<String> = zones
        .filter { zone ->
            val id = zone.optString("id", "main")
            val items = zone.optJSONArray("items") ?: JSONArray()
            !(id == "footer" && footerEnabled) && (0 until items.length()).any { index ->
                val item = items.optJSONObject(index)
                item != null && item.optString("url").isNotBlank() && isItemActive(item)
            }
        }.map { it.optString("id", "main") }.toMutableSet()

    private fun frameZoneReady(zoneId: String, generation: Int) {
        if (generation != playbackGeneration) return
        val pending = pendingFrameZones ?: return
        pending.remove(zoneId)
        if (pending.isEmpty()) {
            pendingFrameZones = null
            finishMediaTransition(currentStage)
        }
    }

    private fun nextZoneRetryDelayMs(zoneId: String, itemCount: Int): Long {
        val failures = (frameZoneFailureCount[zoneId] ?: 0) + 1
        frameZoneFailureCount[zoneId] = failures
        val baseMs = if (itemCount <= 1) 8_000L else 3_000L
        return (baseMs * (1L shl (failures - 1).coerceAtMost(3))).coerceAtMost(60_000L)
    }

    private fun scheduleTransitionRevealSafety(generation: Int) {
        transitionSafetyTimer?.let(mainHandler::removeCallbacks)
        transitionSafetyTimer = null
        if (pendingFrameZones == null) return
        val fallback = Runnable {
            if (generation == playbackGeneration && pendingFrameZones != null) {
                Log.w("TecPlayer", "Transition cover safety timeout; revealing stage (pending=$pendingFrameZones)")
                pendingFrameZones = null
                finishMediaTransition(currentStage)
            }
        }
        transitionSafetyTimer = fallback
        mainHandler.postDelayed(fallback, TRANSITION_REVEAL_TIMEOUT_MS)
    }

    private fun zoneLayoutParamsFor(zone: JSONObject, stageWidth: Int, stageHeight: Int): FrameLayout.LayoutParams {
        val x = zone.optDouble("x", 0.0).coerceIn(0.0, 100.0)
        val y = zone.optDouble("y", 0.0).coerceIn(0.0, 100.0)
        val zoneWidth = zone.optDouble("width", 100.0).coerceIn(1.0, 100.0)
        val zoneHeight = zone.optDouble("height", 100.0).coerceIn(1.0, 100.0)
        return FrameLayout.LayoutParams(
            (stageWidth * zoneWidth / 100.0).roundToInt().coerceAtLeast(1),
            (stageHeight * zoneHeight / 100.0).roundToInt().coerceAtLeast(1)
        ).apply {
            leftMargin = (stageWidth * x / 100.0).roundToInt()
            topMargin = (stageHeight * y / 100.0).roundToInt()
        }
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
        val reuseStage = currentStage != null &&
            geometrySignature == currentFrameGeometrySignature &&
            (!footerEnabled || currentZoneContainers.containsKey("footer"))

        if (reuseStage) {
            val generation = ++playbackGeneration
            if (pendingFrameZones != null) {
                pendingFrameZones = visualFrameZones(zones, footerEnabled)
                if (pendingFrameZones?.isEmpty() == true) frameZoneReady("", generation)
                else scheduleTransitionRevealSafety(generation)
            }
            if (footerEnabled && footerSignature != currentFooterSignature) refreshInteractiveFrameFooter(frame)
            if (!footerEnabled) currentFooterSignature = ""
            zones.forEach { zone ->
                val id = zone.optString("id", "main")
                val container = currentZoneContainers[id] ?: return@forEach
                frameZoneFit[id] = zone.optString("fit", "fill")
                val position = zone.optJSONObject("position")
                frameZonePosition[id] = ((position?.optDouble("x", 50.0) ?: 50.0).coerceIn(0.0, 100.0) / 100).toFloat() to
                    ((position?.optDouble("y", 50.0) ?: 50.0).coerceIn(0.0, 100.0) / 100).toFloat()
                if (id == "footer" && footerEnabled) return@forEach
                val itemsJson = zone.optJSONArray("items") ?: JSONArray()
                val items = (0 until itemsJson.length()).mapNotNull { itemsJson.optJSONObject(it) }
                if (items.isNotEmpty()) {
                    playFrameZone(id, container, items, 0, generation)
                } else {
                    stopFrameZone(id)
                    container.removeAllViews()
                }
            }
            return
        }

        val lastFrame = captureCurrentMediaFrame()
        stopCurrentMedia()
        lastFrame?.let(::showTransitionCover)
        val generation = ++playbackGeneration
        val fGeneration = ++footerGeneration
        val initialW = resources.displayMetrics.widthPixels.coerceAtLeast(1)
        val initialH = resources.displayMetrics.heightPixels.coerceAtLeast(1)
        var lastAppliedW = initialW
        var lastAppliedH = initialH
        val containers = linkedMapOf<String, FrameLayout>()
        val stage = object : FrameLayout(this@MainActivity) {
            override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
                super.onSizeChanged(w, h, oldw, oldh)
                if (w <= 0 || h <= 0 || (w == lastAppliedW && h == lastAppliedH)) return
                lastAppliedW = w
                lastAppliedH = h
                // Apply child bounds outside an active layout pass so Android 12+
                // never drops requestLayout() on nested zone containers.
                post {
                    if (isDestroyed || currentStage !== this) return@post
                    zones.forEach { zone ->
                        val id = zone.optString("id", "main")
                        val container = containers[id] ?: return@forEach
                        val next = zoneLayoutParamsFor(zone, w, h)
                        val cur = container.layoutParams as? FrameLayout.LayoutParams
                        if (cur == null || cur.width != next.width || cur.height != next.height ||
                            cur.leftMargin != next.leftMargin || cur.topMargin != next.topMargin) {
                            container.layoutParams = next
                        }
                    }
                }
            }
        }.apply { setBackgroundColor(Color.BLACK) }
        zones.forEach { zone ->
            val id = zone.optString("id", "main")
            val container = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
            containers[id] = container
            stage.addView(container, zoneLayoutParamsFor(zone, initialW, initialH))
        }
        currentStage = stage
        currentZoneContainers = containers
        currentFrameGeometrySignature = geometrySignature
        currentFooterSignature = footerSignature
        pendingFrameZones = visualFrameZones(zones, footerEnabled)
        showMediaView(stage, waitForVideoFrame = true)
        if (pendingFrameZones?.isEmpty() == true) {
            pendingFrameZones = null
            finishMediaTransition(stage)
        } else {
            scheduleTransitionRevealSafety(generation)
        }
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

    private fun decodeDataUrlBitmap(dataUrl: String): android.graphics.Bitmap? {
        if (!dataUrl.startsWith("data:image/")) return null
        val comma = dataUrl.indexOf(',')
        if (comma < 0) return null
        return try {
            val bytes = android.util.Base64.decode(dataUrl.substring(comma + 1), android.util.Base64.DEFAULT)
            android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        } catch (_: Exception) { null }
    }

    private fun buildQrWidgetView(dataUrl: String, label: String, textColor: Int, barH: Float, ts: Float): View {
        val qrWrap = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(4), dp(2), dp(4), dp(2))
        }
        val qrSize = (barH * (if (label.isNotBlank()) 0.62f else 0.78f)).toInt().coerceAtLeast(dp(34))
        val qrBox = FrameLayout(this).apply {
            background = android.graphics.drawable.GradientDrawable().apply { setColor(Color.WHITE); cornerRadius = dp(6).toFloat() }
            setPadding(dp(3), dp(3), dp(3), dp(3))
        }
        val qrImg = ImageView(this).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
            decodeDataUrlBitmap(dataUrl)?.let(::setImageBitmap)
        }
        qrBox.addView(qrImg, FrameLayout.LayoutParams(-1, -1))
        qrWrap.addView(qrBox, LinearLayout.LayoutParams(qrSize, qrSize).apply { gravity = Gravity.CENTER_HORIZONTAL })
        if (label.isNotBlank()) {
            val lbl = fitFooterText(footerTextViewPx(label, textColor, (barH * 0.16f * ts).coerceAtLeast(10f), true).apply {
                gravity = Gravity.CENTER; maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END
            }, (barH * 0.16f * ts).coerceAtLeast(10f))
            qrWrap.addView(lbl, LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(2) })
        }
        return qrWrap
    }

    private fun showModularFooter(container: FrameLayout, footer: JSONObject, blocks: JSONArray, totalH: Float, ts: Float, ls: Float, generation: Int) {
        val defaultBg = safeColor(footer.optString("backgroundColor"), Color.rgb(9, 34, 59))
        val defaultFg = safeColor(footer.optString("textColor"), Color.WHITE)
        val defaultAccent = safeColor(footer.optString("accentColor"), Color.rgb(56, 189, 248))
        val footerLang = footer.optString("language", "pt").takeIf { it in setOf("pt", "en", "es") } ?: "pt"
        val footerLocale = when (footerLang) { "en" -> Locale.US; "es" -> Locale("es", "ES"); else -> Locale("pt", "BR") }
        val tempWord = if (footerLang == "en") "Temperature" else "Temperatura"
        val timezone = footer.optString("timezone", "America/Sao_Paulo")
        val zone = try { TimeZone.getTimeZone(timezone) } catch (_: Exception) { TimeZone.getDefault() }
        val topList = mutableListOf<JSONObject>()
        val botList = mutableListOf<JSONObject>()
        for (i in 0 until blocks.length()) {
            val b = blocks.optJSONObject(i) ?: continue
            if (b.optString("row") == "top") topList.add(b) else botList.add(b)
        }
        val twoRows = topList.isNotEmpty() && botList.isNotEmpty()
        val rowH = if (twoRows) totalH * 0.50f else totalH
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(defaultBg)
        }
        val clockViews = mutableListOf<Pair<TextView, TextView>>()
        val dateViews = mutableListOf<Pair<TextView, TextView>>()
        fun buildRow(items: List<JSONObject>): LinearLayout {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
            }
            for (b in items) {
                val type = b.optString("type", "text")
                val shape = b.optString("shape", "flat")
                val align = b.optString("align", "center")
                val bg = safeColor(b.optString("backgroundColor"), defaultBg)
                val fg = safeColor(b.optString("textColor"), defaultFg)
                val weight = b.optDouble("widthPercent", 0.0).toFloat().let { if (it >= 8f) it else (100f / items.size.coerceAtLeast(1)) }
                val hGrav = when (align) { "left" -> Gravity.START; "right" -> Gravity.END; else -> Gravity.CENTER_HORIZONTAL }
                val holder: FrameLayout = if (shape == "diagonal-left" || shape == "diagonal-both") {
                    object : FrameLayout(this) {
                        private val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply { color = bg }
                        private val path = android.graphics.Path()
                        override fun onDraw(canvas: android.graphics.Canvas) {
                            super.onDraw(canvas)
                            val w = width.toFloat(); val ch = height.toFloat(); val dx = ch * 0.24f
                            path.reset()
                            if (shape == "diagonal-left") {
                                path.moveTo(dx, 0f); path.lineTo(w, 0f); path.lineTo(w, ch); path.lineTo(0f, ch)
                            } else {
                                path.moveTo(dx, 0f); path.lineTo(w, 0f); path.lineTo(w - dx, ch); path.lineTo(0f, ch)
                            }
                            path.close(); canvas.drawPath(path, paint)
                        }
                    }.apply { setWillNotDraw(false) }
                } else {
                    FrameLayout(this).apply {
                        background = when (shape) {
                            "rounded" -> android.graphics.drawable.GradientDrawable().apply { setColor(bg); cornerRadius = dp(10).toFloat() }
                            "pill" -> android.graphics.drawable.GradientDrawable().apply { setColor(bg); cornerRadius = 999f }
                            else -> android.graphics.drawable.GradientDrawable().apply { setColor(bg) }
                        }
                    }
                }
                val padH = (rowH * (if (shape.startsWith("diagonal")) 0.24f else 0.12f)).toInt()
                holder.setPadding(padH, (rowH * 0.06f).toInt(), padH, (rowH * 0.06f).toInt())
                val child: View = when (type) {
                    "ticker" -> TextView(this).apply {
                        val txt = b.optString("text").ifBlank { footer.optString("bannerText") }
                        text = "$txt   •   $txt   •   $txt"
                        setTextColor(fg)
                        setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, (rowH * 0.28f * ts).coerceAtLeast(14f))
                        isSingleLine = true
                        ellipsize = android.text.TextUtils.TruncateAt.MARQUEE
                        marqueeRepeatLimit = -1
                        isSelected = true
                        gravity = Gravity.CENTER_VERTICAL or Gravity.START
                    }
                    "text" -> TextView(this).apply {
                        text = b.optString("text").ifBlank { footer.optString("bannerText") }
                        setTextColor(fg)
                        setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, (rowH * 0.24f * ts).coerceAtLeast(13f))
                        maxLines = 3
                        ellipsize = android.text.TextUtils.TruncateAt.END
                        gravity = Gravity.CENTER_VERTICAL or hGrav
                    }
                    "clock" -> LinearLayout(this).apply {
                        orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
                        val tVal = fitFooterText(footerTextViewPx("--:--", fg, rowH * 0.42f * ts, true).apply { gravity = Gravity.CENTER; includeFontPadding = false }, rowH * 0.42f * ts)
                        val tLbl = fitFooterText(footerTextViewPx("", fg, rowH * 0.17f * ts, false).apply { gravity = Gravity.CENTER; alpha = 0.88f }, rowH * 0.17f * ts)
                        clockViews.add(tVal to tLbl)
                        addView(tVal); addView(tLbl)
                    }
                    "date" -> LinearLayout(this).apply {
                        orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
                        val dVal = fitFooterText(footerTextViewPx("--", fg, rowH * 0.42f * ts, true).apply { gravity = Gravity.CENTER; includeFontPadding = false }, rowH * 0.42f * ts)
                        val dLbl = fitFooterText(footerTextViewPx("", fg, rowH * 0.17f * ts, false).apply { gravity = Gravity.CENTER; alpha = 0.88f }, rowH * 0.17f * ts)
                        dateViews.add(dVal to dLbl)
                        addView(dVal); addView(dLbl)
                    }
                    "weather" -> footerWeatherGroup(footer, rowH, fg, footerLocale, tempWord, ts)
                    "quotes" -> LinearLayout(this).apply {
                        orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
                        val firstRate = footer.optJSONArray("rates")?.optJSONObject(0)
                        val amt = firstRate?.optDouble("rate", Double.NaN) ?: Double.NaN
                        val qStr = if (amt.isFinite()) "R$ ${String.format(Locale.US, "%.2f", amt).replace('.', ',')}" else "--"
                        addView(fitFooterText(footerTextViewPx(firstRate?.optString("base") ?: "USD", defaultAccent, rowH * 0.18f * ts, true).apply { gravity = Gravity.CENTER }, rowH * 0.18f * ts))
                        addView(fitFooterText(footerTextViewPx(qStr, fg, rowH * 0.34f * ts, true).apply { gravity = Gravity.CENTER }, rowH * 0.34f * ts))
                    }
                    "qrcode" -> buildQrWidgetView(b.optString("qr_data_url").ifBlank { footer.optString("qr_data_url") }, b.optString("text"), fg, rowH, ts)
                    "logo" -> ImageView(this).apply {
                        scaleType = ImageView.ScaleType.FIT_CENTER; adjustViewBounds = true
                        val logoUrl = footer.optString("logo_url")
                        if (logoUrl.isNotBlank()) loadFooterLogo(this, logoUrl, generation)
                    }
                    else -> View(this)
                }
                holder.addView(child, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))
                val lp = LinearLayout.LayoutParams(0, -1, weight)
                if (shape == "rounded" || shape == "pill") lp.setMargins(dp(4), dp(4), dp(4), dp(4))
                row.addView(holder, lp)
            }
            return row
        }
        if (topList.isNotEmpty()) root.addView(buildRow(topList), LinearLayout.LayoutParams(-1, 0, 1f))
        if (botList.isNotEmpty()) root.addView(buildRow(botList), LinearLayout.LayoutParams(-1, 0, 1f))
        applyFooterTypography(root, footer.optString("bannerFont"))
        container.removeAllViews()
        container.addView(root, FrameLayout.LayoutParams(-1, -1))
        if (clockViews.isNotEmpty() || dateViews.isNotEmpty()) {
            val tick = object : Runnable {
                override fun run() {
                    if (generation != footerGeneration) return
                    val now = Date()
                    val t = SimpleDateFormat("HH:mm", Locale.getDefault()).apply { timeZone = zone }.format(now)
                    val wd = SimpleDateFormat("EEEE", footerLocale).apply { timeZone = zone }.format(now).replace("-feira", "", ignoreCase = true).replaceFirstChar { it.titlecase(footerLocale) }
                    val day = SimpleDateFormat("dd", footerLocale).apply { timeZone = zone }.format(now)
                    val mon = SimpleDateFormat("MMMM", footerLocale).apply { timeZone = zone }.format(now).replaceFirstChar { it.titlecase(footerLocale) }
                    clockViews.forEach { (v, l) -> v.text = t; l.text = wd }
                    dateViews.forEach { (v, l) -> v.text = day; l.text = mon }
                    mainHandler.postDelayed(this, 1_000)
                }
            }
            frameZoneTimers["footer-clock"]?.let(mainHandler::removeCallbacks)
            frameZoneTimers["footer-clock"] = tick
            tick.run()
        }
    }

    private fun showCanvasFooter(container: FrameLayout, footer: JSONObject, layers: JSONArray, totalH: Float, ts: Float, generation: Int) {
        val totalW = container.width.takeIf { it > 0 }?.toFloat()
            ?: container.layoutParams?.width?.takeIf { it > 0 }?.toFloat()
            ?: resources.displayMetrics.widthPixels.toFloat()
        val defaultBg = safeColor(footer.optString("backgroundColor"), Color.rgb(9, 34, 59))
        val defaultFg = safeColor(footer.optString("textColor"), Color.WHITE)
        val defaultAccent = safeColor(footer.optString("accentColor"), Color.rgb(56, 189, 248))
        val footerLang = footer.optString("language", "pt").takeIf { it in setOf("pt", "en", "es") } ?: "pt"
        val footerLocale = when (footerLang) { "en" -> Locale.US; "es" -> Locale("es", "ES"); else -> Locale("pt", "BR") }
        val tempWord = if (footerLang == "en") "Temperature" else "Temperatura"
        val timezone = footer.optString("timezone", "America/Sao_Paulo")
        val zone = try { TimeZone.getTimeZone(timezone) } catch (_: Exception) { TimeZone.getDefault() }
        val sorted = (0 until layers.length()).mapNotNull { layers.optJSONObject(it) }
            .sortedBy { it.optInt("zIndex", 0) }
        val root = FrameLayout(this).apply { setBackgroundColor(defaultBg) }
        val clockViews = mutableListOf<Pair<TextView, TextView>>()
        val dateViews = mutableListOf<Pair<TextView, TextView>>()
        for (layer in sorted) {
            val type = layer.optString("type", "shape")
            val xPx = (totalW * layer.optDouble("x", 0.0).toFloat() / 100f).toInt()
            val yPx = (totalH * layer.optDouble("y", 0.0).toFloat() / 100f).toInt()
            val wPx = (totalW * layer.optDouble("width", 25.0).toFloat() / 100f).toInt().coerceAtLeast(dp(12))
            val hPx = (totalH * layer.optDouble("height", 40.0).toFloat() / 100f).toInt().coerceAtLeast(dp(12))
            val clipShape = layer.optString("clipShape", "rect")
            val bgStr = layer.optString("backgroundColor")
            val hasBg = bgStr.startsWith("#") && bgStr.length == 7
            val bg = if (hasBg) safeColor(bgStr, defaultBg) else Color.TRANSPARENT
            val fg = safeColor(layer.optString("textColor"), defaultFg)
            val radius = dp(layer.optInt("borderRadius", 0)).toFloat()
            val fs = layer.optDouble("fontSize", 1.0).toFloat().coerceIn(0.4f, 3.0f) * ts
            val bold = layer.optString("fontWeight", "bold") != "normal"
            val align = layer.optString("align", "center")
            val hGrav = when (align) { "left" -> Gravity.START; "right" -> Gravity.END; else -> Gravity.CENTER_HORIZONTAL }
            val box: FrameLayout = if (hasBg && (clipShape == "diagonal-left" || clipShape == "diagonal-both" || clipShape == "rising-wedge")) {
                object : FrameLayout(this) {
                    private val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply { color = bg }
                    private val path = android.graphics.Path()
                    override fun onDraw(canvas: android.graphics.Canvas) {
                        super.onDraw(canvas)
                        val w = width.toFloat(); val ch = height.toFloat(); val slant = ch * 0.28f
                        path.reset()
                        when (clipShape) {
                            "diagonal-both" -> {
                                path.moveTo(slant, 0f); path.lineTo(w, 0f); path.lineTo(w - slant, ch); path.lineTo(0f, ch)
                            }
                            "rising-wedge" -> {
                                val r = ch * 0.14f
                                path.moveTo(0f, ch); path.lineTo(slant - r * 0.35f, r * 0.95f)
                                path.quadTo(slant, 0f, slant + r, 0f); path.lineTo(w, 0f); path.lineTo(w, ch)
                            }
                            else -> {
                                path.moveTo(slant, 0f); path.lineTo(w, 0f); path.lineTo(w, ch); path.lineTo(0f, ch)
                            }
                        }
                        path.close(); canvas.drawPath(path, paint)
                    }
                }.apply { setWillNotDraw(false) }
            } else {
                FrameLayout(this).apply {
                    if (hasBg) {
                        background = android.graphics.drawable.GradientDrawable().apply {
                            setColor(bg)
                            cornerRadius = if (clipShape == "pill") 999f else radius
                        }
                    }
                }
            }
            box.alpha = layer.optDouble("opacity", 1.0).toFloat().coerceIn(0.05f, 1f)
            box.rotation = layer.optDouble("rotation", 0.0).toFloat()
            val padH = (hPx * 0.08f).toInt()
            if (type != "shape") box.setPadding(padH, (hPx * 0.05f).toInt(), padH, (hPx * 0.05f).toInt())
            val lh = hPx.toFloat()
            val child: View? = when (type) {
                "shape" -> null
                "text" -> TextView(this).apply {
                    text = layer.optString("text")
                    setTextColor(fg)
                    setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, (totalH * 0.10f * fs).coerceAtLeast(12f))
                    typeface = if (bold) android.graphics.Typeface.DEFAULT_BOLD else android.graphics.Typeface.DEFAULT
                    gravity = Gravity.CENTER_VERTICAL or hGrav
                    maxLines = 4
                    ellipsize = android.text.TextUtils.TruncateAt.END
                }
                "ticker" -> TextView(this).apply {
                    val txt = layer.optString("text")
                    text = "$txt   •   $txt   •   $txt"
                    setTextColor(fg)
                    setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, (totalH * 0.105f * fs).coerceAtLeast(12f))
                    typeface = if (bold) android.graphics.Typeface.DEFAULT_BOLD else android.graphics.Typeface.DEFAULT
                    isSingleLine = true
                    ellipsize = android.text.TextUtils.TruncateAt.MARQUEE
                    marqueeRepeatLimit = -1
                    isSelected = true
                    gravity = Gravity.CENTER_VERTICAL or Gravity.START
                }
                "clock" -> LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
                    val v = fitFooterText(footerTextViewPx("--:--", fg, lh * 0.48f * fs, true).apply { gravity = Gravity.CENTER; includeFontPadding = false }, lh * 0.48f * fs)
                    val l = fitFooterText(footerTextViewPx("", fg, lh * 0.20f * fs, false).apply { gravity = Gravity.CENTER; alpha = 0.88f }, lh * 0.20f * fs)
                    clockViews.add(v to l); addView(v); addView(l)
                }
                "date" -> LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
                    val v = fitFooterText(footerTextViewPx("--", fg, lh * 0.48f * fs, true).apply { gravity = Gravity.CENTER; includeFontPadding = false }, lh * 0.48f * fs)
                    val l = fitFooterText(footerTextViewPx("", fg, lh * 0.20f * fs, false).apply { gravity = Gravity.CENTER; alpha = 0.88f }, lh * 0.20f * fs)
                    dateViews.add(v to l); addView(v); addView(l)
                }
                "weather" -> footerWeatherGroup(footer, lh, fg, footerLocale, tempWord, fs)
                "quotes" -> LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
                    val firstRate = footer.optJSONArray("rates")?.optJSONObject(0)
                    val amt = firstRate?.optDouble("rate", Double.NaN) ?: Double.NaN
                    val qStr = if (amt.isFinite()) "R$ ${String.format(Locale.US, "%.2f", amt).replace('.', ',')}" else "--"
                    addView(fitFooterText(footerTextViewPx(firstRate?.optString("base") ?: "USD", defaultAccent, lh * 0.20f * fs, true).apply { gravity = Gravity.CENTER }, lh * 0.20f * fs))
                    addView(fitFooterText(footerTextViewPx(qStr, fg, lh * 0.40f * fs, true).apply { gravity = Gravity.CENTER }, lh * 0.40f * fs))
                }
                "qrcode" -> buildQrWidgetView(layer.optString("qr_data_url").ifBlank { footer.optString("qr_data_url") }, layer.optString("text"), fg, lh, ts)
                "logo" -> ImageView(this).apply {
                    scaleType = ImageView.ScaleType.FIT_CENTER; adjustViewBounds = true
                    val logoUrl = footer.optString("logo_url")
                    if (logoUrl.isNotBlank()) loadFooterLogo(this, logoUrl, generation)
                }
                else -> null
            }
            if (child != null) box.addView(child, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))
            root.addView(box, FrameLayout.LayoutParams(wPx, hPx).apply { leftMargin = xPx; topMargin = yPx })
        }
        applyFooterTypography(root, footer.optString("bannerFont"))
        container.removeAllViews()
        container.addView(root, FrameLayout.LayoutParams(-1, -1))
        if (clockViews.isNotEmpty() || dateViews.isNotEmpty()) {
            val tick = object : Runnable {
                override fun run() {
                    if (generation != footerGeneration) return
                    val now = Date()
                    val t = SimpleDateFormat("HH:mm", Locale.getDefault()).apply { timeZone = zone }.format(now)
                    val wd = SimpleDateFormat("EEEE", footerLocale).apply { timeZone = zone }.format(now).replace("-feira", "", ignoreCase = true).replaceFirstChar { it.titlecase(footerLocale) }
                    val day = SimpleDateFormat("dd", footerLocale).apply { timeZone = zone }.format(now)
                    val mon = SimpleDateFormat("MMMM", footerLocale).apply { timeZone = zone }.format(now).replaceFirstChar { it.titlecase(footerLocale) }
                    clockViews.forEach { (v, l) -> v.text = t; l.text = wd }
                    dateViews.forEach { (v, l) -> v.text = day; l.text = mon }
                    mainHandler.postDelayed(this, 1_000)
                }
            }
            frameZoneTimers["footer-clock"]?.let(mainHandler::removeCallbacks)
            frameZoneTimers["footer-clock"] = tick
            tick.run()
        }
    }

    private fun showInteractiveFooter(container: FrameLayout, footer: JSONObject, generation: Int) {
        // Zone sizes are assigned during the stage's layout pass. The first
        // render can see the provisional full-screen size, especially on
        // tablets. Rebuild once the actual footer bounds are available.
        if (container.tag != "footer-size-observed") {
            container.tag = "footer-size-observed"
            container.addOnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
                val width = right - left
                val height = bottom - top
                if (width > 0 && height > 0 &&
                    (width != oldRight - oldLeft || height != oldBottom - oldTop)) {
                    container.post {
                        if (!isDestroyed && generation == footerGeneration &&
                            currentZoneContainers["footer"] === container) {
                            showInteractiveFooter(container, footer, generation)
                        }
                    }
                }
            }
        }
        val widgets = footer.optJSONArray("widgets") ?: JSONArray()
        val rawBannerMessages = footer.optJSONArray("bannerMessages")
        val bannerMessages = buildList {
            if (rawBannerMessages != null) {
                for (i in 0 until rawBannerMessages.length()) {
                    val line = rawBannerMessages.optString(i).trim()
                    if (line.isNotEmpty()) add(line)
                }
            }
            if (isEmpty()) {
                val single = footer.optString("bannerText").trim()
                if (single.isNotEmpty()) add(single)
            }
        }
        val layoutStyle = footer.optString("layoutStyle", "classic")
        val modularBlocks = footer.optJSONArray("blocks")
        val splitBanner = layoutStyle == "split-banner" || layoutStyle == "ticker-bar" || (layoutStyle == "classic" && bannerMessages.isNotEmpty())
        val isTickerBanner = layoutStyle == "ticker-bar" || footer.optString("bannerMode") == "ticker"
        val bannerAlignStr = footer.optString("bannerAlign", "left")
        val bannerHGrav = when (bannerAlignStr) { "center" -> Gravity.CENTER_HORIZONTAL; "right" -> Gravity.END; else -> Gravity.START }
        val isCardsBar = layoutStyle == "cards-bar"
        val isQrPromoBar = layoutStyle == "qr-promo-bar"
        val orderedWidgets = (0 until widgets.length()).mapNotNull { widgets.optString(it).takeIf(String::isNotBlank) }
            .ifEmpty { if (bannerMessages.isNotEmpty() || isQrPromoBar) emptyList() else listOf("clock", "quotes", "weather", "logo") }
        val background = safeColor(footer.optString("backgroundColor"), Color.rgb(11, 75, 40))
        val foreground = safeColor(footer.optString("textColor"), Color.WHITE)
        val accent = safeColor(footer.optString("accentColor"), Color.rgb(116, 195, 68))
        val bannerBg = safeColor(footer.optString("bannerBackgroundColor"), Color.rgb(18, 57, 91))
        val bannerFg = safeColor(footer.optString("bannerTextColor"), Color.WHITE)
        val bannerRotationMs = (footer.optInt("bannerRotationSeconds", 12).coerceIn(4, 120) * 1000L)
        val measuredH = when {
            container.height > 0 -> container.height
            (container.layoutParams?.height ?: 0) > 0 -> container.layoutParams.height
            else -> 0
        }
        if (measuredH <= 0) {
            container.post {
                if (generation == footerGeneration && !isDestroyed) {
                    showInteractiveFooter(container, footer, generation)
                }
            }
            return
        }
        val barHeightPx = measuredH.coerceAtLeast(dp(56))
        val totalH = barHeightPx.toFloat()
        val ts = footer.optDouble("textScale", 1.0).toFloat().coerceIn(0.85f, 1.3f)
        val configuredLogoScale = footer.optDouble("logoScale", 1.0).toFloat()
        val ls = (configuredLogoScale * 1.1f).coerceIn(0.85f, 1.3f)
        val canvasLayers = footer.optJSONArray("canvasLayers")
        if (layoutStyle == "canvas" && canvasLayers != null && canvasLayers.length() > 0) {
            showCanvasFooter(container, footer, canvasLayers, totalH, ts, generation)
            return
        }
        if (layoutStyle == "modular" && modularBlocks != null && modularBlocks.length() > 0) {
            showModularFooter(container, footer, modularBlocks, totalH, ts, ls, generation)
            return
        }
        // The scrolling notice is a narrow strip above the information row.
        val bannerFraction = if (isTickerBanner) 0.36f else 0.52f
        val tickerValueScale = if (isTickerBanner) 0.30f else 0.375f
        val tickerLabelScale = if (isTickerBanner) 0.135f else 0.16f
        val tickerDividerFraction = 0f
        val h = if (splitBanner && orderedWidgets.isNotEmpty()) totalH * (1f - bannerFraction - tickerDividerFraction) else totalH
        // Separador: seta (padrão) ou barra diagonal na altura inteira da faixa; cor própria ou a de destaque.
        val slashSeparator = footer.optString("separatorStyle") == "slash"
        // Idioma dos textos do rodapé (escolhido no painel): pt, en ou es.
        val footerLang = footer.optString("language", "pt").takeIf { it in setOf("pt", "en", "es") } ?: "pt"
        val footerLocale = when (footerLang) { "en" -> Locale.US; "es" -> Locale("es", "ES"); else -> Locale("pt", "BR") }
        val footerWords = when (footerLang) {
            "en" -> mapOf("today" to "Today", "temp" to "Temperature", "USD" to "Dollar", "EUR" to "Euro", "GBP" to "Pound", "noRates" to "Rates unavailable")
            "es" -> mapOf("today" to "Hoy", "temp" to "Temperatura", "USD" to "Dólar", "EUR" to "Euro", "GBP" to "Libra", "noRates" to "Cotizaciones no disponibles")
            else -> mapOf("today" to "Hoje", "temp" to "Temperatura", "USD" to "Dólar", "EUR" to "Euro", "GBP" to "Libra", "noRates" to "Cotações indisponíveis")
        }
        val logoShape = footer.optString("logoAccentShape", if (splitBanner) "diagonal" else "none")
        val hasDiagonalLogo = splitBanner && logoShape == "diagonal" && orderedWidgets.contains("logo")
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            val leftPad = if (splitBanner) (totalH * 0.06f).toInt() else (h * 0.20f).toInt()
            val rightPad = if (splitBanner) 0 else (h * 0.16f).toInt()
            val vPad = if (slashSeparator || splitBanner) 0 else (h * 0.06f).toInt()
            setPadding(leftPad, vPad, rightPad, vPad)
            if (!splitBanner) setBackgroundColor(background)
        }
        container.removeAllViews()
        var diagonalLogoHolder: FrameLayout? = null
        if (splitBanner) {
            val rootBox = FrameLayout(this)
            val bgCanvas = object : View(this) {
                private val topPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply { color = bannerBg }
                private val botPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply { color = background }
                override fun onDraw(canvas: android.graphics.Canvas) {
                    val w = width.toFloat(); val ch = height.toFloat()
                    val splitY = if (orderedWidgets.isNotEmpty()) ch * bannerFraction else ch
                    canvas.drawRect(0f, 0f, w, splitY, topPaint)
                    if (orderedWidgets.isNotEmpty()) canvas.drawRect(0f, splitY, w, ch, botPaint)
                }
            }
            rootBox.addView(bgCanvas, FrameLayout.LayoutParams(-1, -1))

            val wrapper = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
            }
            val maxBannerPx = (totalH * (if (orderedWidgets.isNotEmpty()) {
                if (isTickerBanner) 0.135f else 0.096f
            } else 0.19f) * ts).coerceAtLeast(11f)
            val minBannerPx = (maxBannerPx * 0.68f).coerceAtLeast(11f)
            val bannerView = (if (isTickerBanner) ScrollingBannerView(this) else TextView(this)).apply {
                val combinedTicker = bannerMessages.joinToString("   •   ")
                text = if (isTickerBanner) "$combinedTicker   •   " else bannerMessages.firstOrNull().orEmpty()
                setTextColor(bannerFg)
                setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, maxBannerPx)
                typeface = when (footer.optString("bannerFont")) {
                    "serif" -> android.graphics.Typeface.SERIF
                    "mono" -> android.graphics.Typeface.MONOSPACE
                    "sans" -> android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.NORMAL)
                    "condensed" -> android.graphics.Typeface.create("sans-serif-condensed", android.graphics.Typeface.NORMAL)
                    else -> android.graphics.Typeface.DEFAULT
                }
                setLineSpacing(0f, 1.05f)
                includeFontPadding = false
                gravity = Gravity.CENTER_VERTICAL or (if (isTickerBanner) Gravity.START else bannerHGrav)
                if (isTickerBanner) {
                    isSingleLine = true
                } else {
                    maxLines = 3
                    ellipsize = android.text.TextUtils.TruncateAt.END
                }
                val verticalPadding = if (isTickerBanner) 0.02f else 0.04f
                setPadding((totalH * 0.10f).toInt(), (totalH * verticalPadding).toInt(), (totalH * 0.06f).toInt(), (totalH * verticalPadding).toInt())
            }
            val fitBannerText = {
                bannerView.post {
                    val availW = bannerView.width - bannerView.paddingLeft - bannerView.paddingRight
                    val availH = bannerView.height - bannerView.paddingTop - bannerView.paddingBottom
                    if (availW > 0 && availH > 0) {
                        var size = maxBannerPx
                        bannerView.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, size)
                        while (size > minBannerPx) {
                            val layout = bannerView.layout
                            val ellipsized = layout != null && layout.lineCount > 0 && layout.getEllipsisCount(layout.lineCount - 1) > 0
                            val tooTall = layout != null && layout.height > availH + 2
                            if (!ellipsized && !tooTall) break
                            size *= 0.92f
                            bannerView.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, size)
                            bannerView.measure(
                                View.MeasureSpec.makeMeasureSpec(bannerView.width, View.MeasureSpec.EXACTLY),
                                View.MeasureSpec.makeMeasureSpec(bannerView.height, View.MeasureSpec.EXACTLY)
                            )
                        }
                    }
                }
            }
            val topBand = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                addView(bannerView, LinearLayout.LayoutParams(0, -1, if (hasDiagonalLogo) 0.74f else 1f))
                if (hasDiagonalLogo) addView(View(this@MainActivity), LinearLayout.LayoutParams(0, -1, 0.26f))
            }
            wrapper.addView(topBand, LinearLayout.LayoutParams(-1, 0, if (orderedWidgets.isNotEmpty()) bannerFraction else 1f))
            fitBannerText()
            if (orderedWidgets.isNotEmpty()) {
                val bottomBand = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    addView(row, LinearLayout.LayoutParams(0, -1, if (hasDiagonalLogo) 0.74f else 1f))
                    if (hasDiagonalLogo) addView(View(this@MainActivity), LinearLayout.LayoutParams(0, -1, 0.26f))
                }
                if (tickerDividerFraction > 0f) {
                    val divider = View(this).apply {
                        setBackgroundColor(Color.rgb((Color.red(background) * 0.75f).toInt(), (Color.green(background) * 0.75f).toInt(), (Color.blue(background) * 0.75f).toInt()))
                    }
                    wrapper.addView(divider, LinearLayout.LayoutParams(-1, 0, tickerDividerFraction))
                }
                wrapper.addView(bottomBand, LinearLayout.LayoutParams(-1, 0, 1f - bannerFraction - tickerDividerFraction))
            }
            rootBox.addView(wrapper, FrameLayout.LayoutParams(-1, -1))

            if (hasDiagonalLogo) {
                val wedgeColor = Color.rgb(
                    (Color.red(background) * 0.58f).toInt(),
                    (Color.green(background) * 0.58f).toInt(),
                    (Color.blue(background) * 0.58f).toInt()
                )
                val wedgeContainer = object : FrameLayout(this) {
                    private val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
                        style = android.graphics.Paint.Style.FILL
                        color = wedgeColor
                    }
                    private val path = android.graphics.Path()
                    override fun onDraw(canvas: android.graphics.Canvas) {
                        super.onDraw(canvas)
                        val w = width.toFloat(); val ch = height.toFloat()
                        val leftInset = totalH * 0.08f
                        val slant = totalH * 0.21f
                        val radius = totalH * 0.22f
                        path.reset()
                        path.moveTo(leftInset, ch)
                        path.lineTo(leftInset + slant - radius * 0.35f, radius * 0.95f)
                        path.quadTo(leftInset + slant, 0f, leftInset + slant + radius, 0f)
                        path.lineTo(w, 0f)
                        path.lineTo(w, ch)
                        path.close()
                        canvas.drawPath(path, paint)
                    }
                }.apply {
                    setWillNotDraw(false)
                    setPadding((totalH * 0.20f).toInt(), (totalH * 0.06f).toInt(), (totalH * 0.08f).toInt(), (totalH * 0.06f).toInt())
                }
                val wedgeCol = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    val wedgeHeight = if (isTickerBanner) 1f - bannerFraction - tickerDividerFraction else 0.65f
                    addView(View(this@MainActivity), LinearLayout.LayoutParams(-1, 0, 1f - wedgeHeight))
                    addView(wedgeContainer, LinearLayout.LayoutParams(-1, 0, wedgeHeight))
                }
                val overlayRow = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    addView(View(this@MainActivity), LinearLayout.LayoutParams(0, -1, 0.74f))
                    addView(wedgeCol, LinearLayout.LayoutParams(0, -1, 0.26f))
                }
                rootBox.addView(overlayRow, FrameLayout.LayoutParams(-1, -1))
                diagonalLogoHolder = wedgeContainer
            }

            container.addView(rootBox, FrameLayout.LayoutParams(-1, -1))
            if (bannerMessages.size > 1 && !isTickerBanner) {
                var idx = 0
                val rotate = object : Runnable {
                    override fun run() {
                        if (generation != footerGeneration || isDestroyed || !bannerView.isAttachedToWindow) return
                        idx = (idx + 1) % bannerMessages.size
                        bannerView.text = bannerMessages[idx]
                        fitBannerText()
                        bannerView.postDelayed(this, bannerRotationMs)
                    }
                }
                bannerView.postDelayed(rotate, bannerRotationMs)
            }
        } else {
            container.addView(row, FrameLayout.LayoutParams(-1, -1))
        }
        val dividerW = (h * 0.12f).toInt().coerceAtLeast(dp(10))
        val dividerH = (h * 0.62f).toInt()
        val dividerMargin = (h * 0.08f).toInt()
        val addDivider = {
            if (!splitBanner) {
                val separatorColor = safeColor(footer.optString("separatorColor"), accent)
                val divider = FooterAccentDividerView(separatorColor, slashSeparator)
                val params = if (slashSeparator) LinearLayout.LayoutParams((h * 0.09f).toInt().coerceAtLeast(dp(6)), -1) else LinearLayout.LayoutParams(dividerW, dividerH)
                row.addView(divider, params.apply {
                    val margin = if (slashSeparator) (h * 0.07f).toInt() else dividerMargin
                    setMargins(margin, 0, margin, 0)
                })
            }
        }
        val stackedColumn = { topView: View, bottomLabel: TextView, slanted: Boolean ->
            val hPad = (h * 0.07f).toInt().coerceAtLeast(dp(4))
            val col = object : LinearLayout(this) {
                private val slantPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
                    color = Color.argb(20, 255, 255, 255)
                }
                private val slantPath = android.graphics.Path()
                override fun onDraw(canvas: android.graphics.Canvas) {
                    super.onDraw(canvas)
                    if (!slanted) return
                    slantPath.reset()
                    slantPath.moveTo(width * 0.10f, 0f)
                    slantPath.lineTo(width.toFloat(), 0f)
                    slantPath.lineTo(width * 0.90f, height.toFloat())
                    slantPath.lineTo(0f, height.toFloat())
                    slantPath.close()
                    canvas.drawPath(slantPath, slantPaint)
                }
            }.apply {
                setWillNotDraw(false)
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding(hPad, (h * 0.06f).toInt(), hPad, (h * 0.08f).toInt())
                addView(topView, LinearLayout.LayoutParams(-1, (h * 0.46f).toInt()).apply { gravity = Gravity.CENTER_HORIZONTAL })
                addView(bottomLabel.apply {
                    gravity = Gravity.CENTER
                    alpha = 0.88f
                    includeFontPadding = false
                    maxLines = 1
                    ellipsize = android.text.TextUtils.TruncateAt.END
                }, LinearLayout.LayoutParams(-1, (h * 0.30f).toInt()).apply { topMargin = (h * 0.02f).toInt() })
            }
            col
        }
        val makeStackedCol = { topView: View, bottomLabel: TextView, weight: Float ->
            row.addView(stackedColumn(topView, bottomLabel, false), LinearLayout.LayoutParams(0, -1, weight))
        }
        if (isQrPromoBar && bannerMessages.isNotEmpty()) {
            val promoView = TextView(this).apply {
                text = bannerMessages.first()
                setTextColor(foreground)
                setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, (h * 0.24f * ts).coerceAtLeast(14f))
                typeface = android.graphics.Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER_VERTICAL or bannerHGrav
                maxLines = 2
                ellipsize = android.text.TextUtils.TruncateAt.END
            }
            row.addView(promoView, LinearLayout.LayoutParams(0, -1, 1.8f).apply { marginEnd = dp(10) })
        }
        orderedWidgets.forEachIndexed { widgetIndex, key ->
            if (widgetIndex > 0 && key != "logo" && !isCardsBar && !isQrPromoBar) addDivider()
            when (key) {
                "qrcode" -> {
                    val qrDataUrl = footer.optString("qr_data_url")
                    val qrLabel = footer.optString("qrLabel")
                    val qrView = buildQrWidgetView(qrDataUrl, qrLabel, foreground, h, ts)
                    row.addView(qrView, LinearLayout.LayoutParams(-2, -1))
                }
                "clock" -> {
                    val ptBr = footerLocale
                    if (splitBanner) {
                        val dayNumView = fitFooterText(footerTextViewPx("--", foreground, h * tickerValueScale * ts, true).apply { gravity = Gravity.CENTER; includeFontPadding = false }, h * tickerValueScale * ts)
                        val monthView = fitFooterText(footerTextViewPx("", foreground, h * tickerLabelScale * ts, false).apply { gravity = Gravity.CENTER; includeFontPadding = false }, h * tickerLabelScale * ts)
                        val clockView = fitFooterText(footerTextViewPx("--:--", foreground, h * tickerValueScale * ts, true).apply { gravity = Gravity.CENTER; includeFontPadding = false }, h * tickerValueScale * ts)
                        val weekdayView = fitFooterText(footerTextViewPx("", foreground, h * tickerLabelScale * ts, false).apply { gravity = Gravity.CENTER; includeFontPadding = false }, h * tickerLabelScale * ts)
                        makeStackedCol(dayNumView, monthView, 1f)
                        // The diagonal highlight belongs to the time and weekday column.
                        row.addView(stackedColumn(clockView, weekdayView, true), LinearLayout.LayoutParams(0, -1, 1.3f))
                        val updateClock = object : Runnable {
                            override fun run() {
                                if (generation != footerGeneration) return
                                val timezone = footer.optString("timezone", "America/Sao_Paulo")
                                val zone = try { TimeZone.getTimeZone(timezone) } catch (_: Exception) { TimeZone.getDefault() }
                                val now = Date()
                                dayNumView.text = SimpleDateFormat("dd", ptBr).apply { timeZone = zone }.format(now)
                                monthView.text = SimpleDateFormat("MMMM", ptBr).apply { timeZone = zone }.format(now)
                                    .replaceFirstChar { ch -> if (ch.isLowerCase()) ch.titlecase(ptBr) else ch.toString() }
                                clockView.text = SimpleDateFormat("HH:mm", Locale.getDefault()).apply { timeZone = zone }.format(now)
                                weekdayView.text = SimpleDateFormat("EEEE", ptBr).apply { timeZone = zone }.format(now)
                                    .replace("-feira", "", ignoreCase = true)
                                    .replaceFirstChar { ch -> if (ch.isLowerCase()) ch.titlecase(ptBr) else ch.toString() }
                                mainHandler.postDelayed(this, 1_000)
                            }
                        }
                        frameZoneTimers["footer-clock"]?.let(mainHandler::removeCallbacks)
                        frameZoneTimers["footer-clock"] = updateClock
                        updateClock.run()
                    } else {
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
                    val weather = footer.optJSONObject("weather") ?: JSONObject()
                    val forecastObj = weather.optJSONObject("forecast")
                    val days = forecastObj?.optJSONArray("days")
                    val timezone = footer.optString("timezone", "America/Sao_Paulo")
                    val zone = try { TimeZone.getTimeZone(timezone) } catch (_: Exception) { TimeZone.getDefault() }
                    val isoFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = zone }
                    if (splitBanner) {
                        val fullDayFormat = SimpleDateFormat("EEEE", footerLocale).apply { timeZone = zone }
                        val currentTemp = forecastObj?.optDouble("currentTemp", Double.NaN) ?: Double.NaN
                        val tempText = when {
                            currentTemp.isFinite() -> "${currentTemp.roundToInt()}°"
                            else -> "--°"
                        }
                        val tempValView = fitFooterText(footerTextViewPx(tempText, foreground, h * tickerValueScale * ts, true).apply { gravity = Gravity.CENTER; includeFontPadding = false }, h * tickerValueScale * ts)
                        val tempLblView = fitFooterText(footerTextViewPx(footerWords.getValue("temp"), foreground, h * tickerLabelScale * ts, false).apply { gravity = Gravity.CENTER; includeFontPadding = false }, h * tickerLabelScale * ts)
                        val weatherColumns = LinearLayout(this).apply {
                            orientation = LinearLayout.HORIZONTAL
                            gravity = Gravity.CENTER_VERTICAL
                            addView(stackedColumn(tempValView, tempLblView, false), LinearLayout.LayoutParams(0, -1, 1f))
                        }
                        val iconSize = (h * tickerValueScale * ts.coerceAtMost(1.15f)).toInt()
                        for (offset in 0 until footer.optInt("forecastDays", 2).coerceIn(1, 7)) {
                            val dayObj = days?.optJSONObject(offset)
                            val code = dayObj?.optInt("code", -1) ?: -1
                            val dateObj = dayObj?.optString("date")?.takeIf(String::isNotBlank)?.let {
                                try { isoFormat.parse(it) } catch (_: Exception) { null }
                            } ?: Calendar.getInstance(zone).apply { add(Calendar.DAY_OF_YEAR, offset) }.time
                            val dayName = fullDayFormat.format(dateObj).replace("-feira", "", ignoreCase = true)
                                .replaceFirstChar { ch -> if (ch.isLowerCase()) ch.titlecase(footerLocale) else ch.toString() }
                            val iconBox = FrameLayout(this).apply {
                                addView(WeatherIconView(code), FrameLayout.LayoutParams(iconSize, iconSize, Gravity.CENTER))
                            }
                            val dayLbl = fitFooterText(footerTextViewPx(forecastCaption(dayName, dayObj), foreground, h * tickerLabelScale * ts, false).apply { gravity = Gravity.CENTER; includeFontPadding = false }, h * tickerLabelScale * ts)
                            weatherColumns.addView(stackedColumn(iconBox, dayLbl, false), LinearLayout.LayoutParams(0, -1, 1f).apply {
                                if (offset > 0) marginStart = (totalH * 0.10f).toInt()
                            })
                        }
                        row.addView(weatherColumns, LinearLayout.LayoutParams(0, -1, 1.4f))
                    } else {
                        // Cada dia: ícone à esquerda; nome do dia em cima e temperaturas embaixo, sem encostar na borda.
                        val weatherRow = LinearLayout(this).apply {
                            orientation = LinearLayout.HORIZONTAL
                            gravity = Gravity.CENTER
                        }
                        val current = forecastObj?.optDouble("currentTemp", Double.NaN) ?: Double.NaN
                        val temperature = LinearLayout(this).apply {
                            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
                            addView(fitFooterText(footerTextViewPx(if (current.isFinite()) "${current.roundToInt()}°" else "--°", foreground, h * .30f * ts, true).apply { gravity = Gravity.CENTER }, h * .30f * ts))
                            addView(fitFooterText(footerTextViewPx(footerWords.getValue("temp"), foreground, h * .16f * ts, false).apply { gravity = Gravity.CENTER }, h * .16f * ts))
                        }
                        weatherRow.addView(temperature, LinearLayout.LayoutParams(0, -2, 1f))
                        val dayFormat = SimpleDateFormat("EEEE", footerLocale).apply { timeZone = zone }
                        val iconSize = (h * 0.46f * ts.coerceAtMost(1.15f)).toInt()
                        for (offset in 0 until footer.optInt("forecastDays", 2).coerceIn(1, 7)) {
                            val dayObj = days?.optJSONObject(offset)
                            val code = dayObj?.optInt("code", -1) ?: -1
                            val dateObj = dayObj?.optString("date")?.takeIf(String::isNotBlank)?.let {
                                try { isoFormat.parse(it) } catch (_: Exception) { null }
                            } ?: Calendar.getInstance(zone).apply { add(Calendar.DAY_OF_YEAR, offset) }.time
                            val rawShort = dayFormat.format(dateObj).replace("-feira", "", ignoreCase = true)
                            val label = rawShort.replaceFirstChar { ch -> if (ch.isLowerCase()) ch.titlecase(footerLocale) else ch.toString() }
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
                }
                "logo" -> {
                    val logoUrl = footer.optString("logo_url")
                    val logo = ImageView(this).apply { scaleType = ImageView.ScaleType.FIT_CENTER }
                    if (diagonalLogoHolder != null) {
                        diagonalLogoHolder!!.addView(logo, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))
                    } else if (logoShape == "diagonal") {
                        val wedge = object : FrameLayout(this) {
                            private val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
                                style = android.graphics.Paint.Style.FILL
                                color = Color.argb(125, 0, 0, 0)
                            }
                            private val path = android.graphics.Path()
                            override fun onDraw(canvas: android.graphics.Canvas) {
                                super.onDraw(canvas)
                                val w = width.toFloat(); val ch = height.toFloat()
                                path.reset()
                                path.moveTo(w * 0.20f, 0f)
                                path.lineTo(w, 0f)
                                path.lineTo(w, ch)
                                path.lineTo(0f, ch)
                                path.close()
                                canvas.drawPath(path, paint)
                            }
                        }.apply {
                            setWillNotDraw(false)
                            setPadding((h * 0.34f).toInt(), (h * 0.12f).toInt(), (h * 0.14f).toInt(), (h * 0.12f).toInt())
                            addView(logo, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))
                        }
                        row.addView(wedge, LinearLayout.LayoutParams(0, -1, 1.55f * ls))
                    } else {
                        val logoHeight = (totalH * (if (splitBanner) 0.44f else 0.70f) * ls)
                            .coerceAtMost(totalH * 0.92f).toInt()
                        val logoSlot = FrameLayout(this).apply {
                            addView(logo, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))
                        }
                        row.addView(logoSlot, LinearLayout.LayoutParams(0, logoHeight, 1.2f * ls).apply {
                            gravity = Gravity.CENTER_VERTICAL
                            marginStart = (totalH * 0.10f).toInt()
                        })
                    }
                    if (logoUrl.isNotBlank()) {
                        loadFooterLogo(logo, logoUrl, generation)
                    }
                }
            }
        }
        applyFooterTypography(container, footer.optString("bannerFont"))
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

    private fun forecastCaption(day: String, @Suppress("UNUSED_PARAMETER") forecast: JSONObject?): String = day

    private fun footerWeatherGroup(footer: JSONObject, height: Float, color: Int, locale: Locale, tempWord: String, scale: Float): View {
        val forecast = footer.optJSONObject("weather")?.optJSONObject("forecast")
        val days = forecast?.optJSONArray("days")
        val current = forecast?.optDouble("currentTemp", Double.NaN) ?: Double.NaN
        val utc = TimeZone.getTimeZone("UTC")
        val iso = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = utc }
        val dayFormat = SimpleDateFormat("EEEE", locale).apply { timeZone = utc }
        fun label(text: String) = fitFooterText(
            footerTextViewPx(text, color, height * 0.16f * scale, false).apply { gravity = Gravity.CENTER },
            height * 0.16f * scale
        )
        return LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            val temperature = LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
                val value = if (current.isFinite()) "${current.roundToInt()}°" else "--°"
                addView(fitFooterText(footerTextViewPx(value, color, height * 0.38f * scale, true).apply { gravity = Gravity.CENTER }, height * 0.38f * scale))
                addView(label(tempWord))
            }
            addView(temperature, LinearLayout.LayoutParams(0, -1, 1f))
            for (index in 0 until footer.optInt("forecastDays", 2).coerceIn(1, 7)) {
                val day = days?.optJSONObject(index)
                val date = runCatching { iso.parse(day?.optString("date").orEmpty()) }.getOrNull()
                val name = date?.let { dayFormat.format(it).replace("-feira", "", ignoreCase = true).replaceFirstChar { ch -> ch.titlecase(locale) } } ?: "—"
                val column = LinearLayout(this@MainActivity).apply {
                    orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
                    val size = (height * 0.36f * scale).toInt().coerceAtLeast(1)
                    addView(WeatherIconView(day?.optInt("code", -1) ?: -1), LinearLayout.LayoutParams(size, size))
                    addView(label(forecastCaption(name, day)))
                }
                addView(column, LinearLayout.LayoutParams(0, -1, 1f))
            }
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
            if (weatherCode !in setOf(0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99)) return
            if (weatherCode == 0) {
                val r = minOf(w, h) * 0.36f
                fillPaint.shader = RadialGradient(cx, cy, r * 1.25f, Color.rgb(255, 232, 95), Color.argb(40, 245, 166, 35), Shader.TileMode.CLAMP)
                canvas.drawCircle(cx, cy, r * 1.25f, fillPaint)
                fillPaint.shader = null
                fillPaint.color = Color.rgb(255, 206, 38)
                canvas.drawCircle(cx, cy, r * 0.82f, fillPaint)
                return
            }
            fillPaint.shader = null
            if (weatherCode == 1 || weatherCode == 2) {
                fillPaint.color = Color.rgb(255, 206, 38)
                canvas.drawCircle(w * 0.34f, h * 0.34f, minOf(w, h) * 0.18f, fillPaint)
            }
            fillPaint.color = Color.rgb(236, 243, 248)
            canvas.drawCircle(w * 0.44f, h * 0.44f, minOf(w, h) * 0.22f, fillPaint)
            canvas.drawCircle(w * 0.62f, h * 0.48f, minOf(w, h) * 0.19f, fillPaint)
            canvas.drawCircle(w * 0.32f, h * 0.54f, minOf(w, h) * 0.16f, fillPaint)
            canvas.drawRoundRect(w * 0.24f, h * 0.48f, w * 0.78f, h * 0.69f, minOf(w, h) * 0.14f, minOf(w, h) * 0.14f, fillPaint)
            if (weatherCode == 45 || weatherCode == 48) {
                fillPaint.color = Color.rgb(190, 205, 218)
                canvas.drawRoundRect(w * .24f, h * .76f, w * .78f, h * .80f, 2f, 2f, fillPaint)
                canvas.drawRoundRect(w * .32f, h * .87f, w * .70f, h * .91f, 2f, 2f, fillPaint)
            } else if (weatherCode >= 95) {
                fillPaint.color = Color.rgb(255, 206, 38)
                val bolt = android.graphics.Path().apply {
                    moveTo(w * .53f, h * .60f); lineTo(w * .39f, h * .82f)
                    lineTo(w * .51f, h * .82f); lineTo(w * .45f, h * .99f)
                    lineTo(w * .66f, h * .73f); lineTo(w * .54f, h * .73f); close()
                }
                canvas.drawPath(bolt, fillPaint)
            } else if (weatherCode in 71..77 || weatherCode == 85 || weatherCode == 86) {
                fillPaint.color = Color.rgb(190, 225, 255)
                for (dx in listOf(.35f, .50f, .65f)) canvas.drawCircle(w * dx, h * .82f, minOf(w, h) * .045f, fillPaint)
            } else if (weatherCode >= 51) {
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

    @Suppress("SetJavaScriptEnabled")
    private fun showYouTubeShowcaseInZone(
        zoneId: String,
        container: FrameLayout,
        yt: JSONObject,
        item: JSONObject,
        items: List<JSONObject>,
        index: Int,
        generation: Int
    ) {
        val videoId = yt.optString("video_id").trim()
        if (!YOUTUBE_ID_REGEX.matches(videoId)) {
            Log.w("TecPlayer", "Invalid YouTube video_id in $zoneId: $videoId")
            mainHandler.postDelayed({
                if (generation == playbackGeneration) playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
            }, 1_000)
            return
        }
        val bgColor = safeColor(yt.optString("bg_color"), Color.rgb(11, 59, 36))
        val accentColor = safeColor(yt.optString("accent_color"), Color.rgb(250, 204, 21))
        val headerTitle = yt.optString("header_title", "GOLS DA RODADA").ifBlank { "GOLS DA RODADA" }.uppercase(Locale("pt", "BR"))
        val badgeText = yt.optString("badge_text", "").trim()
        val videoTitle = yt.optString("video_title", item.optString("name", "")).trim()
        val categoryLabel = yt.optString("category_label", "").trim()

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = android.graphics.drawable.GradientDrawable().apply {
                setColor(bgColor)
                cornerRadius = dp(14).toFloat()
            }
            setPadding(dp(18), dp(14), dp(18), dp(12))
        }

        val now = Date()
        val brZone = TimeZone.getTimeZone("America/Sao_Paulo")
        val dayFmt = SimpleDateFormat("EEEE, dd/MM", Locale("pt", "BR")).apply { timeZone = brZone }
        val timeFmt = SimpleDateFormat("HH:mm", Locale("pt", "BR")).apply { timeZone = brZone }
        val dateStr = dayFmt.format(now).replaceFirstChar { it.uppercase() }
        val timeStr = timeFmt.format(now)

        val headRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val dot = View(this).apply {
            background = android.graphics.drawable.GradientDrawable().apply {
                shape = android.graphics.drawable.GradientDrawable.OVAL
                setColor(Color.TRANSPARENT)
                setStroke(dp(3), accentColor)
            }
        }
        headRow.addView(dot, LinearLayout.LayoutParams(dp(18), dp(18)).apply { rightMargin = dp(8) })
        headRow.addView(TextView(this).apply {
            text = headerTitle
            setTextColor(Color.rgb(254, 240, 138))
            setTypeface(android.graphics.Typeface.DEFAULT_BOLD)
            setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 16f)
            isSingleLine = true
            ellipsize = android.text.TextUtils.TruncateAt.END
        }, LinearLayout.LayoutParams(0, -2, 1.2f))
        headRow.addView(TextView(this).apply {
            text = dateStr
            setTextColor(Color.rgb(209, 250, 229))
            setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 13f)
            gravity = Gravity.CENTER
            isSingleLine = true
        }, LinearLayout.LayoutParams(0, -2, 1f))
        headRow.addView(TextView(this).apply {
            text = timeStr
            setTextColor(Color.WHITE)
            setTypeface(android.graphics.Typeface.DEFAULT_BOLD)
            setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 17f)
            gravity = Gravity.END
            isSingleLine = true
        }, LinearLayout.LayoutParams(-2, -2))
        card.addView(headRow, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(10) })

        val bodyRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val playerFrame = FrameLayout(this).apply {
            background = android.graphics.drawable.GradientDrawable().apply {
                setColor(Color.BLACK)
                cornerRadius = dp(10).toFloat()
                setStroke(dp(2), accentColor)
            }
            setPadding(dp(2), dp(2), dp(2), dp(2))
            clipToOutline = true
        }
        val webView = android.webkit.WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            webChromeClient = android.webkit.WebChromeClient()
            webViewClient = object : android.webkit.WebViewClient() {
                override fun onRenderProcessGone(view: android.webkit.WebView?, detail: android.webkit.RenderProcessGoneDetail?): Boolean {
                    Log.w("TecPlayer", "YouTube WebView render process gone in $zoneId; recovering")
                    mainHandler.post {
                        if (generation == playbackGeneration) {
                            stopFrameZone(zoneId)
                            playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
                        }
                    }
                    return true
                }
            }
            val embedUrl = "https://www.youtube-nocookie.com/embed/$videoId?autoplay=1&mute=1&controls=0&rel=0&playsinline=1&loop=1&playlist=$videoId"
            val html = """<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head><body><iframe src="$embedUrl" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></body></html>"""
            loadDataWithBaseURL("https://www.youtube-nocookie.com", html, "text/html", "UTF-8", null)
        }
        frameZoneWebViews[zoneId] = webView
        playerFrame.addView(webView, FrameLayout.LayoutParams(-1, -1))
        bodyRow.addView(playerFrame, LinearLayout.LayoutParams(0, -1, 1.65f).apply { rightMargin = dp(16) })

        val sideCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.TOP or Gravity.START
        }
        if (badgeText.isNotBlank()) {
            sideCol.addView(TextView(this).apply {
                text = badgeText
                setTextColor(bgColor)
                setTypeface(android.graphics.Typeface.DEFAULT_BOLD)
                setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 15f)
                background = android.graphics.drawable.GradientDrawable().apply {
                    setColor(accentColor)
                    cornerRadius = dp(7).toFloat()
                }
                setPadding(dp(14), dp(5), dp(14), dp(5))
                isSingleLine = true
            }, LinearLayout.LayoutParams(-2, -2).apply { bottomMargin = dp(12) })
        }
        sideCol.addView(TextView(this).apply {
            text = videoTitle
            setTextColor(Color.WHITE)
            setTypeface(android.graphics.Typeface.DEFAULT_BOLD)
            setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 22f)
            maxLines = 4
            ellipsize = android.text.TextUtils.TruncateAt.END
        }, LinearLayout.LayoutParams(-1, -2))
        bodyRow.addView(sideCol, LinearLayout.LayoutParams(0, -1, 1f))
        card.addView(bodyRow, LinearLayout.LayoutParams(-1, 0, 1f))

        if (categoryLabel.isNotBlank()) {
            card.addView(TextView(this).apply {
                text = categoryLabel
                setTextColor(Color.rgb(167, 243, 208))
                setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 12f)
                isSingleLine = true
                ellipsize = android.text.TextUtils.TruncateAt.END
            }, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(8) })
        }

        container.addView(card, FrameLayout.LayoutParams(-1, -1))
        frameZoneFailureCount.remove(zoneId)
        isPlayingMedia = true
        frameZoneReady(zoneId, generation)
        val durationSec = item.optInt("duration", 30).coerceIn(8, 300)
        val next = Runnable {
            if (generation == playbackGeneration) {
                recordPlayback(item, durationSec)
                playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
            }
        }
        frameZoneTimers[zoneId] = next
        mainHandler.postDelayed(next, durationSec * 1000L)
    }

    private fun frameZoneVideoSnapshot(container: FrameLayout): Bitmap? {
        for (index in container.childCount - 1 downTo 0) {
            val texture = container.getChildAt(index) as? TextureView ?: continue
            if (!texture.isAvailable || texture.alpha <= 0.01f || texture.width <= 0 || texture.height <= 0) continue
            return try {
                val video = texture.getBitmap() ?: return null
                val snapshot = Bitmap.createBitmap(container.width.coerceAtLeast(1), container.height.coerceAtLeast(1), Bitmap.Config.ARGB_8888)
                val canvas = Canvas(snapshot)
                if (index > 0) {
                    val previous = container.getChildAt(index - 1)
                    if (previous is ImageView) previous.draw(canvas)
                }
                canvas.drawBitmap(video, texture.getTransform(Matrix()), Paint(Paint.FILTER_BITMAP_FLAG))
                video.recycle()
                snapshot
            } catch (_: Exception) { null }
        }
        return null
    }

    private fun retainFrameZoneSnapshot(container: FrameLayout, bitmap: Bitmap) {
        container.removeAllViews()
        container.addView(ImageView(this).apply {
            scaleType = ImageView.ScaleType.FIT_XY
            setImageBitmap(bitmap)
        }, FrameLayout.LayoutParams(-1, -1))
        container.tag = "frame-image"
    }

    private fun revealFrameZoneVideo(
        zoneId: String,
        container: FrameLayout,
        texture: TextureView,
        backdrop: ImageView?,
        generation: Int,
        player: ExoPlayer,
        item: JSONObject? = null
    ) {
        if (generation != playbackGeneration || frameZonePlayers[zoneId] !== player || texture.tag == "frame-zone-revealing" || texture.alpha >= 1f) return
        texture.tag = "frame-zone-revealing"
        frameZoneFailureCount.remove(zoneId)
        frameZoneReady(zoneId, generation)
        backdrop?.animate()?.alpha(1f)?.setDuration(420)?.start()
        texture.animate()
            .alpha(1f)
            .setDuration(420)
            .withLayer()
            .withEndAction {
                if (generation != playbackGeneration || frameZonePlayers[zoneId] !== player) return@withEndAction
                for (index in container.childCount - 1 downTo 0) {
                    val child = container.getChildAt(index)
                    if (child !== texture && child !== backdrop && child.tag != "zone-progress-bar") container.removeViewAt(index)
                }
                zoneProgressViews[zoneId]?.bringToFront()
                container.tag = null
            }
            .start()
        val videoDurationMs = player.duration.takeIf { it > 0L } ?: 10_000L
        if (shouldShowProgressBar(item)) startZoneProgressBar(zoneId, container, videoDurationMs)
        else clearZoneProgressBar(zoneId)
    }

    // Alguns aparelhos esgotam os decodificadores de vídeo ao abrir várias
    // regiões simultâneas. Tenta exibir quadros do arquivo local nessa região.
    private fun playFallbackFrameVideo(zoneId: String, container: FrameLayout, item: JSONObject, items: List<JSONObject>, index: Int, generation: Int) {
        val cancelled = AtomicBoolean(false)
        fallbackVideos[zoneId] = cancelled
        submit(fallbackVideoExecutor) {
            val retriever = MediaMetadataRetriever()
            try {
                val local = offlineStore.file(cacheKey(item)) ?: run {
                    download(cacheKey(item), item.optString("url"))
                    offlineStore.file(cacheKey(item)) ?: throw IOException("Vídeo local indisponível")
                }
                retriever.setDataSource(local.absolutePath)
                val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?.coerceAtLeast(1L) ?: 10_000L
                val image = ImageView(this).apply { scaleType = imageScaleFor(zoneId) }
                val backdrop = if (frameZoneFit[zoneId] == "contain") framingBackdrop() else null
                backdrop?.let { prepareVideoBackdrop(it, item, generation) }
                val started = SystemClock.uptimeMillis()
                var first = true
                var previousBitmap: Bitmap? = null
                var positionedSize: Pair<Int, Int>? = null
                while (!cancelled.get() && !Thread.currentThread().isInterrupted) {
                    val elapsed = SystemClock.uptimeMillis() - started
                    if (elapsed >= durationMs) break
                    val timeUs = (elapsed / 100) * 100_000L
                    val bitmap = if (Build.VERSION.SDK_INT >= 27) {
                        retriever.getScaledFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST, 720, 720)
                    } else retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST)
                    if (bitmap == null) throw IOException("Quadro de vídeo indisponível")
                    val initial = first
                    first = false
                    mainHandler.post {
                        if (cancelled.get() || generation != playbackGeneration) {
                            if (!bitmap.isRecycled) bitmap.recycle()
                            return@post
                        }
                        val old = previousBitmap
                        previousBitmap = bitmap
                        image.setImageBitmap(bitmap)
                        val dims = bitmap.width to bitmap.height
                        if (positionedSize != dims) {
                            positionedSize = dims
                            positionFrameImage(image, bitmap, zoneId)
                        }
                        if (old != null && old !== bitmap && !old.isRecycled) old.recycle()
                        if (initial) {
                            backdrop?.let {
                                updateFramingBackdrop(it, bitmap)
                                container.addView(it, FrameLayout.LayoutParams(-1, -1))
                            }
                            container.addView(image, FrameLayout.LayoutParams(-1, -1))
                            for (childIndex in container.childCount - 1 downTo 0) {
                                val child = container.getChildAt(childIndex)
                                if (child !== image && child !== backdrop) container.removeViewAt(childIndex)
                            }
                            container.tag = "frame-image"
                            frameZoneReady(zoneId, generation)
                        } else if (elapsed % 1500 < 100) {
                            backdrop?.let { updateFramingBackdrop(it, bitmap) }
                        }
                    }
                    Thread.sleep(100)
                }
                mainHandler.post {
                    if (!cancelled.get() && generation == playbackGeneration) {
                        recordPlayback(item, (durationMs / 1000).toInt().coerceAtLeast(1))
                        playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
                    }
                }
            } catch (error: Exception) {
                if (!cancelled.get()) {
                    Log.e("TecPlayer", "Fallback video failed in $zoneId", error)
                    mainHandler.post {
                        if (cancelled.get() || generation != playbackGeneration) return@post
                        frameZoneReady(zoneId, generation)
                        val delayMs = nextZoneRetryDelayMs(zoneId, items.size)
                        val retry = Runnable {
                            if (!cancelled.get() && generation == playbackGeneration)
                                playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
                        }
                        frameZoneTimers[zoneId] = retry
                        mainHandler.postDelayed(retry, delayMs)
                    }
                }
            } finally {
                try { retriever.release() } catch (_: Exception) { }
            }
        }
    }

    // Alguns tablets não mantêm dois decodificadores de hardware para o mesmo
    // vídeo. A segunda região usa quadros locais para evitar uma área preta.
    private fun isRepeatedFrameVideo(zoneId: String, item: JSONObject): Boolean {
        val asset = item.optString("media_id")
        if (asset.isBlank()) return false
        val zones = currentFrame?.optJSONArray("zones") ?: return false
        for (i in 0 until zones.length()) {
            val zone = zones.optJSONObject(i) ?: continue
            if (zone.optString("id") == zoneId) return false
            val entries = zone.optJSONArray("items") ?: continue
            for (j in 0 until entries.length()) {
                if (entries.optJSONObject(j)?.optString("media_id") == asset) return true
            }
        }
        return false
    }

    private fun playFrameZone(zoneId: String, container: FrameLayout, items: List<JSONObject>, index: Int, generation: Int) {
        if (generation != playbackGeneration || items.isEmpty()) return
        val item = items[index.mod(items.size)]
        val url = item.optString("url")
        if (url.isBlank()) {
            if (items.none { it.optString("url").isNotBlank() }) {
                frameZoneReady(zoneId, generation)
                return
            }
            playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
            return
        }
        // Keep the last rendered frame under the next surface while it buffers.
        val videoSnapshot = if (container.tag == "frame-image") null else frameZoneVideoSnapshot(container)
        stopFrameZone(zoneId)
        val ytShowcase = item.optJSONObject("youtube_showcase")
        val keepPreviousImage = (ytShowcase == null || ytShowcase.optString("video_id").isBlank()) && container.tag == "frame-image"
        if (!keepPreviousImage) {
            if (videoSnapshot != null) {
                retainFrameZoneSnapshot(container, videoSnapshot)
            } else if (container.tag != "frame-image" && container.tag != "frame-video") {
                container.removeAllViews()
                container.tag = null
            }
        }
        if (items.none(::isItemActive)) {
            // Área sem nada no horário: fica preta e confere de novo.
            container.removeAllViews()
            container.tag = null
            frameZoneReady(zoneId, generation)
            val recheck = Runnable { if (generation == playbackGeneration) playFrameZone(zoneId, container, items, index, generation) }
            frameZoneTimers[zoneId] = recheck
            mainHandler.postDelayed(recheck, SCHEDULE_CHECK_MS)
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
        if (ytShowcase != null && ytShowcase.optString("video_id").isNotBlank()) {
            showYouTubeShowcaseInZone(zoneId, container, ytShowcase, item, items, index, generation)
            return
        }
        if (item.optString("type").equals("VIDEO", ignoreCase = true)) {
            val localVideo = offlineStore.file(cacheKey(item))
            if (localVideo == null) {
                // Remote Drive streams may stall before the first frame on
                // Android tablets. Keep the previous frame while caching.
                submit(videoPreparationExecutor) {
                    val ready = runCatching { download(cacheKey(item), url) }.isSuccess
                    mainHandler.post {
                        if (generation != playbackGeneration) return@post
                        if (ready) {
                            playFrameZone(zoneId, container, items, index, generation)
                        } else {
                            Log.w("TecPlayer", "Frame video download unavailable in $zoneId")
                            frameZoneReady(zoneId, generation)
                            val delayMs = nextZoneRetryDelayMs(zoneId, items.size)
                            val retry = Runnable {
                                if (generation == playbackGeneration)
                                    playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
                            }
                            frameZoneTimers[zoneId] = retry
                            mainHandler.postDelayed(retry, delayMs)
                        }
                    }
                }
                return
            }
            var framePlayer: ExoPlayer? = null
            var frameSurface: Surface? = null
            val hasPreviousFrame = container.childCount > 0
            val backdrop = if (frameZoneFit[zoneId] == "contain") framingBackdrop() else null
            backdrop?.let { prepareVideoBackdrop(it, item, generation) }
            backdrop?.alpha = if (hasPreviousFrame) 0f else 1f
            backdrop?.let { container.addView(it, FrameLayout.LayoutParams(-1, -1)) }
            val texture = TextureView(this).apply { isOpaque = backdrop == null; alpha = 0f }
            texture.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                override fun onSurfaceTextureAvailable(surfaceTexture: SurfaceTexture, width: Int, height: Int) {
                    if (generation != playbackGeneration) return
                    try {
                        val renderers = DefaultRenderersFactory(this@MainActivity).setEnableDecoderFallback(true)
                        val loadControl = DefaultLoadControl.Builder()
                            .setBufferDurationsMs(5_000, 15_000, 1_500, 3_000)
                            .build()
                        val player = ExoPlayer.Builder(this@MainActivity, renderers)
                            .setLoadControl(loadControl)
                            .build()
                        framePlayer = player
                        frameZonePlayers[zoneId] = player
                        frameSurface = Surface(surfaceTexture)
                        player.setVideoSurface(frameSurface)
                        val volume = if (item.optInt("muted", item.optInt("item_muted", 0)) == 1) 0f else item.optInt("volume_percent", 100).coerceIn(0, 100) / 100f
                        player.volume = volume
                        player.addListener(object : Player.Listener {
                            override fun onVideoSizeChanged(size: androidx.media3.common.VideoSize) {
                                if (generation == playbackGeneration && frameZonePlayers[zoneId] === player)
                                    fitVideoSize(texture, size.width, size.height, zoneId)
                            }
                            override fun onRenderedFirstFrame() {
                                texture.post {
                                    if (generation != playbackGeneration || frameZonePlayers[zoneId] !== player) return@post
                                    updateVideoBackdropSize(texture, backdrop, player.videoSize.width, player.videoSize.height)
                                    revealFrameZoneVideo(zoneId, container, texture, backdrop, generation, player, item)
                                }
                            }
                            override fun onPlaybackStateChanged(state: Int) {
                                if (state == Player.STATE_ENDED && generation == playbackGeneration && frameZonePlayers[zoneId] === player) {
                                    recordPlayback(item, (player.duration / 1000).toInt().takeIf { it > 0 })
                                    mainHandler.post { if (generation == playbackGeneration && frameZonePlayers[zoneId] === player)
                                        playFrameZone(zoneId, container, items, (index + 1) % items.size, generation) }
                                }
                            }
                            override fun onPlayerError(error: PlaybackException) {
                                Log.w("TecPlayer", "Frame video decoder failed in $zoneId", error)
                                mainHandler.post {
                                    if (generation == playbackGeneration && frameZonePlayers[zoneId] === player) {
                                        stopFrameZone(zoneId)
                                        playFallbackFrameVideo(zoneId, container, item, items, index, generation)
                                    }
                                }
                            }
                        })
                        player.setMediaItem(MediaItem.fromUri(Uri.fromFile(localVideo)))
                        player.prepare()
                        player.playWhenReady = true
                    } catch (error: Exception) {
                        Log.w("TecPlayer", "Frame video setup failed in $zoneId", error)
                        mainHandler.post {
                            if (generation == playbackGeneration) {
                                stopFrameZone(zoneId)
                                playFallbackFrameVideo(zoneId, container, item, items, index, generation)
                            }
                        }
                    }
                }
                override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
                    framePlayer?.videoSize?.let { fitVideoSize(texture, it.width, it.height, zoneId) }
                }
                override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {}
                override fun onSurfaceTextureDestroyed(surfaceTexture: SurfaceTexture): Boolean {
                    val player = framePlayer
                    if (player != null && frameZonePlayers[zoneId] === player) {
                        frameZonePlayers.remove(zoneId)
                        try { player.clearVideoSurface() } catch (_: Exception) {}
                        try { player.release() } catch (_: Exception) {}
                    }
                    framePlayer = null
                    frameSurface?.release()
                    frameSurface = null
                    return true
                }
            }
            container.tag = "frame-video"
            container.addView(texture, FrameLayout.LayoutParams(-1, -1))
        } else {
            val backdrop = if (frameZoneFit[zoneId] == "contain") framingBackdrop() else null
            val image = ImageView(this).apply {
                scaleType = imageScaleFor(zoneId)
                if (backdrop == null) setBackgroundColor(Color.BLACK)
            }
            submit(mediaExecutor) {
                try {
                    val bitmap = downloadBitmap("$baseUrl$url", offlineStore.file(cacheKey(item)))
                    mainHandler.post {
                        if (generation != playbackGeneration) { bitmap.recycle(); return@post }
                        val hasPreviousFrame = container.childCount > 0
                        backdrop?.alpha = if (hasPreviousFrame) 0f else 1f
                        image.alpha = if (hasPreviousFrame) 0f else 1f
                        container.tag = "frame-image"
                        backdrop?.let { container.addView(it, FrameLayout.LayoutParams(-1, -1)) }
                        container.addView(image, FrameLayout.LayoutParams(-1, -1))
                        image.setImageBitmap(bitmap)
                        backdrop?.let { updateFramingBackdrop(it, bitmap) }
                        positionFrameImage(image, bitmap, zoneId)
                        frameZoneFailureCount.remove(zoneId)
                        frameZoneReady(zoneId, generation)
                        if (hasPreviousFrame) {
                            backdrop?.animate()?.alpha(1f)?.setDuration(420)?.start()
                            image.animate()
                                .alpha(1f)
                                .setDuration(420)
                                .withLayer()
                                .withEndAction {
                                    if (generation != playbackGeneration || container.indexOfChild(image) < 0) return@withEndAction
                                    for (viewIndex in container.childCount - 1 downTo 0) {
                                        val child = container.getChildAt(viewIndex)
                                        if (child !== image && child !== backdrop && child.tag != "zone-progress-bar") container.removeViewAt(viewIndex)
                                    }
                                    zoneProgressViews[zoneId]?.bringToFront()
                                }
                                .start()
                        }
                        isPlayingMedia = true
                        val duration = item.optInt("duration", 10).let { if (it <= 0) 10 else it.coerceAtMost(86_400) }
                        if (shouldShowProgressBar(item)) startZoneProgressBar(zoneId, container, duration * 1_000L)
                        else clearZoneProgressBar(zoneId)
                        val timer = Runnable { if (generation == playbackGeneration) { recordPlayback(item, duration); playFrameZone(zoneId, container, items, (index + 1) % items.size, generation) } }
                        frameZoneTimers[zoneId] = timer
                        mainHandler.postDelayed(timer, duration * 1_000L)
                    }
                } catch (error: Exception) {
                    Log.e("TecPlayer", "Frame image playback failed in $zoneId", error)
                    mainHandler.post {
                        if (generation != playbackGeneration) return@post
                        frameZoneReady(zoneId, generation)
                        val delayMs = nextZoneRetryDelayMs(zoneId, items.size)
                        val retry = Runnable {
                            if (generation == playbackGeneration) {
                                playFrameZone(zoneId, container, items, (index + 1) % items.size, generation)
                            }
                        }
                        frameZoneTimers[zoneId] = retry
                        mainHandler.postDelayed(retry, delayMs)
                    }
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

    private fun loadFooterLogo(view: ImageView, logoUrl: String, generation: Int) {
        fun show(bitmap: Bitmap) {
            view.setImageDrawable(android.graphics.drawable.BitmapDrawable(resources, bitmap).apply {
                setFilterBitmap(true)
                setDither(true)
            })
        }
        footerLogoBitmapCache.get(logoUrl)?.let { show(it); return }
        view.post {
            if (generation != footerGeneration) return@post
            submit(mediaExecutor) {
                try {
                    val cachedFile = offlineStore.file(OfflineStore.key("", logoUrl))
                    val bytes = cachedFile?.takeIf { it.isFile }?.readBytes() ?: downloadBytes("$baseUrl$logoUrl")
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IOException("Logo inválida")
                    // Keep the original artwork at full resolution for the
                    // renderer. Bound oversized uploads to protect memory.
                    var sample = 1
                    while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 4096) sample *= 2
                    val options = BitmapFactory.Options().apply {
                        inSampleSize = sample
                        inPreferredConfig = Bitmap.Config.ARGB_8888
                        inScaled = false
                    }
                    val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
                        ?: throw IOException("Logo inválida")
                    val bitmap = decoded
                    mainHandler.post {
                        if (generation != footerGeneration) { bitmap.recycle(); return@post }
                        footerLogoBitmapCache.put(logoUrl, bitmap)
                        show(bitmap)
                    }
                } catch (error: Exception) { Log.w("TecPlayer", "Footer logo unavailable", error) }
            }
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

    private fun recordPlayback(item: JSONObject, durationSeconds: Int?) {
        lastPlaybackActivityElapsedMs = SystemClock.elapsedRealtime()
        val itemId = item.optString("playlist_item_id")
        val assetId = item.optString("media_id")
        if (itemId.isBlank() || assetId.isBlank()) return
        val eventId = UUID.randomUUID().toString()
        val playedAt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }.format(Date(syncedNowMs()))
        val event = JSONObject()
            .put("deviceUuid", deviceUuid)
            .put("playlistId", currentPlaylistId)
            .put("playlistItemId", itemId)
            .put("mediaAssetId", assetId)
            .put("mediaOriginalFilename", item.optString("name"))
            .put("mediaType", item.optString("type"))
            .put("playlistName", prefs.getString("playlist_name", "") ?: "")
            .put("durationSeconds", durationSeconds)
            .put("playedAt", playedAt)
            .put("eventId", eventId)
        if (!playbackEventStore.enqueue(event)) {
            countDroppedPlaybackEvent()
            Log.w("TecPlayer", "Playback store full (${PlaybackEventStore.MAX_DURABLE_EVENTS}); new event not recorded")
            flushPlaybackEvents()
            return
        }
        // Accumulate events in the durable store and flush in batches to cut server write load by ~95%.
        if (playbackEventStore.count() >= PLAYBACK_BATCH_FLUSH_THRESHOLD) {
            lastPlaybackFlushAtMs = SystemClock.elapsedRealtime()
            flushPlaybackEvents()
        }
    }

    private fun flushPlaybackEvents() {
        if (!heartbeatStarted || playbackEventFlushInFlight || System.currentTimeMillis() < playbackEventRetryAtMillis) return
        val batch = playbackEventStore.peekBatch(if (batchPlaybackSupported) PlaybackEventStore.DEFAULT_BATCH_SIZE else 1)
        if (batch.isEmpty()) return
        playbackEventFlushInFlight = true
        if (batchPlaybackSupported && batch.size > 1) {
            val eventsArray = JSONArray()
            val batchIds = mutableSetOf<String>()
            batch.forEach { ev ->
                eventsArray.put(ev)
                ev.optString("eventId").takeIf { it.isNotBlank() }?.let(batchIds::add)
            }
            val payload = JSONObject().put("deviceUuid", deviceUuid).put("events", eventsArray)
            apiRequest("POST", "/api/player/playback/batch", payload,
                onSuccess = { response ->
                    val serverTimeMs = response.optLong("server_time_ms", 0L)
                    if (serverTimeMs > 0L) updateServerClock(serverTimeMs)
                    val toRemove = mutableSetOf<String>()
                    response.optJSONArray("accepted_ids")?.let { arr ->
                        for (i in 0 until arr.length()) arr.optString(i).takeIf { it.isNotBlank() }?.let(toRemove::add)
                    }
                    response.optJSONArray("dropped_ids")?.let { arr ->
                        for (i in 0 until arr.length()) {
                            arr.optString(i).takeIf { it.isNotBlank() }?.let { toRemove.add(it); countDroppedPlaybackEvent() }
                        }
                    }
                    if (toRemove.isEmpty() && response.optInt("failed", 0) == 0) toRemove.addAll(batchIds)
                    playbackEventStore.removeByIds(toRemove)
                    playbackEventRetryAtMillis = 0L
                    playbackEventFlushInFlight = false
                    if (playbackEventStore.count() > 0 && toRemove.isNotEmpty()) flushPlaybackEvents()
                },
                onFailure = { error ->
                    playbackEventFlushInFlight = false
                    val status = (error as? HttpStatusException)?.statusCode
                    if (status == 404) {
                        batchPlaybackSupported = false
                        flushPlaybackEvents()
                        return@apiRequest
                    }
                    playbackEventRetryAtMillis = System.currentTimeMillis() + PLAYBACK_EVENT_RETRY_DELAY_MS
                    Log.w("TecPlayer", "Batch playback flush retained for retry (HTTP ${status ?: "network"}): ${error.message}")
                })
            return
        }

        val event = batch[0]
        apiRequest("POST", "/api/player/playback", event,
            onSuccess = { response ->
                if (response.optBoolean("discarded", false)) {
                    countDroppedPlaybackEvent()
                    Log.w("TecPlayer", "Playback event rejected by server")
                }
                val eventId = event.optString("eventId")
                if (eventId.isNotBlank()) playbackEventStore.removeByIds(setOf(eventId))
                playbackEventRetryAtMillis = 0L
                playbackEventFlushInFlight = false
                if (playbackEventStore.count() > 0) flushPlaybackEvents()
            },
            onFailure = { error ->
                playbackEventFlushInFlight = false
                val status = (error as? HttpStatusException)?.statusCode
                when (PlaybackEventQueue.failureAction(status)) {
                    PlaybackEventQueue.FailureAction.CLEAR_ALL -> {
                        // Em 401/403 preserva eventos históricos locais até reautorização (não perde PoP).
                        playbackEventRetryAtMillis = System.currentTimeMillis() + PLAYBACK_EVENT_RETRY_DELAY_MS * 2
                        Log.w("TecPlayer", "Playback flush paused pending device re-authorization (HTTP $status)")
                    }
                    PlaybackEventQueue.FailureAction.DROP_HEAD -> {
                        countDroppedPlaybackEvent()
                        val eventId = event.optString("eventId")
                        if (eventId.isNotBlank()) playbackEventStore.removeByIds(setOf(eventId))
                        playbackEventRetryAtMillis = 0L
                        if (playbackEventStore.count() > 0) flushPlaybackEvents()
                    }
                    PlaybackEventQueue.FailureAction.RETAIN -> {
                        playbackEventRetryAtMillis = System.currentTimeMillis() + PLAYBACK_EVENT_RETRY_DELAY_MS
                        Log.w("TecPlayer", "Playback event queued until the connection is restored: ${error.message}")
                    }
                }
            })
    }

    private fun clearPlaybackEvents() {
        prefs.edit().remove(PENDING_PLAYBACK_EVENTS_KEY).apply()
        playbackEventStore.clear()
    }

    private fun countDroppedPlaybackEvent() {
        val dropped = prefs.getLong(DROPPED_PLAYBACK_EVENTS_KEY, 0L)
        prefs.edit().putLong(DROPPED_PLAYBACK_EVENTS_KEY, dropped + 1).apply()
    }

    private fun apiRequest(
        method: String,
        path: String,
        body: JSONObject?,
        onSuccess: (JSONObject) -> Unit,
        onFailure: (Exception) -> Unit,
        credentials: Map<String, String>? = null,
        extraHeaders: Map<String, String> = emptyMap()
    ) {
        submit(if (path == "/api/player/heartbeat" || path.startsWith("/api/player/display-status/")) heartbeatExecutor else httpExecutor) {
            var connection: HttpURLConnection? = null
            try {
                connection = (URL("$baseUrl$path").openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    connectTimeout = 8_000
                    readTimeout = 15_000
                    setRequestProperty("Content-Type", "application/json")
                    (credentials ?: authHeaders()).forEach { (name, value) -> setRequestProperty(name, value) }
                    extraHeaders.forEach { (name, value) -> setRequestProperty(name, value) }
                    if (body != null) {
                        doOutput = true
                        outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                    }
                }
                val statusCode = connection.responseCode
                val serverTimeHeader = connection.getHeaderField("X-Server-Time-Ms")?.toLongOrNull() ?: 0L
                if (statusCode == 304) {
                    val notMod = JSONObject().put("_not_modified", true)
                    if (serverTimeHeader > 0L) notMod.put("server_time_ms", serverTimeHeader)
                    mainHandler.post { if (!isDestroyed) onSuccess(notMod) }
                    return@submit
                }
                val stream = if (statusCode in 200..299) connection.inputStream else connection.errorStream
                val responseBody = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
                if (statusCode !in 200..299) throw HttpStatusException(statusCode, responseBody)
                val response = if (responseBody.isBlank()) JSONObject() else JSONObject(responseBody)
                if (serverTimeHeader > 0L && !response.has("server_time_ms")) response.put("server_time_ms", serverTimeHeader)
                connection.getHeaderField("ETag")?.takeIf { it.isNotBlank() }?.let { etag ->
                    if (!response.has("manifest_etag")) response.put("manifest_etag", etag)
                }
                mainHandler.post { if (!isDestroyed) onSuccess(response) }
            } catch (error: Exception) {
                Log.e("TecPlayer", "HTTP failure $method $path", error)
                mainHandler.post { if (!isDestroyed) onFailure(error) }
            } finally {
                connection?.disconnect()
            }
        }
    }

    private class HttpStatusException(val statusCode: Int, body: String) : IOException("HTTP $statusCode") {
        val deviceAuthRequired = runCatching { JSONObject(body).optString("code") == "DEVICE_AUTH_REQUIRED" }.getOrDefault(false)
    }

    private companion object {
        const val PENDING_PLAYBACK_EVENTS_KEY = "pending_playback_events"
        const val DROPPED_PLAYBACK_EVENTS_KEY = "dropped_playback_events"
        const val LAST_SERVER_TIME_MS_KEY = "last_server_time_ms"
        const val LAST_CRASH_RESTART_KEY = "last_crash_restart_ms"
        const val PLAYBACK_EVENT_RETRY_DELAY_MS = 30_000L
        const val SCHEDULE_CHECK_MS = 15_000L
        const val REMOTE_ENDPOINT_COOLDOWN_MS = 5 * 60_000L
        const val WATCHDOG_INTERVAL_MS = 60_000L
        const val WATCHDOG_STALL_THRESHOLD_MS = 5 * 60_000L
        const val TRANSITION_REVEAL_TIMEOUT_MS = 3_500L
        const val SCREEN_CAPTURE_INTERVAL_MS = 5 * 60_000L
        const val HEARTBEAT_INTERVAL_MS = 30_000L
        const val HEARTBEAT_JITTER_MS = 4_000L
        const val REMOTE_POLL_INTERVAL_MS = 60_000L
        const val MANIFEST_SYNC_INTERVAL_MS = 5 * 60_000L
        const val MANIFEST_RETRY_INTERVAL_MS = 45_000L
        const val PLAYBACK_BATCH_FLUSH_INTERVAL_MS = 60_000L
        const val PLAYBACK_BATCH_FLUSH_THRESHOLD = 10
        const val LOCATION_REFRESH_INTERVAL_MS = 60_000L
        val YOUTUBE_ID_REGEX = Regex("^[A-Za-z0-9_-]{11}$")
    }
}
