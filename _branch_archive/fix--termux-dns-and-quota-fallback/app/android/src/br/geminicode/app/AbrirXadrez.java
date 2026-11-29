package br.geminicode.app;

/** O ícone "Gemini Xadrez" (v0.63.0): abre o tabuleiro do gemini-code: jogar contra a máquina, o professor, problemas, lições e a IA. */
public class AbrirXadrez extends Abrir {
    @Override
    protected String comando() {
        return "gemini-code xadrez";
    }

    @Override
    protected String rotulo() {
        return "Gemini Xadrez";
    }
}
