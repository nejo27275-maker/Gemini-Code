package br.geminicode.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.ImageFormat;
import android.graphics.Matrix;
import android.graphics.Outline;
import android.graphics.RectF;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureFailure;
import android.hardware.camera2.CaptureRequest;
import android.media.Image;
import android.media.ImageReader;
import android.media.MediaActionSound;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Size;
import android.view.GestureDetector;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.TextureView;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.view.ViewTreeObserver;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.text.DateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * A Gemini Câmera: Camera2 direto, sem o Termux:API nem outro app de câmera. A imagem fica neste aparelho: este código não
 * fala com a internet. "Vigiar" só compara quadros pequenos: não identifica nem acompanha pessoas.
 *
 * v0.115.0, a tela nova: três modos (foto, vídeo e vigiar) em vez de oito botões espremidos; a prévia sem esticar; o vídeo
 * em pé, com som se a pessoa quiser, e na galeria (ficava escondido na pasta do app); a luz; a câmera USB; e a última foto
 * com "Perguntar à IA", que só a põe na bandeja do chat.
 *
 * Duas linhas: a da tela e a da câmera (`fundo`). O que a câmera usa (o aparelho, a sessão, o gravador) só muda na dela.
 */
public final class CameraNativa extends Activity implements TextureView.SurfaceTextureListener {
    private static final int PEDIDO_CAMERA = 850;
    private static final int PEDIDO_NOTIFICACOES = 851;
    private static final int PEDIDO_TERMUX = 852;
    private static final int PEDIDO_MICROFONE = 853;
    private static final String PREFERENCIAS = "gemini_camera";
    private static final String FOTOS_DO_TERMUX = "fotos_pedidas_pelo_termux";
    private static final int FOTO = 0;
    private static final int VIDEO = 1;
    private static final int VIGIAR = 2;
    private static final int QUADROS = 30;
    private static final int MAX_RECONEXOES = 5;
    private static final long PRAZO_DA_IMAGEM_MS = 8000;
    private static final long PRAZO_DA_FOTO_MS = 10000;
    private static final long CURTO_MS = 2000; // até aqui, sem nenhum quadro, a pessoa é que parou depressa demais

    // a tela
    private Quadro quadro;
    private TextureView preview;
    private View capa;
    private TextView capaTitulo;
    private TextView capaTexto;
    private Button capaBotao;
    private View etiqueta;
    private View ponto;
    private TextView estado;
    private View faixa;
    private TextView recado;
    private View ver;
    private View perguntar;
    private TextView opcao;
    private View[] modos;
    private ImageView disparo;
    private ImageView ultima;
    private View trocar;
    private ImageView luz;
    private View mexeu;
    private final Handler tela = new Handler(Looper.getMainLooper());
    private final Runnable esconderFaixa = () -> faixa.setVisibility(View.GONE);
    private final Runnable apagarContorno = () -> mexeu.setVisibility(View.GONE);
    private boolean modoUmaFoto;
    private boolean avisos;
    private boolean aguardandoPermissaoAlertas;
    private boolean ligada; // a imagem está aparecendo
    private boolean negada; // o Android disse não à câmera
    private int vezes;
    private String ultimaVez = "";
    private Uri ultimaUri;
    private String ultimoTipo;

    // as duas linhas leem
    private volatile boolean consentiuNestaSessao;
    private volatile boolean pausada = true;
    private volatile int cameraFacing = CameraCharacteristics.LENS_FACING_BACK;
    private volatile String cameraId; // a que a pessoa escolheu ao virar (null: a principal do lado)
    private volatile int modo = FOTO;
    private volatile boolean comSom;
    private volatile boolean luzLigada;
    private volatile boolean esperandoImagem;
    private volatile SurfaceTexture textura;
    private volatile Lente lente;
    private volatile Size tamanhoPreview;
    private volatile Handler fundo;

    // só a linha da câmera
    private HandlerThread thread;
    private CameraDevice camera;
    private CameraCaptureSession sessao;
    private Surface superficiePreview;
    private ImageReader leitorFoto;
    private ImageReader leitorMovimento;
    private Size tamanhoVideo;
    private MediaRecorder gravador;
    private NaGaleria destino;
    private ParcelFileDescriptor aberto;
    private long gravandoDesde;
    private boolean gravandoSom;
    private boolean cameraAbrindo;
    private int fotografando; // o número da foto que está saindo; 0: nenhuma
    private int fotos;
    private int tentativasReconexao;
    private volatile boolean esperandoVolta; // não há câmera (a USB saiu, ou outro app pegou): quando ela voltar, liga sozinha
    private final CameraManager.AvailabilityCallback chegada = new CameraManager.AvailabilityCallback() {
        @Override
        public void onCameraAvailable(String id) {
            if (esperandoVolta) naTela(CameraNativa.this::ligar);
        }
    };
    private long ultimoMovimento = -60000;
    private long ultimaNotificacao = -60000;
    private final FrameMotionDetector detectorMovimento = new FrameMotionDetector();
    private MediaActionSound sons;

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        Intent i = getIntent();
        if (i.getBooleanExtra("gemini_code_delete_photo", false)) {
            apagarFotoCompartilhada(i.getStringExtra("gemini_code_photo_name"));
            finish();
            return;
        }
        modoUmaFoto = i.getBooleanExtra("gemini_code_one_shot", false);
        cameraFacing = i.getIntExtra("gemini_camera_facing", CameraCharacteristics.LENS_FACING_BACK);
        if (guardado != null) {
            // girar a tela recria a atividade: o "sim" desta sessão continua valendo, e a câmera volta sozinha
            consentiuNestaSessao = guardado.getBoolean("consentiu");
            cameraFacing = guardado.getInt("lado", cameraFacing);
            cameraId = guardado.getString("qual");
            modo = guardado.getInt("modo");
            comSom = guardado.getBoolean("som");
            avisos = guardado.getBoolean("avisos");
            vezes = guardado.getInt("vezes");
            ultimaVez = guardado.getString("ultimaVez", "");
            ultimaUri = guardado.getParcelable("ultima");
            ultimoTipo = guardado.getString("ultimoTipo");
        }
        sons = new MediaActionSound();
        montarTela();
    }

    @Override
    protected void onSaveInstanceState(Bundle b) {
        super.onSaveInstanceState(b);
        b.putBoolean("consentiu", consentiuNestaSessao);
        b.putInt("lado", cameraFacing);
        b.putString("qual", cameraId);
        b.putInt("modo", modo);
        b.putBoolean("som", comSom);
        b.putBoolean("avisos", avisos);
        b.putInt("vezes", vezes);
        b.putString("ultimaVez", ultimaVez);
        b.putParcelable("ultima", ultimaUri);
        b.putString("ultimoTipo", ultimoTipo);
    }

    /**
     * Apaga a foto que o gemini-code pediu (gemini-code camera foto) e já copiou: só uma foto que ESTE app tirou a pedido
     * do Termux (a lista guardada em salvarFoto); outro app que mande o mesmo pedido não apaga as fotos da pessoa.
     */
    private void apagarFotoCompartilhada(String nome) {
        if (nome == null || !nome.matches("gemini-code-[0-9-]+\\.jpg")) return;
        SharedPreferences prefs = getSharedPreferences(PREFERENCIAS, MODE_PRIVATE);
        Set<String> pedidas = new HashSet<>(prefs.getStringSet(FOTOS_DO_TERMUX, new HashSet<>()));
        if (!pedidas.remove(nome)) return;
        prefs.edit().putStringSet(FOTOS_DO_TERMUX, pedidas).apply();
        if (Build.VERSION.SDK_INT >= 29) {
            getContentResolver().delete(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                MediaStore.Images.Media.DISPLAY_NAME + "=? AND " + MediaStore.Images.Media.RELATIVE_PATH + " LIKE ?",
                new String[] { nome, Environment.DIRECTORY_PICTURES + "/GeminiCode%" });
        }
    }

    // -----------------------------------------------------------------------------------------------------------------
    // A tela
    // -----------------------------------------------------------------------------------------------------------------

    private void montarTela() {
        setContentView(R.layout.camera);
        quadro = findViewById(R.id.cam_quadro);
        preview = findViewById(R.id.cam_previa);
        capa = findViewById(R.id.cam_capa);
        capaTitulo = findViewById(R.id.cam_capa_titulo);
        capaTexto = findViewById(R.id.cam_capa_texto);
        capaBotao = findViewById(R.id.cam_ligar);
        etiqueta = findViewById(R.id.cam_etiqueta);
        ponto = findViewById(R.id.cam_ponto);
        estado = findViewById(R.id.cam_estado);
        faixa = findViewById(R.id.cam_faixa);
        recado = findViewById(R.id.cam_recado);
        ver = findViewById(R.id.cam_ver);
        perguntar = findViewById(R.id.cam_perguntar);
        opcao = findViewById(R.id.cam_opcao);
        disparo = findViewById(R.id.cam_disparo);
        ultima = findViewById(R.id.cam_ultima);
        trocar = findViewById(R.id.cam_trocar);
        luz = findViewById(R.id.cam_luz);
        mexeu = findViewById(R.id.cam_mexeu);
        modos = new View[] { findViewById(R.id.cam_modo_foto), findViewById(R.id.cam_modo_video), findViewById(R.id.cam_modo_vigiar) };
        capa.setClipToOutline(true);
        ultima.setOutlineProvider(new ViewOutlineProvider() {
            @Override
            public void getOutline(View v, Outline o) {
                o.setOval(0, 0, v.getWidth(), v.getHeight());
            }
        });
        ultima.setClipToOutline(true);
        preview.setSurfaceTextureListener(this);

        for (int m = 0; m < modos.length; m++) {
            final int este = m;
            modos[m].setOnClickListener(v -> escolherModo(este));
        }
        // quem pediu quer uma foto: sem os outros modos
        if (modoUmaFoto) findViewById(R.id.cam_modos).setVisibility(View.INVISIBLE);
        findViewById(R.id.cam_fechar).setOnClickListener(v -> finish());
        disparo.setOnClickListener(v -> disparar());
        trocar.setOnClickListener(v -> alternarCamera());
        // dois toques na imagem também viram a câmera, como nos outros apps de câmera
        GestureDetector toques = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onDown(MotionEvent e) {
                return true;
            }

            @Override
            public boolean onDoubleTap(MotionEvent e) {
                alternarCamera();
                return true;
            }
        });
        preview.setOnTouchListener((v, e) -> toques.onTouchEvent(e));
        luz.setOnClickListener(v -> alternarLuz());
        opcao.setOnClickListener(v -> alternarOpcao());
        ultima.setOnClickListener(v -> abrirNaGaleria());
        ver.setOnClickListener(v -> abrirNaGaleria());
        perguntar.setOnClickListener(v -> perguntarNoChat());
        mostrarModo();
        if (ultimaUri != null) naCamera(() -> mostrarMiniatura(ultimaUri));
    }

    /** O que cada modo mostra: a opção dele, o desenho do disparo e o que o leitor de tela diz. */
    private void mostrarModo() {
        boolean grava = etiqueta.getTag() != null;
        for (int m = 0; m < modos.length; m++) {
            modos[m].setSelected(m == modo);
            modos[m].setEnabled(!grava);
            modos[m].setAlpha(grava && m != modo ? 0.4f : 1);
        }
        opcao.setVisibility(modo == FOTO ? View.INVISIBLE : View.VISIBLE);
        opcao.setSelected(modo == VIDEO ? comSom : avisos);
        opcao.setText(modo == VIDEO ? (comSom ? R.string.cam_com_som : R.string.cam_sem_som) : avisos ? R.string.cam_avisos_ligados : R.string.cam_avisos_desligados);
        opcao.setCompoundDrawablesRelativeWithIntrinsicBounds(modo == VIDEO ? R.drawable.ic_microfone : R.drawable.ic_sino, 0, 0, 0);
        opcao.setEnabled(!grava);
        disparo.setBackgroundResource(modo == FOTO ? R.drawable.camera_disparo_foto : modo == VIGIAR ? R.drawable.camera_disparo_vigiar : grava ? R.drawable.camera_disparo_parar : R.drawable.camera_disparo_video);
        if (modo == VIGIAR) disparo.setImageResource(R.drawable.ic_olho);
        else disparo.setImageDrawable(null);
        disparo.setContentDescription(getString(modo == FOTO ? R.string.cam_tirar : modo == VIGIAR ? R.string.cam_continuar_vigia : grava ? R.string.cam_parar_video : R.string.cam_gravar));
        disparo.setEnabled(ligada);
        disparo.setAlpha(ligada ? 1 : 0.35f);
        trocar.setEnabled(!grava);
        luz.setSelected(luzLigada);
        luz.setContentDescription(getString(luzLigada ? R.string.cam_apagar_luz : R.string.cam_ligar_luz));
        if (!grava) {
            boolean vigia = modo == VIGIAR && ligada;
            etiqueta.setVisibility(vigia ? View.VISIBLE : View.GONE);
            ponto.setVisibility(View.GONE);
            if (vigia) estado.setText(vezes == 0 ? "Vigiando: nada se mexeu" : "Algo se mexeu às " + ultimaVez + (vezes == 1 ? "" : " (" + vezes + " vezes)"));
        }
        // vigiando ou gravando, a tela não apaga sozinha (apagar pausa a câmera)
        quadro.setKeepScreenOn(ligada && (grava || modo == VIGIAR));
    }

    /** O que aparece no lugar da imagem. Sem `botao` (0), só o texto. */
    private void mostrarCapa(CharSequence titulo, CharSequence texto, int botao, Runnable aoTocar) {
        esperandoImagem = false;
        ligada = false;
        capa.animate().cancel();
        capa.setAlpha(1);
        capa.setVisibility(View.VISIBLE);
        capaTitulo.setText(titulo);
        capaTexto.setText(texto);
        capaTexto.setVisibility(texto.length() == 0 ? View.GONE : View.VISIBLE);
        capaBotao.setVisibility(botao == 0 ? View.GONE : View.VISIBLE);
        if (botao != 0) capaBotao.setText(botao);
        capaBotao.setOnClickListener(aoTocar == null ? null : v -> aoTocar.run());
        luz.setVisibility(View.INVISIBLE);
        mostrarModo();
    }

    private void capaDesligada() {
        mostrarCapa(getString(modoUmaFoto ? R.string.cam_pedido_titulo : R.string.cam_capa_titulo),
            getString(modoUmaFoto ? R.string.cam_pedido_texto : R.string.cam_capa_texto), R.string.cam_ligar, this::pedirConfirmacao);
    }

    /** O toque em "Ligar a câmera", com o texto que diz para onde a imagem vai logo acima: é ele que autoriza. */
    private void pedirConfirmacao() {
        consentiuNestaSessao = true;
        ligar();
    }

    private void ligar() {
        esperandoVolta = false;
        if (!consentiuNestaSessao || pausada || CameraMonitorService.ativo) return;
        mostrarCapa(getString(R.string.cam_abrindo), "", 0, null);
        tentar();
    }

    private void tentar() {
        naCamera(() -> {
            tentativasReconexao = 0;
            abrirCamera();
        });
    }

    private void naCamera(Runnable r) {
        Handler f = fundo;
        if (f != null) f.post(r);
    }

    private void naTela(Runnable r) {
        runOnUiThread(() -> { if (!isDestroyed()) r.run(); });
    }

    /** Um recado curto embaixo da imagem; some sozinho no tempo de ler. */
    private void mostrar(String texto) {
        naTela(() -> {
            tela.removeCallbacks(esconderFaixa);
            recado.setText(texto);
            ver.setVisibility(View.GONE);
            perguntar.setVisibility(View.GONE);
            faixa.setVisibility(View.VISIBLE);
            faixa.bringToFront();
            tela.postDelayed(esconderFaixa, Math.max(4000, texto.length() * 90L));
        });
    }

    private void escolherModo(int novo) {
        if (novo == modo) return;
        modo = novo;
        faixa.setVisibility(View.GONE);
        if (novo == VIGIAR) {
            vezes = 0;
            ultimaVez = "";
        }
        mostrarModo();
        naCamera(this::criarSessao);
    }

    private void disparar() {
        if (!ligada) return;
        if (modo == VIGIAR) {
            alternarMonitoramentoSegundoPlano();
            return;
        }
        disparo.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
        if (modo == FOTO) naCamera(this::capturarFoto);
        else naCamera(() -> { if (gravador == null) iniciarGravacao(); else pararGravacao(); });
    }

    /** Os botões de volume também disparam, como na câmera do celular. */
    @Override
    public boolean onKeyDown(int tecla, KeyEvent e) {
        if (!ehDisparo(tecla)) return super.onKeyDown(tecla, e);
        if (e.getRepeatCount() == 0) disparar();
        return true;
    }

    @Override
    public boolean onKeyUp(int tecla, KeyEvent e) {
        return ehDisparo(tecla) || super.onKeyUp(tecla, e);
    }

    private boolean ehDisparo(int tecla) {
        return ligada && modo != VIGIAR && (tecla == KeyEvent.KEYCODE_VOLUME_UP || tecla == KeyEvent.KEYCODE_VOLUME_DOWN || tecla == KeyEvent.KEYCODE_CAMERA);
    }

    private void alternarCamera() {
        naCamera(() -> {
            if (gravador != null || cameraAbrindo) return;
            try {
                List<Lente> todas = Lente.todas((CameraManager) getSystemService(Context.CAMERA_SERVICE));
                if (todas.size() < 2) return;
                int agora = 0;
                for (int i = 0; i < todas.size(); i++) if (lente != null && todas.get(i).id.equals(lente.id)) agora = i;
                Lente outra = todas.get((agora + 1) % todas.size());
                cameraFacing = outra.lado;
                cameraId = outra.id;
            } catch (CameraAccessException | RuntimeException e) {
                mostrar("Não deu para virar a câmera: " + mensagem(e));
                return;
            }
            luzLigada = false;
            fecharCamera();
            naTela(this::ligar);
        });
    }

    private void alternarLuz() {
        luzLigada = !luzLigada;
        mostrarModo();
        naCamera(this::repetir);
    }

    private void alternarOpcao() {
        if (modo == VIGIAR) {
            alternarAlertas();
            return;
        }
        if (!comSom && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, PEDIDO_MICROFONE);
            return;
        }
        comSom = !comSom;
        mostrarModo();
    }

    private void alternarAlertas() {
        if (!avisos && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            aguardandoPermissaoAlertas = true;
            requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, PEDIDO_NOTIFICACOES);
            return;
        }
        avisos = !avisos;
        mostrarModo();
    }

    private void abrirNaGaleria() {
        if (ultimaUri == null) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(ultimaUri, ultimoTipo).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        } catch (ActivityNotFoundException e) {
            mostrar(getString(R.string.sem_app_para_isso));
        }
    }

    /** A foto (ou o vídeo) vai para a bandeja do chat; quem escreve a pergunta e manda é a pessoa. */
    private void perguntarNoChat() {
        if (ultimaUri != null) startActivity(App.perguntarSobre(this, ultimaUri, ultimoTipo));
    }

    // -----------------------------------------------------------------------------------------------------------------
    // A câmera
    // -----------------------------------------------------------------------------------------------------------------

    @Override
    protected void onResume() {
        super.onResume();
        if (preview == null) return;
        pausada = false;
        iniciarThread();
        ((CameraManager) getSystemService(Context.CAMERA_SERVICE)).registerAvailabilityCallback(chegada, fundo);
        if (CameraMonitorService.ativo) capaDoMonitor();
        else if (negada && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) capaNegada();
        else if (!consentiuNestaSessao) capaDesligada();
        else ligar();
    }

    @Override
    protected void onPause() {
        pausada = true;
        esperandoVolta = false;
        ((CameraManager) getSystemService(Context.CAMERA_SERVICE)).unregisterAvailabilityCallback(chegada);
        naCamera(this::fecharCamera);
        pararThread();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        tela.removeCallbacksAndMessages(null);
        if (sons != null) sons.release();
        super.onDestroy();
    }

    private void iniciarThread() {
        if (thread != null) return;
        thread = new HandlerThread("GeminiCamera2");
        thread.start();
        fundo = new Handler(thread.getLooper());
    }

    /** Espera o que já foi pedido (fechar a câmera, terminar o vídeo) e encerra a linha dela. */
    private void pararThread() {
        if (thread == null) return;
        thread.quitSafely();
        try {
            thread.join();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        thread = null;
        fundo = null;
    }

    private void abrirCamera() {
        if (pausada || !consentiuNestaSessao || textura == null || camera != null || cameraAbrindo || isFinishing()) return;
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            naTela(() -> requestPermissions(new String[] { Manifest.permission.CAMERA }, PEDIDO_CAMERA));
            return;
        }
        try {
            CameraManager gerente = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
            List<Lente> todas = Lente.todas(gerente);
            lente = Lente.escolher(todas, cameraId, cameraFacing);
            if (lente == null) {
                esperandoVolta = true;
                naTela(() -> mostrarCapa(getString(R.string.cam_sem_titulo), getString(R.string.cam_sem_texto), R.string.tentar, this::ligar));
                return;
            }
            boolean outras = todas.size() > 1;
            naTela(() -> trocar.setVisibility(outras ? View.VISIBLE : View.INVISIBLE));
            cameraAbrindo = true;
            gerente.openCamera(lente.id, new CameraDevice.StateCallback() {
                @Override
                public void onOpened(CameraDevice aberta) {
                    cameraAbrindo = false;
                    if (pausada) {
                        aberta.close();
                        return;
                    }
                    camera = aberta;
                    criarSessao();
                }

                @Override
                public void onDisconnected(CameraDevice desconectada) {
                    caiu(desconectada, "Outro app pegou a câmera, ou ela foi desligada.");
                }

                @Override
                public void onError(CameraDevice comErro, int erro) {
                    caiu(comErro, motivo(erro));
                }
            }, fundo);
        } catch (CameraAccessException | RuntimeException e) {
            cameraAbrindo = false;
            agendarReconexao(e instanceof CameraAccessException ? motivo((CameraAccessException) e) : mensagem(e));
        }
    }

    private void caiu(CameraDevice qual, String porque) {
        cameraAbrindo = false;
        if (camera == null || camera == qual) fecharCamera();
        qual.close();
        agendarReconexao(porque);
    }

    /** Tenta de novo sozinha, até 5 vezes, cada vez esperando mais; depois diz o motivo e deixa o botão. */
    private void agendarReconexao(String porque) {
        Handler f = fundo;
        if (f == null || pausada) return;
        if (tentativasReconexao >= MAX_RECONEXOES) {
            esperandoVolta = porque.equals(motivo(CameraDevice.StateCallback.ERROR_CAMERA_IN_USE)); // outro app está com ela
            naTela(() -> mostrarCapa(getString(R.string.cam_erro_titulo), porque, R.string.tentar, this::ligar));
            return;
        }
        tentativasReconexao++;
        naTela(() -> { if (!esperandoImagem) mostrarCapa(getString(R.string.cam_abrindo), porque, 0, null); });
        f.postDelayed(this::abrirCamera, Math.min(1000L * tentativasReconexao, 5000L));
    }

    /** Os tamanhos deste modo, a moldura com a proporção certa e, com a tela já arrumada, a imagem. */
    private void criarSessao() {
        if (camera == null || lente == null || pausada || gravador != null) return;
        try {
            int m = modo;
            liberarLeitores();
            Size principal;
            if (m == VIDEO) principal = tamanhoVideo = Lente.tamanho(lente.mapa.getOutputSizes(MediaRecorder.class), 1280, 720, 16.0 / 9);
            else principal = Lente.tamanho(lente.mapa.getOutputSizes(ImageFormat.JPEG), modoUmaFoto ? 1600 : 4080, modoUmaFoto ? 1200 : 3072, 4.0 / 3);
            tamanhoPreview = Lente.tamanho(lente.mapa.getOutputSizes(SurfaceTexture.class), 1440, 1080, (double) principal.getWidth() / principal.getHeight());
            if (m == FOTO) {
                leitorFoto = ImageReader.newInstance(principal.getWidth(), principal.getHeight(), ImageFormat.JPEG, 2);
                leitorFoto.setOnImageAvailableListener(this::salvarFoto, fundo);
            } else if (m == VIGIAR) {
                Size pequeno = Lente.menorCom(lente.mapa.getOutputSizes(ImageFormat.YUV_420_888), 320 * 240);
                leitorMovimento = ImageReader.newInstance(pequeno.getWidth(), pequeno.getHeight(), ImageFormat.YUV_420_888, 2);
                leitorMovimento.setOnImageAvailableListener(this::analisarQuadro, fundo);
                detectorMovimento.reset();
            }
            naTela(this::arrumarMoldura);
        } catch (CameraAccessException | RuntimeException e) {
            fecharCamera();
            agendarReconexao(mensagem(e));
        }
    }

    /** A moldura toma a proporção da imagem; a sessão só começa com a tela já medida (medir muda o tamanho da textura). */
    private void arrumarMoldura() {
        final Lente l = lente;
        final Size t = tamanhoPreview;
        if (l == null || t == null || pausada) return;
        boolean emPe = CameraContas.trocaOsLados(l.sensor, grausDaTela(), l.externa());
        boolean mudou = quadro.proporcao(emPe ? (float) t.getHeight() / t.getWidth() : (float) t.getWidth() / t.getHeight());
        if (!mudou) {
            configurarTransformacao();
            naCamera(() -> iniciarSessao(null));
            return;
        }
        quadro.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
            @Override
            public boolean onPreDraw() {
                quadro.getViewTreeObserver().removeOnPreDrawListener(this);
                configurarTransformacao();
                naCamera(() -> iniciarSessao(null));
                return true;
            }
        });
    }

    /** Liga a imagem. Com `video`, a mesma imagem também vai para o gravador. */
    private void iniciarSessao(final Surface video) {
        final CameraDevice desta = camera;
        final SurfaceTexture t = textura;
        if (desta == null || t == null || pausada || (video == null && gravador != null)) return;
        try {
            if (video == null) {
                t.setDefaultBufferSize(tamanhoPreview.getWidth(), tamanhoPreview.getHeight());
                if (superficiePreview != null) superficiePreview.release();
                superficiePreview = new Surface(t);
            }
            List<Surface> saidas = new ArrayList<>();
            saidas.add(superficiePreview);
            if (video != null) saidas.add(video);
            if (leitorFoto != null) saidas.add(leitorFoto.getSurface());
            if (leitorMovimento != null) saidas.add(leitorMovimento.getSurface());
            desta.createCaptureSession(saidas, new CameraCaptureSession.StateCallback() {
                @Override
                public void onConfigured(CameraCaptureSession pronta) {
                    if (camera != desta || pausada) {
                        pronta.close();
                        return;
                    }
                    sessao = pronta;
                    fotografando = 0;
                    repetir();
                    if (video != null) comecouAGravar();
                    else {
                        esperandoImagem = true;
                        fundo.postDelayed(() -> {
                            if (esperandoImagem && sessao == pronta) semImagem();
                        }, PRAZO_DA_IMAGEM_MS);
                    }
                }

                @Override
                public void onConfigureFailed(CameraCaptureSession falhou) {
                    if (camera != desta) return;
                    if (video != null) encerrarVideo("Este aparelho não aceitou gravar neste tamanho.");
                    else agendarReconexao("O aparelho não aceitou a configuração da câmera.");
                }
            }, fundo);
            sessao = null; // a de antes acaba aqui
        } catch (CameraAccessException | RuntimeException e) {
            if (video != null) encerrarVideo("O vídeo não começou: " + mensagem(e));
            else agendarReconexao(mensagem(e));
        }
    }

    /** O pedido que se repete a cada quadro: a imagem na tela, o que o modo usa e a luz. */
    private void repetir() {
        if (camera == null || sessao == null) return;
        try {
            CaptureRequest.Builder p = camera.createCaptureRequest(gravador != null ? CameraDevice.TEMPLATE_RECORD : CameraDevice.TEMPLATE_PREVIEW);
            p.addTarget(superficiePreview);
            if (gravador != null) p.addTarget(gravador.getSurface());
            if (leitorMovimento != null) p.addTarget(leitorMovimento.getSurface());
            p.set(CaptureRequest.CONTROL_AF_MODE, modo == VIDEO ? lente.focoVideo : lente.focoFoto);
            if (lente.temLuz) p.set(CaptureRequest.FLASH_MODE, luzLigada ? CaptureRequest.FLASH_MODE_TORCH : CaptureRequest.FLASH_MODE_OFF);
            sessao.setRepeatingRequest(p.build(), null, fundo);
        } catch (CameraAccessException | RuntimeException e) {
            mostrar("A imagem parou: " + mensagem(e));
        }
    }

    /** A câmera ligou e nenhum quadro chegou: melhor dizer do que ficar em "Abrindo…" para sempre. */
    private void semImagem() {
        fecharCamera();
        naTela(() -> mostrarCapa(getString(R.string.cam_erro_titulo), getString(R.string.cam_sem_imagem), R.string.tentar, this::ligar));
    }

    /** O primeiro quadro chegou: some a capa. */
    private void apareceu() {
        if (!esperandoImagem) return;
        esperandoImagem = false;
        ligada = true;
        naCamera(() -> tentativasReconexao = 0); // uma queda mais tarde tem as cinco chances de novo
        luz.setVisibility(lente != null && lente.temLuz ? View.VISIBLE : View.INVISIBLE);
        if (capa.getVisibility() == View.VISIBLE) capa.animate().alpha(0).setDuration(180).withEndAction(() -> capa.setVisibility(View.GONE));
        mostrarModo();
    }

    private int grausDaTela() {
        switch (getWindowManager().getDefaultDisplay().getRotation()) {
            case Surface.ROTATION_90: return 90;
            case Surface.ROTATION_180: return 180;
            case Surface.ROTATION_270: return 270;
            default: return 0;
        }
    }

    private int orientacao() {
        return CameraContas.orientacao(lente.sensor, grausDaTela(), lente.frontal(), lente.externa());
    }

    /** A prévia em pé e sem esticar em qualquer posição do aparelho. */
    private void configurarTransformacao() {
        Lente l = lente;
        Size t = tamanhoPreview;
        int largura = preview.getWidth();
        int altura = preview.getHeight();
        if (l == null || t == null || largura == 0 || altura == 0) return;
        float[] c = CameraContas.encaixe(largura, altura, t.getWidth(), t.getHeight(), l.sensor, grausDaTela(), l.externa());
        float x = largura / 2f;
        float y = altura / 2f;
        Matrix m = new Matrix();
        m.setRectToRect(new RectF(0, 0, largura, altura), new RectF(x - c[0] / 2, y - c[1] / 2, x + c[0] / 2, y + c[1] / 2), Matrix.ScaleToFit.FILL);
        m.postScale(c[2], c[2], x, y);
        m.postRotate(c[3], x, y);
        preview.setTransform(m);
    }

    private void fecharCamera() {
        encerrarVideo(null);
        if (sessao != null) {
            try {
                sessao.close();
            } catch (RuntimeException e) {
                // a câmera já tinha fechado
            }
            sessao = null;
        }
        if (camera != null) {
            camera.close();
            camera = null;
        }
        cameraAbrindo = false;
        liberarLeitores();
        if (superficiePreview != null) {
            superficiePreview.release();
            superficiePreview = null;
        }
        detectorMovimento.reset();
    }

    private void liberarLeitores() {
        if (leitorFoto != null) {
            leitorFoto.close();
            leitorFoto = null;
        }
        if (leitorMovimento != null) {
            leitorMovimento.close();
            leitorMovimento = null;
        }
    }

    // -----------------------------------------------------------------------------------------------------------------
    // Foto
    // -----------------------------------------------------------------------------------------------------------------

    private void capturarFoto() {
        if (camera == null || sessao == null || leitorFoto == null || fotografando != 0) return;
        try {
            CaptureRequest.Builder p = camera.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE);
            p.addTarget(leitorFoto.getSurface());
            p.set(CaptureRequest.CONTROL_AF_MODE, lente.focoFoto);
            p.set(CaptureRequest.JPEG_ORIENTATION, orientacao());
            p.set(CaptureRequest.JPEG_QUALITY, (byte) 92);
            if (lente.temLuz && luzLigada) p.set(CaptureRequest.FLASH_MODE, CaptureRequest.FLASH_MODE_TORCH);
            final int esta = fotografando = ++fotos;
            sessao.capture(p.build(), new CameraCaptureSession.CaptureCallback() {
                @Override
                public void onCaptureStarted(CameraCaptureSession s, CaptureRequest r, long quando, long quadros) {
                    sons.play(MediaActionSound.SHUTTER_CLICK);
                    naTela(CameraNativa.this::clarao);
                }

                @Override
                public void onCaptureFailed(CameraCaptureSession s, CaptureRequest r, CaptureFailure falha) {
                    fotoNaoSaiu(esta);
                }

                @Override
                public void onCaptureBufferLost(CameraCaptureSession s, CaptureRequest r, Surface destino, long numero) {
                    fotoNaoSaiu(esta);
                }
            }, fundo);
            fundo.postDelayed(() -> fotoNaoSaiu(esta), PRAZO_DA_FOTO_MS);
        } catch (CameraAccessException | RuntimeException e) {
            fotografando = 0;
            mostrar("A foto não saiu: " + mensagem(e));
        }
    }

    /** A foto falhou, ou não chegou a tempo: diz isso e o botão volta a servir. */
    private void fotoNaoSaiu(int qual) {
        if (fotografando != qual) return;
        fotografando = 0;
        mostrar("A foto não saiu. Tente de novo.");
    }

    private void clarao() {
        View c = findViewById(R.id.cam_clarao);
        c.animate().cancel();
        c.setAlpha(0.8f);
        c.animate().alpha(0).setDuration(200);
    }

    private void salvarFoto(ImageReader leitor) {
        fotografando = 0;
        NaGaleria nova = null;
        try (Image imagem = leitor.acquireNextImage()) {
            if (imagem == null) return;
            ByteBuffer dados = imagem.getPlanes()[0].getBuffer();
            byte[] bytes = new byte[dados.remaining()];
            dados.get(bytes);
            nova = NaGaleria.novo(this, false);
            try (OutputStream saida = new ParcelFileDescriptor.AutoCloseOutputStream(nova.abrir())) {
                saida.write(bytes);
            }
            nova.publicar();
            if (modoUmaFoto) {
                // o gemini-code copia esta e pede para apagar: só as desta lista podem ser apagadas
                SharedPreferences prefs = getSharedPreferences(PREFERENCIAS, MODE_PRIVATE);
                Set<String> pedidas = new HashSet<>(prefs.getStringSet(FOTOS_DO_TERMUX, new HashSet<>()));
                pedidas.add(nova.nome);
                prefs.edit().putStringSet(FOTOS_DO_TERMUX, pedidas).commit();
                naTela(this::finish);
            } else guardou(nova, "Foto guardada");
        } catch (IOException | RuntimeException e) {
            if (nova != null) nova.descartar();
            mostrar("Não deu para guardar a foto: " + mensagem(e));
        }
    }

    /** Diz onde ficou e oferece abrir ou perguntar sobre ela no chat. */
    private void guardou(NaGaleria n, String o) {
        String texto = o + (n.uri == null ? " na pasta do app" : " na galeria");
        if (pausada) {
            runOnUiThread(() -> Toast.makeText(getApplicationContext(), texto, Toast.LENGTH_SHORT).show());
            return;
        }
        mostrar(texto);
        if (n.uri == null) return;
        naTela(() -> {
            tela.removeCallbacks(esconderFaixa);
            ultimaUri = n.uri;
            ultimoTipo = n.tipo;
            ver.setVisibility(View.VISIBLE);
            perguntar.setVisibility(View.VISIBLE);
        });
        mostrarMiniatura(n.uri);
    }

    private void mostrarMiniatura(Uri uri) {
        if (Build.VERSION.SDK_INT < 29) return;
        try {
            Bitmap b = getContentResolver().loadThumbnail(uri, new Size(192, 192), null);
            naTela(() -> {
                ultima.setImageBitmap(b);
                ultima.setVisibility(View.VISIBLE);
            });
        } catch (IOException | RuntimeException e) {
            // a pessoa apagou, ou o aparelho não fez a miniatura: o "Ver" continua na faixa
        }
    }

    // -----------------------------------------------------------------------------------------------------------------
    // Vídeo
    // -----------------------------------------------------------------------------------------------------------------

    private void iniciarGravacao() {
        if (camera == null || sessao == null || gravador != null || tamanhoVideo == null) return;
        try {
            destino = NaGaleria.novo(this, true);
            aberto = destino.abrir();
            MediaRecorder g = gravador = new MediaRecorder();
            // com som só quando a pessoa liga, e o microfone fecha junto com a gravação
            boolean som = gravandoSom = comSom && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
            if (som) g.setAudioSource(MediaRecorder.AudioSource.CAMCORDER);
            g.setVideoSource(MediaRecorder.VideoSource.SURFACE);
            g.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            g.setOutputFile(aberto.getFileDescriptor());
            g.setVideoEncoder(MediaRecorder.VideoEncoder.H264);
            g.setVideoSize(tamanhoVideo.getWidth(), tamanhoVideo.getHeight());
            g.setVideoFrameRate(QUADROS);
            g.setVideoEncodingBitRate(CameraContas.bits(tamanhoVideo.getWidth(), tamanhoVideo.getHeight(), QUADROS));
            if (som) {
                g.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
                g.setAudioEncodingBitRate(128000);
                g.setAudioSamplingRate(44100);
            }
            g.setOrientationHint(orientacao());
            g.setOnErrorListener((r, que, extra) -> naCamera(() -> {
                if (gravador == r) pararGravacao("O gravador de vídeo do aparelho parou, e o vídeo não foi guardado. Tente de novo.");
            }));
            g.prepare();
            iniciarSessao(g.getSurface());
        } catch (IOException | RuntimeException e) {
            encerrarVideo("O vídeo não começou: " + mensagem(e));
        }
    }

    private void comecouAGravar() {
        try {
            gravador.start();
        } catch (RuntimeException e) {
            encerrarVideo("O vídeo não começou: " + mensagem(e));
            return;
        }
        gravandoDesde = SystemClock.elapsedRealtime();
        if (!gravandoSom) sons.play(MediaActionSound.START_VIDEO_RECORDING); // com som, ele entraria no vídeo
        final long desde = gravandoDesde;
        naTela(() -> {
            // girar o celular no meio recriaria a tela e cortaria o vídeo
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LOCKED);
            faixa.setVisibility(View.GONE);
            etiqueta.setTag(desde);
            etiqueta.setVisibility(View.VISIBLE);
            mostrarModo();
            ponto.setVisibility(View.VISIBLE);
            contarTempo();
        });
    }

    private void contarTempo() {
        if (etiqueta.getTag() == null) return;
        estado.setText(CameraContas.tempo(SystemClock.elapsedRealtime() - (Long) etiqueta.getTag()));
        tela.postDelayed(this::contarTempo, 500);
    }

    private void pararGravacao() {
        pararGravacao(null);
    }

    /** Para de gravar. `queda`: o que dizer se, ao fechar, não sobrar um vídeo que preste (o gravador do aparelho parou sozinho). */
    private void pararGravacao(String queda) {
        if (gravador == null) return;
        encerrarVideo(null, queda);
        if (camera != null && !pausada) iniciarSessao(null);
    }

    private void encerrarVideo(String erro) {
        encerrarVideo(erro, null);
    }

    /** Fecha o gravador: o vídeo que presta vai para a galeria; o que falhou (`erro`, ou nenhum quadro) some. */
    private void encerrarVideo(String erro, String queda) {
        MediaRecorder g = gravador;
        NaGaleria d = destino;
        ParcelFileDescriptor f = aberto;
        long desde = gravandoDesde;
        long durou = SystemClock.elapsedRealtime() - desde; // antes de fechar o arquivo, que num aparelho lento demora
        gravador = null;
        destino = null;
        aberto = null;
        gravandoDesde = 0;
        if (g == null && d == null) return;
        boolean bom = erro == null && desde > 0;
        if (bom) {
            try {
                if (sessao != null) {
                    sessao.stopRepeating();
                    sessao.abortCaptures();
                }
            } catch (CameraAccessException | RuntimeException e) {
                // a câmera caiu: o que já foi gravado vale
            }
            try {
                g.stop();
            } catch (RuntimeException e) {
                bom = false; // parou antes do primeiro quadro
            }
            sons.play(MediaActionSound.STOP_VIDEO_RECORDING);
        }
        if (g != null) g.release();
        try {
            if (f != null) f.close();
        } catch (IOException e) {
            bom = false;
        }
        if (bom) {
            try {
                d.publicar();
                guardou(d, "Vídeo de " + CameraContas.tempo(durou) + " guardado");
            } catch (RuntimeException e) {
                bom = false;
            }
        }
        if (!bom) {
            if (d != null) d.descartar();
            boolean curto = desde > 0 && durou < CURTO_MS;
            mostrar(erro != null ? erro : queda != null ? queda : curto ? "O vídeo ficou curto demais e não foi guardado."
                : "O aparelho não conseguiu gravar este vídeo, e ele não foi guardado. Tente de novo.");
        }
        naTela(() -> {
            etiqueta.setTag(null);
            mostrarModo();
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        });
    }

    // -----------------------------------------------------------------------------------------------------------------
    // Vigiar
    // -----------------------------------------------------------------------------------------------------------------

    private void analisarQuadro(ImageReader leitor) {
        try (Image imagem = leitor.acquireLatestImage()) {
            if (imagem == null) return;
            Image.Plane p = imagem.getPlanes()[0];
            long agora = SystemClock.elapsedRealtime();
            if (!detectorMovimento.quadro(p.getBuffer(), imagem.getWidth(), imagem.getHeight(), p.getRowStride(), p.getPixelStride(), agora)) return;
            boolean outraVez = agora - ultimoMovimento > 3000; // o mesmo movimento, sem parar, conta uma vez
            ultimoMovimento = agora;
            String hora = DateFormat.getTimeInstance(DateFormat.MEDIUM).format(new Date());
            naTela(() -> {
                if (outraVez) vezes++;
                ultimaVez = hora;
                mexeu.setVisibility(View.VISIBLE);
                tela.removeCallbacks(apagarContorno);
                tela.postDelayed(apagarContorno, 1200);
                mostrarModo();
                notificarMovimento();
            });
        } catch (RuntimeException e) {
            // um quadro que falhou: o próximo vem em instantes
        }
    }

    private void notificarMovimento() {
        long agora = SystemClock.elapsedRealtime();
        if (!avisos || agora - ultimaNotificacao < 30000L) return;
        ultimaNotificacao = agora;
        CameraMonitorService.avisarMovimento(this, "Nada foi gravado nem enviado.");
    }

    private void capaDoMonitor() {
        mostrarCapa(getString(R.string.cam_vigia_titulo),
            getString(R.string.cam_vigia_texto) + (CameraMonitorService.comIa ? " Quando algo se mexe, uma foto vai ao gemini-code do Termux para a IA descrever." : ""),
            R.string.cam_parar_vigia, () -> {
                CameraMonitorService.parar(this);
                // o serviço solta a câmera em instantes; com o "sim" desta sessão, ela volta para a tela
                if (consentiuNestaSessao) {
                    mostrarCapa(getString(R.string.cam_abrindo), "", 0, null);
                    tela.postDelayed(this::ligar, 500);
                } else capaDesligada();
            });
    }

    private void alternarMonitoramentoSegundoPlano() {
        AlertDialog.Builder dialogo = new AlertDialog.Builder(this)
            .setTitle(R.string.cam_continuar_vigia)
            .setMessage("A câmera continua ligada quando você sai desta tela ou apaga o celular, e um aviso fixo do Android mostra isso o tempo todo.\n\n"
                + "Só local: a conta do movimento é feita no aparelho. Nada é gravado nem enviado."
                + (podeUsarIa() ? "\n\nCom IA: a cada movimento (no máximo um por minuto), uma foto pequena vai ao gemini-code do Termux, que pede ao modelo configurado para descrever e contar o que aparece. A foto é apagada em até dois minutos." : ""))
            .setNegativeButton(R.string.cancelar, null)
            .setPositiveButton("Só local", (d, qual) -> iniciarMonitoramento(false));
        if (podeUsarIa()) dialogo.setNeutralButton("Com IA", (d, qual) -> {
            if (checkSelfPermission(Termux.PERMISSAO) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[] { Termux.PERMISSAO }, PEDIDO_TERMUX);
            else iniciarMonitoramento(true);
        });
        dialogo.show();
    }

    /** A foto do evento passa pela galeria até o Termux: do Android 10 em diante, e com o Termux no aparelho. */
    private boolean podeUsarIa() {
        return Build.VERSION.SDK_INT >= 29 && Termux.instalado(this);
    }

    private void iniciarMonitoramento(boolean comIa) {
        Intent servico = new Intent(this, CameraMonitorService.class).putExtra(CameraMonitorService.EXTRA_IA, comIa).putExtra(CameraMonitorService.EXTRA_LADO, cameraFacing);
        CameraMonitorService.qual = cameraId;
        naCamera(() -> {
            fecharCamera(); // a mesma câmera não serve a dois
            naTela(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= 26) startForegroundService(servico);
                    else startService(servico);
                    CameraMonitorService.ativo = true;
                    CameraMonitorService.comIa = comIa;
                    capaDoMonitor();
                } catch (RuntimeException e) {
                    mostrar("Não deu para vigiar em segundo plano: " + mensagem(e));
                    ligar();
                }
            });
        });
    }

    // -----------------------------------------------------------------------------------------------------------------
    // O que o Android responde
    // -----------------------------------------------------------------------------------------------------------------

    @Override
    public void onRequestPermissionsResult(int pedido, String[] permissoes, int[] respostas) {
        super.onRequestPermissionsResult(pedido, permissoes, respostas);
        if (respostas.length == 0) return; // a pergunta foi interrompida (girar a tela, por exemplo): ela volta
        boolean sim = respostas[0] == PackageManager.PERMISSION_GRANTED;
        if (pedido == PEDIDO_NOTIFICACOES) {
            avisos = aguardandoPermissaoAlertas && sim;
            aguardandoPermissaoAlertas = false;
            mostrarModo();
            if (!sim) mostrar("O Android não liberou os avisos. Aqui na tela o movimento continua aparecendo.");
        } else if (pedido == PEDIDO_MICROFONE) {
            comSom = sim;
            mostrarModo();
            if (!sim) mostrar("O microfone não foi liberado: o vídeo sai sem som.");
        } else if (pedido == PEDIDO_TERMUX) {
            if (sim) iniciarMonitoramento(true);
            else mostrar("Sem a permissão \"Executar comandos no Termux\", a IA não recebe as fotos. Use \"Só local\", ou libere em Configurações › Apps.");
        } else if (pedido == PEDIDO_CAMERA) {
            negada = !sim;
            if (negada) capaNegada();
            else tentar();
        }
    }

    /** Sem a permissão: pergunta de novo ou, com "não perguntar mais", abre as configurações do app. */
    private void capaNegada() {
        boolean perguntaDeNovo = shouldShowRequestPermissionRationale(Manifest.permission.CAMERA);
        mostrarCapa(getString(R.string.cam_negada_titulo), getString(R.string.cam_negada_texto), perguntaDeNovo ? R.string.tentar : R.string.cam_permissoes, () -> {
            if (perguntaDeNovo) ligar();
            else startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
        });
    }

    private static String motivo(int erro) {
        switch (erro) {
            case CameraDevice.StateCallback.ERROR_CAMERA_IN_USE:
            case CameraDevice.StateCallback.ERROR_MAX_CAMERAS_IN_USE: return "Outro app está usando a câmera. Feche-o e tente de novo.";
            case CameraDevice.StateCallback.ERROR_CAMERA_DISABLED: return "O aparelho bloqueou a câmera (uma regra do trabalho ou da escola, por exemplo).";
            default: return "A câmera do aparelho parou de responder. Se continuar, reinicie o celular.";
        }
    }

    private static String motivo(CameraAccessException e) {
        switch (e.getReason()) {
            case CameraAccessException.CAMERA_IN_USE:
            case CameraAccessException.MAX_CAMERAS_IN_USE: return motivo(CameraDevice.StateCallback.ERROR_CAMERA_IN_USE);
            case CameraAccessException.CAMERA_DISABLED: return motivo(CameraDevice.StateCallback.ERROR_CAMERA_DISABLED);
            default: return motivo(CameraDevice.StateCallback.ERROR_CAMERA_DEVICE);
        }
    }

    private static String mensagem(Exception e) {
        return e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
    }

    @Override
    public void onSurfaceTextureAvailable(SurfaceTexture s, int largura, int altura) {
        textura = s;
        if (consentiuNestaSessao && !CameraMonitorService.ativo) tentar();
    }

    @Override
    public void onSurfaceTextureSizeChanged(SurfaceTexture s, int largura, int altura) {
        Size t = tamanhoPreview;
        if (t != null) s.setDefaultBufferSize(t.getWidth(), t.getHeight()); // o Android acaba de pôr o tamanho da tela
        configurarTransformacao();
    }

    @Override
    public boolean onSurfaceTextureDestroyed(SurfaceTexture s) {
        textura = null;
        return true;
    }

    @Override
    public void onSurfaceTextureUpdated(SurfaceTexture s) {
        apareceu();
    }
}
