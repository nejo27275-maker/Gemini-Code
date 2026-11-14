# Testes e critérios de aceite

## Estado das validações

| Checagem | Resultado | Observação |
|---|---|---|
| Estrutura/configuração fonte criada | PASSOU | Projeto Android, Gradle, Kotlin, scripts e documentação presentes. |
| XML do manifesto/recursos | PASSOU | `scripts/validate-source.py` analisa os XML disponíveis. |
| Sintaxe dos scripts Bash | PASSOU | `bash -n` nos scripts do projeto. |
| `INTERNET` no manifesto | PASSOU | Nenhuma permissão `INTERNET` no manifesto app. |
| Patcher do llama.cpp: caminho normal, cancelamento e erro | AUTOMATIZADO | Testes de regressão verificam os três caminhos. |
| Patcher do llama.cpp: idempotência e drift | AUTOMATIZADO | Segunda execução não altera o arquivo; upstream inesperado é rejeitado sem escrita parcial. |
| Toolchain Android em CI | AGUARDANDO EXECUÇÃO | Workflow `.github/workflows/android.yml` instala JDK 17, SDK Platform 37.2, NDK e CMake fixados. |
| Compilação Kotlin/NDK e APK debug | AGUARDANDO EXECUÇÃO | Só considerar aprovado depois do workflow Android ficar verde. |
| Testes unitários Kotlin | AGUARDANDO EXECUÇÃO | Executados por `scripts/build-apk.sh` via Gradle. |
| Integridade/assinatura do APK | AGUARDANDO EXECUÇÃO | O workflow verifica ZIP, package name, assinatura e SHA-256. |
| Instalação e abertura em aparelho físico | PENDENTE | CI não substitui instalação em aparelho real. |
| Inferência com modelo GGUF | PENDENTE | Requer APK instalado e modelo compatível importado. |
| Modo avião após setup | PENDENTE | Requer teste físico com rede desligada. |
| Persistência após reabrir | PENDENTE | Requer teste físico do app. |
| Cancelamento de geração | PENDENTE | Requer validar a UI e o motor nativo no dispositivo. |
| RAM / tempo de carregamento / tokens por segundo / aquecimento | PENDENTE | Medidas reais precisam ser registradas no aparelho de destino. |

## Rodar as validações estáticas e os testes do patcher

A partir da pasta `mobile/MinhaIA`:

```bash
bash -n scripts/bootstrap-llama.sh scripts/check-environment.sh scripts/build-apk.sh scripts/install-apk.sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install --require-hashes -r scripts/requirements.txt
python -m py_compile scripts/validate-source.py scripts/patch-llama-android.py scripts/test_patch_llama_android.py
python -m unittest discover -s scripts -p 'test_*.py' -v
python scripts/validate-source.py
```

O parser de XML usa `defusedxml` fixado por hash e rejeita DTD, entidades internas e referências externas. Os testes de patch criam uma árvore temporária, exercitam os três caminhos de recuperação, repetem o patch para confirmar idempotência e simulam uma mudança upstream para confirmar que o script falha sem alterar parcialmente o arquivo.

## Build Android automatizado

O workflow `Android APK` deve concluir todas estas etapas antes de a compilação ser marcada como aprovada:

1. Instalar JDK 17, Android Platform 37.2, Build Tools 36.0.0, NDK `29.0.13113456` e CMake `3.31.6`.
2. Clonar a revisão fixada de `ggml-org/llama.cpp` e aplicar os patches Kotlin/nativos verificados.
3. Executar `assembleDebug` e `testDebugUnitTest`.
4. Conferir o package name, integridade ZIP e assinatura do APK.
5. Publicar `minhaia-debug-apk` como artefato temporário do workflow.

Um arquivo APK gerado no CI é evidência de compilação, não de funcionamento físico, qualidade da inferência, autonomia offline ou desempenho térmico.

## Testes de aceitação no aparelho

Registre os resultados em uma cópia desta tabela ao testar: instalar e abrir; importar GGUF suportado; enviar uma pergunta e receber tokens; cancelar geração; reiniciar app; apagar histórico e memórias separadamente; importar TXT e confirmar recuperação; exportar/importar backup; repetir em modo avião; medir RAM/tempo/temperatura.
