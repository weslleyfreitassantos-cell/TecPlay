package com.techplay.tecplayer

import java.util.Calendar

/** Quando uma mídia pode aparecer. Campos vazios não restringem. Dias: 0 = domingo. */
data class ItemSchedule(
    val startDate: String = "",
    val endDate: String = "",
    val days: Set<Int> = emptySet(),
    val startTime: String = "",
    val endTime: String = ""
) {
    fun isActive(now: Calendar): Boolean {
        val minute = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)
        val start = minutes(startTime) ?: 0
        val end = minutes(endTime) ?: 24 * 60
        // Janela que passa da meia-noite (22:00 às 02:00): de madrugada vale o dia em que começou.
        val overnight = start > end
        val inWindow = if (overnight) minute >= start || minute < end else minute >= start && minute < end
        if (!inWindow) return false
        val day = now.clone() as Calendar
        if (overnight && minute < end) day.add(Calendar.DAY_OF_MONTH, -1)
        val date = "%04d-%02d-%02d".format(day.get(Calendar.YEAR), day.get(Calendar.MONTH) + 1, day.get(Calendar.DAY_OF_MONTH))
        if (startDate.isNotEmpty() && date < startDate) return false
        if (endDate.isNotEmpty() && date > endDate) return false
        return days.isEmpty() || (day.get(Calendar.DAY_OF_WEEK) - 1) in days
    }

    private fun minutes(time: String): Int? {
        val parts = time.split(":")
        if (parts.size != 2) return null
        return (parts[0].toIntOrNull() ?: return null) * 60 + (parts[1].toIntOrNull() ?: return null)
    }
}
