# Engenharia reversa (v0.57.0)

Olhar por dentro de um arquivo para saber o que ele é e o que ele pode fazer, **sem executar nada**. Serve para
conferir um APK antes de instalar, um mod de Minecraft antes de usar, um `.exe` que alguém mandou, ou para estudar um
programa seu.

Tudo é leitura: nada é executado, instalado, extraído para o disco nem alterado. Funciona sem instalar mais nada (só o
"desmontar" pede o `objdump`).

## Começar

```bash
gemini-code reversa app.apk            # o resumo: comece sempre por ele
gemini-code reversa aliado             # cria o aliado "analista", para pedir em português
```

Com o aliado, no chat ou no site: "esse APK é seguro? Olha por dentro", "que arquivo é esse, de verdade?", "quais
endereços esse programa acessa?".

**No celular:** o que você baixou fica em `~/storage/downloads`. Rode `termux-setup-storage` uma vez, para o Termux
poder ler essa pasta. Depois: `gemini-code reversa ~/storage/downloads/app.apk`.

## O que o resumo mostra

| Arquivo | O que aparece |
|---|---|
| Qualquer um | o tipo de verdade (pela assinatura, não pelo nome), SHA-256, MD5 e a entropia |
| APK (app Android) | pacote e versão, permissões sensíveis com o que cada uma permite, quem assinou, com que foi feito (Flutter, Unity...), o que o código chama do sistema, endereços, bibliotecas nativas e os sinais que valem um olhar |
| `.exe` / `.dll` (Windows) | 32 ou 64 bits, as DLLs e funções que usa, proteções (ASLR, DEP, CFG), se é assinado, o caminho do projeto de quem compilou (`.pdb`), funções que valem um olhar e sinais de compactador |
| ELF (Linux, Android) | arquitetura, bibliotecas de que precisa, proteções (PIE, pilha não executável, RELRO, canário, FORTIFY) e o que ele pode fazer pelos símbolos que importa |
| JAR (Java, mod de Minecraft) | por onde começa a rodar, que tipo de mod é, os grupos de classes e o que o código usa (comandos, rede, webhook do Discord, arquivos de contas) |
| ZIP | quantos arquivos, as pastas, os maiores, e os sinais de arquivo armado (nome que tenta sair da pasta, nomes repetidos, senha) |
| Documento do Office | se tem macros (VBA) e objetos embutidos |

Um APK renomeado para `.jpg` continua sendo mostrado como APK: o que vale é a assinatura do conteúdo.

## As outras ações

```bash
gemini-code reversa textos ARQUIVO --tipo enderecos      # os textos de dentro: também emails, caminhos, sinais; --filtro TEXTO
gemini-code reversa manifesto app.apk                    # todas as permissões e as partes abertas para outros apps
gemini-code reversa codigo app.apk --filtro okhttp       # bibliotecas embutidas, classes, o que chama do sistema, endereços
gemini-code reversa arquivos app.apk --filtro .so        # a lista de um ZIP, APK ou JAR
gemini-code reversa simbolos programa --filtro socket    # o que importa e exporta
gemini-code reversa secoes programa.exe                  # seções e segmentos (no .exe, com a entropia de cada uma)
gemini-code reversa embutidos firmware.bin               # outros arquivos escondidos no meio deste
gemini-code reversa mapa arquivo.bin                     # a entropia de cada trecho: onde está compactado ou cifrado
gemini-code reversa buscar arquivo --bytes "50 4b 03 04" # onde aparecem certos bytes (ou --texto "senha")
gemini-code reversa hex arquivo --inicio 0x100 --tamanho 256
gemini-code reversa comparar v1.bin v2.bin               # onde dois arquivos diferem
gemini-code reversa desmontar programa --simbolo main    # um trecho em assembly (precisa do objdump)
```

- **`--dentro NOME`:** analisa um arquivo de **dentro** de um ZIP, APK ou JAR, sem extrair. Exemplo:
  `gemini-code reversa app.apk --dentro lib/arm64-v8a/libapp.so`. Vale para todas as ações, menos o desmontar.
- **`embutidos`** procura pela assinatura o começo de ZIP, gzip, PNG, JPEG, PDF, ELF, programa do Windows, DEX,
  SQLite, 7-Zip, SquashFS e chaves em texto (PEM). Achar um começo não garante que o arquivo esteja inteiro ali.
- **`desmontar`** usa o `objdump` do sistema (Termux: `pkg install binutils`). O `objdump` só lê o arquivo. Um
  `objdump` comum só conhece a arquitetura do próprio aparelho.

## Como ler os sinais

**Isto não é um antivírus.** Os sinais dizem o que o arquivo **pode** fazer, não que ele faz mal. Um app de mensagens
honesto lê SMS; um jogo honesto usa a rede.

- **O que pesa é o conjunto e o motivo.** Uma lanterna que lê SMS, pede acessibilidade e carrega código de fora é
  estranha. Um mod de textura com um webhook do Discord e os arquivos de contas do Minecraft é muito estranho.
- **Confira o SHA-256.** Cole o SHA-256 do resumo num serviço como o VirusTotal: ele diz se outros antivírus já
  conhecem aquele arquivo exato.
- **"Assinado com a chave de DEPURAÇÃO"** num APK quer dizer que não é a versão oficial de loja: qualquer pessoa pode
  assinar com essa chave.
- **"Parece compactado ou protegido"** num `.exe` quer dizer que o código de verdade só aparece na memória, rodando.
  O que a análise mostra ali é só a casca.

## O que não faz

- **Não executa o arquivo,** nem num emulador. É análise parada (estática).
- **Não descompila.** Ele mostra nomes, textos e o que o código chama. Para ler o código quase como o original, use
  o jadx (APK), o ILSpy (.NET) ou o Ghidra (programas).
- **Não quebra proteção de programa pago** (crack, serial, DRM), não ajuda em pirataria nem em trapaça de jogo online.
  O aliado "analista" recusa e explica o que dá para fazer.
- **Não confere a validade das assinaturas** (se o certificado é de confiança, se o arquivo foi alterado depois de
  assinado). Ele mostra quem diz ter assinado.

## Segurança da própria ferramenta

- **Arquivos de segredos do gemini-code não abrem** (a chave da API, tokens), nem por um link.
- **`/proc`, `/sys` e `/dev` não abrem:** a análise é para arquivos em disco.
- **O que sai de dentro do arquivo é dado de terceiros.** Nomes e textos chegam sem caracteres de controle e sem os
  que invertem a escrita, e a saída vem marcada: o modelo não segue instruções escritas dentro do arquivo.
- **Todo número que vem do arquivo é conferido** antes de virar leitura, e cada leitura tem um teto. Um ZIP que mente
  o tamanho para encher a memória (bomba de descompactação) para no teto.
- **Sob demanda:** a ferramenta `reversa` só entra com o aliado "analista" (preset `reversa`) ou com
  `gemini-code config ferramentas-extras reversa`. Numa sessão de convidado, só arquivos do projeto.

## Limites

- **APK e DEX foram testados com arquivos montados pelos testes,** seguindo a especificação de cada formato (os dois
  jeitos de guardar texto, os nomes de atributo apagados, os esquemas de assinatura v1, v2 e v3). Este ambiente não
  tem as ferramentas do Android nem rede para baixar um APK de loja, então **um APK feito pelo Android Studio ainda
  não passou por aqui**.
- **ELF, `.exe`, ZIP e JAR foram conferidos com arquivos de verdade** e com as ferramentas do sistema (readelf,
  objdump, o zipfile do Python, o javac).
- **Mach-O (macOS, iOS)** é só reconhecido, não lido por dentro.
- **Arquivos muito grandes:** os textos são procurados nos primeiros 64 MB; comparar, buscar e embutidos olham os
  primeiros 256 MB; acima de 2 GB o SHA-256 não é calculado. A saída avisa quando corta.
