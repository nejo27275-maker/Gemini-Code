# Inventário de branches e preservação de versões

Data da auditoria: 2026-11-29  
Branch principal: `main`  
Commit-base desta auditoria: `8c07db7e375f9f3b32c7e3cfed8059f257bf106d`

## Resultado

A `main` mantém a versão ativa consolidada na raiz do repositório e preserva snapshots completos de branches anteriores em `_branch_archive/`.

Foram conferidos os hashes Git blob dos arquivos arquivados contra os respectivos heads dos branches. Os 22 snapshots de branches abaixo correspondem exatamente aos arquivos de suas branches no momento auditado: nenhum arquivo ausente e nenhuma divergência de hash.

O snapshot histórico anterior da própria `main` também existe em `_branch_archive/main/`.

## Snapshots arquivados

| Branch de origem | Pasta de preservação | Arquivos |
|---|---|---:|
| `claude/cool-fermi-mxzrrj` | `_branch_archive/claude--cool-fermi-mxzrrj/` | 747 |
| `claude/estudo-interativo-gamificado-2zkah2` | `_branch_archive/claude--estudo-interativo-gamificado-2zkah2/` | 379 |
| `claude/rlr-omni-evolution-fqrsux` | `_branch_archive/claude--rlr-omni-evolution-fqrsux/` | 339 |
| `feat/5-skills-app-ui` | `_branch_archive/feat--5-skills-app-ui/` | 365 |
| `feat/complete-missing-features` | `_branch_archive/feat--complete-missing-features/` | 484 |
| `feat/cyber-external-benchmarks` | `_branch_archive/feat--cyber-external-benchmarks/` | 403 |
| `feat/gemini-code-usb-16gb` | `_branch_archive/feat--gemini-code-usb-16gb/` | 396 |
| `feat/gemini-cyber-web-dashboard` | `_branch_archive/feat--gemini-cyber-web-dashboard/` | 379 |
| `feat/security-auditor-skill` | `_branch_archive/feat--security-auditor-skill/` | 391 |
| `feature/gemini-code-completion` | `_branch_archive/feature--gemini-code-completion/` | 496 |
| `fix/android-ndk-r29-beta1` | `_branch_archive/fix--android-ndk-r29-beta1/` | 365 |
| `fix/android-sdk-platform-tools` | `_branch_archive/fix--android-sdk-platform-tools/` | 365 |
| `fix/ci-hdr-test-metadata` | `_branch_archive/fix--ci-hdr-test-metadata/` | 496 |
| `fix/quality-hardening-10of10` | `_branch_archive/fix--quality-hardening-10of10/` | 392 |
| `fix/termux-dns-and-quota-fallback` | `_branch_archive/fix--termux-dns-and-quota-fallback/` | 686 |
| `nitido-gpu-v2-26-build` | `_branch_archive/nitido-gpu-v2-26-build/` | 36 |
| `nitido-gpu-v2-26-build2` | `_branch_archive/nitido-gpu-v2-26-build2/` | 33 |
| `nitido-gpu-v2-26-build3` | `_branch_archive/nitido-gpu-v2-26-build3/` | 47 |
| `nitido-gpu-v2-26-build4` | `_branch_archive/nitido-gpu-v2-26-build4/` | 32 |
| `nitido-gpu-v2-27-build` | `_branch_archive/nitido-gpu-v2-27-build/` | 41 |
| `test/container-audit-probe` | `_branch_archive/test--container-audit-probe/` | 402 |
| `web-interface` | `_branch_archive/web-interface/` | 366 |
| **Total de snapshots de branches** | | **8.003** |

O snapshot antigo da branch `main` está em `_branch_archive/main/` e contém 363 arquivos.

## Branches preservados pelo histórico Git

- `enterprise/finalizacao-pendencias-2026-11-29`: a ponta da branch foi mesclada na `main` pela PR #22, commit `fccb5e561cf7eb7a2f25496b8068c6b682c4c0b7`.
- `integracao/todos-branches-2026-11-29`: a ponta da branch é um dos pais do commit anterior de integração `d21960c206c73165a701bd280b8f5ce1f7fac4b4`, agora ancestral da `main`.

Essas duas versões permanecem alcançáveis no histórico da `main`; não foi criada uma cópia redundante de milhares de arquivos para elas.

## Raiz ativa versus arquivo histórico

- Os snapshots em `_branch_archive/` são preservação e consulta. Eles não são carregados automaticamente pelo Gemini Code.
- A raiz do repositório contém a versão ativa consolidada. Arquivos com o mesmo caminho podem ter implementações diferentes entre branches; substituir a raiz inteira por uma versão antiga pode desfazer correções recentes.
- Recursos antigos de acessibilidade presentes em snapshots históricos do Nítido GPU permanecem apenas no arquivo. O Pro 3.0 atual não restaura esses serviços.
- A presença de um módulo não prova que ele esteja conectado ao menu/CLI nem que tenha passado nos testes. A ativação e a validação de cada recurso devem ser verificadas separadamente.

## Funcionalidades confirmadas na raiz ativa

A auditoria localizou, entre outros, os arquivos ativos de GENAIT, USB, auditoria de segurança, ferramentas 3D, edição de vídeo, site, estudo interativo, painel Cyber e Nítido GPU Pro 3.0. Os comandos e ligações efetivas devem ser conferidos na documentação e nos pontos de entrada atuais.

## Validação de build

Este inventário confirma a presença e a preservação dos arquivos, não a aprovação dos testes. Na auditoria de 2026-11-29, os workflows de CI, Security e APK encerraram sem executar etapas (`steps: null`); não havia APK compilado aprovado.