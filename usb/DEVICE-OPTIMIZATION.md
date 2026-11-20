# Diagnóstico e recomendações para celular e PC

Execute na pasta do Gemini-Code:

```bash
npm run usb:device-check
npm run usb:device-check -- "/caminho/do/pendrive"
npm run usb:device-check -- --json
```

O diagnóstico funciona em Windows, Linux, macOS e Termux (conforme as permissões do sistema). Ele lê sistema operacional, arquitetura, CPU, RAM e, quando suportado, espaço livre no destino escolhido.

**É somente leitura:** não apaga arquivos, não encerra processos, não altera inicialização, swap, registro, serviços, permissões nem configurações do sistema. As recomendações são apresentadas para revisão manual.

## Sobre os 16 GiB

O projeto define 16 GiB como teto planejado de conteúdo opcional, não como RAM adicional e nem como espaço já preenchido. O armazenamento USB pode guardar modelos e ferramentas, mas não se transforma em RAM física. Recursos como memória virtual/swap dependem do sistema operacional e do armazenamento, podem deixar o aparelho mais lento e não são ativados por este projeto.

Para celulares e PCs com capacidades diferentes, escolha modelos de IA compatíveis com a RAM disponível. Não tente preencher o pendrive com dados sem utilidade. Um dispositivo de 32 GB é mais adequado para um pacote que pretenda reservar até 16 GiB para conteúdo, mantendo espaço para sistema, atualizações e arquivos pessoais.

## Medir o conteúdo do pendrive

`npm run usb:content -- status "/caminho/do/pendrive"` mostra o tamanho real dos arquivos em `models/` e quanto falta para o orçamento de 16 GiB. O catálogo pode ser consultado com `npm run usb:content -- list`. Cada modelo é opcional e exige instalação manual, espaço livre, confirmação e validação SHA-256. Não instale modelos redundantes apenas para ocupar espaço: escolha modelos adequados à RAM e à arquitetura do aparelho.
