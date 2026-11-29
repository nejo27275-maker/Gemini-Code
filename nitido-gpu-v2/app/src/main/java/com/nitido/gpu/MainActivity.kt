package com.nitido.gpu

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.opengl.GLSurfaceView
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.view.FrameMetrics
import android.view.Gravity
import android.view.View
import android.view.Window
import android.widget.Button
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.ScrollView
import android.widget.TextView
import java.util.ArrayDeque
import kotlin.math.roundToInt

private data class FrameSample(
    val totalMs: Float,
    val gpuMs: Float,
    val deadlineMs: Float
)

class MainActivity : Activity() {
    private lateinit var gpuPreview: GpuPreviewView
    private lateinit var statusText: TextView
    private lateinit var rendererText: TextView
    private lateinit var fpsText: TextView
    private lateinit var frameText: TextView
    private lateinit var gpuTimeText: TextView
    private lateinit var thermalText: TextView
    private lateinit var batteryText: TextView
    private lateinit var resolutionText: TextView
    private lateinit var sharpnessText: TextView
    private lateinit var benchmarkText: TextView
    private lateinit var imageText: TextView
    private lateinit var benchmarkButton: Button
    private lateinit var autoButton: Button
    private lateinit var previewButton: Button
    private lateinit var resolutionSeek: SeekBar
    private lateinit var sharpnessSeek: SeekBar

    private val mainHandler = Handler(Looper.getMainLooper())
    private val frameSamples = ArrayDeque<FrameSample>()
    private val benchmarkSamples = ArrayList<FrameSample>()
    private var benchmarkRunning = false
    private var benchmarkStartedNs = 0L
    private var benchmarkRunnable: Runnable? = null
    private var thermalListenerRegistered = false
    private var autoQuality = true
    private var previewRunning = true
    private var resolutionScale = 0.85f
    private var sharpness = 0.12f
    private var lastAutoAdjustmentNs = 0L
    private var latestThermalStatus = PowerManager.THERMAL_STATUS_NONE
    private var selectedBitmap: Bitmap? = null
    private val imagePickerRequest = 4301

    private val powerManager: PowerManager by lazy {
        getSystemService(PowerManager::class.java)
    }

    private val frameMetricsListener = Window.OnFrameMetricsAvailableListener { _, metrics, _ ->
        val totalNs = metrics.getMetric(FrameMetrics.TOTAL_DURATION)
        if (totalNs > 0L) {
            val gpuNs = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                metrics.getMetric(FrameMetrics.GPU_DURATION)
            } else {
                0L
            }
            val deadlineNs = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                metrics.getMetric(FrameMetrics.DEADLINE)
            } else {
                0L
            }
            val sample = FrameSample(
                totalMs = totalNs / 1_000_000f,
                gpuMs = if (gpuNs > 0L) gpuNs / 1_000_000f else 0f,
                deadlineMs = if (deadlineNs > 0L) deadlineNs / 1_000_000f else 0f
            )
            frameSamples.addLast(sample)
            while (frameSamples.size > 180) frameSamples.removeFirst()
            if (benchmarkRunning && benchmarkSamples.size < 2500) benchmarkSamples.add(sample)
            updateFrameTelemetry()
            adjustQualityIfNeeded()
        }
    }

    private val thermalListener = PowerManager.OnThermalStatusChangedListener { status ->
        runOnUiThread { applyThermalStatus(status) }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val saved = RenderConfig.load(this)
        resolutionScale = saved.resolutionScale
        sharpness = saved.sharpness
        autoQuality = saved.adaptiveQuality

        val scroll = ScrollView(this).apply {
            setBackgroundColor(Color.rgb(7, 12, 22))
            isFillViewport = true
        }
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(20), dp(18), dp(28))
        }
        scroll.addView(content)

        content.addView(text(
            "NÍTIDO GPU PRO",
            28f,
            Color.WHITE,
            bold = true
        ))
        content.addView(text(
            "ENGINE 3.0 · OPENGL ES · ADAPTIVE RENDERING",
            11f,
            Color.rgb(68, 220, 184),
            bold = true
        ).withTopMargin(5))
        content.addView(text(
            "Motor gráfico real para a prévia do próprio Nítido, com resolução interna ajustável, shader de nitidez e monitoramento de quadros.",
            14f,
            Color.rgb(190, 202, 220)
        ).withTopMargin(12))

        val previewCard = panel()
        previewCard.addView(text("PRÉVIA GRÁFICA EM TEMPO REAL", 12f, Color.rgb(105, 226, 195), true))
        gpuPreview = GpuPreviewView(
            this,
            onRendererReady = { info ->
                runOnUiThread {
                    rendererText.text = "GPU: ${info.renderer}\nFabricante: ${info.vendor}\nOpenGL: ${info.version}"
                    if (info.errorMessage == null) {
                        statusText.text = "Motor OpenGL ES 3.0 inicializado."
                    } else {
                        statusText.text = "Não foi possível iniciar o motor gráfico: ${info.errorMessage}"
                        gpuPreview.renderMode = GLSurfaceView.RENDERMODE_WHEN_DIRTY
                    }
                }
            },
            onStats = { stats ->
                runOnUiThread {
                    fpsText.text = "Render loop: ${stats.fps.roundToInt()} FPS"
                    statusText.text = "Renderizando em ${stats.renderWidth} × ${stats.renderHeight} (${(stats.scale * 100).roundToInt()}%)."
                }
            }
        )
        previewCard.addView(
            gpuPreview,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(230)
            ).apply { topMargin = dp(10) }
        )
        content.addView(previewCard.withTopMargin(18))

        val imageCard = panel()
        imageCard.addView(text("APRIMORAR IMAGEM", 13f, Color.rgb(105, 226, 195), true))
        imageText = text(
            "Nenhuma imagem selecionada. A cena animada serve como prévia do motor.",
            12f,
            Color.rgb(190, 202, 220)
        ).withTopMargin(8)
        imageCard.addView(imageText)
        val imageButtons = horizontalRow()
        imageButtons.addView(actionButton("ABRIR IMAGEM") { chooseImage() }, weightedParams())
        imageButtons.addView(actionButton("VOLTAR À CENA") { clearImage() }, weightedParams())
        imageCard.addView(imageButtons.withTopMargin(6))
        content.addView(imageCard.withTopMargin(14))

        val controlsCard = panel()
        controlsCard.addView(text("CONTROLES PRO", 13f, Color.rgb(105, 226, 195), true))
        resolutionText = text("", 13f, Color.WHITE, true).withTopMargin(12)
        controlsCard.addView(resolutionText)
        resolutionSeek = SeekBar(this).apply {
            max = 100
            progress = scaleToProgress(resolutionScale)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                    if (fromUser) {
                        resolutionScale = progressToScale(progress)
                        applyQuality(save = true)
                    }
                }
                override fun onStartTrackingTouch(seekBar: SeekBar?) = Unit
                override fun onStopTrackingTouch(seekBar: SeekBar?) = Unit
            })
        }
        controlsCard.addView(resolutionSeek)

        sharpnessText = text("", 13f, Color.WHITE, true).withTopMargin(8)
        controlsCard.addView(sharpnessText)
        sharpnessSeek = SeekBar(this).apply {
            max = 100
            progress = (sharpness / 0.65f * 100f).roundToInt()
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                    if (fromUser) {
                        sharpness = progress / 100f * 0.65f
                        applyQuality(save = true)
                    }
                }
                override fun onStartTrackingTouch(seekBar: SeekBar?) = Unit
                override fun onStopTrackingTouch(seekBar: SeekBar?) = Unit
            })
        }
        controlsCard.addView(sharpnessSeek)

        val presetRow = horizontalRow()
        presetRow.addView(actionButton("ECO") { applyPreset(0.62f, 0.08f) }, weightedParams())
        presetRow.addView(actionButton("EQUILÍBRIO") { applyPreset(0.85f, 0.14f) }, weightedParams())
        presetRow.addView(actionButton("PRO 100%") { applyPreset(1.0f, 0.18f) }, weightedParams())
        controlsCard.addView(presetRow.withTopMargin(8))

        val modeRow = horizontalRow()
        autoButton = actionButton("") { toggleAutoQuality() }
        previewButton = actionButton("") { togglePreview() }
        modeRow.addView(autoButton, weightedParams())
        modeRow.addView(previewButton, weightedParams())
        controlsCard.addView(modeRow.withTopMargin(4))
        content.addView(controlsCard.withTopMargin(14))

        val telemetryCard = panel()
        telemetryCard.addView(text("TELEMETRIA DO DISPOSITIVO", 13f, Color.rgb(105, 226, 195), true))
        statusText = text("Inicializando motor gráfico…", 12f, Color.WHITE).withTopMargin(10)
        rendererText = text("GPU: detectando…", 12f, Color.rgb(190, 202, 220)).withTopMargin(8)
        fpsText = text("Render loop: aguardando quadros", 12f, Color.WHITE).withTopMargin(8)
        frameText = text("Frame total: aguardando métricas", 12f, Color.WHITE).withTopMargin(6)
        gpuTimeText = text("Tempo GPU: disponível em Android 12 ou superior", 12f, Color.WHITE).withTopMargin(6)
        thermalText = text("Temperatura: consultando estado térmico", 12f, Color.WHITE).withTopMargin(6)
        batteryText = text("Bateria: consultando", 12f, Color.WHITE).withTopMargin(6)
        listOf(statusText, rendererText, fpsText, frameText, gpuTimeText, thermalText, batteryText).forEach {
            telemetryCard.addView(it)
        }
        content.addView(telemetryCard.withTopMargin(14))

        val benchmarkCard = panel()
        benchmarkCard.addView(text("BENCHMARK PRO · 15 SEGUNDOS", 13f, Color.rgb(105, 226, 195), true))
        benchmarkCard.addView(text(
            "Mede os quadros produzidos pela janela do Nítido e, quando o Android fornece o dado, o tempo de GPU informado pelo sistema.",
            12f,
            Color.rgb(190, 202, 220)
        ).withTopMargin(8))
        benchmarkText = text("Nenhum benchmark executado nesta sessão.", 12f, Color.WHITE).withTopMargin(8)
        benchmarkCard.addView(benchmarkText)
        benchmarkButton = actionButton("INICIAR BENCHMARK") { startBenchmark() }
        benchmarkCard.addView(benchmarkButton.withTopMargin(8))
        content.addView(benchmarkCard.withTopMargin(14))

        val limitsCard = panel()
        limitsCard.addView(text("ESCOPO E LIMITES", 12f, Color.rgb(105, 226, 195), true))
        limitsCard.addView(text(
            "O motor OpenGL renderiza e processa somente esta prévia dentro do Nítido. Android não permite que um app comum force clocks da GPU, aumente FPS de outros jogos ou substitua o pipeline gráfico de outros aplicativos. Nenhum root, serviço de acessibilidade, captura de tela ou permissão especial é necessário.",
            12f,
            Color.rgb(190, 202, 220)
        ).withTopMargin(8))
        content.addView(limitsCard.withTopMargin(14))

        setContentView(scroll)
        updateControlLabels()
        updateModeButtons()
        applyQuality(save = false)
        updateDeviceTelemetry()
        window.addOnFrameMetricsAvailableListener(frameMetricsListener, mainHandler)
    }

    private fun chooseImage() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "image/*"
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try {
            startActivityForResult(intent, imagePickerRequest)
        } catch (failure: Exception) {
            imageText.text = "Não foi possível abrir o seletor de imagens: ${failure.message ?: "erro"}"
        }
    }

    @Deprecated("Usa o seletor de documentos do Android para acesso pontual à imagem.")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != imagePickerRequest || resultCode != RESULT_OK) return
        val uri: Uri = data?.data ?: return
        imageText.text = "Carregando imagem em resolução segura…"

        Thread({
            val bitmap = try {
                val source = ImageDecoder.createSource(contentResolver, uri)
                ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
                    val maxDimension = 1600
                    val sourceWidth = info.size.width.coerceAtLeast(1)
                    val sourceHeight = info.size.height.coerceAtLeast(1)
                    val factor = minOf(
                        1.0f,
                        maxDimension.toFloat() / maxOf(sourceWidth, sourceHeight).toFloat()
                    )
                    decoder.setTargetSize(
                        (sourceWidth * factor).roundToInt().coerceAtLeast(1),
                        (sourceHeight * factor).roundToInt().coerceAtLeast(1)
                    )
                    decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                    decoder.setTargetColorSpace(android.graphics.ColorSpace.get(android.graphics.ColorSpace.Named.SRGB))
                }
            } catch (failure: Exception) {
                runOnUiThread {
                    imageText.text = "Falha ao abrir imagem: ${failure.message ?: "arquivo não suportado"}"
                }
                null
            }

            if (bitmap != null) {
                runOnUiThread {
                    if (isFinishing || isDestroyed) {
                        bitmap.recycle()
                    } else {
                        selectedBitmap = bitmap
                        gpuPreview.setSourceBitmap(bitmap)
                        imageText.text = "Imagem carregada: ${bitmap.width} × ${bitmap.height}. A imagem original não é alterada."
                        statusText.text = "Imagem transferida para o pipeline OpenGL ES."
                    }
                }
            }
        }, "nitido-image-decoder").apply { isDaemon = true }.start()
    }

    private fun clearImage() {
        selectedBitmap = null
        gpuPreview.setSourceBitmap(null)
        imageText.text = "Cena de demonstração do motor gráfico."
        statusText.text = "Prévia gráfica original restaurada."
    }

    override fun onResume() {
        super.onResume()
        if (::gpuPreview.isInitialized) gpuPreview.onResume()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && !thermalListenerRegistered) {
            powerManager.addThermalStatusListener(thermalListener)
            thermalListenerRegistered = true
            applyThermalStatus(powerManager.currentThermalStatus)
        }
        updateDeviceTelemetry()
    }

    override fun onPause() {
        if (thermalListenerRegistered && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            powerManager.removeThermalStatusListener(thermalListener)
            thermalListenerRegistered = false
        }
        if (::gpuPreview.isInitialized) gpuPreview.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        if (benchmarkRunnable != null) mainHandler.removeCallbacks(benchmarkRunnable!!)
        window.removeOnFrameMetricsAvailableListener(frameMetricsListener)
        super.onDestroy()
    }

    private fun applyPreset(scale: Float, sharpen: Float) {
        resolutionScale = scale
        sharpness = sharpen
        resolutionSeek.progress = scaleToProgress(scale)
        sharpnessSeek.progress = (sharpness / 0.65f * 100f).roundToInt()
        applyQuality(save = true)
    }

    private fun applyQuality(save: Boolean) {
        gpuPreview.gpuRenderer.setQuality(resolutionScale, sharpness)
        gpuPreview.requestRender()
        updateControlLabels()
        if (save) persistConfig()
    }

    private fun persistConfig() {
        RenderConfig(
            resolutionScale = resolutionScale,
            sharpness = sharpness,
            adaptiveQuality = autoQuality
        ).save(this)
    }

    private fun updateControlLabels() {
        resolutionText.text = "Resolução interna: ${(resolutionScale * 100f).roundToInt()}%"
        sharpnessText.text = "Nitidez do shader: ${(sharpness * 100f).roundToInt()}%"
    }

    private fun toggleAutoQuality() {
        autoQuality = !autoQuality
        persistConfig()
        updateModeButtons()
        statusText.text = if (autoQuality) {
            "Qualidade adaptativa ativada: ajuste gradual pelo tempo de quadro."
        } else {
            "Qualidade manual: a escala escolhida será mantida."
        }
    }

    private fun updateModeButtons() {
        if (::autoButton.isInitialized) {
            autoButton.text = if (autoQuality) "AUTO: LIGADO" else "AUTO: DESLIGADO"
        }
        if (::previewButton.isInitialized) {
            previewButton.text = if (previewRunning) "PAUSAR PRÉVIA" else "RETOMAR PRÉVIA"
        }
    }

    private fun togglePreview() {
        previewRunning = !previewRunning
        gpuPreview.renderMode = if (previewRunning) {
            GLSurfaceView.RENDERMODE_CONTINUOUSLY
        } else {
            GLSurfaceView.RENDERMODE_WHEN_DIRTY
        }
        if (previewRunning) gpuPreview.requestRender()
        updateModeButtons()
    }

    private fun startBenchmark() {
        if (benchmarkRunning) return
        benchmarkSamples.clear()
        benchmarkStartedNs = System.nanoTime()
        benchmarkRunning = true
        benchmarkButton.isEnabled = false
        benchmarkButton.text = "MEDINDO…"
        benchmarkText.text = "Coletando quadros por 15 segundos. Mantenha o app em primeiro plano."
        if (!previewRunning) togglePreview()

        val task = Runnable {
            benchmarkRunning = false
            val elapsedSeconds = ((System.nanoTime() - benchmarkStartedNs) / 1_000_000_000.0)
                .coerceAtLeast(0.1)
            val values = benchmarkSamples.toList()
            val frameTimes = values.map { it.totalMs }
            val p95 = percentile(frameTimes, 0.95f)
            val gpuTimes = values.map { it.gpuMs }.filter { it > 0f }
            val averageGpu = if (gpuTimes.isNotEmpty()) gpuTimes.average() else null
            val averageFps = values.size / elapsedSeconds
            val result = buildString {
                append("Resultado da janela: ")
                append(values.size)
                append(" quadros · ")
                append(String.format("%.1f FPS médio", averageFps))
                if (p95 != null) append(" · p95 total %.2f ms".format(p95))
                if (averageGpu != null) append(" · GPU média %.2f ms".format(averageGpu))
                else append(" · tempo GPU indisponível neste dispositivo/API")
                append(".")
            }
            benchmarkText.text = result
            benchmarkButton.isEnabled = true
            benchmarkButton.text = "EXECUTAR NOVAMENTE"
            benchmarkRunnable = null
        }
        benchmarkRunnable = task
        mainHandler.postDelayed(task, 15_000L)
    }

    private fun updateFrameTelemetry() {
        val values = frameSamples.toList()
        if (values.isEmpty()) return
        val total = values.map { it.totalMs }
        val average = total.average()
        val p95 = percentile(total, 0.95f)
        val missed = values.count { sample ->
            sample.deadlineMs > 0f && sample.totalMs > sample.deadlineMs
        }
        frameText.text = buildString {
            append("Janela do app: média %.2f ms".format(average))
            if (p95 != null) append(" · p95 %.2f ms".format(p95))
            if (values.any { it.deadlineMs > 0f }) {
                append(" · fora do prazo ")
                append((missed * 100f / values.size).roundToInt())
                append("%")
            }
        }
        val gpuValues = values.map { it.gpuMs }.filter { it > 0f }
        gpuTimeText.text = if (gpuValues.isNotEmpty()) {
            "GPU reportada pelo Android: média %.2f ms".format(gpuValues.average())
        } else {
            "Tempo de GPU: não fornecido pela telemetria desta versão do Android"
        }
    }

    private fun adjustQualityIfNeeded() {
        if (!autoQuality || frameSamples.size < 30 || !previewRunning) return
        val now = System.nanoTime()
        if (now - lastAutoAdjustmentNs < 3_000_000_000L) return
        lastAutoAdjustmentNs = now

        val p95 = percentile(frameSamples.map { it.totalMs }, 0.95f) ?: return
        val refreshRate = display?.refreshRate?.takeIf { it > 1f } ?: 60f
        val frameBudgetMs = 1000f / refreshRate
        val thermalConstrained = latestThermalStatus >= PowerManager.THERMAL_STATUS_MODERATE
        val nextScale = when {
            latestThermalStatus >= PowerManager.THERMAL_STATUS_SEVERE -> 0.55f
            thermalConstrained && resolutionScale > 0.65f -> resolutionScale - 0.05f
            p95 > frameBudgetMs * 1.12f -> resolutionScale - 0.05f
            p95 < frameBudgetMs * 0.78f -> resolutionScale + 0.025f
            else -> resolutionScale
        }.coerceIn(0.55f, 1.0f)

        if (kotlin.math.abs(nextScale - resolutionScale) >= 0.01f) {
            resolutionScale = nextScale
            resolutionSeek.progress = scaleToProgress(resolutionScale)
            applyQuality(save = true)
        }
    }

    private fun applyThermalStatus(status: Int) {
        latestThermalStatus = status
        val name = when (status) {
            PowerManager.THERMAL_STATUS_NONE -> "Normal"
            PowerManager.THERMAL_STATUS_LIGHT -> "Leve"
            PowerManager.THERMAL_STATUS_MODERATE -> "Moderado"
            PowerManager.THERMAL_STATUS_SEVERE -> "Alto"
            PowerManager.THERMAL_STATUS_CRITICAL -> "Crítico"
            PowerManager.THERMAL_STATUS_EMERGENCY -> "Emergência"
            PowerManager.THERMAL_STATUS_SHUTDOWN -> "Desligamento térmico"
            else -> "Desconhecido"
        }
        thermalText.text = "Estado térmico do Android: $name"
        if (status >= PowerManager.THERMAL_STATUS_SEVERE && resolutionScale > 0.55f) {
            resolutionScale = 0.55f
            if (::resolutionSeek.isInitialized) resolutionSeek.progress = scaleToProgress(resolutionScale)
            if (::gpuPreview.isInitialized) applyQuality(save = true)
        }
    }

    private fun updateDeviceTelemetry() {
        val manager = getSystemService(BatteryManager::class.java)
        val battery = manager?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
        batteryText.text = if (battery in 0..100) "Bateria: $battery%" else "Bateria: não informada pelo sistema"
        val refresh = display?.refreshRate?.takeIf { it > 1f } ?: 60f
        statusText.text = "Tela: ${refresh.roundToInt()} Hz · benchmark e telemetria limitados a esta janela."
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            applyThermalStatus(powerManager.currentThermalStatus)
        } else {
            thermalText.text = "Estado térmico: indisponível nesta versão do Android"
        }
    }

    private fun percentile(values: List<Float>, fraction: Float): Float? {
        if (values.isEmpty()) return null
        val sorted = values.sorted()
        val index = ((sorted.size - 1) * fraction).roundToInt().coerceIn(0, sorted.lastIndex)
        return sorted[index]
    }

    private fun scaleToProgress(value: Float): Int =
        (((value.coerceIn(0.55f, 1.0f) - 0.55f) / 0.45f) * 100f).roundToInt()

    private fun progressToScale(progress: Int): Float = 0.55f + progress.coerceIn(0, 100) / 100f * 0.45f

    private fun panel(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(14), dp(14), dp(14), dp(14))
        background = GradientDrawable().apply {
            setColor(Color.rgb(17, 27, 43))
            cornerRadius = dp(16).toFloat()
            setStroke(dp(1), Color.rgb(39, 61, 82))
        }
    }

    private fun text(value: String, size: Float, color: Int, bold: Boolean = false): TextView =
        TextView(this).apply {
            text = value
            textSize = size
            setTextColor(color)
            if (bold) setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.START
        }

    private fun actionButton(title: String, action: () -> Unit): Button =
        Button(this).apply {
            text = title
            textSize = 10f
            isAllCaps = false
            setOnClickListener { action() }
        }

    private fun horizontalRow(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
    }

    private fun weightedParams(): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(0, dp(48), 1f).apply {
            marginEnd = dp(5)
        }

    private fun View.withTopMargin(margin: Int): View {
        val params = layoutParams
        if (params is LinearLayout.LayoutParams) {
            params.topMargin = dp(margin)
            layoutParams = params
        } else {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = dp(margin) }
        }
        return this
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).roundToInt()
}
