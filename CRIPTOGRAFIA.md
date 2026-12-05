# Criptografia de arquivos no Gemini Code

O comando \`gemini-code criptografia\` cria arquivos no formato **GCCRYPT v1**, um contêiner próprio do Gemini Code. Ele usa **AES-256-GCM** para confidencialidade e autenticação e **scrypt** para derivar a chave a partir da senha. Não usa RSA e não implementa uma cifra caseira.

## Uso

\`\`\`bash
# Criptografa e cria nota.txt.gcc
gemini-code criptografia criptografar nota.txt

# Escolhe outro nome para o arquivo cifrado
gemini-code criptografia criptografar nota.txt --saida nota-protegida.gcc

# Decifra para nota.txt (ou informe --saida)
gemini-code criptografia decifrar nota.txt.gcc
gemini-code criptografia decifrar nota.txt.gcc --saida nota-recuperada.txt

# Mostra os parâmetros do formato
gemini-code criptografia status
\`\`\`

A senha é solicitada de forma oculta e não deve ser passada como argumento. Na criação, o programa pede a confirmação da senha, que precisa ter pelo menos 12 caracteres. O arquivo original é mantido, e a saída é criada sem sobrescrever um arquivo existente.

## Formato e limites

Cada arquivo contém uma versão do formato, parâmetros scrypt, salt aleatório, nonce, etiqueta de autenticação e conteúdo cifrado. O nonce e o salt são gerados novamente para cada arquivo. O limite atual é de 64 MiB por arquivo; a derivação usa scrypt com N=32768, r=8 e p=3.

O formato é específico do Gemini Code, mas os algoritmos criptográficos são padronizados. **Formato próprio não significa algoritmo criptográfico novo.** Esta implementação ainda não passou por auditoria criptográfica independente. Para informações extremamente importantes, mantenha cópias de segurança protegidas e use soluções amplamente auditadas.

Perder a senha significa perder o acesso ao arquivo. Não existe recuperação automática.
