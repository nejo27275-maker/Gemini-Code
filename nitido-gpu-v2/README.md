# Nítido GPU Pro 3.0 — motor gráfico Android

## Estado real da implementação

O Nítido GPU Pro possui um pipeline OpenGL ES 3.0 funcional **dentro da própria prévia do aplicativo**:

- Renderização de uma cena animada em shader GLSL ES 3.0.
- Seletor de imagem do Android (Storage Access Framework), sem permissão ampla de armazenamento; a imagem é decodificada em sRGB/software e limitada a 1600 px no lado maior.
- Textura da imagem enviada à GPU e exibida com ajuste de aspecto, sem modificar o arquivo original.
- Seletor de imagem do Android (Storage Access Framework), sem permissão ampla de armazenamento; a imagem é decodificada em sRGB/software e limitada a 1600 px no lado maior.
- Textura da imagem enviada à GPU e exibida com ajuste de aspecto, sem modificar o arquivo original.
- Framebuffer off-screen com resolução interna variável de 55% a 100%.
- Passagem de composição para a tela com filtro linear e shader de nitidez configurável.
- Perfis Eco, Equilíbrio e Pro 100%.
- Qualidade adaptativa que ajusta a resolução da prévia em pequenos passos conforme o tempo de quadro.
- Proteção térmica usando o estado informado pelo Android; em estado severo, a escala cai para o mínimo.
- FPS do laço de renderização e telemetria de quadros da janela.
- Tempo GPU informado pelo Android quando a API fornece essa métrica (Android 12/API 31 ou superior).
- Benchmark de 15 segundos com média de FPS da janela, p95 do tempo total do quadro e média GPU quando disponível.
- Preferências de escala, nitidez e modo adaptativo persistidas localmente.
- Atalho de configurações rápidas para abrir o painel Pro.
- Botão para pausar a prévia e reduzir o trabalho contínuo da GPU.

## Limite técnico importante

Um aplicativo Android comum não pode forçar clocks da GPU, fazer overclock, substituir o driver ou alterar o pipeline de renderização de outros apps/jogos. Por isso, o motor Pro renderiza e melhora **a prévia do próprio Nítido**, não os gráficos de Free Fire ou de outros aplicativos.

A métrica `FrameMetrics.GPU_DURATION` é fornecida pelo Android para quadros da janela e só fica disponível a partir da API 31. Ela não é uma medição isolada de cada comando OpenGL do framebuffer. O FPS do motor é a contagem de chamadas ao laço `onDrawFrame`, não uma promessa de FPS apresentado por outro jogo.

Não há root, acessibilidade, captura de tela, overlay, rede, serviço em segundo plano ou permissão privilegiada.

## Requisitos

- Android 11 ou superior (minSdk 30).
- Dispositivo com OpenGL ES 3.0.
- JDK 17.
- Android SDK Platform 34 e Build Tools 34.0.0.
- Android Gradle Plugin 8.5.2.
- Gradle 8.7.
- Kotlin 1.9.24.

Versão do app: `3.0.0-pro` (versionCode 30).

## Validar e compilar

Na raiz do repositório:

```bash
python3 nitido-gpu-v2/tests/validate_pro.py
cd nitido-gpu-v2
gradle :app:assembleDebug --no-daemon
gradle :app:lintDebug --no-daemon
```

O CI executa o validador, compila o APK debug, verifica o ZIP do APK e calcula seu SHA-256. O APK só pode ser considerado pronto depois de um workflow terminar verde e a instalação ser testada num aparelho físico compatível.

## Como usar

1. Instale e abra **Nítido GPU Pro**.
2. Aguarde a identificação do fabricante, renderizador e versão OpenGL.
3. Toque em **Abrir imagem** e escolha uma foto pelo seletor do Android, ou mantenha a cena animada de demonstração.
4. Escolha Eco, Equilíbrio ou Pro 100%, ou ajuste escala e nitidez manualmente.
5. Deixe AUTO ligado para ajustes graduais com base no tempo de quadro.
6. Execute o benchmark por 15 segundos com o app em primeiro plano.
7. Observe o estado térmico. Se estiver severo, a escala será reduzida automaticamente.
8. Pause a prévia quando não estiver usando o motor gráfico.

## Validação necessária em hardware

O build automatizado não substitui a medição num aparelho físico. Ainda é necessário verificar:
- inicialização EGL/OpenGL ES 3.0 no chipset-alvo;
- estabilidade por sessões longas;
- qualidade visual em cada escala e nitidez;
- FPS do render loop, p95, GPU_DURATION (quando disponível), temperatura e consumo;
- retomada depois de bloquear/desbloquear e girar a tela;
- instalação e comportamento do atalho de configurações rápidas.

Não declarar aumento de FPS em jogos externos, redução térmica global ou aceleração do sistema sem uma integração oficial do fabricante e medições reproduzíveis.
