package br.geminicode.app;

/** O ícone "Gemini Bíblia" (v0.63.0): abre a Bíblia do gemini-code: ler, ouvir, o versículo do dia, o plano de leitura e a IA. */
public class AbrirBiblia extends Abrir {
    @Override
    protected String comando() {
        return "gemini-code biblia";
    }

    @Override
    protected String rotulo() {
        return "Gemini Bíblia";
    }
}
