# Criptografia de arquivos e pastas do Gemini Code

O Gemini Code usa **GCCRYPT v2** para arquivos e **GCCRYPT-DIR v1** para pastas inteiras. Não usa RSA e não implementa uma cifra caseira.

## Criptografar um arquivo

```bash
gemini-code criptografia criptografar documento.txt
gemini-code criptografia decifrar documento.txt.gcc
```

## Criptografar uma pasta inteira

```bash
# Cria um arquivo-cofre ao lado da pasta original
gemini-code criptografia criptografar-pasta ./meu-projeto

# Recupera todos os arquivos para uma pasta nova
gemini-code criptografia decifrar-pasta ./meu-projeto.gccvault --saida ./meu-projeto-recuperado
```

O cofre de pasta reúne os arquivos comuns e seus caminhos em um conteúdo autenticado e cifrado. Assim, nomes, caminhos e conteúdos não aparecem em texto aberto no arquivo-cofre. A rotina percorre as subpastas. Ela recusa links simbólicos e itens especiais em vez de segui-los ou ignorá-los.

**Limites do cofre de pasta:** 50.000 arquivos e 45 MiB no total. A implementação mantém os dados em memória durante a preparação; não é indicada para pastas maiores. Pastas vazias, permissões e horários dos arquivos não são preservados. A restauração usa uma pasta temporária e só publica o destino depois de validar o conteúdo. O destino não pode existir previamente.

## Criar um snapshot criptografado do branch Git

Na raiz do repositório, execute:

```bash
# Criptografa todos os arquivos rastreados no commit HEAD
gemini-code criptografia criptografar-branch

# Restaura o snapshot em outra pasta
gemini-code criptografia decifrar-pasta ../Gemini-Code.gccbranchvault --saida ../Gemini-Code-restaurado
```

O snapshot registra o nome do branch e o SHA do commit dentro do conteúdo autenticado. Ele inclui os arquivos do commit `HEAD`, mas não inclui o histórico interno de `.git`, alterações ainda não commitadas, arquivos não rastreados, submódulos nem links simbólicos. A restauração mantém permissões executáveis de arquivos quando o sistema permite.

O arquivo-cofre é criado fora do repositório. **Isso não criptografa nem substitui os arquivos do branch no GitHub**: o código-fonte permanece legível e executável. O snapshot é uma cópia protegida para armazenamento ou transferência. O limite continua sendo 50.000 arquivos e 45 MiB no total.

## Criptografia

- **AES-256-GCM** para confidencialidade e autenticação; alterações no conteúdo são detectadas.
- **Argon2id** nativo do Node.js (64 MiB, 3 passagens, 2 lanes) quando disponível (Node.js 24.7 ou superior).
- **scrypt** como alternativa compatível (N=2^15, r=8, p=3) em versões do Node sem Argon2id nativo.
- Salt de 16 bytes, nonce AES-GCM aleatório de 12 bytes e etiqueta de autenticação de 16 bytes.
- Chaves derivadas são apagadas da memória após o uso, na medida permitida pelo runtime.

As senhas novas precisam ter pelo menos **16 caracteres**. Use uma frase-senha longa, exclusiva e não reutilizada. A senha é solicitada de forma oculta; nunca a passe como argumento do terminal.

## Compatibilidade e cuidados

A versão atual cria arquivos GCCRYPT v2 e continua lendo arquivos v1 do formato anterior. A senha não pode ser recuperada: perdê-la significa perder o acesso. O programa mantém a origem; criar o cofre não apaga nem criptografa os arquivos originais no próprio lugar. Para proteger os dados contra acesso ao disco, guarde o cofre em local protegido e remova cópias sem proteção somente depois de validar a restauração e manter um backup seguro.

Nenhuma criptografia impede acesso caso a senha seja capturada, o dispositivo esteja comprometido enquanto os dados estiverem abertos, ou exista uma falha na implementação. Esta implementação ainda precisa de auditoria criptográfica independente; não deve ser descrita como inviolável.
