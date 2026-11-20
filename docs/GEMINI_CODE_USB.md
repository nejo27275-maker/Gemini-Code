# Gemini-Code USB — pacote portátil

O pacote USB reúne o painel web, auditoria defensiva, inicializadores, diagnóstico de ambiente, catálogo de módulos, permissões locais e gerador de API local.

## Plataformas

Windows, Linux, macOS e Android via Termux. Android exige USB OTG e permissão concedida pelo sistema para acessar o armazenamento. O Termux não pode iniciar programas no computador hospedeiro apenas porque um pendrive foi conectado.

## Comandos

```bash
node usb/launcher.js --check
node usb/manager.js status
node usb/manager.js modules
node usb/manager.js permissions
npm run usb:manager -- modules
npm run usb:content -- list
npm run usb:content -- status "/caminho/da/raiz-do-pendrive"
```

Para iniciar o painel portátil, autorize primeiro `node usb/manager.js allow start_local_server` e execute manualmente o inicializador da pasta `usb`. Para revogar, use `node usb/manager.js deny start_local_server`. O painel fica em `http://127.0.0.1:4177`.

## Permissões explícitas

As três permissões disponíveis começam desativadas e protegem operações reais: `start_local_server`, `create_local_api` e `access_usb_storage`. Para autorizar a criação de uma API local:

```bash
node usb/manager.js allow create_local_api
node usb/manager.js create-api ./minha-api-local
node usb/manager.js deny create_local_api
```

Para revogar:

```bash
node usb/manager.js deny create_local_api
```

Para gravar modelos GGUF no pendrive, autorize `node usb/manager.js allow access_usb_storage` antes do comando de instalação e revogue depois com `node usb/manager.js deny access_usb_storage`. O gerador cria somente um servidor HTTP de demonstração, ligado a `127.0.0.1`, em uma pasta nova. Não gera chaves, não publica serviços na internet e não sobrescreve pastas existentes.

## Módulos e armazenamento

O catálogo diferencia módulos presentes de componentes opcionais ainda ausentes. Modelos locais e ferramentas extras não são falsamente marcados como instalados e não são baixados sem escolha explícita. O manifesto descreve a meta de 16 GiB e recomenda pendrive de 32 GB para comportar modelos, atualizações e espaço livre. O status do conteúdo informa separadamente o tamanho de `models/` e a soma dos arquivos regulares na pasta indicada; links simbólicos são ignorados. A contagem da pasta só representa o pendrive inteiro quando você informa a raiz do volume. A capacidade final depende dos modelos escolhidos, da arquitetura do dispositivo e das licenças.

## Segurança

- Sem autorun ao conectar USB, execução oculta ou elevação automática.
- Sem captura silenciosa de teclado/mouse ou cliques em aplicativos de terceiros.
- O painel e a API de exemplo escutam apenas em `127.0.0.1`.
- Permissões persistidas em `~/.gemini-code/usb/permissions.json` com acesso restrito.
- Não guarde tokens, senhas ou chaves de API no pendrive.
- Auditoria e ferramentas de rede devem ser usadas somente em sistemas próprios ou com autorização explícita.
