package com.techplay.tecplayer

import android.app.Activity
import android.app.Dialog
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import org.json.JSONObject
import java.text.DateFormat
import java.util.Date
import java.util.Locale

enum class PlayerMaintenance { RECONFIGURE, CLEAR_CACHE, UPDATE, DEVICE_SETTINGS, EXIT }

/** Local controls only. No credentials, system shell or private files are exposed. */
class RemoteMenu(
    private val activity: Activity,
    private val snapshot: () -> JSONObject,
    private val brightness: () -> Float,
    private val setBrightness: (Float) -> Unit,
    private val orientation: () -> Int,
    private val setOrientation: (Int) -> Unit,
    private val sync: () -> Unit,
    private val restart: () -> Unit,
    private val maintenance: (PlayerMaintenance) -> Unit
) {
    private val bg = Color.rgb(13, 22, 35)
    private val panel = Color.rgb(23, 36, 53)
    private val border = Color.rgb(48, 66, 87)
    private val text = Color.rgb(236, 244, 252)
    private val muted = Color.rgb(155, 177, 198)
    private val accent = Color.rgb(91, 193, 255)
    private val green = Color.rgb(89, 218, 164)
    private val handler = Handler(Looper.getMainLooper())
    private var dialog: Dialog? = null
    private var page = 0
    private var info = JSONObject()
    private val values = mutableListOf<Pair<TextView, () -> String>>()
    private val nav = mutableListOf<TextView>()
    private val bars = mutableListOf<Pair<ProgressBar, () -> Int>>()
    private lateinit var content: LinearLayout
    private lateinit var scroll: ScrollView
    private lateinit var status: TextView
    private lateinit var online: TextView
    private var wide = false
    private val tick = object : Runnable {
        override fun run() {
            if (dialog?.isShowing != true) return
            refreshValues()
            handler.postDelayed(this, 4000)
        }
    }

    private fun dp(n: Int) = (n * activity.resources.displayMetrics.density + .5f).toInt()
    private fun label(id: Int) = activity.getString(id)
    private fun shape(color: Int, radius: Int, stroke: Int = color, width: Int = 1) =
        GradientDrawable().apply {
            setColor(color)
            cornerRadius = dp(radius).toFloat()
            setStroke(dp(width), stroke)
        }
    private fun focusShape(selected: Boolean): StateListDrawable = StateListDrawable().apply {
        addState(intArrayOf(android.R.attr.state_focused), shape(Color.rgb(36, 66, 91), 12, accent, 2))
        addState(intArrayOf(android.R.attr.state_pressed), shape(Color.rgb(36, 66, 91), 12, accent))
        addState(intArrayOf(), shape(if (selected) Color.rgb(29, 62, 86) else panel, 12, if (selected) accent else border))
    }
    private fun column() = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
    private fun row() = LinearLayout(activity).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
    private fun textView(value: String, size: Float, color: Int, medium: Boolean = false) = TextView(activity).apply {
        text = value
        textSize = size
        setTextColor(color)
        if (medium) typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        includeFontPadding = false
    }
    private fun gap(parent: LinearLayout, size: Int) {
        parent.addView(View(activity), LinearLayout.LayoutParams(if (parent.orientation == LinearLayout.HORIZONTAL) dp(size) else 1,
            if (parent.orientation == LinearLayout.VERTICAL) dp(size) else 1))
    }
    private fun pad(view: View, x: Int, y: Int = x) = view.setPadding(dp(x), dp(y), dp(x), dp(y))
    private fun action(title: String, selected: Boolean = false, click: () -> Unit): TextView =
        textView(title, 14f, if (selected) accent else text, true).apply {
            id = View.generateViewId()
            gravity = Gravity.CENTER
            minHeight = dp(46)
            isFocusable = true
            isClickable = true
            background = focusShape(selected)
            pad(this, 14, 8)
            setOnClickListener { click() }
        }
    private fun dynamic(parent: LinearLayout, size: Float, color: Int, medium: Boolean = false, value: () -> String): TextView {
        val v = textView(value(), size, color, medium)
        parent.addView(v)
        values.add(v to value)
        return v
    }
    private fun refreshValues() {
        info = snapshot()
        values.forEach { (view, value) -> view.text = value() }
        bars.forEach { (bar, value) -> bar.progress = value().coerceIn(0, 100) }
        val playing = info.optBoolean("playing")
        status.text = label(if (playing) R.string.control_playing else R.string.control_idle)
        status.setTextColor(if (playing) green else muted)
        status.background = shape(panel, 20, if (playing) green else border)
        val connected = info.has("serverOnline") && info.optBoolean("serverOnline")
        online.text = label(R.string.control_online) + " · " + label(
            if (!info.has("serverOnline")) R.string.control_unknown else if (connected) R.string.control_yes else R.string.control_no)
        online.setTextColor(if (connected) green else muted)
        online.background = shape(panel, 20, if (connected) green else border)
    }
    fun refresh() { if (dialog?.isShowing == true) refreshValues() }
    private fun bytes(key: String): String {
        if (!info.has(key)) return label(R.string.control_unavailable)
        val n = info.optDouble(key, -1.0)
        if (n < 0) return label(R.string.control_unavailable)
        return if (n >= 1073741824.0) String.format(Locale.getDefault(), "%.1f GB", n / 1073741824.0)
        else String.format(Locale.getDefault(), "%.0f MB", n / 1048576.0)
    }
    private fun syncTime(): String {
        val time = info.optLong("lastSyncMs")
        return if (time > 0) DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(time))
        else label(R.string.control_never)
    }
    private fun metric(title: Int, value: () -> String): LinearLayout = column().apply {
        background = shape(panel, 16, border)
        pad(this, 16, 14)
        minimumHeight = dp(105)
        addView(textView(label(title), 13f, muted))
        gap(this, 8)
        dynamic(this, 20f, text, true, value)
        val totalKey = when (title) {
            R.string.control_memory -> "memoryTotalBytes"
            R.string.control_storage -> "storageTotalBytes"
            else -> null
        }
        if (totalKey != null || title == R.string.control_cpu) {
            gap(this, 10)
            val bar = ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal).apply {
                max = 100
                progressTintList = android.content.res.ColorStateList.valueOf(accent)
                progressBackgroundTintList = android.content.res.ColorStateList.valueOf(border)
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }
            addView(bar, LinearLayout.LayoutParams(-1, dp(5)))
            bars.add(bar to {
                if (totalKey != null) {
                    val total = info.optDouble(totalKey, 0.0)
                    val free = info.optDouble(if (title == R.string.control_memory) "memoryAvailableBytes" else "storageAvailableBytes", 0.0)
                    if (total > 0) ((1 - free / total) * 100).toInt() else 0
                } else info.optDouble("processCpuPercent", 0.0).toInt()
            })
        }
    }
    private fun metrics(entries: List<Pair<Int, () -> String>>) {
        var line: LinearLayout? = null
        entries.forEachIndexed { index, entry ->
            if (!wide || index % 2 == 0) {
                if (index > 0) gap(content, 10)
                line = row()
                line!!.gravity = Gravity.TOP
                content.addView(line)
            } else gap(line!!, 10)
            val card = metric(entry.first, entry.second)
            line!!.addView(card, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            if (wide && index == entries.lastIndex && index % 2 == 0) {
                gap(line!!, 10)
                line!!.addView(View(activity), LinearLayout.LayoutParams(0, 1, 1f))
            }
        }
    }
    private fun heading(title: Int, hint: Int? = null) {
        content.addView(textView(label(title), 22f, text, true))
        if (hint != null) {
            gap(content, 6)
            content.addView(textView(label(hint), 13f, muted))
        }
        gap(content, 16)
    }
    private fun renderPage() {
        values.clear()
        bars.clear()
        content.removeAllViews()
        nav.forEachIndexed { index, view ->
            view.background = focusShape(index == page)
            view.setTextColor(if (index == page) accent else text)
            view.isSelected = index == page
            view.compoundDrawablesRelative[0]?.setTint(if (index == page) accent else muted)
        }
        when (page) {
            0 -> {
                heading(R.string.control_overview, R.string.control_health_hint)
                metrics(listOf(
                    R.string.control_network to { info.optString("network", label(R.string.control_unavailable)) },
                    R.string.control_online to { label(if (!info.has("serverOnline")) R.string.control_unknown else if (info.optBoolean("serverOnline")) R.string.control_yes else R.string.control_no) },
                    R.string.control_memory to { bytes("memoryAvailableBytes") },
                    R.string.control_storage to { bytes("storageAvailableBytes") },
                    R.string.control_cpu to { String.format(Locale.getDefault(), "%.1f%%", info.optDouble("processCpuPercent", 0.0)) },
                    R.string.control_items to { info.optInt("itemCount").toString() },
                    R.string.control_last_sync to { syncTime() }
                ))
            }
            1 -> {
                heading(R.string.control_playback)
                metrics(listOf(
                    R.string.control_items to { info.optInt("itemCount").toString() },
                    R.string.control_zones to { info.optInt("zoneCount").toString() },
                    R.string.control_position to { info.optInt("itemPosition").toString() + " / " + info.optInt("itemCount") },
                    R.string.control_layout to { info.optString("playlistVersion").ifBlank { "—" } },
                    R.string.control_last_sync to { syncTime() }
                ))
                gap(content, 16)
                val notice = textView("", 13f, muted)
                val actions = column()
                actions.addView(action(label(R.string.control_sync)) {
                    sync()
                    notice.text = label(R.string.control_sync_requested)
                })
                gap(actions, 8)
                var confirming = false
                val restartButton = textView(label(R.string.control_restart), 14f, text, true)
                restartButton.apply {
                    gravity = Gravity.CENTER
                    minHeight = dp(46)
                    isFocusable = true
                    background = focusShape(false)
                    pad(this, 14, 8)
                    setOnClickListener {
                        if (!confirming) {
                            confirming = true
                            text = label(R.string.control_confirm_restart)
                        } else {
                            restart()
                            confirming = false
                            text = label(R.string.control_restart)
                            notice.text = label(R.string.control_restart_done)
                        }
                    }
                }
                actions.addView(restartButton)
                gap(actions, 8)
                actions.addView(notice)
                content.addView(actions)
            }
            2 -> {
                heading(R.string.control_display, R.string.control_local_hint)
                val displayLayout = if (wide) row().apply { gravity = Gravity.TOP } else column()
                content.addView(displayLayout)
                val box = column().apply { background = shape(panel, 16, border); pad(this, 16) }
                box.addView(textView(label(R.string.control_brightness), 18f, text, true))
                gap(box, 8)
                val percent = textView("", 15f, accent, true)
                fun brightnessText() = if (brightness() < 0) label(R.string.control_system) else
                    String.format(Locale.getDefault(), "%d%%", (brightness() * 100).toInt())
                percent.text = brightnessText()
                box.addView(percent)
                val slider = SeekBar(activity).apply {
                    id = View.generateViewId()
                    max = 100
                    progress = if (brightness() < 0) 50 else (brightness() * 100).toInt()
                    contentDescription = label(R.string.control_brightness)
                    isFocusable = true
                    setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                        override fun onProgressChanged(bar: SeekBar?, value: Int, fromUser: Boolean) {
                            if (fromUser) {
                                setBrightness(value.coerceAtLeast(1) / 100f)
                                percent.text = brightnessText()
                            }
                        }
                        override fun onStartTrackingTouch(bar: SeekBar?) {}
                        override fun onStopTrackingTouch(bar: SeekBar?) {}
                    })
                }
                box.addView(slider, LinearLayout.LayoutParams(-1, dp(48)))
                box.addView(action(label(R.string.control_system)) {
                    setBrightness(-1f)
                    slider.progress = 50
                    percent.text = brightnessText()
                })
                if (wide) displayLayout.addView(box, LinearLayout.LayoutParams(0, -2, 1f))
                else displayLayout.addView(box)
                gap(displayLayout, 12)
                val orientationBox = column().apply { background = shape(panel, 16, border); pad(this, 16) }
                orientationBox.addView(textView(label(R.string.control_orientation), 18f, text, true))
                gap(orientationBox, 10)
                val opts = listOf(
                    R.string.remote_auto to -1,
                    R.string.remote_landscape to ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE,
                    R.string.remote_portrait to ActivityInfo.SCREEN_ORIENTATION_PORTRAIT,
                    R.string.control_reverse_landscape to ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE,
                    R.string.control_reverse_portrait to ActivityInfo.SCREEN_ORIENTATION_REVERSE_PORTRAIT
                )
                val optionViews = mutableListOf<TextView>()
                fun mark() {
                    optionViews.forEachIndexed { index, v ->
                        val selected = orientation() == opts[index].second
                        v.background = focusShape(selected)
                        v.setTextColor(if (selected) accent else text)
                    }
                }
                opts.forEachIndexed { index, option ->
                    val v = action(label(option.first), orientation() == option.second) {
                        setOrientation(option.second)
                        mark()
                        close()
                    }
                    optionViews.add(v)
                    orientationBox.addView(v)
                    if (index < opts.lastIndex) gap(orientationBox, 8)
                }
                if (wide) displayLayout.addView(orientationBox, LinearLayout.LayoutParams(0, -2, 1f))
                else displayLayout.addView(orientationBox)
            }
            3 -> {
                heading(R.string.control_diagnostics, R.string.control_health_hint)
                metrics(listOf(
                    R.string.control_device to { Build.MANUFACTURER + " " + Build.MODEL },
                    R.string.control_android to { Build.VERSION.RELEASE },
                    R.string.control_version to { BuildConfig.VERSION_NAME },
                    R.string.control_heap to { bytes("heapUsedBytes") },
                    R.string.control_resolution to { info.optInt("screenWidth").toString() + " × " + info.optInt("screenHeight") },
                    R.string.control_cache to { bytes("cacheBytes") },
                    R.string.control_pending to { info.optInt("pendingPlays").toString() },
                    R.string.control_uptime to { (info.optLong("uptimeSeconds") / 3600).toString() + " h" },
                    R.string.control_cpu to { String.format(Locale.getDefault(), "%.1f%%", info.optDouble("processCpuPercent", 0.0)) }
                ))
                gap(content, 16)
                content.addView(action(label(R.string.control_refresh)) { refreshValues() })
                gap(content, 8)
                content.addView(action(label(R.string.control_logs)) { page = 5; renderPage() })
            }
            4 -> {
                heading(R.string.control_maintenance)
                val note = textView(label(R.string.control_update_hint), 14f, muted)
                val update = action(label(R.string.control_update)) { maintenance(PlayerMaintenance.UPDATE) }
                content.addView(update)
                values.add(update to { label(if (info.optBoolean("updateReady")) R.string.control_install else R.string.control_update) })
                gap(content, 8)
                content.addView(note)
                values.add(note to { label(info.optInt("updateStatus", R.string.control_update_hint)) })
                gap(content, 16)
                val confirmBox = column().apply { visibility = View.GONE; background = shape(panel, 16, border); pad(this, 16) }
                val warning = textView("", 15f, text)
                var pending: PlayerMaintenance? = null
                fun ask(action: PlayerMaintenance, message: Int) {
                    pending = action
                    warning.text = label(message)
                    confirmBox.visibility = View.VISIBLE
                    scroll.post { scroll.smoothScrollTo(0, confirmBox.bottom) }
                }
                content.addView(action(label(R.string.control_cache_clear)) { ask(PlayerMaintenance.CLEAR_CACHE, R.string.control_cache_warning) })
                gap(content, 8)
                content.addView(action(label(R.string.control_reconfigure)) { ask(PlayerMaintenance.RECONFIGURE, R.string.control_reconfigure_warning) })
                gap(content, 8)
                content.addView(action(label(R.string.control_device_settings)) { close(); maintenance(PlayerMaintenance.DEVICE_SETTINGS) })
                gap(content, 8)
                content.addView(action(label(R.string.control_exit)) { ask(PlayerMaintenance.EXIT, R.string.control_exit_warning) })
                gap(content, 10)
                confirmBox.addView(warning)
                gap(confirmBox, 12)
                confirmBox.addView(action(label(R.string.control_confirm)) {
                    pending?.let { close(); maintenance(it) }
                    pending = null
                })
                gap(confirmBox, 8)
                confirmBox.addView(action(label(R.string.control_cancel)) { pending = null; confirmBox.visibility = View.GONE })
                content.addView(confirmBox)
            }
            5 -> {
                heading(R.string.control_logs, R.string.control_logs_hint)
                content.addView(action(label(R.string.control_back_logs)) { page = 3; renderPage() })
                gap(content, 8)
                content.addView(action(label(R.string.control_refresh)) { renderPage() })
                gap(content, 8)
                val warning = column().apply { visibility = View.GONE }
                content.addView(action(label(R.string.control_clear_logs)) { warning.visibility = View.VISIBLE })
                warning.addView(textView(label(R.string.control_clear_logs_warning), 14f, muted))
                warning.addView(action(label(R.string.control_confirm)) { PlayerLog.clear(); renderPage() })
                warning.addView(action(label(R.string.control_cancel)) { warning.visibility = View.GONE })
                content.addView(warning)
                gap(content, 12)
                val logs = PlayerLog.snapshot()
                if (logs.isEmpty()) content.addView(textView(label(R.string.control_logs_empty), 15f, muted))
                logs.forEach { entry ->
                    content.addView(textView(entry, 13f, text).apply {
                        background = shape(panel, 8, border)
                        pad(this, 10, 8)
                    })
                    gap(content, 5)
                }
            }
        }
        scroll.scrollTo(0, 0)
        val firstAction = content.getFocusables(View.FOCUS_DOWN).firstOrNull { it.id != View.NO_ID }
        nav.forEach { it.nextFocusDownId = firstAction?.id ?: it.id }
        refreshValues()
    }

    fun show() {
        if (dialog?.isShowing == true || activity.isFinishing) return
        val metrics = activity.resources.displayMetrics
        val width = minOf(metrics.widthPixels - dp(24), dp(940)).coerceAtLeast(dp(240))
        val height = minOf((metrics.heightPixels * .90f).toInt(), dp(700))
        wide = width >= dp(500)
        page = 0
        values.clear()
        nav.clear()
        val windowDialog = object : Dialog(activity) {
            override fun onBackPressed() {
                if (page == 5) { page = 3; renderPage() } else super.onBackPressed()
            }
        }
        windowDialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val root = column().apply {
            background = shape(bg, 22, border)
            pad(this, if (wide) 22 else 12, 16)
        }
        val header = row()
        val titles = column()
        titles.addView(textView(label(R.string.control_center), if (wide) 22f else 18f, text, true))
        if (wide) {
            gap(titles, 4)
            titles.addView(textView(label(R.string.control_subtitle), 13f, muted))
        }
        header.addView(titles, LinearLayout.LayoutParams(0, -2, 1f))
        status = textView("", 13f, green, true).apply { pad(this, 12, 6) }
        online = textView("", 13f, muted, true).apply { pad(this, 12, 6) }
        if (wide) {
            header.addView(status)
            gap(header, 8)
            header.addView(online)
            gap(header, 12)
        }
        val close = action("×") { close() }.apply {
            textSize = 24f
            contentDescription = label(R.string.control_close)
        }
        header.addView(close, LinearLayout.LayoutParams(dp(46), dp(46)))
        root.addView(header)
        gap(root, 12)
        if (!wide) {
            val statusRow = row()
            statusRow.addView(status)
            gap(statusRow, 8)
            statusRow.addView(online)
            root.addView(statusRow)
            gap(root, 12)
        }
        val tabs = row()
        val names = listOf(R.string.control_overview, R.string.control_playback, R.string.control_display, R.string.control_diagnostics, R.string.control_maintenance)
        val icons = listOf(R.drawable.control_overview, R.drawable.control_playback, R.drawable.control_display, R.drawable.control_diagnostics, R.drawable.control_maintenance)
        names.forEachIndexed { index, id ->
            val v = action(label(id), index == 0) { page = index; renderPage() }.apply {
                isFocusableInTouchMode = true
                textSize = if (wide) 14f else 11f
                pad(this, if (wide) 8 else 2, 8)
                if (width >= dp(820)) {
                    val icon = activity.getDrawable(icons[index])?.mutate()
                    icon?.setBounds(0, 0, dp(18), dp(18))
                    setCompoundDrawablesRelative(icon, null, null, null)
                    compoundDrawablePadding = dp(5)
                }
            }
            nav.add(v)
            tabs.addView(v, LinearLayout.LayoutParams(0, dp(46), 1f))
            if (index < names.lastIndex) gap(tabs, if (wide) 8 else 4)
        }
        nav.forEachIndexed { index, view ->
            view.nextFocusLeftId = nav[(index - 1).coerceAtLeast(0)].id
            view.nextFocusRightId = nav[(index + 1).coerceAtMost(nav.lastIndex)].id
            view.nextFocusUpId = close.id
        }
        close.nextFocusDownId = nav.first().id
        root.addView(tabs)
        gap(root, 14)
        content = column().apply { pad(this, 2, 2) }
        scroll = ScrollView(activity).apply {
            isFillViewport = false
            isFocusable = false
            addView(content)
        }
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        renderPage()
        windowDialog.setContentView(root)
        windowDialog.setOnKeyListener { _, key, event ->
            val index = nav.indexOfFirst { it.hasFocus() }
            if (index < 0) false else {
                val target = when (key) {
                    KeyEvent.KEYCODE_DPAD_LEFT -> (index - 1).coerceAtLeast(0)
                    KeyEvent.KEYCODE_DPAD_RIGHT -> (index + 1).coerceAtMost(nav.lastIndex)
                    else -> -1
                }
                val select = key == KeyEvent.KEYCODE_DPAD_CENTER || key == KeyEvent.KEYCODE_ENTER || key == KeyEvent.KEYCODE_NUMPAD_ENTER
                if (target < 0 && !select) false else {
                    if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                        if (select) nav[index].performClick() else nav[target].requestFocus()
                    }
                    true
                }
            }
        }
        windowDialog.setOnDismissListener {
            handler.removeCallbacks(tick)
            values.clear()
            bars.clear()
            nav.clear()
            dialog = null
        }
        dialog = windowDialog
        windowDialog.show()
        windowDialog.window?.apply {
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
            setLayout(width, height)
            addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            setDimAmount(.65f)
            decorView.systemUiVisibility = activity.window.decorView.systemUiVisibility
        }
        handler.postDelayed(tick, 4000)
        nav.firstOrNull()?.requestFocus()
        windowDialog.window?.decorView?.post { nav.firstOrNull()?.requestFocus() }
    }

    fun close() { dialog?.dismiss(); dialog = null }
}
