package com.techplay.tecplayer

import android.app.Activity
import android.app.AlertDialog
import android.content.pm.ActivityInfo
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import org.json.JSONObject
import java.util.Locale

/** Local controls affect this display only and never expose device credentials. */
class RemoteMenu(
    private val activity: Activity,
    private val snapshot: () -> JSONObject,
    private val brightness: () -> Float,
    private val setBrightness: (Float) -> Unit,
    private val orientation: () -> Int,
    private val setOrientation: (Int) -> Unit
) {
    private var dialog: AlertDialog? = null
    fun show() {
        if (dialog?.isShowing == true || activity.isFinishing) return
        val pad = (16 * activity.resources.displayMetrics.density).toInt()
        val body = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
        }
        fun label(text: String) = TextView(activity).apply { this.text = text; textSize = 16f }
        val info = snapshot()
        fun mb(key: String) = if (info.has(key)) String.format(Locale.getDefault(), "%.0f MB", info.optDouble(key) / 1048576) else "—"
        body.addView(label(activity.getString(R.string.remote_version, BuildConfig.VERSION_NAME)))
        body.addView(label(activity.getString(R.string.remote_network, info.optString("network", "—"))))
        body.addView(label(activity.getString(R.string.remote_memory, mb("memoryAvailableBytes"))))
        body.addView(label(activity.getString(R.string.remote_storage, mb("storageAvailableBytes"))))
        body.addView(label(activity.getString(R.string.remote_brightness)))
        val slider = SeekBar(activity).apply {
            max = 100
            progress = if (brightness() < 0) 50 else (brightness() * 100).toInt().coerceIn(1, 100)
            contentDescription = activity.getString(R.string.remote_brightness)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(bar: SeekBar?, value: Int, fromUser: Boolean) {
                    if (fromUser) setBrightness(value.coerceAtLeast(1) / 100f)
                }
                override fun onStartTrackingTouch(bar: SeekBar?) {}
                override fun onStopTrackingTouch(bar: SeekBar?) {}
            })
        }
        body.addView(slider)
        fun button(text: Int, action: () -> Unit) {
            body.addView(Button(activity).apply { setText(text); setOnClickListener { action() } })
        }
        button(R.string.remote_auto_brightness) { setBrightness(-1f); slider.progress = 50 }
        button(R.string.remote_orientation) {
            val choices = arrayOf(activity.getString(R.string.remote_auto), activity.getString(R.string.remote_landscape), activity.getString(R.string.remote_portrait))
            val values = intArrayOf(-1, ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE, ActivityInfo.SCREEN_ORIENTATION_PORTRAIT)
            AlertDialog.Builder(activity).setTitle(R.string.remote_orientation)
                .setSingleChoiceItems(choices, values.indexOf(orientation()).coerceAtLeast(0)) { choice, index ->
                    setOrientation(values[index]); choice.dismiss()
                }.setNegativeButton(android.R.string.cancel, null).show()
        }
        val scroll = ScrollView(activity).apply { addView(body) }
        dialog = AlertDialog.Builder(activity).setTitle(R.string.remote_menu_title).setView(scroll)
            .setPositiveButton(R.string.remote_close, null).create()
        dialog?.setOnDismissListener { dialog = null }
        dialog?.show()
    }
    fun close() { dialog?.dismiss(); dialog = null }
}
