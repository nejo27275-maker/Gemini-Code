package br.geminicode.app;

/** Compara pequenas amostras de luminância; guarda apenas a amostra anterior, nunca a imagem. */
final class FrameMotionDetector {
    private static final int LIMIAR_DIFERENCA = 18;
    private static final float FRACAO_ALTERADA = 0.08f;
    private byte[] anterior;

    synchronized boolean detect(byte[] atual) {
        if (atual == null || atual.length == 0) { anterior = null; return false; }
        byte[] antiga = anterior;
        anterior = atual.clone();
        if (antiga == null || antiga.length != atual.length) return false;
        long soma = 0;
        int alterados = 0;
        for (int i = 0; i < atual.length; i++) {
            int a = antiga[i] & 0xff;
            int b = atual[i] & 0xff;
            int diferenca = Math.abs(a - b);
            soma += diferenca;
            if (diferenca >= LIMIAR_DIFERENCA) alterados++;
        }
        double media = (double) soma / atual.length;
        float fracao = (float) alterados / atual.length;
        return media >= LIMIAR_DIFERENCA && fracao >= FRACAO_ALTERADA;
    }

    synchronized void reset() { anterior = null; }
}
