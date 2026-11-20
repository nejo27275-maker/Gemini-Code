# Gemini-Code pelo pendrive USB

O pacote usa um inicializador comum em `launcher.js` e um manifesto em `manifest.json`. O manifesto descreve plataformas, módulos, requisitos e a meta de armazenamento; ele não baixa modelos nem instala ferramentas automaticamente.

## Requisitos

- Node.js 18 ou superior.
- Windows, Linux, macOS ou Android com Termux.
- Para Android, adaptador USB OTG e permissão de acesso aos arquivos.
- As dependências do projeto devem estar instaladas quando forem necessárias. O inicializador não executa `npm install` por conta própria.

## Iniciar

### Windows
1. Conecte o pendrive e abra a pasta do projeto.
2. Execute manualmente `usb/INICIAR-WINDOWS.bat`.
3. O inicializador valida a estrutura e inicia o painel local.
4. O navegador é aberto quando o sistema permite; endereço: `http://127.0.0.1:4177`.

### Android / Termux
1. Conecte o pendrive por USB OTG e conceda acesso aos arquivos.
2. Abra o Termux e localize a pasta do projeto.
3. Execute `bash "/caminho/do/pendrive/usb/INICIAR-TERMUX.sh"`.
4. Abra manualmente `http://127.0.0.1:4177` no navegador do Android.

Se o Android não permitir que o Termux leia o pendrive, copie o projeto para o diretório privado do Termux. Instale Node.js com `pkg install nodejs-lts`, se necessário.

### Linux / macOS
Execute `bash usb/INICIAR-LINUX-MAC.sh` a partir da cópia do projeto no pendrive.

## Diagnóstico

Para apenas validar o ambiente sem iniciar o servidor:

```bash
node usb/launcher.js --check
```

O comando mostra a plataforma, a versão do Node, os arquivos obrigatórios ausentes e, quando o sistema oferece essa informação, o espaço livre.

## Meta de 16 GB

A meta de 16 GiB é um orçamento para o conteúdo opcional do pacote, não uma exigência para preencher o pendrive. Um dispositivo comercial de 16 GB tem menos espaço útil depois da formatação; por isso, recomendamos 32 GB para acomodar modelos locais, atualizações e backups. Modelos e ferramentas opcionais serão adicionados separadamente, com origem e licença verificáveis.

## Segurança e limites

- O pendrive **não executa programas automaticamente ao ser conectado**. A inicialização é sempre manual.
- Não há execução oculta, elevação automática de privilégios nem controle silencioso de teclado ou mouse.
- O painel escuta somente em `127.0.0.1`; não fica exposto à rede local.
- O inicializador não instala pacotes, baixa modelos, altera configurações do sistema nem cria credenciais.
- Não armazene senhas, tokens ou chaves de API no pendrive.
- Ações que alterem dispositivos, arquivos externos ou serviços devem ter escopo visível e confirmação do usuário.
- Use o pacote somente em dispositivos e projetos nos quais você tem autorização.
