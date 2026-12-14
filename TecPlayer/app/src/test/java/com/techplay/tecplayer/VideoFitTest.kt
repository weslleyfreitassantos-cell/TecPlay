package com.techplay.tecplayer

import org.junit.Assert.assertEquals
import org.junit.Test

class VideoFitTest {
    private fun check(expectedX: Float, expectedY: Float, actual: Pair<Float, Float>) {
        assertEquals(expectedX, actual.first, 0.001f)
        assertEquals(expectedY, actual.second, 0.001f)
    }

    @Test fun sameShapeIsUntouched() = listOf("fill", "contain", "stretch").forEach { check(1f, 1f, videoScale(it, 640, 360, 1280, 720)) }

    // Área em pé (450x800) com vídeo deitado.
    @Test fun fillCropsTheSides() = check(3.1605f, 1f, videoScale("fill", 450, 800, 1280, 720))
    @Test fun containLeavesBands() = check(1f, 0.3164f, videoScale("contain", 450, 800, 1280, 720))
    @Test fun stretchUsesTheWholeArea() = check(1f, 1f, videoScale("stretch", 450, 800, 1280, 720))

    @Test fun unknownOptionMeansFill() = check(3.1605f, 1f, videoScale("", 450, 800, 1280, 720))
    @Test fun unknownSizeIsUntouched() = check(1f, 1f, videoScale("fill", 640, 360, 0, 0))
}
