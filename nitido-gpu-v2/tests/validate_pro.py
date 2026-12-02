#!/usr/bin/env python3
"""Static contract checks for the Nítido GPU Pro Android renderer.

This validates source and Android declarations. It does not replace Gradle
compilation, EGL initialization, on-device frame measurements, or thermal tests.
"""
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app"
MANIFEST = APP / "src/main/AndroidManifest.xml"
GRADLE = APP / "build.gradle.kts"
ACTIVITY = APP / "src/main/java/com/nitido/gpu/MainActivity.kt"
RENDERER = APP / "src/main/java/com/nitido/gpu/GpuRenderer.kt"
CONFIG = APP / "src/main/java/com/nitido/gpu/Config.kt"
TILE = APP / "src/main/java/com/nitido/gpu/NitidoTile.kt"
STRINGS = APP / "src/main/res/values/strings.xml"


def fail(message: str) -> None:
    print(f"FAIL: {message}", file=sys.stderr)
    raise SystemExit(1)


for required in (MANIFEST, GRADLE, ACTIVITY, RENDERER, CONFIG, TILE, STRINGS):
    if not required.is_file():
        fail(f"arquivo obrigatório ausente: {required.relative_to(ROOT)}")

try:
    tree = ET.parse(MANIFEST)
except ET.ParseError as exc:
    fail(f"AndroidManifest.xml inválido: {exc}")

android = "{http://schemas.android.com/apk/res/android}"
root = tree.getroot()
features = root.findall("uses-feature")
gles = [item for item in features if item.get(android + "glEsVersion") == "0x00030000"]
if not gles or gles[0].get(android + "required") != "true":
    fail("o app deve declarar OpenGL ES 3.0 como requisito")

if root.findall("uses-permission"):
    fail("o motor gráfico local não deve solicitar permissões Android adicionais")

application = root.find("application")
if application is None:
    fail("elemento application ausente")
activities = [node.get(android + "name") for node in application.findall("activity")]
services = [node.get(android + "name") for node in application.findall("service")]
if ".MainActivity" not in activities:
    fail("MainActivity não está registrada")
if ".NitidoTile" not in services:
    fail("atalho de configurações rápidas não está registrado")
if any("Accessibility" in (name or "") or "ScalerService" in (name or "") for name in services):
    fail("serviços antigos de acessibilidade/escala não pertencem ao motor Pro")

gradle = GRADLE.read_text(encoding="utf-8")
for required in (
    'applicationId = "com.nitido.gpu"',
    "minSdk = 30",
    "versionCode = 30",
    'versionName = "3.0.0-pro"',
    "compileSdk = 34",
):
    if required not in gradle:
        fail(f"configuração Gradle ausente: {required}")

renderer = RENDERER.read_text(encoding="utf-8")
for required in (
    "GLSurfaceView.Renderer",
    "GLES30.glFramebufferTexture2D",
    "GLES30.glCheckFramebufferStatus",
    "#version 300 es",
    "COMPOSITE_FRAGMENT_SHADER",
    "uSharpness",
    "setQuality",
    "GLUtils.texImage2D",
    "uHasImage",
    "uImageSize",
):
    if required not in renderer:
        fail(f"pipeline OpenGL ES incompleto: {required}")

activity = ACTIVITY.read_text(encoding="utf-8")
for required in (
    "FrameMetrics.TOTAL_DURATION",
    "FrameMetrics.GPU_DURATION",
    "PowerManager.OnThermalStatusChangedListener",
    "adjustQualityIfNeeded",
    "startBenchmark",
    "RENDERMODE_WHEN_DIRTY",
    "ImageDecoder.createSource",
    "Intent.ACTION_OPEN_DOCUMENT",
    "setTargetColorSpace",
):
    if required not in activity:
        fail(f"controle/telemetria Pro ausente: {required}")

config = CONFIG.read_text(encoding="utf-8")
for required in ("resolutionScale", "sharpness", "adaptiveQuality", "SharedPreferences"):
    if required not in config:
        fail(f"persistência Pro ausente: {required}")

tile = TILE.read_text(encoding="utf-8")
if "startActivityAndCollapse" not in tile or "MainActivity::class.java" not in tile:
    fail("o atalho rápido precisa abrir o painel Pro")

strings = ET.parse(STRINGS).getroot()
names = {element.get("name"): (element.text or "") for element in strings.findall("string")}
if names.get("app_name") != "Nítido GPU Pro":
    fail("nome do aplicativo não corresponde ao Nítido GPU Pro")
if names.get("tile_label") != "Nítido GPU Pro":
    fail("rótulo do atalho rápido não corresponde ao Nítido GPU Pro")

legacy_accessibility = APP / "src/main/java/com/nitido/gpu/NitidoAccessibility.kt"
legacy_config = APP / "src/main/res/xml/accessibility_config.xml"
if legacy_accessibility.exists() or legacy_config.exists():
    fail("remova os artefatos de acessibilidade não utilizados pelo motor Pro")

print("OK: contrato estático do Nítido GPU Pro 3.0 conferido.")
print("OK: pipeline OpenGL ES 3.0, framebuffer, shader de nitidez, telemetria e controles adaptativos localizados.")
print("LIMITE: este teste não compila o APK nem mede desempenho, temperatura ou consumo em hardware físico.")
