package br.com.minhaia.camera

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Environment
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.MediaStoreOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.video.FileOutputOptions
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.objects.ObjectDetection
import com.google.mlkit.vision.objects.defaults.ObjectDetectorOptions
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Câmera local do Minha IA. O detector só classifica categorias genéricas;
 * não cria identidade, não persiste quadros e não acompanha pessoas entre quadros.
 */
class CameraActivity : ComponentActivity() {
    private lateinit var previewView: PreviewView
    private lateinit var status: TextView
    private lateinit var analysisExecutor: ExecutorService
    private lateinit var detector: com.google.mlkit.vision.objects.ObjectDetector
    private var imageCapture: ImageCapture? = null
    private var videoCapture: VideoCapture<Recorder>? = null
    private var recording: androidx.camera.video.Recording? = null
    private val motion = FrameMotionDetector()

    private val cameraPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) startCamera() else status.text = "Permissão da câmera negada. Nenhuma captura foi iniciada."
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        analysisExecutor = Executors.newSingleThreadExecutor()
        detector = ObjectDetection.getClient(
            ObjectDetectorOptions.Builder()
                .setDetectorMode(ObjectDetectorOptions.STREAM_MODE)
                .enableMultipleObjects()
                .enableClassification()
                .build()
        )
        buildUi()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            startCamera()
        } else {
            cameraPermission.launch(Manifest.permission.CAMERA)
        }
    }

    private fun buildUi() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(12, 12, 12, 12)
        }
        status = TextView(this).apply {
            text = "Aguardando autorização da câmera…"
            textSize = 14f
            setPadding(8, 8, 8, 12)
        }
        previewView = PreviewView(this).apply {
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
        }
        val actions = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val photo = Button(this).apply {
            text = "Foto"
            setOnClickListener { capturePhoto() }
        }
        val record = Button(this).apply {
            text = "Gravar vídeo"
            setOnClickListener { if (recording == null) startRecording() else stopRecording() }
        }
        actions.addView(photo, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        actions.addView(record, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        root.addView(status)
        root.addView(previewView)
        root.addView(actions)
        setContentView(root)
    }

    private fun startCamera() {
        status.text = "Conectando à câmera deste aparelho…"
        val providerFuture = ProcessCameraProvider.getInstance(this)
        providerFuture.addListener({
            try {
                val provider = providerFuture.get()
                val preview = Preview.Builder().build().also { it.surfaceProvider = previewView.surfaceProvider }
                imageCapture = ImageCapture.Builder()
                    .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                    .build()
                val analysis = ImageAnalysis.Builder()
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                analysis.setAnalyzer(analysisExecutor) { proxy -> analyzeFrame(proxy) }
                val recorder = Recorder.Builder()
                    .setQualitySelector(QualitySelector.from(Quality.SD))
                    .build()
                videoCapture = VideoCapture.withOutput(recorder)
                provider.unbindAll()
                provider.bindToLifecycle(
                    this, CameraSelector.DEFAULT_BACK_CAMERA, preview, imageCapture, analysis, videoCapture
                )
                status.text = "Câmera ativa · análise local · nenhum quadro é salvo automaticamente."
            } catch (error: Exception) {
                status.text = "Não foi possível iniciar a câmera: ${error.message ?: error.javaClass.simpleName}"
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun analyzeFrame(proxy: androidx.camera.core.ImageProxy) {
        val mediaImage = proxy.image
        if (mediaImage == null) {
            proxy.close()
            return
        }
        val motionDetected = try {
            val plane = proxy.planes.first()
            val source = plane.buffer.duplicate()
            val samples = ByteArray(32 * 18)
            val width = proxy.width
            val height = proxy.height
            for (y in 0 until 18) {
                for (x in 0 until 32) {
                    val px = (x * width / 32).coerceAtMost(width - 1)
                    val py = (y * height / 18).coerceAtMost(height - 1)
                    val index = py * plane.rowStride + px * plane.pixelStride
                    samples[y * 32 + x] = source.get(index)
                }
            }
            motion.detect(samples)
        } catch (_: Exception) { false }

        val input = InputImage.fromMediaImage(mediaImage, proxy.imageInfo.rotationDegrees)
        detector.process(input)
            .addOnSuccessListener { objects ->
                val people = objects.count { item -> item.labels.any { it.text.equals("Person", true) } }
                val vehicles = objects.count { item ->
                    item.labels.any { label ->
                        label.text.equals("Car", true) || label.text.equals("Truck", true) ||
                            label.text.equals("Bus", true) || label.text.equals("Motorcycle", true) ||
                            label.text.equals("Bicycle", true)
                    }
                }
                val movement = if (motionDetected) " · movimento" else ""
                runOnUiThread {
                    status.text = "Câmera ativa · pessoas: $people · veículos: $vehicles · objetos: ${objects.size}$movement"
                }
            }
            .addOnFailureListener { error ->
                runOnUiThread { status.text = "Análise indisponível: ${error.message ?: "erro do detector"}" }
            }
            .addOnCompleteListener { proxy.close() }
    }

    private fun capturePhoto() {
        val capture = imageCapture ?: return
        val directory = getExternalFilesDir(Environment.DIRECTORY_PICTURES) ?: filesDir
        if (!directory.exists()) directory.mkdirs()
        val file = File(directory, "gemini-camera-${timestamp()}.jpg")
        capture.takePicture(
            ImageCapture.OutputFileOptions.Builder(file).build(),
            ContextCompat.getMainExecutor(this),
            object : ImageCapture.OnImageSavedCallback {
                override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                    status.text = "Foto salva no armazenamento privado do app: ${file.name}"
                }
                override fun onError(exception: ImageCaptureException) {
                    status.text = "Falha ao salvar foto: ${exception.message}"
                }
            }
        )
    }

    private fun startRecording() {
        val capture = videoCapture ?: return
        val directory = getExternalFilesDir(Environment.DIRECTORY_MOVIES) ?: filesDir
        if (!directory.exists()) directory.mkdirs()
        val file = File(directory, "gemini-camera-${timestamp()}.mp4")
        val options = FileOutputOptions.Builder(file).build()
        recording = capture.output.prepareRecording(this, options)
            .start(ContextCompat.getMainExecutor(this)) { event ->
                when (event) {
                    is VideoRecordEvent.Start -> status.text = "Gravação ativa · toque em Parar vídeo para encerrar."
                    is VideoRecordEvent.Finalize -> {
                        recording = null
                        status.text = if (event.hasError()) "Falha na gravação: ${event.error}" else "Vídeo salvo no armazenamento privado do app: ${file.name}"
                    }
                }
            }
    }

    private fun stopRecording() {
        recording?.stop()
        status.text = "Finalizando gravação…"
    }

    private fun timestamp(): String = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date())

    override fun onDestroy() {
        recording?.stop()
        detector.close()
        analysisExecutor.shutdown()
        super.onDestroy()
    }
}
