package br.geminicode.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.ImageFormat;
import android.graphics.Rect;
import android.graphics.YuvImage;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.media.Image;
import android.media.ImageReader;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Size;

import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.text.DateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;

/**
 * Monitoramento local em segundo plano, iniciado somente por ação explícita na tela da câmera.
 * Sem a opção de IA, não grava nem transmite imagens: mantém apenas uma pequena amostra de luminância em memória.
 *
 * v0.103.0, com a opção de IA (escolhida pela pessoa numa segunda confirmação, só no Android 10+): a cada movimento
 * (no máximo um por minuto), UMA foto pequena vai para Pictures/GeminiCode com o nome gemini-code-evento-HORA.jpg e o
 * app pede ao Termux (RUN_COMMAND, a mesma permissão dos atalhos) para rodar "gemini-code camera evento-android" com
 * esse nome. O gemini-code copia a foto, manda ao modelo multimodal configurado, registra o evento no histórico das
 * câmeras e avisa. O app apaga a foto dois minutos depois (e todas as pendentes ao parar). Esta classe não fala
 * com a internet: quem fala com a IA é o gemini-code no Termux.
 */
public final class CameraMonitorService extends Service {
    public static final String ACTION_STOP = "br.geminicode.app.CAMERA_MONITOR_STOP";
    public static final String EXTRA_IA = "br.geminicode.app.CAMERA_MONITOR_IA";
    /** v0.115.0: qual câmera (CameraCharacteristics.LENS_FACING_*): a que a pessoa estava vendo na tela. */
    public static final String EXTRA_LADO = "br.geminicode.app.CAMERA_MONITOR_LADO";
    /** A câmera em que a pessoa estava na tela (null: a principal do lado). Vem do próprio app, e não do pedido: o serviço não lê texto de fora. */
    static volatile String qual;
    public static volatile boolean comIa = false;
    private static final long INTERVALO_IA_MS = 60000L;
    private static final long APAGAR_FOTO_MS = 120000L;
    private long ultimoEnvioIa = 0L;
    private final List<String> fotosPendentes = new ArrayList<>();
    private static final String CHANNEL = "gemini-camera-background";
    private static final String CANAL_DE_ALERTAS = "gemini-camera-alertas";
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
    private int lado = CameraCharacteristics.LENS_FACING_BACK;
    private static final int MAX_RECONEXOES = 5;

    /** v0.115.0: quem pede para parar já pode contar com isso (o serviço solta a câmera em seguida). */
    static void parar(Context c) {
        ativo = false;
        c.stopService(new Intent(c, CameraMonitorService.class));
    }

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
        comIa = intent != null && intent.getBooleanExtra(EXTRA_IA, false) && Build.VERSION.SDK_INT >= 29
            && checkSelfPermission(Termux.PERMISSAO) == PackageManager.PERMISSION_GRANTED;
        if (intent != null) lado = intent.getIntExtra(EXTRA_LADO, lado);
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
        return builder.setSmallIcon(R.drawable.ic_camera)
            .setContentIntent(abrirTela(this))
            .setContentTitle("Gemini Code · Monitoramento ativo")
            .setContentText(comIa
                ? "Movimento: uma foto vai ao Gemini Code no Termux para a IA e é apagada em seguida."
                : "Detecção local de movimento. As imagens não são gravadas nem enviadas.")
            .setOngoing(true)
            .addAction(android.R.drawable.ic_media_pause, "Parar", acaoParar)
            .build();
    }

    /** O toque no aviso abre a tela da câmera, onde dá para ver e parar. */
    private static PendingIntent abrirTela(Context c) {
        return PendingIntent.getActivity(c, 8522, new Intent(c, CameraNativa.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private void abrirCamera() {
        if (handler == null || !ativo || camera != null || cameraAbrindo) return;
        cameraAbrindo = true;
        try {
            CameraManager manager = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
            Lente lente = Lente.escolher(Lente.todas(manager), qual, lado);
            if (lente == null) throw new CameraAccessException(CameraAccessException.CAMERA_ERROR, "nenhuma câmera");
            Size tamanho = Lente.menorCom(lente.mapa.getOutputSizes(ImageFormat.YUV_420_888), 320 * 240);
            reader = ImageReader.newInstance(tamanho.getWidth(), tamanho.getHeight(), ImageFormat.YUV_420_888, 2);
            reader.setOnImageAvailableListener(this::analisarQuadro, handler);
            manager.openCamera(lente.id, new CameraDevice.StateCallback() {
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
            if (detector.quadro(plane.getBuffer(), image.getWidth(), image.getHeight(), plane.getRowStride(), plane.getPixelStride(), SystemClock.elapsedRealtime())) {
                notificarMovimento();
                long agora = System.currentTimeMillis();
                if (comIa && agora - ultimoEnvioIa >= INTERVALO_IA_MS) {
                    ultimoEnvioIa = agora;
                    byte[] jpeg = jpegDe(image);
                    if (jpeg != null) enviarParaIa(jpeg, agora);
                }
            }
        } catch (RuntimeException e) {
            // Uma falha isolada de amostragem não derruba o serviço.
        } finally {
            if (image != null) image.close();
        }
    }

    /** YUV_420_888 (com os passos de linha e de pixel do aparelho) para NV21 e daí para JPEG, só na memória. */
    private static byte[] jpegDe(Image image) {
        int largura = image.getWidth(), altura = image.getHeight();
        Image.Plane[] planos = image.getPlanes();
        if (planos.length < 3) return null;
        byte[] nv21 = new byte[largura * altura * 3 / 2];
        ByteBuffer y = planos[0].getBuffer().duplicate();
        int passoY = planos[0].getRowStride(), pixelY = planos[0].getPixelStride();
        int i = 0;
        for (int linha = 0; linha < altura; linha++) {
            for (int coluna = 0; coluna < largura; coluna++) nv21[i++] = y.get(linha * passoY + coluna * pixelY);
        }
        ByteBuffer u = planos[1].getBuffer().duplicate();
        ByteBuffer v = planos[2].getBuffer().duplicate();
        int passoU = planos[1].getRowStride(), pixelU = planos[1].getPixelStride();
        int passoV = planos[2].getRowStride(), pixelV = planos[2].getPixelStride();
        for (int linha = 0; linha < altura / 2; linha++) {
            for (int coluna = 0; coluna < largura / 2; coluna++) {
                nv21[i++] = v.get(linha * passoV + coluna * pixelV);
                nv21[i++] = u.get(linha * passoU + coluna * pixelU);
            }
        }
        ByteArrayOutputStream saida = new ByteArrayOutputStream();
        if (!new YuvImage(nv21, ImageFormat.NV21, largura, altura, null).compressToJpeg(new Rect(0, 0, largura, altura), 80, saida)) return null;
        return saida.toByteArray();
    }

    /** Guarda a foto do evento em Pictures/GeminiCode e pede ao Termux a análise; a foto é apagada depois. */
    private void enviarParaIa(byte[] jpeg, long quando) {
        final String nome = "gemini-code-evento-" + quando + ".jpg";
        Uri uri = null;
        try {
            ContentValues valores = new ContentValues();
            valores.put(MediaStore.Images.Media.DISPLAY_NAME, nome);
            valores.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            valores.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/GeminiCode");
            valores.put(MediaStore.Images.Media.IS_PENDING, 1);
            uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, valores);
            if (uri == null) return;
            try (OutputStream saida = getContentResolver().openOutputStream(uri, "w")) {
                if (saida == null) throw new java.io.IOException("destino indisponível");
                saida.write(jpeg);
            }
            ContentValues publicar = new ContentValues();
            publicar.put(MediaStore.Images.Media.IS_PENDING, 0);
            getContentResolver().update(uri, publicar, null, null);
        } catch (Exception e) {
            if (uri != null) { try { getContentResolver().delete(uri, null, null); } catch (Exception ignored) { } }
            return;
        }
        synchronized (fotosPendentes) { fotosPendentes.add(nome); }
        if (handler != null) handler.postDelayed(() -> apagarFoto(nome), APAGAR_FOTO_MS);
        Intent pedido = new Intent();
        pedido.setClassName(Termux.PACOTE, Termux.SERVICO);
        pedido.setAction("com.termux.RUN_COMMAND");
        pedido.putExtra("com.termux.RUN_COMMAND_PATH", Termux.PREFIXO + "/bin/bash");
        // o nome vai como argumento ($1), nunca dentro do texto do comando
        pedido.putExtra("com.termux.RUN_COMMAND_ARGUMENTS", new String[] { "-lc", "gemini-code camera evento-android \"$1\"", "gemini-code-evento", nome });
        pedido.putExtra("com.termux.RUN_COMMAND_WORKDIR", Termux.PASTA);
        pedido.putExtra("com.termux.RUN_COMMAND_BACKGROUND", true);
        try {
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(pedido);
            else startService(pedido);
        } catch (RuntimeException e) {
            apagarFoto(nome);
        }
    }

    private void apagarFoto(String nome) {
        synchronized (fotosPendentes) { if (!fotosPendentes.remove(nome)) return; }
        try {
            getContentResolver().delete(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                MediaStore.Images.Media.DISPLAY_NAME + "=? AND " + MediaStore.Images.Media.RELATIVE_PATH + " LIKE ?",
                new String[] { nome, Environment.DIRECTORY_PICTURES + "/GeminiCode%" });
        } catch (RuntimeException ignored) { }
    }

    private void notificarMovimento() {
        long agora = System.currentTimeMillis();
        if (agora - ultimoAlerta < 30000L) return;
        ultimoAlerta = agora;
        avisarMovimento(this, comIa ? "Uma foto foi para a IA descrever; o resultado chega em outro aviso." : "A conta foi feita aqui no aparelho: nada foi gravado nem enviado.");
    }

    /** "Algo se mexeu", desta vigia ou da tela da câmera: num canal que toca, porque o do aviso fixo é silencioso. */
    static void avisarMovimento(Context c, String texto) {
        if (Build.VERSION.SDK_INT >= 33 &&
            c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager manager = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(new NotificationChannel(
            CANAL_DE_ALERTAS, "Alertas da câmera", NotificationManager.IMPORTANCE_DEFAULT));
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(c, CANAL_DE_ALERTAS) : new Notification.Builder(c).setDefaults(Notification.DEFAULT_ALL);
        manager.notify(MOTION_NOTIFICATION_ID, builder.setSmallIcon(R.drawable.ic_camera)
            .setContentTitle("Algo se mexeu às " + DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date()))
            .setContentText(texto)
            .setStyle(new Notification.BigTextStyle().bigText(texto))
            .setContentIntent(abrirTela(c))
            .setAutoCancel(true).build());
    }

    @Override public void onDestroy() {
        ativo = false;
        comIa = false;
        List<String> restantes;
        synchronized (fotosPendentes) { restantes = new ArrayList<>(fotosPendentes); }
        if (Build.VERSION.SDK_INT >= 29) for (String nome : restantes) apagarFoto(nome);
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
