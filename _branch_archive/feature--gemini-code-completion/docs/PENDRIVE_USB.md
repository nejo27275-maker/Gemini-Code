# Pendrives USB e armazenamento removível

A ferramenta nativa usb permite ao agente trabalhar com um pendrive conectado ao computador onde o Gemini Code está rodando.

## O que faz

- listar: detecta unidades removíveis e informa ID, nome, tamanho, sistema de arquivos e ponto de montagem.
- arquivos: lista o conteúdo de uma pasta do pendrive (até 200 itens por consulta).
- copiar_para: copia um arquivo do projeto para o pendrive.
- copiar_do: copia um arquivo do pendrive para dentro do projeto.
- ejetar: desmonta e solicita desligamento seguro em Linux com udisksctl; no macOS usa diskutil.

No chat, peça por exemplo: “Liste os pendrives conectados”, “Mostre os arquivos do pendrive” ou “Copie relatorio.pdf para o pendrive”. O agente deve primeiro listar os dispositivos e usar o ID exato devolvido.

## Proteções

- Toda cópia e toda ejeção pedem confirmação interativa. Sem uma pessoa para responder, a ação é cancelada.
- Não sobrescreve arquivos existentes.
- Caminhos absolutos, .., links simbólicos que escapem da unidade e destinos fora da pasta do projeto são recusados.
- Arquivos secretos e configurações protegidas do Gemini Code não podem ser copiados para o pendrive.
- Não oferece formatação, particionamento ou apagamento de discos.
- A ferramenta não monta dispositivos sozinha: o sistema operacional precisa montar o volume primeiro.

## Compatibilidade

| Ambiente | Detecção | Cópia | Ejeção |
|---|---|---|---|
| Linux | lsblk (USB ou removível); fallback para pontos de montagem conhecidos | Sim, se o volume estiver montado e acessível | udisksctl, quando instalado e autorizado |
| Windows | Volumes com tipo removível via PowerShell/CIM | Sim, com letra de unidade acessível | Manual pela opção “Remover Hardware com Segurança” |
| macOS | Volumes em /Volumes identificados como USB/externos via diskutil | Sim, se o volume estiver montado | diskutil eject |
| Android / Termux | Fallback para /storage/ID e /mnt/media_rw/ID | Depende das permissões e do caminho que o Android expõe ao Termux | Manual pela notificação/gerenciador de armazenamento do Android |

### Android / Termux

O Android controla a montagem do OTG. Conecte o pendrive, aceite a permissão do sistema e confirme que ele aparece em um caminho acessível, normalmente em /storage/XXXX-XXXX. O acesso ao armazenamento compartilhado pode exigir:

    termux-setup-storage

Esse comando não garante acesso a todo pendrive USB em todas as versões do Android. O Termux pode não conseguir atravessar a área privada /mnt/media_rw; nesse caso, use o gerenciador de arquivos do Android ou um fluxo de seleção de arquivo permitido pelo sistema. A integração Android Storage Access Framework (SAF) não faz parte desta versão.

## Limites e testes

Os testes automatizados usam saídas simuladas de lsblk, pontos de montagem e comandos de ejeção. Eles validam as proteções e os fluxos de cópia; não substituem um teste físico com pendrive. Não foi validado em um telefone Android/Termux real nem em uma unidade real nos sistemas Windows/macOS/Linux.
