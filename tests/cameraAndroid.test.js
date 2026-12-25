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

test('Camera2 nativa exige permissão, não abre câmera externa e não manda nada pela internet', () => {
  const manifest = fs.readFileSync(path.join(android, 'AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /uses-permission android:name="android\.permission\.CAMERA"/);
  assert.match(manifest, /uses-feature android:name="android\.hardware\.camera\.any" android:required="false"/);
  assert.match(manifest, /android:name="\.CameraNativa"/);
  assert.match(manifest, /android:label="@string\/nome_camera"/);
  // v0.107.0: o app passou a ter o chat dentro, e o chat precisa da internet. O que vale para a câmera continua valendo:
  // o código dela não tem como mandar nada (nenhuma classe de rede, de página ou de compartilhar)
  for (const nome of ['CameraNativa', 'CameraMonitorService', 'FrameMotionDetector']) {
    const classe = fs.readFileSync(path.join(source, `${nome}.java`), 'utf8');
    assert.doesNotMatch(classe, /java\.net\.|javax\.net|HttpURLConnection|\bSocket\b|\bURL\(|openConnection|DownloadManager|WebView|ACTION_SEND|https?:\/\//, nome);
  }
  const java = fs.readFileSync(path.join(source, 'CameraNativa.java'), 'utf8');
  assert.match(java, /CameraManager/);
  assert.match(java, /openCamera\(/);
  assert.match(java, /ImageReader/);
  assert.match(java, /requestPermissions\(/);
  assert.match(java, /getExternalFilesDir/);
  assert.match(java, /cameraFacing = CameraCharacteristics\.LENS_FACING_BACK/);
  assert.match(java, /MediaRecorder/);
  assert.match(java, /setVideoFrameRate\(20\)/);
  assert.match(java, /setVideoEncodingBitRate\(1500000\)/);
  assert.match(java, /MediaStore\.Images\.Media\.RELATIVE_PATH/);
  assert.match(java, /gemini_code_one_shot/);
  assert.match(java, /gemini_camera_facing/);
  assert.match(java, /alternarCamera\(/);
  assert.match(java, /LENS_FACING_FRONT/);
  assert.match(java, /gemini_code_delete_photo/);
  assert.match(java, /MediaStore\.Images\.Media\.DISPLAY_NAME/);
  assert.match(java, /OutputFormat\.MPEG_4/);
  assert.match(java, /VideoEncoder\.H264/);
  assert.match(java, /setVideoSource\(MediaRecorder\.VideoSource\.SURFACE\)/);
  assert.doesNotMatch(java, /setAudioSource\(/);
  assert.match(java, /agendarReconexao\(/);
  assert.match(java, /postDelayed\(/);
  assert.match(java, /runOnUiThread\(\(\) -> \{ if \(video != null\)/);
  assert.doesNotMatch(java, /ACTION_IMAGE_CAPTURE|ACTION_VIDEO_CAPTURE|FaceDetector|recognizeFace/i);
  const service = fs.readFileSync(path.join(source, 'CameraMonitorService.java'), 'utf8');
  assert.match(service, /MAX_RECONEXOES = 5/);
  assert.match(service, /agendarReconexao\(\)/);
  assert.match(service, /handler\.postDelayed\(this::abrirCamera/);
  assert.match(service, /liberarRecursosCamera\(\)/);
  assert.match(service, /removeCallbacksAndMessages\(null\)/);
});

test('detector de movimento Java compara quadros e reseta sem reter imagens', { skip: !temJava }, () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-camera-java-'));
  try {
    const harness = path.join(temp, 'MotionDetectorHarness.java');
    fs.writeFileSync(harness, `package br.geminicode.app;
public final class MotionDetectorHarness {
  public static void main(String[] args) {
    FrameMotionDetector d = new FrameMotionDetector();
    byte[] a = new byte[64];
    java.util.Arrays.fill(a, (byte) 20);
    if (d.detect(a)) throw new AssertionError("first frame is only a baseline");
    if (d.detect(a)) throw new AssertionError("identical frames are not motion");
    byte[] b = new byte[64];
    java.util.Arrays.fill(b, (byte) 120);
    if (!d.detect(b)) throw new AssertionError("large change must be detected");
    d.reset();
    if (d.detect(a)) throw new AssertionError("reset must require a new baseline");
  }
}`);
    const compile = spawnSync('javac', ['-d', temp, path.join(source, 'FrameMotionDetector.java'), harness], { encoding: 'utf8' });
    assert.equal(compile.status, 0, compile.stderr || compile.stdout);
    const run = spawnSync('java', ['-cp', temp, 'br.geminicode.app.MotionDetectorHarness'], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
