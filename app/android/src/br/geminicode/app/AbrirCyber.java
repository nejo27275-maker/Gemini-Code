package br.geminicode.app;

/** O atalho "Cyber" (v0.105.0): abre o chat já no modo cyber (segurança). */
public class AbrirCyber extends Abrir {
    @Override
    protected String comando() {
        return "gemini-code site --abrir --modo cyber";
    }

    @Override
    protected String rotulo() {
        return "Gemini Cyber";
    }
}
