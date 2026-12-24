package br.geminicode.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.ContentValues;
import android.content.SharedPreferences;
import android.net.Uri;
import android.provider.MediaStore;
import android.content.pm.PackageManager;
import android.graphics.ImageFormat;
import android.graphics.Matrix;
import android.graphics.RectF;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.TotalCaptureResult;
import android.media.Image;
import android.media.ImageReader;
import android.media.MediaRecorder;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Size;
import android.view.Surface;
import android.view.TextureView;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Câmera nativa do Gemini Code. Usa Camera2 diretamente, sem Termux:API ou app de câmera externo.
 * Só compara quadros em baixa resolução para movimento; não identifica nem acompanha pessoas.
 */
public final class CameraNativa extends Activity implements TextureView.SurfaceTextureListener {
    private static final int PEDIDO_CAMERA = 850;
    private static final int PEDIDO_NOTIFICACOES = 851;
    private static final int PEDIDO_TERMUX = 852;
    private static final String PREFERENCIAS = "gemini_camera";
    private static final String FOTOS_DO_TERMUX = "fotos_pedidas_pelo_termux";
    private int orientacaoSensor = 90;
    private static final String CANAL_CAMERA = "gemini-camera-alertas";
    private TextureView preview;
    private TextView estado;
    private Button movimento;
    private Button alertas;
    private Button monitoramento;
    private boolean alertasAtivos = false;
    private boolean aguardandoPermissaoAlertas = false;
    private long ultimaNotificacaoMovimento = 0L;
    private HandlerThread thread;
    private Handler fundo;
    private CameraDevice camera;
    private CameraCaptureSession sessao;
    private CaptureRequest.Builder pedidoPreview;
    private ImageReader leitorFoto;
    private ImageReader leitorMovimento;
    private Surface superficiePreview;
    private MediaRecorder gravador;
    private File arquivoVideo;
    private Button video;
    private boolean gravando = false;
    private boolean modoUmaFoto = false;
    private int cameraFacing = CameraCharacteristics.LENS_FACING_BACK;
    private Size tamanhoPreview;
    private String cameraId;
    private boolean analisarMovimento = true;
    private boolean cameraAbrindo = false;
    private boolean consentiuNestaSessao = false;
    private boolean pausada = true;
    private int tentativasReconexao = 0;
    private final FrameMotionDetector detectorMovimento = new FrameMotionDetector();

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        modoUmaFoto = getIntent().getBooleanExtra("gemini_code_one_shot", false);
        // v0.103.0: girar a tela recria a atividade; o "sim" desta sessão continua valendo (a câmera volta sozinha)
        consentiuNestaSessao = saved != null && saved.getBoolean("consentiu", false);
        cameraFacing = getIntent().getIntExtra("gemini_camera_facing", CameraCharacteristics.LENS_FACING_BACK);
        if (getIntent().getBooleanExtra("gemini_code_delete_photo", false)) {
            apagarFotoCompartilhada(getIntent().getStringExtra("gemini_code_photo_name"));
            finish();
            return;
        }
        montarTela();
    }

    @Override protected void onSaveInstanceState(Bundle estadoSalvo) {
        super.onSaveInstanceState(estadoSalvo);
        estadoSalvo.putBoolean("consentiu", consentiuNestaSessao);
    }

    /**
     * Apaga a foto que o gemini-code pediu (gemini-code camera foto) e já copiou. v0.103.0: só uma foto que ESTE app
     * tirou a pedido do Termux (a lista guardada em salvarFoto); outro app que mande o mesmo pedido não apaga as fotos
     * que a pessoa tirou.
     */
    private void apagarFotoCompartilhada(String nome) {
        if (nome == null || !nome.matches("gemini-code-[0-9-]+\\.jpg")) return;
        SharedPreferences prefs = getSharedPreferences(PREFERENCIAS, MODE_PRIVATE);
        Set<String> pedidas = new HashSet<>(prefs.getStringSet(FOTOS_DO_TERMUX, new HashSet<>()));
        if (!pedidas.remove(nome)) return;
        prefs.edit().putStringSet(FOTOS_DO_TERMUX, pedidas).apply();
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            getContentResolver().delete(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                MediaStore.Images.Media.DISPLAY_NAME + "=? AND " + MediaStore.Images.Media.RELATIVE_PATH + " LIKE ?",
                new String[] { nome, Environment.DIRECTORY_PICTURES + "/GeminiCode%" });
        }
    }

    private void montarTela() {
        LinearLayout raiz = new LinearLayout(this);
        raiz.setOrientation(LinearLayout.VERTICAL);
        raiz.setPadding(16, 16, 16, 16);
        raiz.setBackgroundColor(0xff101820);

        estado = new TextView(this);
        estado.setTextColor(0xffffffff);
        estado.setTextSize(14);
        estado.setText("A câmera só inicia depois da sua autorização.");
        estado.setPadding(4, 8, 4, 12);

        preview = new TextureView(this);
        preview.setSurfaceTextureListener(this);
        raiz.addView(estado, new LinearLayout.LayoutParams(-1, -2));
        raiz.addView(preview, new LinearLayout.LayoutParams(-1, 0, 1));

        LinearLayout botoes = new LinearLayout(this);
        Button iniciar = new Button(this);
        iniciar.setText("Iniciar câmera");
        iniciar.setOnClickListener(v -> pedirConfirmacao());
        Button foto = new Button(this);
        foto.setText("Tirar foto");
        foto.setOnClickListener(v -> capturarFoto());
        video = new Button(this);
        video.setText("Gravar vídeo");
        video.setOnClickListener(v -> { if (gravando) pararGravacao(); else iniciarGravacao(); });
        movimento = new Button(this);
        atualizarTextoMovimento();
        movimento.setOnClickListener(v -> {
            analisarMovimento = !analisarMovimento;
            if (!analisarMovimento) detectorMovimento.reset();
            atualizarTextoMovimento();
        });
        alertas = new Button(this);
        atualizarTextoAlertas();
        alertas.setOnClickListener(v -> alternarAlertas());
        monitoramento = new Button(this);
        atualizarTextoMonitoramento();
        monitoramento.setOnClickListener(v -> alternarMonitoramentoSegundoPlano());
        Button alternar = new Button(this);
        alternar.setText(cameraFacing == CameraCharacteristics.LENS_FACING_BACK ? "Usar frontal" : "Usar traseira");
        alternar.setOnClickListener(v -> alternarCamera());
        Button fechar = new Button(this);
        fechar.setText("Fechar");
        fechar.setOnClickListener(v -> finish());
        botoes.addView(iniciar, new LinearLayout.LayoutParams(0, -2, 1));
        botoes.addView(foto, new LinearLayout.LayoutParams(0, -2, 1));
        botoes.addView(video, new LinearLayout.LayoutParams(0, -2, 1));
        botoes.addView(movimento, new LinearLayout.LayoutParams(0, -2, 1));
        botoes.addView(alertas, new LinearLayout.LayoutParams(0, -2, 1));
        botoes.addView(monitoramento, new LinearLayout.LayoutParams(0, -2, 1));
        botoes.addView(alternar, new LinearLayout.LayoutParams(0, -2, 1));
        botoes.addView(fechar, new LinearLayout.LayoutParams(0, -2, 1));
        raiz.addView(botoes);
        setContentView(raiz);
    }

    private void alternarCamera() {
        if (cameraAbrindo) { mostrar("Aguarde a câmera terminar de abrir."); return; }
        if (gravando) { mostrar("Pare a gravação antes de trocar de câmera."); return; }
        cameraFacing = cameraFacing == CameraCharacteristics.LENS_FACING_BACK
            ? CameraCharacteristics.LENS_FACING_FRONT : CameraCharacteristics.LENS_FACING_BACK;
        fecharCamera();
        if (preview != null && preview.isAvailable()) abrirCamera();
        mostrar(cameraFacing == CameraCharacteristics.LENS_FACING_BACK ? "Selecionada câmera traseira." : "Selecionada câmera frontal.");
    }

    private void atualizarTextoMonitoramento() {
        if (monitoramento != null) monitoramento.setText(CameraMonitorService.ativo ? (CameraMonitorService.comIa ? "Segundo plano: ligado (IA)" : "Segundo plano: ligado") : "Monitorar em segundo plano");
    }

    private void alternarMonitoramentoSegundoPlano() {
        if (CameraMonitorService.ativo) {
            stopService(new android.content.Intent(this, CameraMonitorService.class));
            atualizarTextoMonitoramento();
            mostrar("Monitoramento em segundo plano desligado.");
            if (!CameraMonitorService.ativo && consentiuNestaSessao && preview != null && preview.isAvailable()) abrirCamera();
            return;
        }
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.CAMERA }, PEDIDO_CAMERA);
            mostrar("Conceda a permissão da câmera e toque novamente para iniciar o monitoramento.");
            return;
        }
        AlertDialog.Builder dialogo = new AlertDialog.Builder(this)
            .setTitle("Monitoramento em segundo plano")
            .setMessage("A câmera traseira continuará ativa mesmo quando você sair desta tela. Uma notificação permanente ficará visível enquanto estiver ativo.\n\n"
                + "Só local: a análise de movimento é feita no aparelho; nenhuma imagem é gravada ou enviada.\n\n"
                + "Com IA: a cada movimento (no máximo um por minuto), uma foto pequena vai ao Gemini Code no Termux, que pede ao modelo configurado para descrever e contar o que aparece. A foto é apagada em até dois minutos.")
            .setNegativeButton("Cancelar", (dialog, which) -> dialog.dismiss())
            .setPositiveButton("Só local", (dialog, which) -> iniciarMonitoramento(false));
        if (android.os.Build.VERSION.SDK_INT >= 29) dialogo.setNeutralButton("Com IA", (dialog, which) -> {
            if (checkSelfPermission(Termux.PERMISSAO) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[] { Termux.PERMISSAO }, PEDIDO_TERMUX);
                return;
            }
            iniciarMonitoramento(true);
        });
        dialogo.show();
    }

    private void iniciarMonitoramento(boolean comIa) {
        fecharCamera();
        android.content.Intent servico = new android.content.Intent(this, CameraMonitorService.class);
        servico.putExtra(CameraMonitorService.EXTRA_IA, comIa);
        try {
            if (android.os.Build.VERSION.SDK_INT >= 26) startForegroundService(servico);
            else startService(servico);
            mostrar(comIa ? "Monitoramento com IA iniciado: o Gemini Code no Termux analisa cada movimento." : "Monitoramento local em segundo plano iniciado.");
            atualizarTextoMonitoramento();
        } catch (Exception e) {
            mostrar("Não foi possível iniciar o monitoramento: " + mensagem(e));
        }
    }

    private void atualizarTextoAlertas() {
        if (alertas != null) alertas.setText(alertasAtivos ? "Alertas: ligados" : "Alertas: desligados");
    }

    private void alternarAlertas() {
        if (alertasAtivos) { alertasAtivos = false; atualizarTextoAlertas(); mostrar("Notificações de movimento desligadas."); return; }
        if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            aguardandoPermissaoAlertas = true;
            requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, PEDIDO_NOTIFICACOES);
            return;
        }
        alertasAtivos = true; atualizarTextoAlertas(); mostrar("Notificações de movimento ligadas.");
    }

    private void notificarMovimento() {
        if (!alertasAtivos || System.currentTimeMillis() - ultimaNotificacaoMovimento < 30000L) return;
        ultimaNotificacaoMovimento = System.currentTimeMillis();
        if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager gerente = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (gerente == null) return;
        if (android.os.Build.VERSION.SDK_INT >= 26) gerente.createNotificationChannel(new NotificationChannel(CANAL_CAMERA, "Alertas da câmera", NotificationManager.IMPORTANCE_DEFAULT));
        Notification.Builder construtor = android.os.Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CANAL_CAMERA) : new Notification.Builder(this);
        Notification aviso = construtor.setSmallIcon(android.R.drawable.ic_menu_camera)
            .setContentTitle("Gemini Code · Câmera")
            .setContentText("Movimento detectado pela análise local.")
            .setAutoCancel(true).build();
        gerente.notify(8501, aviso);
    }

    private void atualizarTextoMovimento() {
        if (movimento != null) movimento.setText(analisarMovimento ? "Movimento: ligado" : "Movimento: desligado");
    }

    @Override
    protected void onResume() {
        super.onResume();
        pausada = false;
        atualizarTextoMonitoramento();
        if (CameraMonitorService.ativo) mostrar("Monitoramento em segundo plano ativo; desligue pelo botão ou pela notificação.");
        iniciarThread();
        if (!CameraMonitorService.ativo && consentiuNestaSessao && preview != null && preview.isAvailable()) abrirCamera();
        else if (preview != null) preview.setSurfaceTextureListener(this);
    }

    @Override
    protected void onPause() {
        pausada = true;
        cameraAbrindo = false;
        fecharCamera();
        pararThread();
        super.onPause();
    }

    private void iniciarThread() {
        if (thread != null) return;
        thread = new HandlerThread("GeminiCamera2");
        thread.start();
        fundo = new Handler(thread.getLooper());
    }

    private void pararThread() {
        if (thread == null) return;
        thread.quitSafely();
        try { thread.join(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        thread = null;
        fundo = null;
    }

    private void pedirConfirmacao() {
        new AlertDialog.Builder(this)
            .setTitle("Ativar câmera")
            .setMessage("A câmera traseira ficará ativa enquanto esta tela estiver aberta. Nenhuma imagem é enviada automaticamente; fotos ficam no espaço privado deste app.")
            .setNegativeButton("Cancelar", (dialog, which) -> dialog.dismiss())
            .setPositiveButton("Continuar", (dialog, which) -> {
                consentiuNestaSessao = true;
                if (preview != null && preview.isAvailable()) abrirCamera();
                else if (preview != null) preview.setSurfaceTextureListener(this);
            })
            .show();
    }

    private void abrirCamera() {
        if (pausada || !consentiuNestaSessao || fundo == null || isFinishing() || camera != null || cameraAbrindo) return;
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.CAMERA }, PEDIDO_CAMERA);
            return;
        }
        cameraAbrindo = true;
        try {
            CameraManager gerente = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
            escolherCamera(gerente);
            gerente.openCamera(cameraId, new CameraDevice.StateCallback() {
                @Override public void onOpened(CameraDevice aberta) {
                    cameraAbrindo = false;
                    if (pausada || !consentiuNestaSessao) { aberta.close(); return; }
                    camera = aberta;
                    tentativasReconexao = 0;
                    criarSessaoPreview();
                }
                @Override public void onDisconnected(CameraDevice desconectada) {
                    cameraAbrindo = false;
                    desconectada.close();
                    if (camera == desconectada) camera = null;
                    encerrarGravacaoPorFalha();
                    liberarSessao();
                    liberarLeitores();
                    mostrar("Câmera desconectada; tentando reconectar.");
                    agendarReconexao();
                }
                @Override public void onError(CameraDevice comErro, int erro) {
                    cameraAbrindo = false;
                    comErro.close();
                    if (camera == comErro) camera = null;
                    encerrarGravacaoPorFalha();
                    liberarSessao();
                    liberarLeitores();
                    mostrar("Erro da câmera: " + erro);
                    agendarReconexao();
                }
            }, fundo);
        } catch (SecurityException e) {
            cameraAbrindo = false;
            liberarLeitores();
            mostrar("Permissão da câmera não concedida.");
        } catch (Exception e) {
            cameraAbrindo = false;
            liberarLeitores();
            mostrar("Não foi possível abrir a câmera: " + mensagem(e));
            agendarReconexao();
        }
    }

    private void escolherCamera(CameraManager gerente) throws CameraAccessException {
        for (String id : gerente.getCameraIdList()) {
            CameraCharacteristics c = gerente.getCameraCharacteristics(id);
            Integer facing = c.get(CameraCharacteristics.LENS_FACING);
            if (facing != null && facing == cameraFacing) {
                cameraId = id;
                Integer sensor = c.get(CameraCharacteristics.SENSOR_ORIENTATION);
                orientacaoSensor = sensor == null ? 90 : sensor;
                android.hardware.camera2.params.StreamConfigurationMap mapa =
                    c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                if (mapa == null) throw new CameraAccessException(CameraAccessException.CAMERA_ERROR, "formatos indisponíveis");
                tamanhoPreview = escolherTamanho(mapa.getOutputSizes(SurfaceTexture.class), 640, 480);
                Size foto = escolherTamanho(mapa.getOutputSizes(ImageFormat.JPEG), 1600, 1200);
                Size movimentoSize = escolherTamanho(mapa.getOutputSizes(ImageFormat.YUV_420_888), 320, 240);
                leitorFoto = ImageReader.newInstance(foto.getWidth(), foto.getHeight(), ImageFormat.JPEG, 2);
                leitorFoto.setOnImageAvailableListener(this::salvarFoto, fundo);
                leitorMovimento = ImageReader.newInstance(movimentoSize.getWidth(), movimentoSize.getHeight(), ImageFormat.YUV_420_888, 2);
                leitorMovimento.setOnImageAvailableListener(this::analisarQuadro, fundo);
                return;
            }
        }
        throw new CameraAccessException(CameraAccessException.CAMERA_ERROR, "nenhuma câmera traseira disponível");
    }

    private Size escolherTamanho(Size[] tamanhos, int larguraMax, int alturaMax) throws CameraAccessException {
        if (tamanhos == null || tamanhos.length == 0) throw new CameraAccessException(CameraAccessException.CAMERA_ERROR, "tamanho de imagem indisponível");
        Size melhorDentroDoLimite = null;
        Size menorDisponivel = tamanhos[0];
        long maiorAreaPermitida = 0;
        long menorArea = Long.MAX_VALUE;
        for (Size s : tamanhos) {
            long area = (long) s.getWidth() * s.getHeight();
            if (area < menorArea) { menorArea = area; menorDisponivel = s; }
            if (s.getWidth() <= larguraMax && s.getHeight() <= alturaMax && area > maiorAreaPermitida) {
                maiorAreaPermitida = area;
                melhorDentroDoLimite = s;
            }
        }
        return melhorDentroDoLimite != null ? melhorDentroDoLimite : menorDisponivel;
    }

    private void criarSessaoPreview() {
        try {
            SurfaceTexture textura = preview.getSurfaceTexture();
            if (textura == null || camera == null) return;
            textura.setDefaultBufferSize(tamanhoPreview.getWidth(), tamanhoPreview.getHeight());
            runOnUiThread(() -> configurarTransformacao(preview.getWidth(), preview.getHeight()));
            if (superficiePreview != null) superficiePreview.release();
            superficiePreview = new Surface(textura);
            pedidoPreview = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
            pedidoPreview.addTarget(superficiePreview);
            pedidoPreview.addTarget(leitorMovimento.getSurface());
            camera.createCaptureSession(
                Arrays.asList(superficiePreview, leitorFoto.getSurface(), leitorMovimento.getSurface()),
                new CameraCaptureSession.StateCallback() {
                    @Override public void onConfigured(CameraCaptureSession pronta) {
                        if (camera == null) { pronta.close(); return; }
                        sessao = pronta;
                        try {
                            pedidoPreview.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
                            sessao.setRepeatingRequest(pedidoPreview.build(), null, fundo);
                            mostrar("Câmera ativa · análise local · sem gravação automática.");
                        } catch (CameraAccessException e) { mostrar("Falha ao iniciar prévia: " + mensagem(e)); }
                    }
                    @Override public void onConfigureFailed(CameraCaptureSession falhou) {
                        mostrar("O aparelho não aceitou a configuração da câmera.");
                    }
                }, fundo
            );
        } catch (Exception e) { mostrar("Falha na prévia: " + mensagem(e)); }
    }

    /** Graus da tela (0, 90, 180, 270) conforme o aparelho está girado agora. */
    private int grausDaTela() {
        int rotacao = getWindowManager().getDefaultDisplay().getRotation();
        switch (rotacao) {
            case Surface.ROTATION_90: return 90;
            case Surface.ROTATION_180: return 180;
            case Surface.ROTATION_270: return 270;
            default: return 0;
        }
    }

    /** A orientação da foto: o sensor (quase sempre deitado) mais a rotação da tela; a frontal gira ao contrário. */
    private int orientacaoJpeg() {
        int tela = grausDaTela();
        if (cameraFacing == CameraCharacteristics.LENS_FACING_FRONT) return (orientacaoSensor + tela) % 360;
        return (orientacaoSensor - tela + 360) % 360;
    }

    /** A prévia na TextureView fica em pé e sem esticar em qualquer rotação (o exemplo Camera2Basic do Android). */
    private void configurarTransformacao(int largura, int altura) {
        if (preview == null || tamanhoPreview == null || largura == 0 || altura == 0) return;
        int rotacao = getWindowManager().getDefaultDisplay().getRotation();
        Matrix matriz = new Matrix();
        RectF vista = new RectF(0, 0, largura, altura);
        RectF buffer = new RectF(0, 0, tamanhoPreview.getHeight(), tamanhoPreview.getWidth());
        float cx = vista.centerX(), cy = vista.centerY();
        if (rotacao == Surface.ROTATION_90 || rotacao == Surface.ROTATION_270) {
            buffer.offset(cx - buffer.centerX(), cy - buffer.centerY());
            matriz.setRectToRect(vista, buffer, Matrix.ScaleToFit.FILL);
            float escala = Math.max((float) altura / tamanhoPreview.getHeight(), (float) largura / tamanhoPreview.getWidth());
            matriz.postScale(escala, escala, cx, cy);
            matriz.postRotate(90 * (rotacao - 2), cx, cy);
        } else if (rotacao == Surface.ROTATION_180) {
            matriz.postRotate(180, cx, cy);
        }
        preview.setTransform(matriz);
    }

    private void iniciarGravacao() {
        if (camera == null || sessao == null || gravando || tamanhoPreview == null) { mostrar("A câmera ainda não está pronta para gravar."); return; }
        try {
            File pasta = getExternalFilesDir(Environment.DIRECTORY_MOVIES);
            if (pasta == null) pasta = getFilesDir();
            if (!pasta.exists() && !pasta.mkdirs()) throw new java.io.IOException("pasta privada indisponível");
            arquivoVideo = new File(pasta, "gemini-code-" + new SimpleDateFormat("yyyyMMdd-HHmmss-SSS", Locale.US).format(new Date()) + ".mp4");
            gravador = new MediaRecorder();
            gravador.setVideoSource(MediaRecorder.VideoSource.SURFACE);
            gravador.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            gravador.setOutputFile(arquivoVideo.getAbsolutePath());
            gravador.setVideoEncoder(MediaRecorder.VideoEncoder.H264);
            gravador.setVideoSize(tamanhoPreview.getWidth(), tamanhoPreview.getHeight());
            gravador.setVideoFrameRate(20);
            gravador.setVideoEncodingBitRate(1500000);
            gravador.prepare();
            final Surface superficieVideo = gravador.getSurface();
            sessao.close(); sessao = null;
            camera.createCaptureSession(Arrays.asList(superficiePreview, leitorMovimento.getSurface(), superficieVideo), new CameraCaptureSession.StateCallback() {
                @Override public void onConfigured(CameraCaptureSession nova) {
                    if (camera == null || pausada) { nova.close(); liberarGravador(); return; }
                    sessao = nova;
                    try {
                        CaptureRequest.Builder pedido = camera.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
                        pedido.addTarget(superficiePreview); pedido.addTarget(leitorMovimento.getSurface()); pedido.addTarget(superficieVideo);
                        nova.setRepeatingRequest(pedido.build(), null, fundo);
                        gravador.start(); gravando = true; atualizarTextoVideo();
                        mostrar("Gravando vídeo localmente · sem áudio · sem envio automático.");
                    } catch (Exception e) { mostrar("Falha ao iniciar vídeo: " + mensagem(e)); liberarGravador(); criarSessaoPreview(); }
                }
                @Override public void onConfigureFailed(CameraCaptureSession falhou) { mostrar("O aparelho não aceitou a configuração de vídeo."); liberarGravador(); criarSessaoPreview(); }
            }, fundo);
        } catch (Exception e) { liberarGravador(); mostrar("Falha ao preparar vídeo: " + mensagem(e)); }
    }

    private void pararGravacao() {
        if (!gravando) return;
        gravando = false;
        try { if (sessao != null) sessao.stopRepeating(); } catch (Exception ignored) { }
        try { if (gravador != null) gravador.stop(); }
        catch (RuntimeException e) { if (arquivoVideo != null) arquivoVideo.delete(); mostrar("Gravação inválida; arquivo descartado."); }
        liberarGravador();
        liberarSessao();
        if (camera != null && !pausada) criarSessaoPreview();
        if (arquivoVideo != null && arquivoVideo.exists() && arquivoVideo.length() > 0) mostrar("Vídeo salvo no espaço privado do app: " + arquivoVideo.getName());
    }

    private void atualizarTextoVideo() {
        runOnUiThread(() -> { if (video != null) video.setText(gravando ? "Parar vídeo" : "Gravar vídeo"); });
    }

    private void agendarReconexao() {
        if (fundo == null || pausada || !consentiuNestaSessao || tentativasReconexao >= 5) return;
        tentativasReconexao++;
        fundo.postDelayed(() -> {
            if (!pausada && camera == null && !cameraAbrindo) abrirCamera();
        }, Math.min(1000L * tentativasReconexao, 5000L));
    }

    private void encerrarGravacaoPorFalha() {
        if (gravando && gravador != null) {
            try { gravador.stop(); }
            catch (RuntimeException e) { if (arquivoVideo != null) arquivoVideo.delete(); }
        }
        liberarGravador();
    }

    private void liberarSessao() {
        if (sessao != null) { try { sessao.close(); } catch (Exception ignored) { } sessao = null; }
    }

    private void liberarLeitores() {
        if (leitorFoto != null) { leitorFoto.close(); leitorFoto = null; }
        if (leitorMovimento != null) { leitorMovimento.close(); leitorMovimento = null; }
    }

    private void liberarGravador() {
        gravando = false;
        if (gravador != null) { try { gravador.reset(); } catch (Exception ignored) { } try { gravador.release(); } catch (Exception ignored) { } gravador = null; }
        if (arquivoVideo != null && arquivoVideo.exists() && arquivoVideo.length() == 0) arquivoVideo.delete();
        atualizarTextoVideo();
    }
    private void analisarQuadro(ImageReader reader) {
        Image imagem = null;
        try {
            imagem = reader.acquireLatestImage();
            if (imagem == null) return;
            if (!analisarMovimento) return;
            Image.Plane plano = imagem.getPlanes()[0];
            ByteBuffer buffer = plano.getBuffer().duplicate();
            int largura = imagem.getWidth(), altura = imagem.getHeight();
            byte[] amostra = new byte[32 * 18];
            for (int y = 0; y < 18; y++) {
                for (int x = 0; x < 32; x++) {
                    int px = Math.min(largura - 1, x * largura / 32);
                    int py = Math.min(altura - 1, y * altura / 18);
                    int indice = py * plano.getRowStride() + px * plano.getPixelStride();
                    amostra[y * 32 + x] = buffer.get(indice);
                }
            }
            if (detectorMovimento.detect(amostra)) { mostrar("Movimento detectado · análise local."); notificarMovimento(); }
        } catch (Exception e) {
            mostrar("Análise de movimento indisponível: " + mensagem(e));
        } finally {
            if (imagem != null) imagem.close();
        }
    }

    private void capturarFoto() {
        if (gravando) { mostrar("Pare a gravação antes de tirar uma foto."); return; }
        if (camera == null || sessao == null || leitorFoto == null) {
            mostrar("A câmera ainda não está pronta.");
            return;
        }
        try {
            CaptureRequest.Builder captura = camera.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE);
            captura.addTarget(leitorFoto.getSurface());
            captura.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
            captura.set(CaptureRequest.JPEG_ORIENTATION, orientacaoJpeg());
            sessao.capture(captura.build(), new CameraCaptureSession.CaptureCallback() {
                @Override public void onCaptureCompleted(CameraCaptureSession s, CaptureRequest r, TotalCaptureResult result) {
                    try { if (sessao != null && pedidoPreview != null) sessao.setRepeatingRequest(pedidoPreview.build(), null, fundo); }
                    catch (CameraAccessException e) { mostrar("Foto capturada; prévia precisa ser reiniciada."); }
                }
            }, fundo);
            mostrar("Capturando foto…");
        } catch (Exception e) { mostrar("Não foi possível capturar: " + mensagem(e)); }
    }

    private void salvarFoto(ImageReader reader) {
        Image imagem = null;
        try {
            imagem = reader.acquireNextImage();
            if (imagem == null) return;
            ByteBuffer buffer = imagem.getPlanes()[0].getBuffer();
            byte[] bytes = new byte[buffer.remaining()];
            buffer.get(bytes);
            String nome = "gemini-code-" + new SimpleDateFormat("yyyyMMdd-HHmmss-SSS", Locale.US).format(new Date()) + ".jpg";
            ContentValues valores = new ContentValues();
            valores.put(MediaStore.Images.Media.DISPLAY_NAME, nome);
            valores.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            Uri uri = null;
            if (android.os.Build.VERSION.SDK_INT >= 29) {
                valores.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/GeminiCode");
                valores.put(MediaStore.Images.Media.IS_PENDING, 1);
                uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, valores);
            }
            if (uri != null) {
                try (java.io.OutputStream saida = getContentResolver().openOutputStream(uri, "w")) {
                    if (saida == null) throw new java.io.IOException("não foi possível abrir o destino da foto");
                    saida.write(bytes);
                } catch (Exception e) {
                    getContentResolver().delete(uri, null, null);
                    throw e;
                }
                ContentValues publicar = new ContentValues();
                publicar.put(MediaStore.Images.Media.IS_PENDING, 0);
                getContentResolver().update(uri, publicar, null, null);
                if (modoUmaFoto) {
                    SharedPreferences prefs = getSharedPreferences(PREFERENCIAS, MODE_PRIVATE);
                    Set<String> pedidas = new HashSet<>(prefs.getStringSet(FOTOS_DO_TERMUX, new HashSet<>()));
                    pedidas.add(nome);
                    prefs.edit().putStringSet(FOTOS_DO_TERMUX, pedidas).apply();
                }
                mostrar("Foto salva em Pictures/GeminiCode: " + nome);
                if (modoUmaFoto) runOnUiThread(this::finish);
            } else {
                File pasta = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
                if (pasta == null) pasta = getFilesDir();
                if (!pasta.exists() && !pasta.mkdirs()) throw new java.io.IOException("pasta privada indisponível");
                File arquivo = new File(pasta, nome);
                try (FileOutputStream saida = new FileOutputStream(arquivo)) { saida.write(bytes); }
                mostrar("Foto salva no espaço privado do app: " + nome);
                if (modoUmaFoto) runOnUiThread(this::finish);
            }
        } catch (Exception e) { mostrar("Falha ao salvar foto: " + mensagem(e)); }
        finally { if (imagem != null) imagem.close(); }
    }

    private void fecharCamera() {
        encerrarGravacaoPorFalha();
        liberarSessao();
        if (superficiePreview != null) { superficiePreview.release(); superficiePreview = null; }
        if (camera != null) { camera.close(); camera = null; }
        liberarLeitores();
        detectorMovimento.reset();
    }

    private void mostrar(String texto) {
        runOnUiThread(() -> { if (estado != null) estado.setText(texto); });
    }

    private String mensagem(Exception e) {
        return e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == PEDIDO_NOTIFICACOES) {
            boolean concedida = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
            alertasAtivos = aguardandoPermissaoAlertas && concedida;
            aguardandoPermissaoAlertas = false;
            atualizarTextoAlertas();
            mostrar(concedida ? "Notificações de movimento ligadas." : "Permissão de notificações não concedida; câmera continua funcionando.");
            return;
        }
        if (requestCode == PEDIDO_TERMUX) {
            boolean concedida = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
            if (concedida) iniciarMonitoramento(true);
            else mostrar("Sem a permissão \"Executar comandos no Termux\" a IA não recebe as fotos; use \"Só local\" ou conceda em Configurações > Apps.");
            return;
        }
        if (requestCode == PEDIDO_CAMERA) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) abrirCamera();
            else { Toast.makeText(this, "A permissão é necessária para abrir a câmera.", Toast.LENGTH_LONG).show(); finish(); }
        }
    }

    @Override public void onSurfaceTextureAvailable(SurfaceTexture surface, int width, int height) { if (!CameraMonitorService.ativo && consentiuNestaSessao) abrirCamera(); }
    @Override public void onSurfaceTextureSizeChanged(SurfaceTexture surface, int width, int height) { configurarTransformacao(width, height); }
    @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture surface) {
        fecharCamera();
        return true;
    }
    @Override public void onSurfaceTextureUpdated(SurfaceTexture surface) { }
}
