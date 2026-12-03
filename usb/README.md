# Gemini-Code pelo pendrive USB

O pacote usa um inicializador comum em `launcher.js`, um manifesto em `manifest.json`, um diagnóstico somente leitura e um gerenciador de conteúdo opcional.

## Requisitos

- Node.js 22 ou superior (o mesmo mínimo do gemini-code desde a v0.84.0).
- Windows, Linux, macOS ou Android com Termux.
- Para Android, adaptador USB OTG e permissão de acesso aos arquivos.
- Dependências do projeto instaladas quando necessárias.

## Iniciar

O inicializador portátil exige a permissão `start_local_server`. Na raiz do projeto, autorize uma vez:

```bash
node usb/manager.js allow start_local_server
```

Depois:

- **Windows:** execute manualmente `usb/INICIAR-WINDOWS.bat`.
- **Linux/macOS:** execute `bash usb/INICIAR-LINUX-MAC.sh`.
- **Android/Termux:** conecte por OTG, conceda acesso aos arquivos e execute `bash "/caminho/do/pendrive/usb/INICIAR-TERMUX.sh"`. Abra manualmente `http://127.0.0.1:4177`.

Para revogar a autorização de inicialização: `node usb/manager.js deny start_local_server`.

Se o Android não permitir que o Termux leia o pendrive, copie o projeto para o diretório privado do Termux. Instale Node.js com `pkg install nodejs-lts`, se necessário.

## Preparar e diagnosticar

Na pasta do projeto, instale as dependências uma vez, se ainda não estiverem instaladas:

```bash
npm ci
node usb/launcher.js --check
npm run usb:doctor
npm test
npm run lint
```

O `usb:doctor` verifica runtime, estrutura, módulos obrigatórios, dependências declaradas, disponibilidade da porta local e formato das permissões. É somente leitura: não instala, baixa, inicia serviços nem altera permissões.

## Gerenciador de conteúdo USB

O catálogo inclui dois modelos GGUF opcionais do projeto oficial Qwen no Hugging Face: **Qwen2.5 0.5B Instruct Q4_K_M** (estimativa de 500 MB) e **Qwen2.5 1.5B Instruct Q4_K_M** (estimativa de 1.200 MB). Juntos, representam cerca de 1,7 GB decimais (aproximadamente 1,58 GiB) de downloads opcionais. Ambos estão identificados no catálogo com licença Apache-2.0, origem e SHA-256 fixo. Consulte os cartões dos modelos e as condições das licenças antes de usar.

Antes de instalar arquivos no pendrive, autorize a gravação:

```bash
node usb/manager.js allow access_usb_storage
```

Na pasta do projeto:

```bash
npm run usb:content -- list
npm run usb:content -- plan "/caminho/do/pendrive"
npm run usb:content -- install qwen25-05b-instruct-q4km "/caminho/do/pendrive"
npm run usb:content -- install qwen25-15b-instruct-q4km "/caminho/do/pendrive"
node usb/manager.js deny access_usb_storage
```

No Android/Termux, use o caminho que o Termux consegue acessar, por exemplo o caminho de armazenamento externo disponibilizado após conceder acesso. O nome exato varia conforme o dispositivo e o adaptador OTG.

O instalador:
- mostra tamanho estimado, origem, licença, destino e SHA-256;
- exige digitar `INSTALAR` em um terminal interativo;
- aceita somente arquivos GGUF de domínios HTTPS aprovados do Hugging Face;
- não aceita scripts, instaladores ou executáveis;
- grava apenas dentro da pasta `models/` no destino escolhido;
- não sobrescreve arquivos existentes;
- limita o espaço ao orçamento declarado e verifica o espaço livre quando o sistema fornece essa informação;
- valida o SHA-256 antes de finalizar o arquivo e registra os metadados em `.gemini-code-content.json`;
- nunca executa o modelo nem instala um runtime.

O tamanho informado é uma estimativa; o espaço realmente ocupado aparece no resultado após o download. O modelo não é instalado automaticamente ao conectar o pendrive.

## Meta de armazenamento

A meta de 16 GiB é o orçamento máximo para conteúdo opcional, não um requisito para preencher o pendrive. Um dispositivo comercial de 16 GB tem menos espaço útil depois da formatação; recomendamos 32 GB para acomodar modelos locais, atualizações e backups. O catálogo atual soma cerca de 1,7 GB decimais em estimativas, não 16 GB, e os downloads ainda precisam ser instalados no pendrive.

## Gerenciador e API local

```bash
npm run usb:manager -- status
npm run usb:manager -- modules
npm run usb:manager -- permissions
npm run usb:manager -- allow create_local_api
npm run usb:manager -- create-api ./minha-api-local
npm run usb:manager -- deny create_local_api
```

O inicializador exige `start_local_server`, o instalador exige `access_usb_storage` e o gerador exige `create_local_api`. Os três começam negados e podem ser revogados com `node usb/manager.js deny <scope>`. A API gerada escuta somente em `127.0.0.1` e não sobrescreve uma pasta existente. Permissões para recursos ainda não implementados não aparecem como controles ativos.

## Segurança e limites

- O pendrive **não executa programas automaticamente ao ser conectado**. A inicialização é manual e visível.
- Não há execução oculta, elevação automática de privilégios nem controle silencioso de teclado ou mouse.
- O painel escuta somente em `127.0.0.1`; não fica exposto à rede local.
- O inicializador não instala pacotes, baixa modelos, altera configurações do sistema nem cria credenciais.
- Não armazene senhas, tokens ou chaves de API no pendrive.
- Use o pacote somente em dispositivos e projetos nos quais você tem autorização.


## Diagnóstico e recomendações para celular e PC

Execute `npm run usb:device-check` para ver sistema, arquitetura, CPU, RAM e espaço livre no destino selecionado. Use `npm run usb:device-check -- "/caminho/do/pendrive"` para inspecionar outro destino ou acrescente `--json` para saída estruturada. O diagnóstico é somente leitura; não altera configurações nem apaga arquivos. Consulte `usb/DEVICE-OPTIMIZATION.md`.


## Conferir espaço realmente ocupado no pendrive

Use `npm run usb:content -- status "/caminho/do/pendrive"` para ver separadamente os bytes em `models/` e os bytes de todos os arquivos regulares encontrados na pasta indicada, além do orçamento de 16 GiB, espaço livre no sistema de arquivos e arquivos do catálogo encontrados. Links simbólicos não são seguidos. O comando é somente leitura; a pasta indicada precisa ser a raiz do pendrive para que a contagem represente todo o seu conteúdo.
