package br.com.minhaia.camera

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FrameMotionDetectorTest {
    @Test fun firstFrameOnlySeedsTheComparison() {
        val detector = FrameMotionDetector()
        assertFalse(detector.detect(ByteArray(64) { 20 }))
    }

    @Test fun identicalFramesDoNotTriggerMotion() {
        val detector = FrameMotionDetector()
        val frame = ByteArray(64) { 40 }
        detector.detect(frame)
        assertFalse(detector.detect(frame))
    }

    @Test fun substantialFrameChangeTriggersMotion() {
        val detector = FrameMotionDetector()
        detector.detect(ByteArray(64) { 10 })
        assertTrue(detector.detect(ByteArray(64) { 100 }))
    }

    @Test fun resetRequiresANewBaselineFrame() {
        val detector = FrameMotionDetector()
        detector.detect(ByteArray(64) { 10 })
        detector.reset()
        assertFalse(detector.detect(ByteArray(64) { 200 }))
    }
}
