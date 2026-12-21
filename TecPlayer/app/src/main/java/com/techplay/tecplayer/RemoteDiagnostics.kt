package com.techplay.tecplayer

import android.app.ActivityManager
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.TrafficStats
import android.os.Environment
import android.os.Process
import android.os.StatFs
import android.os.SystemClock
import org.json.JSONObject

/** Only app/device health measurements are exposed. No files, credentials or system logs. */
class RemoteDiagnostics(private val context: Context) {
    private var previousCpu = Process.getElapsedCpuTime()
    private var previousTime = SystemClock.elapsedRealtime()

    @Synchronized fun snapshot(playing: Boolean, portrait: Boolean): JSONObject {
        val now = SystemClock.elapsedRealtime()
        val cpu = Process.getElapsedCpuTime()
        val percent = if (now > previousTime) ((cpu - previousCpu).coerceAtLeast(0) * 100.0 / (now - previousTime)) else 0.0
        previousTime = now
        previousCpu = cpu
        val result = JSONObject().put("uptimeSeconds", SystemClock.elapsedRealtime() / 1000)
            .put("processCpuPercent", percent).put("playing", playing)
            .put("orientation", if (portrait) "portrait" else "landscape")
            .put("heapUsedBytes", Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory())
        try {
            val memory = ActivityManager.MemoryInfo()
            (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(memory)
            result.put("memoryTotalBytes", memory.totalMem).put("memoryAvailableBytes", memory.availMem)
        } catch (_: Exception) { }
        try {
            val disk = StatFs(context.filesDir.absolutePath)
            result.put("storageTotalBytes", disk.totalBytes).put("storageAvailableBytes", disk.availableBytes)
        } catch (_: Exception) { }
        try {
            val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val caps = manager.getNetworkCapabilities(manager.activeNetwork)
            val network = when {
                caps == null -> "OFFLINE"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> "VPN"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "WIFI"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ETHERNET"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "CELLULAR"
                else -> "OTHER"
            }
            result.put("network", network)
            if (caps != null) {
                result.put("networkInternet", caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET))
                result.put("networkValidated", caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))
                result.put("networkCaptivePortal", caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL))
            }
            val rx = TrafficStats.getUidRxBytes(Process.myUid())
            val tx = TrafficStats.getUidTxBytes(Process.myUid())
            if (rx >= 0) result.put("rxBytes", rx)
            if (tx >= 0) result.put("txBytes", tx)
        } catch (_: Exception) { }
        return result
    }
}
