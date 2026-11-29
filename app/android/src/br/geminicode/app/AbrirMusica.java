package br.geminicode.app;

/** O ícone "Gemini Música" (v0.67.0): abre o estúdio de música do gemini-code: compor, copiar um instrumento de uma gravação e ver uma música. */
public class AbrirMusica extends Abrir {
    @Override
    protected String comando() {
        return "gemini-code musica";
    }

    @Override
    protected String rotulo() {
        return "Gemini Música";
    }
}
