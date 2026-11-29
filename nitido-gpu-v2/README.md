# Nítido GPU 2.26 — protótipo Android

## Estado real do código

Este diretório contém uma **interface Android demonstrativa** e um atalho de configurações rápidas que abre essa interface. Não há implementação ativa de:
- escala/resolução de superfície de outros aplicativos;
- pipeline de shaders ou pós-processamento de imagem;
- aumento de FPS, overclock ou ajuste de clocks;
- controle térmico ou medição real de desempenho.

O app e seus workflows foram identificados como protótipo para não sugerirem capacidades que o código atual não executa.

## Requisitos para compilar

- JDK 17
- Android SDK Platform 34
- Android Build Tools 34.0.0
- Gradle 8.7
- Android Gradle Plugin 8.5.2
- Kotlin 1.9.24

## Validação local

A partir da raiz do repositório:

```bash
python3 nitido-gpu-v2/tests/validate_prototype.py
cd nitido-gpu-v2
gradle :app:assembleDebug --no-daemon
```

O script Python verifica apenas a estrutura e os contratos declarados do protótipo. A compilação Android confirma que o APK pode ser produzido. Nenhum desses passos substitui medição de FPS, temperatura, latência, consumo ou testes no aparelho.

## Limites e segurança

O app não pede permissão de acessibilidade, captura de tela, sobreposição, gravação, root ou acesso remoto nesta versão demonstrativa. O atalho de configurações rápidas apenas abre a Activity principal. Não habilite serviços de acessibilidade ou permissões elevadas para esta versão.
