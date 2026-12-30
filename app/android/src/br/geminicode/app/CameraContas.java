package br.geminicode.app;

/**
 * v0.115.0: as contas da Gemini Câmera, em Java puro (tests/cameraAndroid.test.js roda cada uma): que tamanho usar, para
 * que lado a foto fica em pé, como a prévia aparece sem esticar e o relógio da gravação.
 */
final class CameraContas {
    private CameraContas() { }

    /**
     * Qual tamanho usar: o maior dentro do limite com a proporção pedida (4 por 3, 16 por 9); sem um assim, o maior
     * dentro do limite; e, se nenhum cabe, o menor de todos. Devolve a posição na lista, ou -1 com a lista vazia.
     */
    static int escolher(int[] larguras, int[] alturas, int larguraMax, int alturaMax, double proporcao) {
        int certo = -1;
        int cabe = -1;
        int menor = -1;
        for (int i = 0; i < larguras.length; i++) {
            long area = area(larguras, alturas, i);
            if (menor < 0 || area < area(larguras, alturas, menor)) menor = i;
            if (larguras[i] > larguraMax || alturas[i] > alturaMax) continue;
            if (cabe < 0 || area > area(larguras, alturas, cabe)) cabe = i;
            boolean mesma = Math.abs((double) larguras[i] / alturas[i] - proporcao) < 0.03;
            if (mesma && (certo < 0 || area > area(larguras, alturas, certo))) certo = i;
        }
        return certo >= 0 ? certo : cabe >= 0 ? cabe : menor;
    }

    /** O menor com pelo menos esta área (o quadro da análise de movimento: quanto menor, menos bateria); senão, o maior. */
    static int menorCom(int[] larguras, int[] alturas, long areaMinima) {
        int certo = -1;
        int maior = -1;
        for (int i = 0; i < larguras.length; i++) {
            long area = area(larguras, alturas, i);
            if (maior < 0 || area > area(larguras, alturas, maior)) maior = i;
            if (area >= areaMinima && (certo < 0 || area < area(larguras, alturas, certo))) certo = i;
        }
        return certo >= 0 ? certo : maior;
    }

    private static long area(int[] larguras, int[] alturas, int i) {
        return (long) larguras[i] * alturas[i];
    }

    /**
     * Quantos graus girar a foto ou o vídeo para ficar em pé: o sensor (quase sempre deitado) mais a rotação da tela, que
     * na frontal conta ao contrário. A câmera USB não gira com o aparelho: vale só o sensor dela.
     */
    static int orientacao(int sensor, int tela, boolean frontal, boolean externa) {
        if (externa) return ((sensor % 360) + 360) % 360;
        return ((frontal ? sensor + tela : sensor - tela) % 360 + 360) % 360;
    }

    /** A imagem aparece em pé (mais alta do que larga) nesta posição do aparelho? */
    static boolean trocaOsLados(int sensor, int tela, boolean externa) {
        return (sensor % 180 != 0) != (!externa && tela % 180 != 0);
    }

    /**
     * A prévia sem esticar. O Android estica a imagem até encher a tela dela, na posição natural do aparelho; daqui sai o
     * que desfaz isso: a largura e a altura de verdade da imagem nessa posição, quanto aumentar para encher a área
     * (largura x altura) e quantos graus girar.
     */
    static float[] encaixe(int largura, int altura, int larguraPrevia, int alturaPrevia, int sensor, int tela, boolean externa) {
        boolean sensorDeLado = sensor % 180 != 0;
        float l = sensorDeLado ? alturaPrevia : larguraPrevia;
        float a = sensorDeLado ? larguraPrevia : alturaPrevia;
        int gira = externa ? 0 : tela;
        boolean deLado = gira % 180 != 0;
        float escala = Math.max(largura / (deLado ? a : l), altura / (deLado ? l : a));
        return new float[] { l, a, escala, (360 - gira) % 360 };
    }

    /** Bits por segundo do vídeo: uns 4 megabits em 1280 x 720, que ficam nítidos e cabem no chat. */
    static int bits(int largura, int altura, int quadros) {
        long b = Math.round((double) largura * altura * quadros * 0.15);
        return (int) Math.max(1_000_000L, Math.min(b, 12_000_000L));
    }

    /** "0:07", "12:34", "1:02:03". */
    static String tempo(long ms) {
        long s = Math.max(0, ms) / 1000;
        String fim = (s % 60 < 10 ? "0" : "") + s % 60;
        long m = s / 60;
        return m < 60 ? m + ":" + fim : m / 60 + ":" + (m % 60 < 10 ? "0" : "") + m % 60 + ":" + fim;
    }
}
