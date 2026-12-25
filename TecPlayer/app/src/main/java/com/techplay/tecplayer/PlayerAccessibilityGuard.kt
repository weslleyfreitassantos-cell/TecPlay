package com.techplay.tecplayer

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.accessibility.AccessibilityEvent

/** Optional, user-enabled guard. It observes window package names only. */
class PlayerAccessibilityGuard : AccessibilityService() {
    private val handler = Handler(Looper.getMainLooper())
    private val prefs get() = getSharedPreferences("tecplayer", MODE_PRIVATE)
    private var foregroundPackage: String? = null
    private var lastReturn = 0L
    private val returnToPlayer = Runnable {
        if (!prefs.getBoolean("guard_armed", false) ||
            prefs.getBoolean("guard_suspended", false) ||
            foregroundPackage == null || foregroundPackage == packageName) return@Runnable
        val now = SystemClock.elapsedRealtime()
        if (now - lastReturn < 1_000L) return@Runnable
        lastReturn = now
        try {
            startActivity(Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            })
        } catch (error: Exception) {
            Log.w("TecPlayer", "Could not restore player window", error)
        }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val source = event.packageName?.toString() ?: return
        // System UI and permission dialogs must remain usable.
        if (source == "com.android.systemui" || source == "android") return
        foregroundPackage = source
        handler.removeCallbacks(returnToPlayer)
        if (source != packageName) handler.postDelayed(returnToPlayer, 400L)
    }

    override fun onInterrupt() { handler.removeCallbacks(returnToPlayer) }
    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }
}
