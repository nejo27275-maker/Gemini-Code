package br.com.minhaia.camera

/**
 * Detector simples de mudança entre quadros. Recebe uma grade pequena de luminância;
 * não guarda imagens, apenas a amostra anterior em memória.
 */
class FrameMotionDetector(
    private val meanDifferenceThreshold: Int = 18,
    private val changedPixelRatioThreshold: Float = 0.08f
) {
    private var previous: ByteArray? = null

    @Synchronized
    fun detect(current: ByteArray): Boolean {
        val old = previous
        previous = current.copyOf()
        if (old == null || old.size != current.size || current.isEmpty()) return false

        var totalDifference = 0L
        var changed = 0
        for (index in current.indices) {
            val before = old[index].toInt() and 0xff
            val after = current[index].toInt() and 0xff
            val difference = kotlin.math.abs(after - before)
            totalDifference += difference
            if (difference >= meanDifferenceThreshold) changed++
        }
        val mean = totalDifference.toDouble() / current.size
        val ratio = changed.toFloat() / current.size
        return mean >= meanDifferenceThreshold && ratio >= changedPixelRatioThreshold
    }

    @Synchronized
    fun reset() {
        previous = null
    }
}
