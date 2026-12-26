package com.techplay.tecplayer

import android.content.Context
import android.graphics.Canvas
import android.os.SystemClock
import android.view.View
import android.widget.TextView

/** Draws a single continuous line at a steady, readable speed, pausing automatically when hidden. */
internal class ScrollingBannerView(context: Context) : TextView(context) {
    private var startedAt = 0L
    private var tickerPaused = false

    fun setTickerPaused(paused: Boolean) {
        if (tickerPaused == paused) return
        tickerPaused = paused
        if (!paused && isAttachedToWindow && windowVisibility == View.VISIBLE) {
            postInvalidateOnAnimation()
        }
    }

    override fun onDraw(canvas: Canvas) {
        val line = text?.toString().orEmpty()
        val availableHeight = height - paddingTop - paddingBottom
        if (line.isEmpty() || availableHeight <= 0) return
        paint.color = currentTextColor
        val length = paint.measureText(line)
        if (length <= 0f) return
        val now = SystemClock.uptimeMillis()
        if (startedAt == 0L) startedAt = now
        val speed = textSize * 1.65f
        val offset = ((now - startedAt) / 1000f * speed) % length
        val baseline = paddingTop + (availableHeight - paint.ascent() - paint.descent()) / 2f
        val save = canvas.save()
        canvas.clipRect(paddingLeft.toFloat(), paddingTop.toFloat(), (width - paddingRight).toFloat(), (height - paddingBottom).toFloat())
        var x = paddingLeft - offset
        while (x < width - paddingRight) {
            canvas.drawText(line, x, baseline, paint)
            x += length
        }
        canvas.restoreToCount(save)
        if (!tickerPaused && isAttachedToWindow && windowVisibility == View.VISIBLE) {
            postInvalidateOnAnimation()
        }
    }

    override fun onVisibilityChanged(changedView: View, visibility: Int) {
        super.onVisibilityChanged(changedView, visibility)
        if (visibility == View.VISIBLE && !tickerPaused && isAttachedToWindow) {
            postInvalidateOnAnimation()
        }
    }

    override fun onDetachedFromWindow() {
        startedAt = 0L
        super.onDetachedFromWindow()
    }
}
