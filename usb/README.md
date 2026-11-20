# Gemini-Code pelo pendrive USB

Esta pasta oferece inicializadores manuais para abrir a interface web local do Gemini-Code a partir de um pendrive.

## Windows

1. Conecte o pendrive.
2. Abra a pasta `usb`.
3. Dê dois toques em `INICIAR-WINDOWS.bat`.
4. O navegador abrirá `http://127.0.0.1:4177`.
5. Para encerrar, feche a janela do inicializador.

É necessário ter Node.js LTS instalado no computador. O inicializador não pede administrador.

## Android com Termux e USB OTG

1. Conecte o pendrive ao telefone com um adaptador OTG.
2. Conceda acesso aos arquivos quando o Android solicitar.
3. No Termux, localize a pasta USB usando o seletor de arquivos do Android ou o caminho de armazenamento disponibilizado pelo dispositivo.
4. Execute o script com Bash, por exemplo: `bash "/caminho/do/pendrive/usb/INICIAR-TERMUX.sh"`.
5. Abra `http://127.0.0.1:4177` no navegador.

Se o Android não permitir que o Termux leia o pendrive, copie a pasta do projeto para o diretório privado do Termux e execute o script dali. Instale Node.js LTS no Termux com `pkg install nodejs-lts`, se necessário.

## Linux e macOS

Execute `bash usb/INICIAR-LINUX-MAC.sh` a partir da pasta do projeto.

## Limites e segurança

- O pendrive **não executa programas automaticamente ao ser conectado**. O usuário inicia o arquivo manualmente.
- Não há execução silenciosa, elevação de privilégios, controle oculto de teclado/mouse ou alteração automática de configurações.
- O inicializador abre somente a interface web local do Gemini-Code. Os dados do Gemini Cyber ficam no perfil local do usuário em `~/.gemini-code/cyber/cases.json`, não no pendrive.
- A interface web não cria nem publica APIs automaticamente, não escolhe coordenadas de clique e não controla outros programas. Essas tarefas precisam de integração própria, escopo definido, modo de simulação e aprovação visível antes de cada ação com efeito externo.
- Não guarde chaves de API, senhas ou tokens no pendrive.
- Use o pendrive somente em computadores e dispositivos nos quais você tem autorização.
