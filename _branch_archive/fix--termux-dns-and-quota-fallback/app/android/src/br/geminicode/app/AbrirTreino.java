package br.geminicode.app;

/** O ícone "Gemini Treino" (v0.66.0): abre o modo treino do gemini-code: o treino no campo (cronômetro, apito e voz) e a carga do time. */
public class AbrirTreino extends Abrir {
    @Override
    protected String comando() {
        return "gemini-code treino";
    }

    @Override
    protected String rotulo() {
        return "Gemini Treino";
    }
}
