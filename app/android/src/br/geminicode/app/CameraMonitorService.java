package br.geminicode.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.ImageFormat;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.media.Image;
import android.media.ImageReader;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.Size;

import java.nio.ByteBuffer;
import java.util.Collections;

/**
 * Monitoramento local em segundo plano, iniciado somente por ação explícita na tela da câmera.
 * Não grava nem transmite imagens: mantém apenas uma pequena amostra de luminância em memória.
 */
public final class CameraMonitorService extends Service {
    public static final String ACTION_STOP = "br.geminicode.app.CAMERA_MONITOR_STOP";
    private static final String CHANNEL = "gemini-camera-background";
    private static final int NOTIFICATION_ID = 8520;
    private static final int MOTION_NOTIFICATION_ID = 8521;
    public static volatile boolean ativo = false;

    private HandlerThread thread;
    private Handler handler;
    private CameraDevice camera;
    private CameraCaptureSession session;
    private ImageReader reader;
    private final FrameMotionDetector detector = new FrameMotionDetector();
    private long ultimoAlerta = 0L;
    private int tentativasReconexao = 0;
    private boolean cameraAbrindo = false;
    private static final int MAX_RECONEXOES = 5;

    @Override public void onCreate() {
        super.onCreate();
        thread = new HandlerThread("GeminiCameraBackground");
        thread.start();
        handler = new Handler(thread.getLooper());
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            criarCanal();
            Notification aviso = notificacaoPrincipal();
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIFICATION_ID, aviso, ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA);
            } else {
                startForeground(NOTIFICATION_ID, aviso);
            }
            ativo = true;
            abrirCamera();
        } catch (SecurityException e) {
            ativo = false;
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void criarCanal() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) manager.createNotificationChannel(new NotificationChannel(
                CHANNEL, "Monitoramento de câmera", NotificationManager.IMPORTANCE_LOW));
        }
    }

    private Notification notificacaoPrincipal() {
        Intent parar = new Intent(this, CameraMonitorService.class).setAction(ACTION_STOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent acaoParar = PendingIntent.getService(this, 8520, parar, flags);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        return builder.setSmallIcon(android.R.drawable.ic_menu_camera)
            .setContentTitle("Gemini Code · Monitoramento ativo")
            .setContentText("Detecção local de movimento. As imagens não são gravadas nem enviadas.")
            .setOngoing(true)
            .addAction(android.R.drawable.ic_media_pause, "Parar", acaoParar)
            .build();
    }

    private void abrirCamera() {
        if (handler == null || !ativo || camera != null || cameraAbrindo) return;
        cameraAbrindo = true;
        try {
            CameraManager manager = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
            String escolhido = null;
            for (String id : manager.getCameraIdList()) {
                CameraCharacteristics c = manager.getCameraCharacteristics(id);
                Integer facing = c.get(CameraCharacteristics.LENS_FACING);
                if (facing != null && facing == CameraCharacteristics.LENS_FACING_BACK) {
                    escolhido = id;
                    break;
                }
            }
            if (escolhido == null) throw new CameraAccessException(CameraAccessException.CAMERA_ERROR, "câmera traseira indisponível");
            CameraCharacteristics c = manager.getCameraCharacteristics(escolhido);
            android.hardware.camera2.params.StreamConfigurationMap map =
                c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            if (map == null) throw new CameraAccessException(CameraAccessException.CAMERA_ERROR, "formatos indisponíveis");
            Size tamanho = escolherTamanho(map.getOutputSizes(ImageFormat.YUV_420_888));
            reader = ImageReader.newInstance(tamanho.getWidth(), tamanho.getHeight(), ImageFormat.YUV_420_888, 2);
            reader.setOnImageAvailableListener(this::analisarQuadro, handler);
            manager.openCamera(escolhido, new CameraDevice.StateCallback() {
                @Override public void onOpened(CameraDevice aberta) {
                    cameraAbrindo = false;
                    if (!ativo) { aberta.close(); return; }
                    camera = aberta;
                    tentativasReconexao = 0;
                    criarSessao();
                }
                @Override public void onDisconnected(CameraDevice desconectada) {
                    desconectada.close();
                    if (camera == desconectada) {
                        camera = null;
                        cameraAbrindo = false;
                        liberarRecursosCamera();
                        agendarReconexao();
                    }
                }
                @Override public void onError(CameraDevice comErro, int erro) {
                    comErro.close();
                    if (camera == comErro || camera == null) {
                        camera = null;
                        cameraAbrindo = false;
                        liberarRecursosCamera();
                        agendarReconexao();
                    }
                }
            }, handler);
        } catch (Exception e) {
            cameraAbrindo = false;
            liberarRecursosCamera();
            agendarReconexao();
        }
    }

    private void agendarReconexao() {
        if (!ativo || handler == null || tentativasReconexao >= MAX_RECONEXOES) {
            if (ativo && tentativasReconexao >= MAX_RECONEXOES) stopSelf();
            return;
        }
        tentativasReconexao++;
        long atraso = Math.min(1000L * tentativasReconexao, 5000L);
        handler.postDelayed(this::abrirCamera, atraso);
    }

    private void liberarRecursosCamera() {
        if (session != null) { try { session.close(); } catch (Exception ignored) { } session = null; }
        if (reader != null) { try { reader.close(); } catch (Exception ignored) { } reader = null; }
        detector.reset();
    }

    private Size escolherTamanho(Size[] tamanhos) throws CameraAccessException {
        if (tamanhos == null || tamanhos.length == 0)
            throw new CameraAccessException(CameraAccessException.CAMERA_ERROR, "tamanho YUV indisponível");
        Size melhor = tamanhos[0];
        long areaMelhor = Long.MAX_VALUE;
        for (Size tamanho : tamanhos) {
            long area = (long) tamanho.getWidth() * tamanho.getHeight();
            if (area >= 320L * 240L && area < areaMelhor) {
                melhor = tamanho;
                areaMelhor = area;
            }
        }
        return melhor;
    }

    private void criarSessao() {
        try {
            camera.createCaptureSession(Collections.singletonList(reader.getSurface()),
                new CameraCaptureSession.StateCallback() {
                    @Override public void onConfigured(CameraCaptureSession configurada) {
                        if (!ativo || camera == null) { configurada.close(); return; }
                        session = configurada;
                        try {
                            CaptureRequest.Builder request = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                            request.addTarget(reader.getSurface());
                            request.set(CaptureRequest.CONTROL_MODE, CaptureRequest.CONTROL_MODE_AUTO);
                            session.setRepeatingRequest(request.build(), null, handler);
                        } catch (CameraAccessException | IllegalStateException e) {
                            liberarRecursosCamera();
                            agendarReconexao();
                        }
                    }
                    @Override public void onConfigureFailed(CameraCaptureSession falhou) {
                        falhou.close();
                        liberarRecursosCamera();
                        agendarReconexao();
                    }
                }, handler);
        } catch (CameraAccessException | IllegalStateException e) {
            liberarRecursosCamera();
            agendarReconexao();
        }
    }

    private void analisarQuadro(ImageReader origem) {
        Image image = null;
        try {
            image = origem.acquireLatestImage();
            if (image == null) return;
            Image.Plane plane = image.getPlanes()[0];
            ByteBuffer buffer = plane.getBuffer().duplicate();
            int largura = image.getWidth(), altura = image.getHeight();
            byte[] amostra = new byte[32 * 18];
            for (int y = 0; y < 18; y++) {
                for (int x = 0; x < 32; x++) {
                    int px = Math.min(largura - 1, x * largura / 32);
                    int py = Math.min(altura - 1, y * altura / 18);
                    amostra[y * 32 + x] = buffer.get(py * plane.getRowStride() + px * plane.getPixelStride());
                }
            }
            if (detector.detect(amostra)) notificarMovimento();
        } catch (RuntimeException e) {
            // Uma falha isolada de amostragem não derruba o serviço.
        } finally {
            if (image != null) image.close();
        }
    }

    private void notificarMovimento() {
        long agora = System.currentTimeMillis();
        if (agora - ultimoAlerta < 30000L) return;
        ultimoAlerta = agora;
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        manager.notify(MOTION_NOTIFICATION_ID, builder.setSmallIcon(android.R.drawable.ic_menu_camera)
            .setContentTitle("Gemini Code · Movimento detectado")
            .setContentText("A câmera detectou alteração na imagem. A análise foi feita localmente.")
            .setAutoCancel(true).build());
    }

    @Override public void onDestroy() {
        ativo = false;
        cameraAbrindo = false;
        if (handler != null) handler.removeCallbacksAndMessages(null);
        liberarRecursosCamera();
        if (camera != null) { try { camera.close(); } catch (Exception ignored) { } camera = null; }
        detector.reset();
        if (thread != null) { thread.quitSafely(); thread = null; handler = null; }
        stopForeground(true);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
