package br.geminicode.app;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Um bloco de linhas "campo=valor" que o gemini-code escreve para o app: a resposta do widget ("@gemini-code-widget 1")
 * ou o endereço do site ("@gemini-code-site 1"). Vale só o bloco inteiro, com o "fim" no fim: a saída do Termux pode
 * trazer outras linhas antes (o que o terminal da pessoa escreve ao abrir) e vir cortada.
 * Java puro: testado sem o Android, com a saída do gemini-code de verdade.
 */
final class Bloco {
    static final String WIDGET = "@gemini-code-widget 1";
    static final String SITE = "@gemini-code-site 1";

    /** Uma fala da conversa: `cru` ainda tem os escapes (Marcado.ler mostra). */
    static final class Fala {
        final boolean minha;
        final String cru;

        Fala(boolean minha, String cru) {
            this.minha = minha;
            this.cru = cru;
        }
    }

    final List<Fala> falas;
    private final Map<String, String> campos;

    private Bloco(Map<String, String> campos, List<Fala> falas) {
        this.campos = campos;
        this.falas = Collections.unmodifiableList(falas);
    }

    /** O último bloco inteiro com essa marca, ou null. */
    static Bloco ler(String saida, String marca) {
        if (saida == null) return null;
        String[] linhas = saida.replace("\r", "").split("\n");
        int inicio = -1;
        for (int i = 0; i < linhas.length; i++) if (linhas[i].equals(marca)) inicio = i;
        if (inicio < 0) return null;
        Map<String, String> campos = new HashMap<>();
        List<Fala> falas = new ArrayList<>();
        for (int i = inicio + 1; i < linhas.length; i++) {
            String l = linhas[i];
            if (l.equals("fim")) return new Bloco(campos, falas);
            int igual = l.indexOf('=');
            if (igual <= 0) continue;
            String nome = l.substring(0, igual);
            String valor = l.substring(igual + 1);
            if (nome.equals("fala")) {
                int barra = valor.indexOf('|');
                if (barra > 0) falas.add(new Fala(valor.substring(0, barra).equals("voce"), valor.substring(barra + 1)));
            } else campos.put(nome, valor);
        }
        return null; // sem o "fim": veio cortado
    }

    /** Um campo como texto comum ('' se não veio). */
    String campo(String nome) {
        String v = campos.get(nome);
        return v == null ? "" : Marcado.ler(v).texto;
    }

    boolean ok() {
        return "ok".equals(campos.get("estado"));
    }
}
