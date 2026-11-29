# Antivírus — v0.60.0

Confere arquivos e a pasta de downloads antes de você abrir ou instalar, e isola o que for perigoso.

```bash
gemini-code antivirus downloads              # varre a pasta de downloads do aparelho
gemini-code antivirus ARQUIVO_OU_PASTA       # um APK, programa, script, documento, PDF, ZIP ou uma pasta inteira
gemini-code antivirus vigiar --agir          # vigia os downloads: avisa e isola sozinho o que um antivírus detectar
gemini-code antivirus quarentena             # o que está isolado (restaurar ID | apagar ID)
gemini-code antivirus chave                  # a sua chave grátis do VirusTotal (digitada sem aparecer)
gemini-code antivirus clamav                 # o ClamAV: está instalado? como instalar e atualizar
gemini-code antivirus teste                  # confere se ele pega o arquivo de teste EICAR (inofensivo)
```

No Termux, para ver os downloads do celular, rode uma vez `termux-setup-storage` e permita o acesso aos arquivos.

## Como ele decide

**Detecções** (fato: um antivírus reconheceu o arquivo):

- **EICAR:** o arquivo de teste de todo antivírus.
- **ClamAV**, o antivírus livre, quando está instalado (`pkg install clamav` e `freshclam`). Roda uma vez para a
  varredura inteira.
- **Lista de malware da Team Cymru:**
  - consultada pelo DNS: só o SHA-256 do arquivo sai do aparelho;
  - diz quantos por cento dos antivírus deles detectam o arquivo.
- **VirusTotal**, com a **sua** chave grátis:
  - só o SHA-256 vai, nunca o arquivo;
  - 3 ou mais antivírus acusando é PERIGO;
  - 1 ou 2 é ATENÇÃO (pode ser engano deles);
  - a conta grátis permite 4 consultas por minuto, então só os arquivos mais importantes são consultados (`--vt N`
    muda o máximo).

**Sinais** (o que o arquivo pode fazer; nenhum programa é executado):

- **Disfarce:**
  - nome com caracteres que invertem a direção do texto;
  - extensão dupla (`fatura.pdf.apk`);
  - "foto.jpg" que por dentro é um programa ou script.
- **App Android (APK):**
  - acessibilidade junto com SMS, sobreposição, administrador ou leitura de notificações: a combinação dos golpes de
    banco e dos apps espiões;
  - APK fora da loja com nome de banco ou app famoso;
  - chave de depuração, sem assinatura, código carregado de fora.
- **Script** (sh, py, js, ps1, bat...):
  - abre o aparelho para comando de longe (shell reverso);
  - apaga tudo, formata, trava o aparelho (bomba de processos);
  - lê SMS, contatos ou a localização e manda para a internet;
  - pega senhas e chaves guardadas;
  - cifra arquivos e pede resgate;
  - roda código escondido;
  - minera criptomoeda;
  - baixa e roda outro script;
  - se instala para rodar sempre.
- **Documento do Office com macro** (pior se roda sozinha ao abrir e chama programas ou a internet), **PDF** que roda
  JavaScript ou abre programas, **ZIP** com programa dentro, senha, nomes que saem da pasta ou bomba de
  descompactação, **página de login salva** que manda a senha para um site, **SVG com script**.
- **Programa** (Windows, Linux, Android nativo): minerador, shell reverso, compactado (UPX), injeção junto com leitura
  do teclado.

O relatório diz o que cada um viu. **"Nada encontrado" não é "seguro":** um arquivo novo pode não estar em nenhuma
lista. O antivírus nunca diz "é seguro".

## Quarentena

- **Isolar** tira o arquivo de onde está, sem apagar. Ele vai para `~/.gemini-code/quarentena`:
  - sem permissão de execução;
  - numa pasta que a IA não lê nem grava e que a sandbox esconde.
- **Entre discos** (o armazenamento do Android e a pasta do Termux): o arquivo é copiado, a cópia é conferida pelo
  SHA-256 e só então o original é apagado.
- **Restaurar** devolve o arquivo:
  - ao lugar de origem, ou a `--para CAMINHO`;
  - nunca por cima de outro arquivo;
  - sem o bit de execução.
- **Apagar** remove de vez.
- **Sempre perguntam:** isolar, restaurar e apagar perguntam antes, inclusive quando a IA pede.

## Vigiar os downloads

`gemini-code antivirus vigiar [PASTA] [--agir] [--intervalo 15]`:

- **O que já estava** na pasta não é varrido de novo. Um arquivo novo é varrido quando para de crescer (o download
  acabou).
- **Com `--agir`:** o que um motor detectou (ou o que vem disfarçado) vai sozinho para a quarentena. Você recebe uma
  notificação com o comando para devolver.
- **O resto:** um sinal só gera aviso.
- **Para parar:** Ctrl+C.

## A IA e o aliado

- **A ferramenta `antivirus`** (sob demanda) entra no aliado **guardiao** (`gemini-code protecao aliado`). Pergunte:
  "tem vírus nos meus downloads?" ou "esse APK que me mandaram é seguro?". Ela verifica, explica e oferece isolar,
  sempre perguntando.
- **Numa rotina**, a ferramenta só verifica.
- **Um convidado do cowork** só verifica arquivos dentro do projeto.

## Limites

- **Não é um antivírus em tempo real:** não vê o que um app faz depois de instalado. Para isso há a proteção do
  celular (`gemini-code protecao`).
- **ClamAV no Termux:** nem todo aparelho tem o pacote, e a base dele tem uns 300 MB.
- **Consultas sem internet:** a Team Cymru e o VirusTotal não respondem, e o relatório diz isso.
- **A pasta do próprio gemini-code** fica de fora das varreduras de pasta, porque os testes dele têm exemplos de
  comandos perigosos de propósito. Um arquivo dela pode ser verificado direto.
