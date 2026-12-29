---
name: criar-apk-android
description: >
  Cria aplicativos Android nativos em Java/Kotlin, gera projetos Android e compila APKs de teste com Android SDK e Gradle. Use quando o usuário pedir um APK, aplicativo Android nativo ou transformar um projeto em APK.
version: 1.0.0
---

# Criar APK Android nativo

Use esta skill quando o pedido for um APK Android instalável, não apenas um site ou PWA.

## 1. Criar o projeto inicial

No diretório de trabalho do usuário, execute:

```bash
gemini-code criar apk NOME --titulo "Nome do aplicativo"
```

Isso cria um projeto Android nativo Java com Gradle, manifesto e Activity inicial em `NOME/`. Não sobrescreva uma pasta existente.

## 2. Personalizar

- Leia os arquivos gerados antes de editar.
- Construa a interface com componentes Android nativos e adapte a telas pequenas.
- Mantenha o pacote `br.com.geminicode.apps.<nome>` consistente entre namespace, applicationId e caminho Java.
- Comece sem permissões Android. Só adicione uma permissão quando a função realmente precisar dela; explique ao usuário o motivo e peça autorização antes de implementar acesso a câmera, microfone, localização, contatos, SMS, arquivos compartilhados ou execução em segundo plano.
- Não implemente coleta oculta, vigilância, persistência escondida, envio de dados sem consentimento ou contorno de proteções do Android.
- Nunca inclua chaves de API, senhas, tokens ou certificados de assinatura no código, no APK ou no repositório. Segredos ficam fora do projeto e são fornecidos em tempo de execução por meio seguro.

## 3. Verificar e compilar

Antes de compilar, verifique se existem JDK 17, Android SDK Platform 35, Android Build Tools e Gradle 8.9 ou superior. Não baixe toolchains sem informar o usuário.

```bash
cd NOME
gradle --no-daemon :app:assembleDebug
```

O APK debug esperado é `app/build/outputs/apk/debug/app-debug.apk`. Só diga que o APK foi gerado se o comando terminar com código zero e o arquivo existir e não estiver vazio. Se o ambiente não tiver SDK/Gradle, entregue o projeto-fonte e diga exatamente o que falta; não invente um APK.

## 4. Testar

- Confira o manifesto e as permissões declaradas.
- Execute os testes disponíveis e valide o APK como ZIP/assinatura quando as ferramentas estiverem disponíveis.
- Instalação e teste físico só acontecem com autorização explícita do usuário. Nunca instale automaticamente.
- APK debug é para testes. Para distribuição, configure assinatura release por variáveis de ambiente/secret manager, nunca gravando a chave ou senha no repositório.

## 5. Entrega

Informe a pasta do projeto, o caminho exato do APK se ele tiver sido compilado, os testes realmente executados e qualquer limitação do ambiente.
