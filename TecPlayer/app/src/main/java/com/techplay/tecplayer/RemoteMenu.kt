package com.techplay.tecplayer

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.os.Handler
import android.os.Looper
import android.text.InputFilter
import android.text.InputType
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import java.security.MessageDigest

/** Dialogs return to playback after 30 seconds without user interaction. */
class InactivityDialog(context: Context, private val timeoutMs: Long = 30_000L) : AlertDialog(context) {
    var navigationHandler: ((KeyEvent) -> Boolean)? = null
    private val handler = Handler(Looper.getMainLooper())
    private val timeout = Runnable { if (isShowing) dismiss() }
    private fun touchActivity() {
        handler.removeCallbacks(timeout)
        handler.postDelayed(timeout, timeoutMs)
    }
    override fun show() { super.show(); touchActivity() }
    override fun dismiss() { handler.removeCallbacks(timeout); super.dismiss() }
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) touchActivity()
        if (navigationHandler?.invoke(event) == true) return true
        return super.dispatchKeyEvent(event)
    }
    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        touchActivity()
        return super.dispatchTouchEvent(event)
    }
}

/** Local actions are deliberately limited to settings, activation, PIN protection and exit. */
class RemoteMenu(
    private val activity: Activity,
    private val localIp: () -> String?,
    private val openSettings: () -> Unit,
    private val activate: () -> Unit,
    private val exit: () -> Unit,
    private val setup: () -> Unit
) {
    private var dialog: InactivityDialog? = null
    private val prefs by lazy { activity.getSharedPreferences("tecplayer", 0) }
    private fun dp(value: Int) = (value * activity.resources.displayMetrics.density + .5f).toInt()
    private fun background(color: Int, stroke: Int = color) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(12).toFloat(); setStroke(dp(1), stroke)
    }
    private fun focusBackground(isButton: Boolean) = StateListDrawable().apply {
        addState(intArrayOf(android.R.attr.state_focused), GradientDrawable().apply {
            setColor(if (isButton) Color.rgb(31, 100, 174) else Color.rgb(38, 65, 92))
            cornerRadius = dp(12).toFloat()
            setStroke(dp(3), Color.rgb(135, 215, 255))
        })
        addState(intArrayOf(), background(
            if (isButton) Color.rgb(31, 100, 174) else Color.rgb(31, 46, 66),
            if (isButton) Color.rgb(58, 116, 168) else Color.rgb(58, 79, 101)))
    }

    private fun hashPin(pin: String): String =
        MessageDigest.getInstance("SHA-256").digest("tecplay-pin:$pin".toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }

    private fun storedPinHash(): String = prefs.getString(KEY_KIOSK_PIN_HASH, null).orEmpty()

    private fun showConnectionRecovery() {
        val recovery = ConnectionRecovery(activity.applicationContext)
        val options = arrayOf(activity.getString(R.string.recovery_disabled),
            activity.getString(R.string.recovery_30), activity.getString(R.string.recovery_60))
        val selected = when (recovery.minutes()) { 30 -> 1; 60 -> 2; else -> 0 }
        val dialog = AlertDialog.Builder(activity)
            .setTitle(R.string.recovery_title)
            .setNegativeButton(android.R.string.cancel, null)
        if (recovery.isDeviceOwner()) {
            dialog.setMessage(R.string.recovery_description)
            dialog.setSingleChoiceItems(options, selected) { d, which ->
                recovery.configure(when (which) { 1 -> 30; 2 -> 60; else -> 0 })
                d.dismiss()
            }
        } else {
            dialog.setMessage(R.string.recovery_owner_required)
        }
        dialog.show()
    }

    fun show() {
        if (dialog?.isShowing == true || activity.isFinishing) return
        val expectedHash = storedPinHash()
        if (expectedHash.isNotEmpty()) {
            showPinGate(expectedHash) { showMenuPanel() }
        } else {
            showMenuPanel()
        }
    }

    private fun showPinGate(expectedHash: String, onUnlocked: () -> Unit) {
        val gate = InactivityDialog(activity, 30_000L)
        val panel = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(24), dp(24), dp(24), dp(20))
            background = background(Color.rgb(21, 32, 47))
        }
        val title = TextView(activity).apply {
            text = "PIN Técnico"
            textSize = 20f
            setTextColor(Color.WHITE)
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        val hint = TextView(activity).apply {
            text = "Informe o PIN para acessar o menu do player."
            textSize = 14f
            setTextColor(Color.rgb(199, 216, 232))
            gravity = Gravity.CENTER
            setPadding(0, dp(6), 0, dp(14))
        }
        val input = EditText(activity).apply {
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
            filters = arrayOf(InputFilter.LengthFilter(8))
            setTextColor(Color.WHITE)
            setHintTextColor(Color.rgb(138, 162, 186))
            this.hint = "••••"
            gravity = Gravity.CENTER
            textSize = 20f
            setPadding(dp(14), dp(12), dp(14), dp(12))
            background = background(Color.rgb(31, 46, 66), Color.rgb(58, 79, 101))
        }
        val errorLabel = TextView(activity).apply {
            text = ""
            textSize = 13f
            setTextColor(Color.rgb(255, 120, 134))
            gravity = Gravity.CENTER
            setPadding(0, dp(8), 0, dp(4))
        }
        val confirmBtn = Button(activity).apply {
            text = "Desbloquear"
            isAllCaps = false
            textSize = 16f
            setTextColor(Color.WHITE)
            background = background(Color.rgb(31, 100, 174), Color.rgb(110, 200, 255))
            setOnClickListener {
                val entered = input.text?.toString()?.trim().orEmpty()
                if (hashPin(entered) == expectedHash) {
                    gate.dismiss()
                    onUnlocked()
                } else {
                    input.setText("")
                    errorLabel.text = "PIN incorreto."
                }
            }
        }
        panel.addView(title)
        panel.addView(hint)
        panel.addView(input, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(50)))
        panel.addView(errorLabel)
        panel.addView(confirmBtn, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(46)).apply { topMargin = dp(8) })
        gate.setView(panel)
        gate.setOnDismissListener { if (dialog === gate) dialog = null }
        dialog = gate
        gate.show()
        gate.window?.setBackgroundDrawableResource(android.R.color.transparent)
        input.requestFocus()
    }

    private fun showPinConfigDialog() {
        val cfg = InactivityDialog(activity, 45_000L)
        val hasPin = storedPinHash().isNotEmpty()
        val panel = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(24), dp(24), dp(24), dp(20))
            background = background(Color.rgb(21, 32, 47))
        }
        panel.addView(TextView(activity).apply {
            text = if (hasPin) "Alterar ou remover PIN" else "Definir PIN Técnico"
            textSize = 19f
            setTextColor(Color.WHITE)
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            gravity = Gravity.CENTER
        })
        panel.addView(TextView(activity).apply {
            text = "Use de 4 a 8 dígitos. Deixe vazio para remover a proteção."
            textSize = 13f
            setTextColor(Color.rgb(199, 216, 232))
            gravity = Gravity.CENTER
            setPadding(0, dp(6), 0, dp(12))
        })
        val input = EditText(activity).apply {
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
            filters = arrayOf(InputFilter.LengthFilter(8))
            setTextColor(Color.WHITE)
            setHintTextColor(Color.rgb(138, 162, 186))
            hint = "4 a 8 dígitos"
            gravity = Gravity.CENTER
            textSize = 18f
            setPadding(dp(14), dp(12), dp(14), dp(12))
            background = background(Color.rgb(31, 46, 66), Color.rgb(58, 79, 101))
        }
        val err = TextView(activity).apply {
            textSize = 13f
            setTextColor(Color.rgb(255, 120, 134))
            gravity = Gravity.CENTER
            setPadding(0, dp(6), 0, dp(6))
        }
        val saveBtn = Button(activity).apply {
            text = "Salvar PIN"
            isAllCaps = false
            textSize = 16f
            setTextColor(Color.WHITE)
            background = focusBackground(true)
            backgroundTintList = null
            isFocusable = true
            isFocusableInTouchMode = true
            setOnClickListener {
                val value = input.text?.toString()?.trim().orEmpty()
                if (value.isEmpty()) {
                    prefs.edit().remove(KEY_KIOSK_PIN_HASH).apply()
                    cfg.dismiss()
                } else if (value.length in 4..8 && value.all { it.isDigit() }) {
                    prefs.edit().putString(KEY_KIOSK_PIN_HASH, hashPin(value)).apply()
                    cfg.dismiss()
                } else {
                    err.text = "Informe entre 4 e 8 dígitos numéricos."
                }
            }
        }
        input.id = android.view.View.generateViewId()
        saveBtn.id = android.view.View.generateViewId()
        input.background = focusBackground(false)
        input.backgroundTintList = null
        input.nextFocusDownId = saveBtn.id
        saveBtn.nextFocusUpId = input.id
        saveBtn.setOnFocusChangeListener { _, focused ->
            if (focused) {
                val keyboard = activity.getSystemService(Context.INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager
                keyboard.hideSoftInputFromWindow(input.windowToken, 0)
            }
        }
        var handledDirection: Int? = null
        cfg.navigationHandler = { event ->
            if (event.keyCode == handledDirection) {
                if (event.action == KeyEvent.ACTION_UP) handledDirection = null
                true
            } else {
            val destination = when {
                event.keyCode == KeyEvent.KEYCODE_DPAD_DOWN && input.hasFocus() -> saveBtn
                event.keyCode == KeyEvent.KEYCODE_DPAD_UP && saveBtn.hasFocus() -> input
                else -> null
            }
            if (destination != null && event.action == KeyEvent.ACTION_DOWN) {
                handledDirection = event.keyCode
                destination.requestFocus()
                true
            } else false
            }
        }
        input.setOnEditorActionListener { _, _, _ -> saveBtn.requestFocus(); true }
        panel.addView(input, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(48)))
        panel.addView(err)
        panel.addView(saveBtn, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(46)).apply { topMargin = dp(6) })
        cfg.setView(panel)
        cfg.setOnDismissListener { if (dialog === cfg) dialog = null }
        dialog = cfg
        cfg.show()
        cfg.window?.setBackgroundDrawableResource(android.R.color.transparent)
        input.requestFocus()
    }

    private fun showMenuPanel() {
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
        val pinLabel = if (storedPinHash().isNotEmpty()) "PIN técnico (Ativo)" else "Definir PIN técnico"
        val actions = listOf(
            activity.getString(R.string.player_system_settings) to openSettings,
            activity.getString(R.string.player_setup) to setup,
            activity.getString(R.string.player_activate_screen) to activate,
            activity.getString(R.string.recovery_title) to { showConnectionRecovery() },
            pinLabel to { showPinConfigDialog() },
            activity.getString(R.string.player_exit) to exit
        )
        var first: Button? = null
        actions.forEachIndexed { index, (title, action) ->
            val button = Button(activity).apply {
                text = title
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
        menu.setOnDismissListener { if (dialog === menu) dialog = null }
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

    companion object {
        private const val KEY_KIOSK_PIN_HASH = "kiosk_pin_sha256"
    }
}
