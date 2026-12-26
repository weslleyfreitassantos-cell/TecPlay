package com.techplay.tecplayer

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** Dialogs return to playback after 30 seconds without user interaction. */
class InactivityDialog(context: Context) : AlertDialog(context) {
    private val handler = Handler(Looper.getMainLooper())
    private val timeout = Runnable { if (isShowing) dismiss() }
    private fun touchActivity() {
        handler.removeCallbacks(timeout)
        handler.postDelayed(timeout, 30_000L)
    }
    override fun show() { super.show(); touchActivity() }
    override fun dismiss() { handler.removeCallbacks(timeout); super.dismiss() }
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) touchActivity()
        return super.dispatchKeyEvent(event)
    }
    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        touchActivity()
        return super.dispatchTouchEvent(event)
    }
}

/** Local actions are deliberately limited to settings, activation and exit. */
class RemoteMenu(
    private val activity: Activity,
    private val localIp: () -> String?,
    private val openSettings: () -> Unit,
    private val activate: () -> Unit,
    private val exit: () -> Unit,
    private val setup: () -> Unit
) {
    private var dialog: InactivityDialog? = null
    private fun dp(value: Int) = (value * activity.resources.displayMetrics.density + .5f).toInt()
    private fun background(color: Int, stroke: Int = color) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(12).toFloat(); setStroke(dp(1), stroke)
    }

    fun show() {
        if (dialog?.isShowing == true || activity.isFinishing) return
        val menu = InactivityDialog(activity)
        val panel = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(24), dp(24), dp(24), dp(20))
            background = background(Color.rgb(21, 32, 47))
        }
        fun label(value: String, size: Float, color: Int, bold: Boolean = false) = TextView(activity).apply {
            text = value; textSize = size; setTextColor(color); gravity = Gravity.CENTER
            if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
        }
        panel.addView(label(activity.getString(R.string.remote_menu_title), 22f, Color.WHITE, true))
        panel.addView(label("IP: ${localIp() ?: "—"}", 15f, Color.rgb(199, 216, 232)).apply {
            setPadding(0, dp(10), 0, 0)
        })
        panel.addView(label(activity.getString(R.string.remote_version, BuildConfig.VERSION_NAME), 15f,
            Color.rgb(199, 216, 232)).apply { setPadding(0, dp(3), 0, dp(14)) })
        val actions = listOf(
            R.string.player_system_settings to openSettings,
            R.string.player_setup to setup,
            R.string.player_activate_screen to activate,
            R.string.player_exit to exit
        )
        var first: Button? = null
        actions.forEachIndexed { index, (title, action) ->
            val button = Button(activity).apply {
                text = activity.getString(title)
                isAllCaps = false
                textSize = 16f
                setTextColor(Color.WHITE)
                isFocusable = true
                stateListAnimator = null
                background = StateListDrawable().apply {
                    addState(intArrayOf(android.R.attr.state_focused), background(Color.rgb(31, 100, 174), Color.rgb(110, 200, 255)))
                    addState(intArrayOf(android.R.attr.state_pressed), background(Color.rgb(31, 100, 174)))
                    addState(intArrayOf(), background(Color.rgb(36, 51, 70), Color.rgb(58, 79, 101)))
                }
                setOnClickListener { menu.dismiss(); action() }
            }
            panel.addView(button, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(48)).apply {
                topMargin = dp(8)
            })
            if (index == 0) first = button
        }
        menu.setView(panel)
        menu.setOnDismissListener { dialog = null }
        dialog = menu
        menu.show()
        menu.window?.apply {
            setBackgroundDrawableResource(android.R.color.transparent)
            setLayout(minOf(dp(420), (activity.resources.displayMetrics.widthPixels * .9f).toInt()),
                LinearLayout.LayoutParams.WRAP_CONTENT)
        }
        first?.requestFocus()
    }
    fun close() { dialog?.dismiss(); dialog = null }
}
