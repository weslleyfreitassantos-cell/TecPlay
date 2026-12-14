package com.techplay.tecplayer

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Abre o player quando o aparelho liga (por exemplo, depois de uma queda de energia). */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val actions = setOf(Intent.ACTION_BOOT_COMPLETED, "android.intent.action.QUICKBOOT_POWERON")
        if (intent.action !in actions) return
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
