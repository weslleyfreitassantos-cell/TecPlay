package com.techplay.tecplayer

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import android.view.MotionEvent
import android.widget.ArrayAdapter
import android.widget.ListView

/** Dialogs return to playback after 30 seconds without user interaction. */
class InactivityDialog(context: Context) : AlertDialog(context) {
    private val handler = Handler(Looper.getMainLooper())
    private val timeout = Runnable { if (isShowing) dismiss() }

    private fun touchActivity() {
        handler.removeCallbacks(timeout)
        handler.postDelayed(timeout, 30_000L)
    }

    override fun show() {
        super.show()
        touchActivity()
    }

    override fun dismiss() {
        handler.removeCallbacks(timeout)
        super.dismiss()
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) touchActivity()
        return super.dispatchKeyEvent(event)
    }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        touchActivity()
        return super.dispatchTouchEvent(event)
    }
}

/** Local actions are deliberately limited to system settings, activation and exit. */
class RemoteMenu(
    private val activity: Activity,
    private val openSettings: () -> Unit,
    private val activate: () -> Unit,
    private val exit: () -> Unit
) {
    private var dialog: InactivityDialog? = null

    fun show() {
        if (dialog?.isShowing == true || activity.isFinishing) return
        val actions = arrayOf(
            activity.getString(R.string.player_system_settings),
            activity.getString(R.string.player_activate_screen),
            activity.getString(R.string.player_exit)
        )
        val menu = InactivityDialog(activity)
        menu.setTitle(R.string.remote_menu_title)
        val list = ListView(activity)
        list.adapter = ArrayAdapter(activity, android.R.layout.simple_list_item_1, actions)
        list.choiceMode = ListView.CHOICE_MODE_SINGLE
        list.setItemChecked(0, true)
        list.setOnItemClickListener { _, _, index, _ ->
            menu.dismiss()
            when (index) {
                0 -> openSettings()
                1 -> activate()
                2 -> exit()
            }
        }
        menu.setView(list)
        menu.setOnDismissListener { dialog = null }
        dialog = menu
        menu.show()
        list.requestFocus()
    }

    fun close() { dialog?.dismiss(); dialog = null }
}
