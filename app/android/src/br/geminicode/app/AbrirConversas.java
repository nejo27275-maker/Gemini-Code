package br.geminicode.app;

/** O atalho e o botão do widget "Conversas" (v0.105.0): abre o chat na lista das conversas guardadas. */
public class AbrirConversas extends Abrir {
    @Override
    protected String comando() {
        return "gemini-code site --abrir --conversas";
    }

    @Override
    protected String rotulo() {
        return "Gemini Conversas";
    }
}
