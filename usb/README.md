# Gemini-Code pelo pendrive USB

O pacote usa um inicializador comum em `launcher.js`, um manifesto em `manifest.json` e um diagnóstico somente leitura. O manifesto descreve plataformas, módulos e requisitos; ele não baixa modelos nem instala ferramentas automaticamente.

## Requisitos

- Node.js 18 ou superior.
- Windows, Linux, macOS ou Android com Termux.
- Para Android, adaptador USB OTG e permissão de acesso aos arquivos.
- Dependências do projeto instaladas quando necessárias.

## Iniciar

- **Windows:** execute manualmente `usb/INICIAR-WINDOWS.bat`.
- **Linux/macOS:** execute `bash usb/INICIAR-LINUX-MAC.sh`.
- **Android/Termux:** conecte por OTG, conceda acesso aos arquivos e execute `bash "/caminho/do/pendrive/usb/INICIAR-TERMUX.sh"`. Abra manualmente `http://127.0.0.1:4177`.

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

O `usb:doctor` verifica runtime, estrutura, módulos obrigatórios, dependências declaradas, disponibilidade da porta local e formato das permissões. É somente leitura: não instala, baixa, inicia serviços nem altera permissões. Módulos opcionais ausentes aparecem separados e não tornam o diagnóstico inválido.

## Gerenciador e API local

```bash
npm run usb:manager -- status
npm run usb:manager -- modules
npm run usb:manager -- permissions
npm run usb:manager -- allow create_local_api
npm run usb:manager -- create-api ./minha-api-local
npm run usb:manager -- deny create_local_api
```

A API gerada escuta somente em `127.0.0.1`, exige autorização explícita e não sobrescreve uma pasta existente.

## Meta de armazenamento

A meta de 16 GiB é um orçamento para conteúdo opcional, não uma exigência para preencher o pendrive. Um dispositivo comercial de 16 GB tem menos espaço útil depois da formatação; recomendamos 32 GB para acomodar modelos locais, atualizações e backups. Modelos e ferramentas opcionais precisam ser escolhidos conforme arquitetura, licença, origem e espaço disponível.

## Segurança e limites

- O pendrive **não executa programas automaticamente ao ser conectado**. A inicialização é manual e visível.
- Não há execução oculta, elevação automática de privilégios nem controle silencioso de teclado ou mouse.
- O painel escuta somente em `127.0.0.1`; não fica exposto à rede local.
- O inicializador não instala pacotes, baixa modelos, altera configurações do sistema nem cria credenciais.
- Não armazene senhas, tokens ou chaves de API no pendrive.
- Use o pacote somente em dispositivos e projetos nos quais você tem autorização.
