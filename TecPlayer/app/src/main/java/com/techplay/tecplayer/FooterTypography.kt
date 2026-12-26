package com.techplay.tecplayer

import android.graphics.Typeface
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.widget.TextView

internal fun applyFooterTypography(view: View, fontKey: String) {
    val family = when (fontKey) {
        "serif" -> "serif"
        "mono" -> "monospace"
        "condensed" -> "sans-serif-condensed"
        "rounded" -> "casual"
        "handwritten" -> "cursive"
        "bold" -> "sans-serif-black"
        "light" -> "sans-serif-light"
        "medium" -> "sans-serif-medium"
        else -> "sans-serif"
    }
    if (view is TextView) {
        val previous = view.typeface ?: Typeface.DEFAULT
        val base = Typeface.create(family, Typeface.NORMAL)
        view.typeface = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            Typeface.create(base, if (previous.isBold) maxOf(700, base.weight) else base.weight, previous.isItalic)
        } else {
            Typeface.create(base, previous.style)
        }
    } else if (view is ViewGroup) {
        for (i in 0 until view.childCount) applyFooterTypography(view.getChildAt(i), fontKey)
    }
}
