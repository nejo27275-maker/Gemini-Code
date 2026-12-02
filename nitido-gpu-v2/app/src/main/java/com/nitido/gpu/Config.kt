package com.nitido.gpu

import android.content.Context

data class RenderConfig(
    val resolutionScale: Float = 0.85f,
    val sharpness: Float = 0.12f,
    val adaptiveQuality: Boolean = true
) {
    fun save(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putFloat("resolutionScale", resolutionScale.coerceIn(0.55f, 1.0f))
            .putFloat("sharpness", sharpness.coerceIn(0.0f, 0.65f))
            .putBoolean("adaptiveQuality", adaptiveQuality)
            .apply()
    }

    companion object {
        private const val PREFS = "nitido_gpu_pro"

        fun load(context: Context): RenderConfig {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            return RenderConfig(
                resolutionScale = prefs.getFloat("resolutionScale", 0.85f).coerceIn(0.55f, 1.0f),
                sharpness = prefs.getFloat("sharpness", 0.12f).coerceIn(0.0f, 0.65f),
                adaptiveQuality = prefs.getBoolean("adaptiveQuality", true)
            )
        }
    }
}
