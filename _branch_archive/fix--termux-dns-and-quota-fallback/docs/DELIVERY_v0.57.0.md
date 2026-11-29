# Entrega v0.57.0 — engenharia reversa só de leitura

- **O que é:** olhar por dentro de um arquivo para saber o que ele é e o que ele pode fazer, sem executar nada
  (`src/reversa/`, comando `gemini-code reversa`, ferramenta sob demanda `reversa`, aliado "analista"; guia em
  `docs/ENGENHARIA_REVERSA.md`).
- **Formatos lidos por dentro:** ELF (Linux, Android), PE (Windows), ZIP, APK (manifesto binário, DEX, bibliotecas
  nativas, assinatura v1/v2/v3), JAR (mods de Minecraft) e documentos do Office. Qualquer outro arquivo tem o tipo
  reconhecido pela assinatura, os resumos e os textos.
- **Ações:** `resumo`, `textos`, `hex`, `simbolos`, `secoes`, `arquivos`, `manifesto`, `codigo`, `embutidos`, `mapa`,
  `buscar`, `comparar` e `desmontar`. Com `dentro`, valem para um arquivo de dentro de um ZIP/APK/JAR.
- **Sem dependência nova:** os leitores são do próprio programa. Só o `desmontar` usa o `objdump` do sistema.
- **Travas:**
  - nada é executado, instalado, extraído para o disco nem alterado;
  - segredos do gemini-code, `/proc`, `/sys` e `/dev` não abrem; convidado só analisa arquivos do projeto;
  - todo número que vem do arquivo é conferido antes de virar leitura, e cada leitura tem um teto;
  - o que sai de dentro do arquivo vai limpo de caracteres de controle e marcado como dado de terceiros.
- **Redação:** não é um antivírus. Os sinais dizem o que o arquivo pode fazer; nunca "é vírus" nem "é seguro".
- **Escopo:** entender, conferir antes de instalar, estudar e resolver desafios. O aliado recusa crack, DRM, pirataria
  e trapaça.
- **Testes:** +42 (`reversa.test.js`, com `tests/fixtures/binarios.js`).
- **Conferido com arquivos e ferramentas de verdade:** ELF (readelf), `.exe` (objdump, em executáveis reais x86, x64
  e ARM64 desta máquina), ZIP e JAR (zipfile do Python, javac), textos (`strings`).
- **Não testado:** um APK feito pelo Android Studio. O APK e o DEX dos testes foram montados pela especificação.
