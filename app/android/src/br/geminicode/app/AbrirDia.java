package br.geminicode.app;

/** O ícone "Gemini Meu dia" (v0.69.0): abre "Meu dia" no gemini-code: a agenda de hoje e de amanhã, as tarefas e os e-mails não lidos do Google. */
public class AbrirDia extends Abrir {
    @Override
    protected String comando() {
        return "gemini-code dia";
    }

    @Override
    protected String rotulo() {
        return "Gemini Meu dia";
    }
}
