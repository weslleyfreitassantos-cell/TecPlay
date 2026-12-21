package com.techplay.tecplayer

import java.util.Calendar

/** Quando uma mídia pode aparecer. Campos vazios não restringem. Dias: 0 = domingo. */
data class ItemSchedule(
    val startDate: String = "",
    val endDate: String = "",
    val days: Set<Int> = emptySet(),
    val startTime: String = "",
    val endTime: String = "",
    val daySchedules: Map<Int, List<TimeWindow>> = emptyMap()
) {
    companion object {
        fun dayIndex(value: String): Int? = when (value.trim().lowercase(java.util.Locale.ROOT)) {
            "sun" -> 0
            "mon" -> 1
            "tue" -> 2
            "wed" -> 3
            "thu" -> 4
            "fri" -> 5
            "sat" -> 6
            else -> value.toIntOrNull()?.takeIf { it in 0..6 }
        }
    }
    data class TimeWindow(val startTime: String = "", val endTime: String = "")

    fun isActive(now: Calendar): Boolean {
        val minute = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)
        for (offset in 0..1) {
            val day = now.clone() as Calendar
            day.add(Calendar.DAY_OF_MONTH, -offset)
            val ruleDay = day.get(Calendar.DAY_OF_WEEK) - 1
            if (days.isNotEmpty() && ruleDay !in days) continue
            val date = "%04d-%02d-%02d".format(day.get(Calendar.YEAR), day.get(Calendar.MONTH) + 1, day.get(Calendar.DAY_OF_MONTH))
            if (startDate.isNotEmpty() && date < startDate) continue
            if (endDate.isNotEmpty() && date > endDate) continue
            val windows = if (daySchedules.isEmpty()) listOf(TimeWindow(startTime, endTime)) else daySchedules[ruleDay].orEmpty()
            for (window in windows) {
                val start = minutes(window.startTime) ?: 0
                val end = minutes(window.endTime) ?: 24 * 60
                val active = if (offset == 0) {
                    minute >= start && (start > end || minute < end)
                } else {
                    start > end && minute < end
                }
                if (active) return true
            }
        }
        return false
    }

    private fun minutes(time: String): Int? {
        val parts = time.split(":")
        if (parts.size != 2) return null
        return (parts[0].toIntOrNull() ?: return null) * 60 + (parts[1].toIntOrNull() ?: return null)
    }
}
