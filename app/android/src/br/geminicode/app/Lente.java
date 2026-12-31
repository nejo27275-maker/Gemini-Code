package br.geminicode.app;

import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.util.Size;

import java.util.ArrayList;
import java.util.List;

/**
 * v0.115.0: uma câmera deste aparelho, com o que a tela e o monitor precisam saber dela. Além da de trás e da da frente,
 * vale a USB: num tablet ou numa TV pode ser a única (antes, a câmera "não existia").
 */
final class Lente {
    private static final int[] LADOS = { CameraCharacteristics.LENS_FACING_BACK, CameraCharacteristics.LENS_FACING_FRONT, CameraCharacteristics.LENS_FACING_EXTERNAL };
    final String id;
    final int lado;
    final int sensor;
    final boolean temLuz;
    final int focoFoto;
    final int focoVideo;
    final StreamConfigurationMap mapa;

    private Lente(String id, int lado, CameraCharacteristics c, StreamConfigurationMap mapa) {
        this.id = id;
        this.lado = lado;
        this.mapa = mapa;
        Integer graus = c.get(CameraCharacteristics.SENSOR_ORIENTATION);
        sensor = graus == null ? 90 : graus;
        temLuz = Boolean.TRUE.equals(c.get(CameraCharacteristics.FLASH_INFO_AVAILABLE));
        int[] focos = c.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES);
        focoFoto = foco(focos, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
        focoVideo = foco(focos, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO);
    }

    private static int foco(int[] tem, int quero) {
        if (tem != null) for (int f : tem) if (f == quero) return quero;
        return CaptureRequest.CONTROL_AF_MODE_OFF; // foco fixo
    }

    boolean externa() {
        return lado == CameraCharacteristics.LENS_FACING_EXTERNAL;
    }

    boolean frontal() {
        return lado == CameraCharacteristics.LENS_FACING_FRONT;
    }

    /** As câmeras que dão para usar: a principal da frente e a de trás (muitos celulares têm três ou quatro atrás), e cada câmera USB. */
    static List<Lente> todas(CameraManager gerente) throws CameraAccessException {
        List<Lente> achadas = new ArrayList<>();
        String[] ids = gerente.getCameraIdList();
        for (int lado : LADOS) {
            for (String id : ids) {
                CameraCharacteristics c = gerente.getCameraCharacteristics(id);
                Integer este = c.get(CameraCharacteristics.LENS_FACING);
                StreamConfigurationMap mapa = c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                if (este == null || este != lado || mapa == null) continue;
                achadas.add(new Lente(id, lado, c, mapa));
                if (lado != CameraCharacteristics.LENS_FACING_EXTERNAL) break;
            }
        }
        return achadas;
    }

    /** A pedida; se ela saiu, a do mesmo lado; senão, a primeira que existe. Null: nenhuma câmera. */
    static Lente escolher(List<Lente> todas, String id, int lado) {
        for (Lente l : todas) if (l.id.equals(id)) return l;
        for (Lente l : todas) if (l.lado == lado) return l;
        return todas.isEmpty() ? null : todas.get(0);
    }

    static Size tamanho(Size[] tamanhos, int larguraMax, int alturaMax, double proporcao) throws CameraAccessException {
        return de(tamanhos, CameraContas.escolher(larguras(tamanhos), alturas(tamanhos), larguraMax, alturaMax, proporcao));
    }

    static Size menorCom(Size[] tamanhos, long areaMinima) throws CameraAccessException {
        return de(tamanhos, CameraContas.menorCom(larguras(tamanhos), alturas(tamanhos), areaMinima));
    }

    private static Size de(Size[] tamanhos, int i) throws CameraAccessException {
        if (i < 0) throw new CameraAccessException(CameraAccessException.CAMERA_ERROR, "esta câmera não diz que tamanhos de imagem faz");
        return tamanhos[i];
    }

    private static int[] larguras(Size[] t) {
        int[] l = new int[t == null ? 0 : t.length];
        for (int i = 0; i < l.length; i++) l[i] = t[i].getWidth();
        return l;
    }

    private static int[] alturas(Size[] t) {
        int[] a = new int[t == null ? 0 : t.length];
        for (int i = 0; i < a.length; i++) a[i] = t[i].getHeight();
        return a;
    }
}
