package br.geminicode.app;

/** O ícone "Gemini Design" (v0.59.0): abre o criador de design do gemini-code (como o Figma). */
public class AbrirDesign extends Abrir {
    @Override
    protected String comando() {
        return "gemini-code design";
    }

    @Override
    protected String rotulo() {
        return "Gemini Design";
    }
}
