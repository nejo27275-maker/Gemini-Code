# tests/fixtures/cameraDoWindows.py (v0.107.0): a webcam de teste do Windows. Manda uma imagem que se mexe para a câmera virtual
# do OBS, até ser encerrado. Só roda no CI (.github/workflows/computador.yml), que instala o OBS e o pyvirtualcam.
import numpy as np
import pyvirtualcam

LARGURA, ALTURA = 1280, 720
quadro = np.zeros((ALTURA, LARGURA, 3), np.uint8)
quadro[..., 0] = np.linspace(0, 255, LARGURA, dtype=np.uint8)
quadro[..., 1] = np.linspace(0, 255, ALTURA, dtype=np.uint8)[:, None]
with pyvirtualcam.Camera(width=LARGURA, height=ALTURA, fps=20, backend='obs') as camera:
    print(f'câmera: {camera.device} {camera.width}x{camera.height}', flush=True)
    while True:
        quadro[..., 2] = camera.frames_sent % 256
        camera.send(quadro)
        camera.sleep_until_next_frame()
