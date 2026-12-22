package br.geminicode.app;

/** O atalho e o botão do widget "Voz" (v0.105.0): abre o modo voz (a esfera). */
public class AbrirVoz extends Abrir {
    @Override
    protected String comando() {
        return "gemini-code site --voz --abrir";
    }

    @Override
    protected String rotulo() {
        return "Gemini Voz";
    }
}
