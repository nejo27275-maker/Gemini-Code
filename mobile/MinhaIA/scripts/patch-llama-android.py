#!/usr/bin/env python3
"""Apply narrow, idempotent compatibility patches to a pinned llama.cpp Android example."""
from pathlib import Path
import sys


def replace_once(source: str, old: str, new: str, label: str) -> str:
    if source.count(new) == 1:
        return source
    original_count = source.count(old)
    if original_count != 1:
        raise SystemExit(
            f"ERRO: não apliquei patch '{label}': esperado exatamente um trecho original "
            f"ou o patch já aplicado; original={original_count}, patch={source.count(new)}."
        )
    return source.replace(old, new, 1)


def main() -> int:
    if len(sys.argv) != 2:
        raise SystemExit("Uso: patch-llama-android.py /caminho/para/llama.cpp")
    repo = Path(sys.argv[1]).resolve()
    impl = repo / "examples/llama.android/lib/src/main/java/com/arm/aichat/internal/InferenceEngineImpl.kt"
    if not impl.is_file():
        raise SystemExit(f"ERRO: wrapper Android não encontrado: {impl}")

    source = impl.read_text(encoding="utf-8")
    patches = [
        (
            '            if (_cancelGeneration) {\n'
            '                Log.i(TAG, "Assistant generation aborted per requested.")\n'
            '            } else {\n'
            '                Log.i(TAG, "Assistant generation complete. Awaiting user prompt...")\n'
            '            }\n'
            '            _state.value = InferenceEngine.State.ModelReady\n'
            '        } catch (e: CancellationException) {',
            '            if (_cancelGeneration) {\n'
            '                Log.i(TAG, "Assistant generation aborted per requested.")\n'
            '            } else {\n'
            '                Log.i(TAG, "Assistant generation complete. Awaiting user prompt...")\n'
            '            }\n'
            '            _readyForSystemPrompt = true\n'
            '            _state.value = InferenceEngine.State.ModelReady\n'
            '        } catch (e: CancellationException) {',
            "rearmar prompt após geração normal",
        ),
        (
            '        } catch (e: CancellationException) {\n'
            '            Log.i(TAG, "Assistant generation\'s flow collection cancelled.")\n'
            '            _state.value = InferenceEngine.State.ModelReady\n'
            '            throw e',
            '        } catch (e: CancellationException) {\n'
            '            Log.i(TAG, "Assistant generation\'s flow collection cancelled.")\n'
            '            _readyForSystemPrompt = true\n'
            '            _state.value = InferenceEngine.State.ModelReady\n'
            '            throw e',
            "rearmar prompt após cancelamento",
        ),
        (
            '                if (result != 0) {\n'
            '                    Log.e(TAG, "Failed to process user prompt: $result")\n'
            '                    return@flow\n'
            '                }',
            '                if (result != 0) {\n'
            '                    Log.e(TAG, "Failed to process user prompt: $result")\n'
            '                    _readyForSystemPrompt = true\n'
            '                    _state.value = InferenceEngine.State.ModelReady\n'
            '                    return@flow\n'
            '                }',
            "restaurar estado quando o prompt do usuário falhar",
        ),
    ]

    for old, new, label in patches:
        source = replace_once(source, old, new, label)

    impl.write_text(source, encoding="utf-8")
    print("OK: wrapper llama.android preparado para reconstruir o prompt por turno.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
