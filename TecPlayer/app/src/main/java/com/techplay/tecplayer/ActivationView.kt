package com.techplay.tecplayer

import android.app.Activity
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Pairing screen shared by TV and tablet. The code is always supplied by the server. */
class ActivationView(private val activity: Activity) : FrameLayout(activity) {
    var activationCode: String? = null
        private set
    private var online = false
    private var body: LinearLayout? = null
    private val backgroundColor = Color.rgb(9, 18, 31)
    private val panel = Color.rgb(20, 34, 52)
    private val border = Color.rgb(48, 68, 90)
    private val accent = Color.rgb(91, 193, 255)
    private val white = Color.rgb(239, 246, 255)
    private val muted = Color.rgb(159, 180, 201)
    private fun dp(n: Int) = (n * resources.displayMetrics.density + .5f).toInt()
    private fun column() = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
    private fun row() = LinearLayout(activity).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
    private fun gap(parent: LinearLayout, size: Int) {
        val horizontal = parent.orientation == LinearLayout.HORIZONTAL
        parent.addView(View(activity), if (horizontal) dp(size) else 1, if (horizontal) 1 else dp(size))
    }
    private fun box(color: Int, radius: Int, stroke: Int = color) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat(); setStroke(dp(1), stroke)
    }
    private fun label(id: Int) = activity.getString(id)
    private fun text(value: String, size: Float, color: Int, bold: Boolean = false) = TextView(activity).apply {
        text = value; textSize = size; setTextColor(color); includeFontPadding = false
        if (bold) typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    }

    init { setBackgroundColor(backgroundColor) }

    fun update(code: String?, connected: Boolean) {
        if (activationCode == code && online == connected && body != null) return
        activationCode = code
        online = connected
        rebuild()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w != oldw || h != oldh) post { if (width > 0 && height > 0) rebuild() }
    }

    private fun rebuild() {
        if (width <= 0 || height <= 0) return
        removeAllViews()
        val wide = width / resources.displayMetrics.density >= 700
        val scroll = ScrollView(activity).apply {
            isFillViewport = true
            isVerticalScrollBarEnabled = false
        }
        val center = column().apply {
            gravity = Gravity.CENTER
            val p = dp(if (wide) 28 else 18)
            setPadding(p, p, p, p)
        }
        val layout = if (wide) row() else column()
        val maxWidth = dp(1100).coerceAtMost((width - dp(if (wide) 56 else 36)).coerceAtLeast(dp(200)))
        center.addView(layout, LinearLayout.LayoutParams(maxWidth, -2))
        body = layout
        val visual = column().apply { gravity = Gravity.CENTER_VERTICAL }
        visual.addView(text(label(R.string.activation_eyebrow), 13f, accent, true))
        gap(visual, 10)
        visual.addView(text(label(R.string.activation_title), if (wide) 32f else 24f, white, true))
        gap(visual, 8)
        visual.addView(text(label(R.string.activation_intro), 16f, muted))
        gap(visual, 12)
        visual.addView(ScreenIllustration(activity), LinearLayout.LayoutParams(-1, dp(if (wide) 250 else 140)))
        if (wide) layout.addView(visual, LinearLayout.LayoutParams(0, -2, 1f))
        else layout.addView(visual, LinearLayout.LayoutParams(-1, -2))
        gap(layout, if (wide) 28 else 14)

        val card = column().apply {
            background = box(panel, 22, border)
            val p = dp(if (wide) 24 else 16)
            setPadding(p, p, p, p)
        }
        val status = text(label(if (online) R.string.activation_connected else R.string.activation_connecting),
            13f, if (online) Color.rgb(98, 224, 172) else Color.rgb(255, 193, 107), true).apply {
            background = box(Color.rgb(27, 47, 62), 20, border)
            setPadding(dp(12), dp(7), dp(12), dp(7))
        }
        card.addView(status, LinearLayout.LayoutParams(-2, -2))
        gap(card, 20)
        card.addView(text(label(R.string.activation_code_label), 15f, muted, true))
        gap(card, 10)
        val codeRow = row().apply { gravity = Gravity.CENTER }
        val code = activationCode
        for (index in 0 until 6) {
            if (index > 0) gap(codeRow, if (index == 3) 12 else 4)
            val digit = text(code?.get(index)?.toString() ?: "—", if (wide) 30f else 26f, white, true).apply {
                gravity = Gravity.CENTER
                background = box(Color.rgb(12, 24, 39), 10, Color.rgb(65, 95, 123))
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }
            codeRow.addView(digit, LinearLayout.LayoutParams(0, dp(54), 1f))
        }
        codeRow.contentDescription = code?.toCharArray()?.joinToString(" ") ?: label(R.string.activation_waiting_code)
        card.addView(codeRow)
        gap(card, 18)
        card.addView(text(label(R.string.activation_steps), 17f, white, true))
        val steps = listOf(R.string.activation_step_one, R.string.activation_step_two, R.string.activation_step_three)
        steps.forEachIndexed { index, id ->
            gap(card, 10)
            val line = row()
            line.addView(text("${index + 1}", 14f, accent, true).apply {
                gravity = Gravity.CENTER; background = box(Color.rgb(29, 57, 78), 16)
            }, dp(30), dp(30))
            gap(line, 10)
            line.addView(text(label(id), 15f, white), LinearLayout.LayoutParams(0, -2, 1f))
            card.addView(line)
        }
        gap(card, 14)
        card.addView(text(label(R.string.activation_auto), 13f, muted))
        if (wide) layout.addView(card, LinearLayout.LayoutParams(0, -2, 1f))
        else layout.addView(card, LinearLayout.LayoutParams(-1, -2))
        scroll.addView(center)
        addView(scroll, LayoutParams(-1, -1))
    }

    /** Decorative illustration of a screen paired with a server. */
    private class ScreenIllustration(activity: Activity) : View(activity) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        private fun fill(c: Int) { paint.style = Paint.Style.FILL; paint.shader = null; paint.color = c }
        private fun stroke(c: Int, width: Float) {
            paint.style = Paint.Style.STROKE; paint.shader = null; paint.color = c
            paint.strokeWidth = width; paint.strokeCap = Paint.Cap.ROUND
        }
        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            val scale = minOf(width / 420f, height / 230f)
            canvas.save()
            canvas.translate((width - 420 * scale) / 2, (height - 230 * scale) / 2)
            canvas.scale(scale, scale)
            fill(Color.rgb(17, 34, 52))
            canvas.drawRoundRect(0f, 0f, 420f, 230f, 22f, 22f, paint)
            fill(Color.WHITE)
            paint.shader = LinearGradient(55f, 25f, 345f, 180f,
                Color.rgb(32, 77, 112), Color.rgb(16, 37, 64), Shader.TileMode.CLAMP)
            canvas.drawRoundRect(54f, 23f, 350f, 174f, 14f, 14f, paint)
            stroke(Color.rgb(84, 156, 200), 2f)
            canvas.drawRoundRect(54f, 23f, 350f, 174f, 14f, 14f, paint)
            stroke(Color.rgb(68, 111, 145), 4f)
            canvas.drawLine(202f, 176f, 202f, 194f, paint)
            canvas.drawLine(160f, 195f, 244f, 195f, paint)
            fill(Color.rgb(29, 80, 115))
            canvas.drawCircle(202f, 98f, 34f, paint)
            stroke(Color.rgb(91, 193, 255), 2f)
            canvas.drawCircle(202f, 98f, 34f, paint)
            fill(Color.rgb(128, 216, 255))
            val play = Path().apply { moveTo(194f, 81f); lineTo(221f, 98f); lineTo(194f, 115f); close() }
            canvas.drawPath(play, paint)
            fill(Color.rgb(28, 62, 78))
            canvas.drawCircle(351f, 172f, 20f, paint)
            stroke(Color.rgb(91, 193, 255), 2.5f)
            canvas.drawArc(339f, 162f, 363f, 184f, 220f, 100f, false, paint)
            canvas.drawArc(344f, 168f, 358f, 182f, 220f, 100f, false, paint)
            fill(Color.rgb(91, 193, 255))
            canvas.drawCircle(351f, 177f, 2.5f, paint)
            canvas.restore()
        }
        init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }
    }
}
