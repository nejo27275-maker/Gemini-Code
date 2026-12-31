'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const android = path.join(root, 'app', 'android');
const source = path.join(android, 'src', 'br', 'geminicode', 'app');
const temJava = spawnSync('javac', ['-version'], { encoding: 'utf8' }).status === 0;

const ler = (nome) => fs.readFileSync(path.join(source, `${nome}.java`), 'utf8');
const DA_CAMERA = ['CameraNativa', 'CameraMonitorService', 'CameraContas', 'FrameMotionDetector', 'Lente', 'NaGaleria', 'Quadro'];

/** Compila as classes de Java puro da câmera e roda um programa de teste com elas; devolve o que ele escreveu. */
function emJava(classes, corpo) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-camera-java-'));
  try {
    const programa = path.join(temp, 'Prova.java');
    fs.writeFileSync(programa, `package br.geminicode.app;\npublic final class Prova {\n${corpo}\n}\n`);
    const compilar = spawnSync('javac', ['--release', '11', '-encoding', 'UTF-8', '-Xlint:all', '-Werror', '-d', temp, ...classes.map((c) => path.join(source, `${c}.java`)), programa], { encoding: 'utf8' });
    assert.equal(compilar.status, 0, compilar.stderr || compilar.stdout);
    const rodar = spawnSync('java', ['-Dfile.encoding=UTF-8', '-cp', temp, 'br.geminicode.app.Prova'], { encoding: 'utf8' });
    assert.equal(rodar.status, 0, rodar.stderr || rodar.stdout);
    return rodar.stdout.trim().split(/\r?\n/); // (o println do Java no Windows termina a linha com \r\n)
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

test('Camera2 nativa exige permissão, não abre outro app de câmera e não manda nada pela internet', () => {
  const manifest = fs.readFileSync(path.join(android, 'AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /uses-permission android:name="android\.permission\.CAMERA"/);
  assert.match(manifest, /uses-feature android:name="android\.hardware\.camera\.any" android:required="false"/);
  assert.match(manifest, /android:name="\.CameraNativa"/);
  assert.match(manifest, /android:label="@string\/nome_camera"/);
  // v0.107.0: o app passou a ter o chat dentro, e o chat precisa da internet. O que vale para a câmera continua valendo:
  // o código dela não tem como mandar nada (nenhuma classe de rede, de página ou de compartilhar), nem sabe quem é quem
  for (const nome of DA_CAMERA) {
    const classe = ler(nome);
    assert.doesNotMatch(classe, /java\.net\.|javax\.net|HttpURLConnection|\bSocket\b|\bURL\(|openConnection|DownloadManager|WebView|ACTION_SEND|https?:\/\//, nome);
    assert.doesNotMatch(classe, /ACTION_IMAGE_CAPTURE|ACTION_VIDEO_CAPTURE|FaceDetector|recognizeFace|STATISTICS_FACE/i, nome);
  }
  const java = ler('CameraNativa');
  for (const parte of [/CameraManager/, /openCamera\(/, /ImageReader/, /requestPermissions\(/, /gemini_code_one_shot/, /gemini_camera_facing/, /gemini_code_delete_photo/,
    /cameraFacing = CameraCharacteristics\.LENS_FACING_BACK/, /MediaStore\.Images\.Media\.DISPLAY_NAME/, /MediaStore\.Images\.Media\.RELATIVE_PATH/]) assert.match(java, parte);
  const servico = ler('CameraMonitorService');
  for (const parte of [/MAX_RECONEXOES = 5/, /agendarReconexao\(\)/, /handler\.postDelayed\(this::abrirCamera/, /liberarRecursosCamera\(\)/, /removeCallbacksAndMessages\(null\)/]) assert.match(servico, parte);
});

test('a tela da câmera: só liga com o toque da pessoa, o microfone só com a opção dela, e nada fica preso quando falha', () => {
  const java = ler('CameraNativa');
  // ligar: sem o "sim" desta sessão (o toque no botão da capa) nenhum caminho abre a câmera
  assert.match(java, /private void abrirCamera\(\) \{\s*if \(pausada \|\| !consentiuNestaSessao /);
  assert.equal(java.split('consentiuNestaSessao = true').length - 1, 1, 'um lugar só dá o "sim"');
  assert.match(java, /private void pedirConfirmacao\(\) \{\s*consentiuNestaSessao = true;/);
  assert.match(java, /R\.string\.cam_ligar, this::pedirConfirmacao\)/);
  // virar a câmera: o botão e dois toques na imagem; a da frente, a de trás e cada câmera USB, com o nome e o desenho da página da voz ao vivo
  assert.match(java, /trocar\.setOnClickListener\(v -> alternarCamera\(\)\);/);
  assert.match(java, /onDoubleTap\(MotionEvent e\) \{\s*alternarCamera\(\);/);
  assert.match(java, /preview\.setOnTouchListener\(\(v, e\) -> toques\.onTouchEvent\(e\)\);/);
  assert.match(java, /if \(gravador != null \|\| cameraAbrindo\) return;/, 'gravando, ela não vira');
  assert.match(java, /todas\.get\(\(agora \+ 1\) % todas\.size\(\)\);\s*cameraFacing = outra\.lado;\s*cameraId = outra\.id;/);
  assert.match(ler('Lente'), /if \(lado != CameraCharacteristics\.LENS_FACING_EXTERNAL\) break;/);
  assert.match(fs.readFileSync(path.join(android, 'res', 'values', 'strings.xml'), 'utf8'), /<string name="cam_trocar">Virar a câmera<\/string>/);
  // o som do vídeo: desligado de fábrica, com a permissão e a opção da pessoa
  assert.match(java, /private volatile boolean comSom;/);
  assert.match(java, /boolean som = gravandoSom = comSom && checkSelfPermission\(Manifest\.permission\.RECORD_AUDIO\) == PackageManager\.PERMISSION_GRANTED;\s*if \(som\) g\.setAudioSource\(/);
  assert.equal(java.split('setAudioSource(').length - 1, 1);
  // sair da tela solta a câmera e o microfone (o vídeo que já valia é guardado)
  assert.match(java, /protected void onPause\(\) \{\s*pausada = true;[^}]*unregisterAvailabilityCallback\(chegada\);\s*naCamera\(this::fecharCamera\);/);
  assert.match(java, /private void fecharCamera\(\) \{\s*encerrarVideo\(null\);/);
  // o que falha avisa e devolve o botão: a foto que não chega, a câmera sem imagem, cinco tentativas e o motivo
  assert.match(java, /onCaptureFailed\([^{]+\{\s*fotoNaoSaiu\(esta\);/);
  assert.match(java, /onCaptureBufferLost\([^{]+\{\s*fotoNaoSaiu\(esta\);/);
  assert.match(java, /postDelayed\(\(\) -> fotoNaoSaiu\(esta\), PRAZO_DA_FOTO_MS\)/);
  assert.match(java, /if \(esperandoImagem && sessao == pronta\) semImagem\(\);/);
  assert.match(java, /if \(tentativasReconexao >= MAX_RECONEXOES\)/);
  // o vídeo sai em pé, em H.264, e o de um toque sem quadro nenhum não vira arquivo quebrado
  assert.match(java, /g\.setOrientationHint\(orientacao\(\)\);/);
  assert.match(java, /VideoEncoder\.H264/);
  assert.match(java, /OutputFormat\.MPEG_4/);
  assert.match(java, /if \(d != null\) d\.descartar\(\);/);
  // na galeria, o arquivo só aparece quando está inteiro
  const galeria = ler('NaGaleria');
  assert.match(galeria, /IS_PENDING, 1\)/);
  assert.match(galeria, /IS_PENDING, 0\)/);
  assert.match(galeria, /getExternalFilesDir/, 'no Android 9 ou menos, na pasta do app (sem pedir a permissão dos arquivos)');
});

test('as contas da câmera: o tamanho certo, a foto em pé em todas as posições e a prévia sem esticar', { skip: temJava ? false : 'sem o JDK (javac e java)' }, () => {
  const linhas = emJava(['CameraContas'], `
  static void igual(Object a, Object b, String o) { if (!a.equals(b)) throw new AssertionError(o + ": " + a + " (era " + b + ")"); }
  static void perto(double a, double b, String o) { if (Math.abs(a - b) > 0.001) throw new AssertionError(o + ": " + a + " (era " + b + ")"); }

  /** Onde aparece, na tela, o ponto (x, y) da imagem do sensor: o que o Android faz (estica até encher a área, na posição
   *  natural do aparelho) seguido do conserto que a tela aplica. */
  static double[] naTela(double x, double y, int largura, int altura, int lp, int ap, int sensor, int tela, boolean externa) {
    double u = x / lp, v = y / ap;
    double[] p = sensor == 90 ? new double[] { 1 - v, u } : sensor == 270 ? new double[] { v, 1 - u } : sensor == 180 ? new double[] { 1 - u, 1 - v } : new double[] { u, v };
    float[] c = CameraContas.encaixe(largura, altura, lp, ap, sensor, tela, externa);
    double dx = (p[0] - 0.5) * c[0] * c[2], dy = (p[1] - 0.5) * c[1] * c[2];
    double r = Math.toRadians(c[3]);
    return new double[] { largura / 2.0 + dx * Math.cos(r) - dy * Math.sin(r), altura / 2.0 + dx * Math.sin(r) + dy * Math.cos(r) };
  }

  public static void main(String[] args) {
    int[] l = { 4080, 3264, 1920, 1600, 1280, 640, 320 };
    int[] a = { 3060, 2448, 1080, 1200, 720, 480, 240 };
    igual(CameraContas.escolher(l, a, 4080, 3072, 4.0 / 3), 0, "a foto: a maior de 4 por 3");
    igual(CameraContas.escolher(l, a, 1600, 1200, 4.0 / 3), 3, "a foto pedida pelo Termux: ate 1600 x 1200");
    igual(CameraContas.escolher(l, a, 1280, 720, 16.0 / 9), 4, "o video: 1280 x 720");
    igual(CameraContas.escolher(l, a, 1440, 1080, 16.0 / 9), 4, "a previa do video tem a proporcao dele");
    igual(CameraContas.escolher(l, a, 1440, 1080, 4.0 / 3), 5, "a previa da foto tem a proporcao dela");
    igual(CameraContas.escolher(new int[] { 1000, 600 }, new int[] { 1000, 600 }, 1280, 720, 4.0 / 3), 1, "sem a proporcao: o maior que cabe");
    igual(CameraContas.escolher(new int[] { 5000, 4000 }, new int[] { 4000, 3000 }, 1280, 720, 4.0 / 3), 1, "nenhum cabe: o menor");
    igual(CameraContas.escolher(new int[0], new int[0], 1280, 720, 4.0 / 3), -1, "lista vazia");
    igual(CameraContas.menorCom(l, a, 320 * 240), 6, "o quadro do movimento: o menor que serve");
    igual(CameraContas.menorCom(new int[] { 176, 160 }, new int[] { 144, 120 }, 320 * 240), 0, "todos pequenos: o maior");

    // a foto em pe: o sensor de tras quase sempre esta a 90 graus e o da frente a 270
    int[][] casos = { { 90, 0, 90, 270 }, { 90, 90, 0, 0 }, { 90, 180, 270, 90 }, { 90, 270, 180, 180 } };
    for (int[] c : casos) {
      igual(CameraContas.orientacao(90, c[1], false, false), c[2], "de tras com a tela a " + c[1]);
      igual(CameraContas.orientacao(270, c[1], true, false), c[3], "da frente com a tela a " + c[1]);
      igual(CameraContas.orientacao(0, c[1], false, true), 0, "a USB nao gira com o aparelho");
    }

    // a previa: em qualquer posicao do aparelho, um quadrado da cena continua quadrado, em pe e dentro da area
    int conferidos = 0;
    int[][] areas = { { 1080, 1440 }, { 1440, 1080 }, { 720, 1280 }, { 1280, 720 }, { 508, 381 } };
    for (int[] area : areas) for (int sensor = 0; sensor < 360; sensor += 90) for (int tela = 0; tela < 360; tela += 90) for (int e = 0; e < 2; e++) for (int f = 0; f < 2; f++) {
      boolean externa = e == 1, frontal = f == 1 && !externa;
      int lp = 1440, ap = 1080;
      double[] o = naTela(lp / 2.0, ap / 2.0, area[0], area[1], lp, ap, sensor, tela, externa);
      double[] x = naTela(lp / 2.0 + 100, ap / 2.0, area[0], area[1], lp, ap, sensor, tela, externa);
      double[] y = naTela(lp / 2.0, ap / 2.0 + 100, area[0], area[1], lp, ap, sensor, tela, externa);
      perto(o[0], area[0] / 2.0, "o meio continua no meio");
      perto(o[1], area[1] / 2.0, "o meio continua no meio");
      double ex = Math.hypot(x[0] - o[0], x[1] - o[1]), ey = Math.hypot(y[0] - o[0], y[1] - o[1]);
      perto(ex, ey, "nada estica");
      perto((x[0] - o[0]) * (y[0] - o[0]) + (x[1] - o[1]) * (y[1] - o[1]), 0, "nada entorta");
      // enche a area: o canto da imagem nunca fica para dentro
      boolean emPe = CameraContas.trocaOsLados(sensor, tela, externa);
      double cl = (emPe ? ap : lp) * ex / 100, ca = (emPe ? lp : ap) * ex / 100;
      if (cl < area[0] - 0.01 || ca < area[1] - 0.01) throw new AssertionError("sobra area vazia: " + cl + " x " + ca + " em " + area[0] + " x " + area[1]);
      perto(Math.min(cl / area[0], ca / area[1]), 1, "nao aumenta mais do que precisa");
      if (!externa && !frontal) {
        // o lado de cima da cena (a foto em pe diz qual e) aparece em cima na tela
        int gira = CameraContas.orientacao(sensor, tela, false, false);
        double[] cima = gira == 90 ? new double[] { -100, 0 } : gira == 180 ? new double[] { 0, 100 } : gira == 270 ? new double[] { 100, 0 } : new double[] { 0, -100 };
        double[] t = naTela(lp / 2.0 + cima[0], ap / 2.0 + cima[1], area[0], area[1], lp, ap, sensor, tela, false);
        perto(t[0], o[0], "em pe (sensor " + sensor + ", tela " + tela + ")");
        if (t[1] >= o[1]) throw new AssertionError("de cabeca para baixo (sensor " + sensor + ", tela " + tela + ")");
      }
      conferidos++;
    }
    System.out.println("posicoes " + conferidos);
    igual(CameraContas.trocaOsLados(90, 0, false), true, "celular em pe: imagem em pe");
    igual(CameraContas.trocaOsLados(90, 90, false), false, "celular deitado: imagem deitada");
    igual(CameraContas.trocaOsLados(0, 0, true), false, "webcam: deitada");

    System.out.println("bits " + CameraContas.bits(1280, 720, 30) + " " + CameraContas.bits(320, 240, 30) + " " + CameraContas.bits(3840, 2160, 60));
    System.out.println("tempo " + CameraContas.tempo(0) + " " + CameraContas.tempo(7999) + " " + CameraContas.tempo(754000) + " " + CameraContas.tempo(3723000) + " " + CameraContas.tempo(-5));
  }`);
  assert.deepEqual(linhas, ['posicoes 320', 'bits 4147200 1000000 12000000', 'tempo 0:00 0:07 12:34 1:02:03 0:00']);
});

test('o detector de movimento: vê alguém passar, e não se engana com chiado, com a luz do dia nem com um ponto só', { skip: temJava ? false : 'sem o JDK (javac e java)' }, () => {
  const linhas = emJava(['FrameMotionDetector'], `
  static final int L = 320, A = 240;
  static final java.util.Random SORTE = new java.util.Random(7);

  /** Uma sala: parede em degrade, com o chiado de um quarto escuro (em cada pixel e em manchas de 8 x 8, como a camera
   *  entrega) e, se houver, alguem (um retangulo) em x. */
  static java.nio.ByteBuffer sala(double chiado, int luz, int x, int largo, int alto, int passoLinha, int passoPixel) {
    java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(passoLinha * A + passoPixel * L);
    double[] manchas = new double[L / 8 * (A / 8)];
    for (int i = 0; i < manchas.length; i++) manchas[i] = SORTE.nextGaussian() * chiado / 2;
    for (int j = 0; j < A; j++) for (int i = 0; i < L; i++) {
      double v = 60 + i * 0.2;
      if (x >= 0 && i >= x && i < x + largo && j >= 90 && j < 90 + alto) v = 170;
      v += luz + SORTE.nextGaussian() * chiado + manchas[j / 8 * (L / 8) + i / 8];
      b.put(j * passoLinha + i * passoPixel, (byte) Math.max(0, Math.min(255, Math.round(v))));
    }
    return b;
  }
  static boolean ve(FrameMotionDetector d, java.nio.ByteBuffer b, int passoLinha, int passoPixel, long t) { return d.quadro(b, L, A, passoLinha, passoPixel, t); }
  static void certo(boolean c, String o) { if (!c) throw new AssertionError(o); }

  public static void main(String[] args) {
    FrameMotionDetector d = new FrameMotionDetector();
    long t = 0;
    certo(!ve(d, sala(0, 0, -1, 0, 0, L, 1), L, 1, t), "o primeiro quadro e so o comeco");
    certo(!ve(d, sala(0, 0, -1, 0, 0, L, 1), L, 1, t += 400), "a mesma imagem nao e movimento");
    certo(!ve(d, sala(0, 0, 100, 60, 120, L, 1), L, 1, t + 100), "antes da hora de comparar, nao conta");
    certo(ve(d, sala(0, 0, 100, 60, 120, L, 1), L, 1, t += 400), "alguem entrou");
    certo(ve(d, sala(0, 0, 160, 60, 120, L, 1), L, 1, t += 400), "alguem andou");
    certo(!ve(d, sala(0, 0, 160, 60, 120, L, 1), L, 1, t += 400), "parado de novo");
    d.reset();
    certo(!ve(d, sala(0, 0, 20, 60, 120, L, 1), L, 1, t += 400), "depois de zerar, o primeiro e so o comeco");

    // o chiado de um quarto escuro: cem quadros, nenhum aviso; e alguem passando no meio do chiado aparece
    d.reset();
    int falsos = 0;
    for (int i = 0; i < 100; i++) if (ve(d, sala(25, 0, -1, 0, 0, L, 1), L, 1, t += 400)) falsos++;
    certo(falsos == 0, "chiado contou " + falsos + " vezes");
    int vistos = 0;
    for (int i = 0; i < 20; i++) if (ve(d, sala(25, 0, i * 12, 50, 110, L, 1), L, 1, t += 400)) vistos++;
    certo(vistos >= 19, "no quarto escuro, so viu " + vistos + " de 20");

    // a luz: devagar nao conta (o sol, a camera se ajustando); a lampada que acende conta
    d.reset();
    falsos = 0;
    for (int i = 0; i < 6; i++) if (ve(d, sala(3, i * 20, -1, 0, 0, L, 1), L, 1, t += 400)) falsos++;
    certo(falsos == 0, "a luz mudando devagar contou " + falsos + " vezes");
    d.reset();
    ve(d, sala(3, 0, -1, 0, 0, L, 1), L, 1, t += 400);
    certo(ve(d, sala(3, 20, 120, 50, 110, L, 1), L, 1, t += 400), "alguem entrou enquanto a luz mudava");
    d.reset();
    ve(d, sala(3, 0, -1, 0, 0, L, 1), L, 1, t += 400);
    certo(ve(d, sala(3, 60, -1, 0, 0, L, 1), L, 1, t += 400), "a lampada acendeu");

    // um ponto so mudando (um LED, um inseto longe) nao e alguem
    d.reset();
    ve(d, sala(0, 0, -1, 0, 0, L, 1), L, 1, t += 400);
    certo(!ve(d, sala(0, 0, 100, 8, 10, L, 1), L, 1, t += 400), "um ponto so nao conta");
    // nem varias luzinhas soltas piscando (48 pontos, cada um longe do outro)
    d.reset();
    byte[] apagadas = new byte[FrameMotionDetector.COLUNAS * FrameMotionDetector.LINHAS], acesas = apagadas.clone();
    for (int l = 1; l < FrameMotionDetector.LINHAS; l += 3) for (int c = 1; c < FrameMotionDetector.COLUNAS; c += 4) acesas[l * FrameMotionDetector.COLUNAS + c] = (byte) 200;
    d.detect(apagadas);
    certo(!d.detect(acesas), "luzinhas soltas nao contam");

    // as linhas da camera tem sobra no fim, e em alguns aparelhos o brilho vem intercalado
    for (int[] p : new int[][] { { 384, 1 }, { 640, 2 }, { 700, 2 } }) {
      d.reset();
      certo(!ve(d, sala(0, 0, -1, 0, 0, p[0], p[1]), p[0], p[1], t += 400), "comeco");
      certo(!ve(d, sala(0, 0, -1, 0, 0, p[0], p[1]), p[0], p[1], t += 400), "parado com a linha de " + p[0]);
      certo(ve(d, sala(0, 0, 120, 60, 120, p[0], p[1]), p[0], p[1], t += 400), "movimento com a linha de " + p[0]);
    }

    // o que chega estragado nao derruba nada
    d.reset();
    certo(!d.detect(null) && !d.detect(new byte[0]) && !d.detect(new byte[] { 1, 2 }) && !d.detect(new byte[576]), "amostras de tamanhos diferentes");
    System.out.println("pronto");
  }`);
  assert.deepEqual(linhas, ['pronto']);
});
