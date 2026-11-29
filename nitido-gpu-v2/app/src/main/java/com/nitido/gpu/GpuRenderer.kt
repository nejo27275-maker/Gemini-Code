package com.nitido.gpu

import android.graphics.Bitmap
import android.opengl.GLES30
import android.opengl.GLSurfaceView
import android.opengl.GLUtils
import kotlin.math.max
import kotlin.math.roundToInt
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

data class GpuRendererInfo(
    val vendor: String,
    val renderer: String,
    val version: String,
    val errorMessage: String? = null
)

data class GpuRenderStats(
    val fps: Float,
    val scale: Float,
    val renderWidth: Int,
    val renderHeight: Int
)

/**
 * Real OpenGL ES 3.0 rendering pipeline, scoped to the Nítido app's own preview.
 *
 * It renders a scene into a scaled off-screen framebuffer, then composites that
 * texture to the view with an optional sharpening pass. It does not modify other
 * apps, games, display drivers, GPU clocks, or system-wide graphics settings.
 */
class GpuRenderer(
    private val onRendererReady: (GpuRendererInfo) -> Unit,
    private val onStats: (GpuRenderStats) -> Unit
) : GLSurfaceView.Renderer {

    @Volatile private var renderScale = 1.0f
    @Volatile private var sharpness = 0.12f

    private var surfaceWidth = 0
    private var surfaceHeight = 0
    private var targetWidth = 0
    private var targetHeight = 0
    private var framebuffer = 0
    private var colorTexture = 0
    private var framebufferReady = false

    private var sceneProgram = 0
    private var compositeProgram = 0
    private var sceneTimeLocation = -1
    private var sceneResolutionLocation = -1
    private var sceneSourceLocation = -1
    private var sceneImageSizeLocation = -1
    private var sceneHasImageLocation = -1
    private var compositeTextureLocation = -1
    private var compositeTexelLocation = -1
    private var compositeSharpnessLocation = -1
    private var vertexArrayObject = 0
    private var sourceTexture = 0
    private var sourceBitmap: Bitmap? = null

    private val startedAtNs = System.nanoTime()
    private var statsWindowStartNs = startedAtNs
    private var framesInWindow = 0

    fun setQuality(scale: Float, sharpen: Float) {
        renderScale = scale.coerceIn(0.55f, 1.0f)
        sharpness = sharpen.coerceIn(0.0f, 0.65f)
    }

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        // EGL context can be recreated after the app resumes; framebuffer names
        // from the previous context are no longer valid and must be regenerated.
        framebuffer = 0
        colorTexture = 0
        targetWidth = 0
        targetHeight = 0
        framebufferReady = false
        vertexArrayObject = 0
        sourceTexture = 0

        GLES30.glDisable(GLES30.GL_DEPTH_TEST)
        GLES30.glDisable(GLES30.GL_CULL_FACE)
        GLES30.glClearColor(0.025f, 0.035f, 0.06f, 1.0f)
        val vao = IntArray(1)
        GLES30.glGenVertexArrays(1, vao, 0)
        vertexArrayObject = vao[0]
        GLES30.glBindVertexArray(vertexArrayObject)

        try {
            sceneProgram = createProgram(VERTEX_SHADER, SCENE_FRAGMENT_SHADER)
            compositeProgram = createProgram(VERTEX_SHADER, COMPOSITE_FRAGMENT_SHADER)

            sceneTimeLocation = GLES30.glGetUniformLocation(sceneProgram, "uTime")
            sceneResolutionLocation = GLES30.glGetUniformLocation(sceneProgram, "uResolution")
            sceneSourceLocation = GLES30.glGetUniformLocation(sceneProgram, "uSource")
            sceneImageSizeLocation = GLES30.glGetUniformLocation(sceneProgram, "uImageSize")
            sceneHasImageLocation = GLES30.glGetUniformLocation(sceneProgram, "uHasImage")
            compositeTextureLocation = GLES30.glGetUniformLocation(compositeProgram, "uTexture")
            compositeTexelLocation = GLES30.glGetUniformLocation(compositeProgram, "uTexel")
            compositeSharpnessLocation = GLES30.glGetUniformLocation(compositeProgram, "uSharpness")

            val vendor = GLES30.glGetString(GLES30.GL_VENDOR) ?: "Indisponível"
            val renderer = GLES30.glGetString(GLES30.GL_RENDERER) ?: "Indisponível"
            val version = GLES30.glGetString(GLES30.GL_VERSION) ?: "Indisponível"
            uploadSourceBitmap()
            onRendererReady(GpuRendererInfo(vendor, renderer, version))

            if (surfaceWidth > 0 && surfaceHeight > 0) ensureFramebuffer()
        } catch (failure: Exception) {
            sceneProgram = 0
            compositeProgram = 0
            framebufferReady = false
            onRendererReady(
                GpuRendererInfo(
                    vendor = "Indisponível",
                    renderer = "Inicialização OpenGL falhou",
                    version = "Indisponível",
                    errorMessage = failure.message ?: failure.javaClass.simpleName
                )
            )
        }
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        surfaceWidth = max(1, width)
        surfaceHeight = max(1, height)
        ensureFramebuffer()
    }

    override fun onDrawFrame(gl: GL10?) {
        if (sceneProgram == 0 || surfaceWidth <= 0 || surfaceHeight <= 0) return

        GLES30.glBindVertexArray(vertexArrayObject)
        ensureFramebuffer()
        val elapsedSeconds = (System.nanoTime() - startedAtNs) / 1_000_000_000.0f

        if (framebufferReady) {
            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, framebuffer)
            GLES30.glViewport(0, 0, targetWidth, targetHeight)
            drawScene(elapsedSeconds, targetWidth, targetHeight)

            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0)
            GLES30.glViewport(0, 0, surfaceWidth, surfaceHeight)
            drawComposite()
        } else {
            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0)
            GLES30.glViewport(0, 0, surfaceWidth, surfaceHeight)
            drawScene(elapsedSeconds, surfaceWidth, surfaceHeight)
        }

        framesInWindow++
        val now = System.nanoTime()
        val windowDuration = now - statsWindowStartNs
        if (windowDuration >= 1_000_000_000L) {
            val fps = framesInWindow * 1_000_000_000.0f / windowDuration.toFloat()
            onStats(
                GpuRenderStats(
                    fps = fps,
                    scale = if (framebufferReady) renderScale else 1.0f,
                    renderWidth = if (framebufferReady) targetWidth else surfaceWidth,
                    renderHeight = if (framebufferReady) targetHeight else surfaceHeight
                )
            )
            framesInWindow = 0
            statsWindowStartNs = now
        }
    }

    private fun ensureFramebuffer() {
        if (surfaceWidth <= 0 || surfaceHeight <= 0 || sceneProgram == 0) return
        val scale = renderScale.coerceIn(0.55f, 1.0f)
        val wantedWidth = max(1, (surfaceWidth * scale).roundToInt())
        val wantedHeight = max(1, (surfaceHeight * scale).roundToInt())
        if (wantedWidth == targetWidth && wantedHeight == targetHeight && framebuffer != 0) return

        if (framebuffer != 0) GLES30.glDeleteFramebuffers(1, intArrayOf(framebuffer), 0)
        if (colorTexture != 0) GLES30.glDeleteTextures(1, intArrayOf(colorTexture), 0)

        val textureIds = IntArray(1)
        val framebufferIds = IntArray(1)
        GLES30.glGenTextures(1, textureIds, 0)
        GLES30.glGenFramebuffers(1, framebufferIds, 0)
        colorTexture = textureIds[0]
        framebuffer = framebufferIds[0]
        targetWidth = wantedWidth
        targetHeight = wantedHeight

        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, colorTexture)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_CLAMP_TO_EDGE)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE)
        GLES30.glTexImage2D(
            GLES30.GL_TEXTURE_2D,
            0,
            GLES30.GL_RGBA8,
            targetWidth,
            targetHeight,
            0,
            GLES30.GL_RGBA,
            GLES30.GL_UNSIGNED_BYTE,
            null
        )

        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, framebuffer)
        GLES30.glFramebufferTexture2D(
            GLES30.GL_FRAMEBUFFER,
            GLES30.GL_COLOR_ATTACHMENT0,
            GLES30.GL_TEXTURE_2D,
            colorTexture,
            0
        )
        framebufferReady = GLES30.glCheckFramebufferStatus(GLES30.GL_FRAMEBUFFER) ==
            GLES30.GL_FRAMEBUFFER_COMPLETE
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, 0)
    }

    /**
     * Must be called on the GLSurfaceView render thread.
     * The source bitmap is uploaded once as a GPU texture and is never modified.
     */
    fun setSourceBitmap(bitmap: Bitmap?) {
        val previous = sourceBitmap
        sourceBitmap = bitmap
        try {
            uploadSourceBitmap()
            if (previous != null && previous !== bitmap && !previous.isRecycled) previous.recycle()
        } catch (failure: Exception) {
            sourceBitmap = previous
            throw failure
        }
    }

    private fun uploadSourceBitmap() {
        if (sourceTexture != 0) GLES30.glDeleteTextures(1, intArrayOf(sourceTexture), 0)
        sourceTexture = 0
        val bitmap = sourceBitmap ?: return
        if (bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) return

        val ids = IntArray(1)
        GLES30.glGenTextures(1, ids, 0)
        sourceTexture = ids[0]
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, sourceTexture)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_CLAMP_TO_EDGE)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE)
        GLUtils.texImage2D(GLES30.GL_TEXTURE_2D, 0, bitmap, 0)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, 0)
    }

    private fun drawScene(time: Float, width: Int, height: Int) {
        GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT)
        GLES30.glUseProgram(sceneProgram)
        GLES30.glUniform1f(sceneTimeLocation, time)
        GLES30.glUniform2f(sceneResolutionLocation, width.toFloat(), height.toFloat())
        val hasImage = sourceTexture != 0 && sourceBitmap?.isRecycled == false
        GLES30.glUniform1i(sceneHasImageLocation, if (hasImage) 1 else 0)
        if (hasImage) {
            GLES30.glActiveTexture(GLES30.GL_TEXTURE1)
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, sourceTexture)
            GLES30.glUniform1i(sceneSourceLocation, 1)
            GLES30.glUniform2f(
                sceneImageSizeLocation,
                sourceBitmap!!.width.toFloat(),
                sourceBitmap!!.height.toFloat()
            )
        }
        GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3)
        if (hasImage) {
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, 0)
            GLES30.glActiveTexture(GLES30.GL_TEXTURE0)
        }
    }

    private fun drawComposite() {
        GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT)
        GLES30.glUseProgram(compositeProgram)
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, colorTexture)
        GLES30.glUniform1i(compositeTextureLocation, 0)
        GLES30.glUniform2f(
            compositeTexelLocation,
            1.0f / max(1, targetWidth).toFloat(),
            1.0f / max(1, targetHeight).toFloat()
        )
        GLES30.glUniform1f(compositeSharpnessLocation, sharpness)
        GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, 0)
    }

    private fun createProgram(vertexSource: String, fragmentSource: String): Int {
        val vertex = compileShader(GLES30.GL_VERTEX_SHADER, vertexSource)
        val fragment = compileShader(GLES30.GL_FRAGMENT_SHADER, fragmentSource)
        val program = GLES30.glCreateProgram()
        check(program != 0) { "Não foi possível criar o programa OpenGL." }
        GLES30.glAttachShader(program, vertex)
        GLES30.glAttachShader(program, fragment)
        GLES30.glLinkProgram(program)
        val status = IntArray(1)
        GLES30.glGetProgramiv(program, GLES30.GL_LINK_STATUS, status, 0)
        val log = GLES30.glGetProgramInfoLog(program)
        GLES30.glDeleteShader(vertex)
        GLES30.glDeleteShader(fragment)
        check(status[0] == GLES30.GL_TRUE) { "Falha ao vincular shader: $log" }
        return program
    }

    private fun compileShader(type: Int, source: String): Int {
        val shader = GLES30.glCreateShader(type)
        check(shader != 0) { "Não foi possível criar shader OpenGL." }
        GLES30.glShaderSource(shader, source)
        GLES30.glCompileShader(shader)
        val status = IntArray(1)
        GLES30.glGetShaderiv(shader, GLES30.GL_COMPILE_STATUS, status, 0)
        val log = GLES30.glGetShaderInfoLog(shader)
        if (status[0] != GLES30.GL_TRUE) {
            GLES30.glDeleteShader(shader)
            error("Falha ao compilar shader OpenGL: $log")
        }
        return shader
    }

    companion object {
        private const val VERTEX_SHADER = """
            #version 300 es
            out vec2 vUv;
            void main() {
                vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
                vUv = p;
                gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
            }
        """

        private const val SCENE_FRAGMENT_SHADER = """
            #version 300 es
            precision highp float;
            in vec2 vUv;
            uniform float uTime;
            uniform vec2 uResolution;
            uniform sampler2D uSource;
            uniform vec2 uImageSize;
            uniform int uHasImage;
            out vec4 fragColor;

            void main() {
                vec2 uv = vUv;
                float viewAspect = uResolution.x / max(1.0, uResolution.y);
                if (uHasImage == 1) {
                    float imageAspect = uImageSize.x / max(1.0, uImageSize.y);
                    vec2 imageUv = uv;
                    if (viewAspect > imageAspect) {
                        float displayWidth = imageAspect / viewAspect;
                        imageUv.x = (uv.x - 0.5) / displayWidth + 0.5;
                    } else {
                        float displayHeight = viewAspect / imageAspect;
                        imageUv.y = (uv.y - 0.5) / displayHeight + 0.5;
                    }
                    if (imageUv.x < 0.0 || imageUv.x > 1.0 || imageUv.y < 0.0 || imageUv.y > 1.0) {
                        fragColor = vec4(0.015, 0.022, 0.035, 1.0);
                    } else {
                        imageUv.y = 1.0 - imageUv.y;
                        fragColor = texture(uSource, imageUv);
                    }
                    return;
                }
                float aspect = viewAspect;
                vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
                float t = uTime * 0.55;

                float wave = 0.5 + 0.5 * sin((p.x * 5.2 + sin(p.y * 3.0 + t)) * 2.1 - t);
                float gridX = smoothstep(0.965, 1.0, fract(uv.x * 18.0));
                float gridY = smoothstep(0.965, 1.0, fract(uv.y * 12.0));
                float ring = abs(length(p - vec2(0.16 * sin(t), 0.12 * cos(t * 1.3))) - (0.19 + 0.035 * sin(t * 2.0)));
                float glow = exp(-ring * 28.0);
                vec3 base = mix(vec3(0.025, 0.08, 0.16), vec3(0.06, 0.34, 0.42), wave);
                vec3 accent = vec3(0.10, 0.78, 0.68) * glow;
                vec3 color = base + accent - vec3((gridX + gridY) * 0.018);
                fragColor = vec4(color, 1.0);
            }
        """

        private const val COMPOSITE_FRAGMENT_SHADER = """
            #version 300 es
            precision highp float;
            in vec2 vUv;
            uniform sampler2D uTexture;
            uniform vec2 uTexel;
            uniform float uSharpness;
            out vec4 fragColor;

            void main() {
                vec3 center = texture(uTexture, vUv).rgb;
                vec3 north = texture(uTexture, vUv + vec2(0.0, uTexel.y)).rgb;
                vec3 south = texture(uTexture, vUv - vec2(0.0, uTexel.y)).rgb;
                vec3 east = texture(uTexture, vUv + vec2(uTexel.x, 0.0)).rgb;
                vec3 west = texture(uTexture, vUv - vec2(uTexel.x, 0.0)).rgb;
                vec3 sharpened = center * (1.0 + 4.0 * uSharpness)
                    - (north + south + east + west) * uSharpness;
                fragColor = vec4(clamp(sharpened, 0.0, 1.0), 1.0);
            }
        """
    }
}

class GpuPreviewView(
    context: android.content.Context,
    onRendererReady: (GpuRendererInfo) -> Unit,
    onStats: (GpuRenderStats) -> Unit
) : GLSurfaceView(context) {
    val gpuRenderer: GpuRenderer

    fun setSourceBitmap(bitmap: Bitmap?) {
        queueEvent { gpuRenderer.setSourceBitmap(bitmap) }
        requestRender()
    }

    init {
        setEGLContextClientVersion(3)
        setEGLConfigChooser(8, 8, 8, 8, 16, 0)
        preserveEGLContextOnPause = true
        gpuRenderer = GpuRenderer(onRendererReady, onStats)
        setRenderer(gpuRenderer)
        renderMode = RENDERMODE_CONTINUOUSLY
    }
}
