#!/usr/bin/env python3
"""Static contract checks for the Nítido GPU interface prototype.

These checks verify project identity and declared Android components only.
They do not measure FPS, thermal behavior, image scaling, shaders, or GPU speed.
"""
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app"
MANIFEST = APP / "src/main/AndroidManifest.xml"
GRADLE = APP / "build.gradle.kts"
ACTIVITY = APP / "src/main/java/com/nitido/gpu/MainActivity.kt"
TILE = APP / "src/main/java/com/nitido/gpu/NitidoTile.kt"
HINT = APP / "src/main/java/com/nitido/gpu/Hint.kt"
STRINGS = APP / "src/main/res/values/strings.xml"

def fail(message: str) -> None:
    print(f"FAIL: {message}", file=sys.stderr)
    raise SystemExit(1)

for required in (MANIFEST, GRADLE, ACTIVITY, TILE, HINT, STRINGS):
    if not required.is_file():
        fail(f"arquivo obrigatório ausente: {required.relative_to(ROOT)}")

try:
    tree = ET.parse(MANIFEST)
except ET.ParseError as exc:
    fail(f"AndroidManifest.xml inválido: {exc}")

android = "{http://schemas.android.com/apk/res/android}"
application = tree.getroot().find("application")
if application is None:
    fail("elemento application ausente")

activities = [node.get(android + "name") for node in application.findall("activity")]
services = [node.get(android + "name") for node in application.findall("service")]
if ".MainActivity" not in activities:
    fail("MainActivity não está registrada")
if ".NitidoTile" not in services:
    fail("o atalho de configurações rápidas não está registrado")
if ".ScalerService" in services:
    fail("o manifesto declara um ScalerService que não faz parte do protótipo")

gradle = GRADLE.read_text(encoding="utf-8")
if 'applicationId = "com.nitido.gpu"' not in gradle:
    fail("applicationId divergente")
if 'versionName = "2.26-prototype"' not in gradle:
    fail("o pacote precisa ser identificado como 2.26-prototype")

activity = ACTIVITY.read_text(encoding="utf-8").lower()
if "protótipo" not in activity or "otimização real da gpu ainda não está incluída" not in activity:
    fail("a interface precisa informar explicitamente que não implementa otimização real de GPU")

tile = TILE.read_text(encoding="utf-8")
if "ScalerService" in tile:
    fail("o atalho não pode referenciar um serviço de escala inexistente")
if "startActivityAndCollapse" not in tile:
    fail("o atalho não abre a interface")

hint = HINT.read_text(encoding="utf-8")
if r'\"Sobrepor a outros apps\"' not in hint or r'\"Nítido GPU (overlay preciso)\"' not in hint:
    fail("as aspas dos textos de permissão precisam estar escapadas em Kotlin")

strings = ET.parse(STRINGS).getroot()
names = {element.get("name"): (element.text or "") for element in strings.findall("string")}
if "protótipo" not in names.get("app_name", "").lower():
    fail("nome do app não identifica o protótipo")
if "protótipo" not in names.get("tile_label", "").lower():
    fail("rótulo do atalho não identifica o protótipo")

print("OK: estrutura do protótipo e componentes Android conferidos.")
print("LIMITE: nenhum teste de FPS, escalonamento, shader, temperatura ou melhoria de GPU foi executado.")
