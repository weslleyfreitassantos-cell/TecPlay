package com.techplay.tecplayer

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.GregorianCalendar

class ItemScheduleTest {
    // 14/12/2026 é uma segunda-feira (dia 1); 13/12/2026 é domingo (dia 0).
    private fun at(day: Int, hour: Int, minute: Int = 0): Calendar = GregorianCalendar(2026, Calendar.DECEMBER, day, hour, minute)

    @Test fun withoutRulesItAlwaysPlays() = assertTrue(ItemSchedule().isActive(at(14, 3)))

    @Test fun dateRangeIncludesBothEnds() {
        val rule = ItemSchedule(startDate = "2026-12-14", endDate = "2026-12-15")
        assertFalse(rule.isActive(at(13, 23, 59)))
        assertTrue(rule.isActive(at(14, 0)))
        assertTrue(rule.isActive(at(15, 23, 59)))
        assertFalse(rule.isActive(at(16, 0)))
    }

    @Test fun weekDays() {
        val weekdays = ItemSchedule(days = setOf(1, 2, 3, 4, 5))
        assertTrue(weekdays.isActive(at(14, 12)))
        assertFalse(weekdays.isActive(at(13, 12)))
    }

    @Test fun timeWindowStartsIncludedAndEndsExcluded() {
        val lunch = ItemSchedule(startTime = "11:00", endTime = "14:00")
        assertFalse(lunch.isActive(at(14, 10, 59)))
        assertTrue(lunch.isActive(at(14, 11)))
        assertTrue(lunch.isActive(at(14, 13, 59)))
        assertFalse(lunch.isActive(at(14, 14)))
    }

    @Test fun onlyStartOrOnlyEnd() {
        assertTrue(ItemSchedule(startTime = "18:00").isActive(at(14, 23, 59)))
        assertFalse(ItemSchedule(startTime = "18:00").isActive(at(14, 17)))
        assertTrue(ItemSchedule(endTime = "08:00").isActive(at(14, 0)))
        assertFalse(ItemSchedule(endTime = "08:00").isActive(at(14, 8)))
    }

    @Test fun windowCrossingMidnightBelongsToTheDayItStarted() {
        val mondayNight = ItemSchedule(days = setOf(1), startTime = "22:00", endTime = "02:00")
        assertTrue(mondayNight.isActive(at(14, 23)))
        assertTrue(mondayNight.isActive(at(15, 1)))
        assertFalse(mondayNight.isActive(at(14, 1)))
        assertFalse(mondayNight.isActive(at(15, 3)))
        assertTrue(ItemSchedule(endDate = "2026-12-14", startTime = "22:00", endTime = "02:00").isActive(at(15, 1)))
    }

    @Test fun dayNamesAndNumericDaysAreSupported() {
        assertTrue(ItemSchedule.dayIndex("mon") == 1)
        assertTrue(ItemSchedule.dayIndex("Sun") == 0)
        assertTrue(ItemSchedule.dayIndex("6") == 6)
        assertTrue(ItemSchedule.dayIndex("invalid") == null)
    }
    @Test fun dailyOvernightWindowUsesItsStartingDay() {
        val rule = ItemSchedule(
            startDate = "2026-12-14", endDate = "2026-12-14", days = setOf(1),
            daySchedules = mapOf(1 to listOf(ItemSchedule.TimeWindow("22:00", "02:00")))
        )
        assertFalse(rule.isActive(at(14, 1)))
        assertTrue(rule.isActive(at(14, 23)))
        assertTrue(rule.isActive(at(15, 1)))
        assertFalse(rule.isActive(at(15, 2)))
    }

    @Test fun nullLiteralsFromOrgJsonNeverBlockPlayback() {
        val rule = ItemSchedule(
            startDate = "null",
            endDate = "null",
            days = emptySet(),
            startTime = "null",
            endTime = "null"
        )
        assertTrue(rule.isActive(at(14, 10)))
    }

    @Test fun emptyDaysPreservesDateAndTimeRules() {
        val rule = ItemSchedule(
            startDate = "2026-12-14",
            endDate = "2026-12-16",
            days = emptySet(),
            startTime = "09:00",
            endTime = "18:00"
        )
        assertTrue(rule.isActive(at(15, 12)))
        assertFalse(rule.isActive(at(15, 20)))
        assertFalse(rule.isActive(at(17, 12)))
    }

    @Test fun daySchedulesWithNullEndTimePlayUntilMidnight() {
        val rule = ItemSchedule(
            startDate = "null",
            endDate = "null",
            days = emptySet(),
            daySchedules = mapOf(1 to listOf(ItemSchedule.TimeWindow("14:00", "null")))
        )
        assertFalse(rule.isActive(at(14, 13, 59)))
        assertTrue(rule.isActive(at(14, 14, 0)))
        assertTrue(rule.isActive(at(14, 23, 59)))
        assertFalse(rule.isActive(at(15, 15, 0)))
    }
}
