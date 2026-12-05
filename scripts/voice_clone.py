#!/usr/bin/env python3
"""Local, consent-gated Qwen3-TTS voice cloning for Gemini Code.

The caller must obtain an interactive consent confirmation before invoking this script.
The reference audio is a local temporary WAV; no audio or transcript is sent to a hosted API.
"""
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

MODELS = {
    "Qwen/Qwen3-TTS-12Hz-0.6B-Base",
    "Qwen/Qwen3-TTS-12Hz-1.7B-Base",
}
LANGUAGES = {
    "Chinese", "English", "Japanese", "Korean", "German",
    "French", "Russian", "Portuguese", "Spanish", "Italian",
}
BASES = {"minha_voz", "permissao_documentada"}
MAX_TEXT = 8000
MAX_REF_TEXT = 3000
MIN_SECONDS = 3.0
MAX_SECONDS = 30.0


def fail(message: str, code: int = 2) -> None:
    print(message, file=sys.stderr)
    raise SystemExit(code)


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        fail("Parâmetros JSON inválidos.")

    if not isinstance(payload, dict):
        fail("Os parâmetros precisam ser um objeto JSON.")

    text = str(payload.get("texto") or "").strip()
    ref_text = str(payload.get("texto_referencia") or "").strip()
    language = str(payload.get("idioma") or "").strip()
    model_id = str(payload.get("modelo") or "").strip()
    basis = str(payload.get("base_autorizacao") or "").strip()
    consent = payload.get("consentimento_confirmado") is True
    ref_path = Path(str(payload.get("referencia") or "")).expanduser().resolve()
    out_path = Path(str(payload.get("saida") or "")).expanduser().resolve()

    if not consent or basis not in BASES:
        fail("Bloqueado: falta a confirmação de consentimento para a voz de referência.")
    if model_id not in MODELS:
        fail("Modelo não autorizado. Use somente os modelos Qwen3-TTS Base 0.6B ou 1.7B.")
    if language not in LANGUAGES:
        fail("Idioma não suportado pelo modelo escolhido.")
    if not text or len(text) > MAX_TEXT:
        fail(f"O texto deve ter de 1 a {MAX_TEXT} caracteres.")
    if not ref_text or len(ref_text) > MAX_REF_TEXT:
        fail(f"A transcrição de referência deve ter de 1 a {MAX_REF_TEXT} caracteres.")
    if not ref_path.is_file() or not out_path.parent.is_dir():
        fail("O áudio de referência ou a pasta de saída não existe.")
    if out_path.suffix.lower() != ".wav":
        fail("O arquivo de saída precisa ser WAV.")
    if out_path.exists():
        fail("O arquivo de saída já existe; não será sobrescrito.")
    if ref_path.suffix.lower() != ".wav":
        fail("O áudio de referência precisa ser convertido para WAV antes da inferência.")

    if sys.version_info < (3, 10):
        fail("Qwen3-TTS requer Python 3.10 ou superior; Python 3.12 é recomendado.")

    try:
        import soundfile as sf
        import torch
        from qwen_tts import Qwen3TTSModel
    except ImportError as error:
        fail(
            "Dependência de voz ausente: "
            + str(error)
            + ". Instale qwen-tts em um ambiente Python 3.12 isolado."
        )

    try:
        info = sf.info(str(ref_path))
    except Exception as error:
        fail("Não consegui ler a gravação de referência: " + str(error))
    if info.channels != 1 or info.samplerate != 24000:
        fail("O áudio de referência deve estar em mono 24 kHz.")
    if info.duration < MIN_SECONDS or info.duration > MAX_SECONDS + 0.1:
        fail(f"A gravação deve ter entre {MIN_SECONDS:.0f} e {MAX_SECONDS:.0f} segundos.")

    if torch.cuda.is_available():
        device = "cuda:0"
        bf16_supported = getattr(torch.cuda, 'is_bf16_supported', lambda: False)()
        dtype = torch.bfloat16 if bf16_supported else torch.float16
    else:
        device = "cpu"
        dtype = torch.float32

    print(
        "Carregando Qwen3-TTS local; a primeira execução pode baixar os pesos do modelo...",
        file=sys.stderr,
        flush=True,
    )
    try:
        model = Qwen3TTSModel.from_pretrained(
            model_id,
            device_map=device,
            dtype=dtype,
        )
        wavs, sample_rate = model.generate_voice_clone(
            text=text,
            language=language,
            ref_audio=str(ref_path),
            ref_text=ref_text,
        )
    except Exception as error:
        fail("A inferência Qwen3-TTS falhou: " + str(error)[:1200])

    if wavs is None or len(wavs) == 0 or sample_rate <= 0:
        fail("O modelo não retornou áudio.")

    metadata_path = out_path.with_suffix(".metadata.json")
    if metadata_path.exists():
        fail("O arquivo de metadados já existe; escolha outro nome de saída.")

    try:
        with out_path.open("xb") as output:
            sf.write(output, wavs[0], sample_rate, format="WAV", subtype="PCM_16")
        metadata = {
            "synthetic_audio": True,
            "voice_cloning": True,
            "model": model_id,
            "language": language,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "consent_basis_declared": basis,
            "notice": (
                "Áudio sintético gerado por IA a partir de uma gravação de referência "
                "cujo uso foi declarado autorizado pelo operador."
            ),
        }
        with metadata_path.open("x", encoding="utf-8") as output:
            json.dump(metadata, output, ensure_ascii=False, indent=2)
            output.write("\n")
    except Exception as error:
        try:
            out_path.unlink(missing_ok=True)
            metadata_path.unlink(missing_ok=True)
        except Exception:
            pass
        fail("Não consegui salvar o WAV/aviso de áudio sintético: " + str(error))

    print(json.dumps({
        "ok": True,
        "arquivo": str(out_path),
        "metadados": str(metadata_path),
        "sample_rate": int(sample_rate),
        "model": model_id,
        "device": device,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
