package br.geminicode.app;

/** O atalho "Medicina" (v0.105.0): abre o chat já no modo medicina (explica, sem diagnosticar nem receitar). */
public class AbrirMedicina extends Abrir {
    @Override
    protected String comando() {
        return "gemini-code site --abrir --modo medicina";
    }

    @Override
    protected String rotulo() {
        return "Gemini Medicina";
    }
}
