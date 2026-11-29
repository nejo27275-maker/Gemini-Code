package br.geminicode.app;

/** O ícone "Gemini Automações" (v0.63.0): abre o editor de automações por nós do gemini-code: montar, rodar agora e agendar. */
public class AbrirAutomacoes extends Abrir {
    @Override
    protected String comando() {
        return "gemini-code automacao";
    }

    @Override
    protected String rotulo() {
        return "Gemini Automações";
    }
}
