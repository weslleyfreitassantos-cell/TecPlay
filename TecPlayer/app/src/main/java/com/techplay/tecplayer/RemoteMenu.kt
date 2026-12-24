package com.techplay.tecplayer

import android.app.Activity
import android.app.AlertDialog

/** Local actions are deliberately limited to system settings, activation and exit. */
class RemoteMenu(
    private val activity: Activity,
    private val openSettings: () -> Unit,
    private val activate: () -> Unit,
    private val exit: () -> Unit
) {
    private var dialog: AlertDialog? = null

    fun show() {
        if (dialog?.isShowing == true || activity.isFinishing) return
        val actions = arrayOf(
            activity.getString(R.string.player_system_settings),
            activity.getString(R.string.player_activate_screen),
            activity.getString(R.string.player_exit)
        )
        dialog = AlertDialog.Builder(activity)
            .setTitle(R.string.remote_menu_title)
            .setItems(actions) { _, index ->
                when (index) {
                    0 -> openSettings()
                    1 -> activate()
                    2 -> exit()
                }
            }.create()
        dialog?.setOnDismissListener { dialog = null }
        dialog?.show()
    }

    fun close() { dialog?.dismiss(); dialog = null }
}
