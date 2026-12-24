package com.techplay.tecplayer

import android.app.Activity
import android.app.AlertDialog
import android.widget.Button
import android.widget.LinearLayout

/** Menu local do player: somente rede Wi-Fi e saída explícita. */
class RemoteMenu(private val activity: Activity, private val onSettings: () -> Unit, private val onExit: () -> Unit) {
    private var dialog: AlertDialog? = null
    val isShowing: Boolean get() = dialog?.isShowing == true

    fun show() {
        if (dialog?.isShowing == true || activity.isFinishing) return
        val pad = (16 * activity.resources.displayMetrics.density).toInt()
        val body = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
        }
        body.addView(Button(activity).apply {
            setText(R.string.remote_wifi_settings)
            setOnClickListener {
                close()
                onSettings()
            }
        })
        body.addView(Button(activity).apply {
            setText(R.string.remote_exit_app)
            setOnClickListener { close(); onExit() }
        })
        dialog = AlertDialog.Builder(activity).setTitle(R.string.remote_menu_title).setView(body).create()
        dialog?.setOnDismissListener { dialog = null }
        dialog?.show()
    }
    fun close() { dialog?.dismiss(); dialog = null }
}
