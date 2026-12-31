package br.geminicode.app;

import java.nio.ByteBuffer;
import java.util.Arrays;

/**
 * Movimento, só pela diferença de brilho entre dois quadros pequenos (32 x 18 pontos). Guarda a última amostra, nunca a
 * imagem, e não sabe quem nem o que se mexeu.
 *
 * v0.115.0: até aqui ele comparava cada quadro com o de um instante antes e só avisava quando a imagem inteira mudava:
 * uma pessoa atravessando a sala passava sem aviso. Agora compara com quase meio segundo antes, desconta a luz que muda
 * devagar na cena toda e o chiado de um quarto escuro, e pede um pedaço junto da imagem (uns 2%) mudando de verdade. Uma
 * mudança grande e de repente na cena toda (a luz que acende, a câmera tapada) também avisa.
 */
final class FrameMotionDetector {
    static final int COLUNAS = 32;
    static final int LINHAS = 18;
    static final long INTERVALO_MS = 400;
    private static final int LIMIAR = 14; // de 255
    private static final int CHIADO = 4; // quantas vezes a diferença mais comum entre os pontos
    private static final int LUZ_DEVAGAR = 25; // até aqui, é a luz da cena (ou a câmera se ajustando a ela)
    private static final int LUZ_DE_REPENTE = 40;
    private static final double PARTE_DA_IMAGEM = 0.02;
    private byte[] anterior;
    private long quando = -INTERVALO_MS;

    /** Um quadro da câmera (só o brilho dele). Os que chegam antes da hora de comparar não contam. */
    synchronized boolean quadro(ByteBuffer brilho, int largura, int altura, int passoLinha, int passoPixel, long agora) {
        if (agora - quando < INTERVALO_MS) return false;
        quando = agora;
        return detect(amostra(brilho, largura, altura, passoLinha, passoPixel));
    }

    /** Cada ponto é a média de 25 pixels espalhados no quadradinho dele: um pixel só chiava num quarto escuro. */
    static byte[] amostra(ByteBuffer brilho, int largura, int altura, int passoLinha, int passoPixel) {
        byte[] a = new byte[COLUNAS * LINHAS];
        for (int l = 0; l < LINHAS; l++) {
            for (int c = 0; c < COLUNAS; c++) {
                int soma = 0;
                for (int k = 0; k < 25; k++) {
                    int x = Math.min(largura - 1, (c * 10 + 1 + k % 5 * 2) * largura / (COLUNAS * 10));
                    int y = Math.min(altura - 1, (l * 10 + 1 + k / 5 * 2) * altura / (LINHAS * 10));
                    soma += brilho.get(y * passoLinha + x * passoPixel) & 0xff;
                }
                a[l * COLUNAS + c] = (byte) (soma / 25);
            }
        }
        return a;
    }

    /** Compara com a amostra de antes (a primeira só serve de começo). */
    synchronized boolean detect(byte[] atual) {
        byte[] antiga = anterior;
        anterior = atual == null || atual.length == 0 ? null : atual.clone();
        if (antiga == null || anterior == null || antiga.length != atual.length) return false;
        int n = atual.length;
        int[] mudou = new int[n];
        long soma = 0;
        for (int i = 0; i < n; i++) soma += mudou[i] = (atual[i] & 0xff) - (antiga[i] & 0xff);
        double luz = (double) soma / n;
        if (Math.abs(luz) >= LUZ_DE_REPENTE) return true;
        int descontar = (int) Math.round(Math.max(-LUZ_DEVAGAR, Math.min(LUZ_DEVAGAR, luz)));
        int[] emOrdem = new int[n];
        for (int i = 0; i < n; i++) emOrdem[i] = mudou[i] = Math.abs(mudou[i] - descontar);
        Arrays.sort(emOrdem);
        int limiar = Math.max(LIMIAR, emOrdem[n / 2] * CHIADO);
        int juntos = 0;
        for (int i = 0; i < n; i++) if (mudou[i] >= limiar && vizinhos(mudou, i, limiar) >= 2) juntos++;
        return juntos >= Math.max(3, Math.round(n * PARTE_DA_IMAGEM));
    }

    /** Quantos dos 8 pontos em volta também mudaram (um ponto sozinho é chiado, não é alguém). */
    private static int vizinhos(int[] mudou, int i, int limiar) {
        int soma = 0;
        for (int dy = -1; dy <= 1; dy++) {
            for (int dx = -1; dx <= 1; dx++) {
                int c = i % COLUNAS + dx;
                int j = i + dy * COLUNAS + dx;
                if ((dx != 0 || dy != 0) && c >= 0 && c < COLUNAS && j >= 0 && j < mudou.length && mudou[j] >= limiar) soma++;
            }
        }
        return soma;
    }

    synchronized void reset() {
        anterior = null;
        quando = -INTERVALO_MS;
    }
}
