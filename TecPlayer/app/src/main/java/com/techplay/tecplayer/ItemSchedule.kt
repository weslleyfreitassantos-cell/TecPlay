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
        fun sanitizeField(value: String?): String {
            val trimmed = value?.trim().orEmpty()
            return if (trimmed.isEmpty() || trimmed.equals("null", ignoreCase = true) || trimmed.equals("undefined", ignoreCase = true)) "" else trimmed
        }

        fun dayIndex(value: String?): Int? {
            val clean = sanitizeField(value).lowercase(java.util.Locale.ROOT)
            if (clean.isEmpty()) return null
            return when (clean) {
                "sun", "sunday", "dom", "domingo" -> 0
                "mon", "monday", "seg", "segunda" -> 1
                "tue", "tuesday", "ter", "terca", "terça" -> 2
                "wed", "wednesday", "qua", "quarta" -> 3
                "thu", "thursday", "qui", "quinta" -> 4
                "fri", "friday", "sex", "sexta" -> 5
                "sat", "saturday", "sab", "sáb", "sabado", "sábado" -> 6
                else -> clean.toIntOrNull()?.takeIf { it in 0..6 }
            }
        }
    }
    data class TimeWindow(val startTime: String = "", val endTime: String = "")

    fun isActive(now: Calendar): Boolean {
        val cleanStartDate = sanitizeField(startDate)
        val cleanEndDate = sanitizeField(endDate)
        val cleanStartTime = sanitizeField(startTime)
        val cleanEndTime = sanitizeField(endTime)
        val minute = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)
        for (offset in 0..1) {
            val day = now.clone() as Calendar
            day.add(Calendar.DAY_OF_MONTH, -offset)
            val ruleDay = day.get(Calendar.DAY_OF_WEEK) - 1
            if (days.isNotEmpty() && ruleDay !in days) continue
            val date = "%04d-%02d-%02d".format(day.get(Calendar.YEAR), day.get(Calendar.MONTH) + 1, day.get(Calendar.DAY_OF_MONTH))
            if (cleanStartDate.isNotEmpty() && date < cleanStartDate) continue
            if (cleanEndDate.isNotEmpty() && date > cleanEndDate) continue
            val windows = if (daySchedules.isEmpty()) listOf(TimeWindow(cleanStartTime, cleanEndTime)) else daySchedules[ruleDay].orEmpty()
            for (window in windows) {
                val start = minutes(sanitizeField(window.startTime)) ?: 0
                val end = minutes(sanitizeField(window.endTime)) ?: 24 * 60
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
