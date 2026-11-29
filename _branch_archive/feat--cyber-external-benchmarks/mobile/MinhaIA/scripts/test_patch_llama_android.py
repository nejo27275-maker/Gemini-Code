"""Regression tests for the pinned llama.cpp Android compatibility patch."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

PATCHER = Path(__file__).with_name("patch-llama-android.py")

UPSTREAM_FIXTURE = """            if (_cancelGeneration) {
                Log.i(TAG, "Assistant generation aborted per requested.")
            } else {
                Log.i(TAG, "Assistant generation complete. Awaiting user prompt...")
            }
            _state.value = InferenceEngine.State.ModelReady
        } catch (e: CancellationException) {
            Log.i(TAG, "Assistant generation's flow collection cancelled.")
            _state.value = InferenceEngine.State.ModelReady
            throw e
            processUserPrompt(message, predictLength).let { result ->
                if (result != 0) {
                    Log.e(TAG, "Failed to process user prompt: $result")
                    return@flow
                }
            }
"""


class PatchLlamaAndroidTests(unittest.TestCase):
    def make_repo(self, root: Path, source: str) -> Path:
        repo = root / "llama.cpp"
        target = repo / "examples/llama.android/lib/src/main/java/com/arm/aichat/internal/InferenceEngineImpl.kt"
        target.parent.mkdir(parents=True)
        target.write_text(source, encoding="utf-8")
        return repo

    def run_patcher(self, repo: Path) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, str(PATCHER), str(repo)],
            text=True,
            capture_output=True,
            check=False,
        )

    def test_applies_all_three_state_recovery_patches(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo = self.make_repo(Path(directory), UPSTREAM_FIXTURE)
            result = self.run_patcher(repo)
            self.assertEqual(result.returncode, 0, result.stderr)
            target = repo / "examples/llama.android/lib/src/main/java/com/arm/aichat/internal/InferenceEngineImpl.kt"
            patched = target.read_text(encoding="utf-8")
            self.assertEqual(patched.count("_readyForSystemPrompt = true"), 3)
            self.assertIn("Assistant generation complete. Awaiting user prompt...\")\n            }\n            _readyForSystemPrompt = true", patched)
            self.assertIn("flow collection cancelled.\")\n            _readyForSystemPrompt = true", patched)
            self.assertIn("Failed to process user prompt: $result\")\n                    _readyForSystemPrompt = true", patched)

    def test_is_idempotent(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo = self.make_repo(Path(directory), UPSTREAM_FIXTURE)
            first = self.run_patcher(repo)
            self.assertEqual(first.returncode, 0, first.stderr)
            target = repo / "examples/llama.android/lib/src/main/java/com/arm/aichat/internal/InferenceEngineImpl.kt"
            after_first = target.read_text(encoding="utf-8")
            second = self.run_patcher(repo)
            self.assertEqual(second.returncode, 0, second.stderr)
            self.assertEqual(target.read_text(encoding="utf-8"), after_first)

    def test_rejects_unknown_upstream_without_modifying_file(self) -> None:
        changed = UPSTREAM_FIXTURE.replace(
            "Assistant generation complete. Awaiting user prompt...",
            "Upstream changed unexpectedly",
        )
        with tempfile.TemporaryDirectory() as directory:
            repo = self.make_repo(Path(directory), changed)
            target = repo / "examples/llama.android/lib/src/main/java/com/arm/aichat/internal/InferenceEngineImpl.kt"
            original = target.read_text(encoding="utf-8")
            result = self.run_patcher(repo)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("não apliquei patch", result.stderr)
            self.assertEqual(target.read_text(encoding="utf-8"), original)

    def test_rejects_missing_wrapper(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo = Path(directory) / "llama.cpp"
            repo.mkdir()
            result = self.run_patcher(repo)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("wrapper Android não encontrado", result.stderr)


if __name__ == "__main__":
    unittest.main()
