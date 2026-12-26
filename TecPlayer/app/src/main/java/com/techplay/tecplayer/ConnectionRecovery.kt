package com.techplay.tecplayer

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log

/** Recovery is opt-in and requires device-owner privileges for a device reboot. */
class ConnectionRecovery(private val context: Context) {
    private val prefs = context.getSharedPreferences("connection_recovery", Context.MODE_PRIVATE)
    private val handler = Handler(Looper.getMainLooper())
    private val connectivity = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    private val policy = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
    private var offlineSince = 0L
    private var reconnectAttempted = false
    private var lastSuccess = 0L
    private val task = object : Runnable {
        override fun run() {
            checkConnection()
            handler.postDelayed(this, CHECK_INTERVAL)
        }
    }

    fun isDeviceOwner() = policy.isDeviceOwnerApp(context.packageName)
    fun minutes() = prefs.getInt("minutes", 0).takeIf { it == 30 || it == 60 } ?: 0
    fun configure(minutes: Int) {
        require(minutes == 0 || minutes == 30 || minutes == 60)
        if (minutes != 0 && !isDeviceOwner()) return
        prefs.edit().putInt("minutes", minutes).apply()
        offlineSince = 0
        reconnectAttempted = false
    }
    fun serverConnected() { lastSuccess = SystemClock.elapsedRealtime() }
    fun start() { handler.removeCallbacks(task); handler.post(task) }
    fun stop() { handler.removeCallbacks(task) }

    @Suppress("DEPRECATION")
    private fun checkConnection() {
        val limit = minutes()
        if (limit == 0 || !isDeviceOwner()) { offlineSince = 0; reconnectAttempted = false; return }
        val now = SystemClock.elapsedRealtime()
        val caps = runCatching { connectivity.getNetworkCapabilities(connectivity.activeNetwork) }.getOrNull()
        val validated = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        // A successful player heartbeat also confirms usable connectivity on TV firmware.
        if (validated || (lastSuccess > 0 && now - lastSuccess < 120_000L)) {
            offlineSince = 0; reconnectAttempted = false; return
        }
        if (offlineSince == 0L) offlineSince = now
        val duration = now - offlineSince
        if (!reconnectAttempted && duration >= 120_000L) {
            reconnectAttempted = true
            runCatching {
                val wifi = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
                if (wifi.isWifiEnabled) wifi.reconnect()
            }.onFailure { Log.w("ConnectionRecovery", "Wi-Fi reconnect unavailable", it) }
        }
        if (duration < limit * 60_000L) return
        val wallNow = System.currentTimeMillis()
        val previous = prefs.getLong("last_reboot", 0L)
        if (previous > 0 && wallNow - previous < REBOOT_COOLDOWN) return
        if (!prefs.edit().putLong("last_reboot", wallNow).commit()) return
        try {
            policy.reboot(ComponentName(context, PlayerDeviceAdmin::class.java))
        } catch (error: Exception) {
            Log.w("ConnectionRecovery", "Device reboot unavailable", error)
            prefs.edit().putLong("last_reboot", wallNow).apply()
            offlineSince = now
        }
    }
    companion object {
        private const val CHECK_INTERVAL = 30_000L
        private const val REBOOT_COOLDOWN = 6 * 60 * 60 * 1000L
    }
}
