package br.geminicode.app;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Um texto do bloco do widget (src/site/publico/widget-nucleo.js) pronto para mostrar: os escapes viram o que são —
 * "\\" uma barra, "\n" uma quebra, "\b".."\B" negrito e "\c".."\C" código — e um escape desconhecido fica como veio.
 * Java puro: testado sem o Android.
 */
final class Marcado {
    static final int NEGRITO = 1;
    static final int CODIGO = 2;

    /** Um trecho com destaque: [inicio, fim) no texto. */
    static final class Trecho {
        final int tipo;
        final int inicio;
        final int fim;

        Trecho(int tipo, int inicio, int fim) {
            this.tipo = tipo;
            this.inicio = inicio;
            this.fim = fim;
        }
    }

    final String texto;
    final List<Trecho> trechos;

    private Marcado(String texto, List<Trecho> trechos) {
        this.texto = texto;
        this.trechos = Collections.unmodifiableList(trechos);
    }

    static Marcado ler(String cru) {
        StringBuilder s = new StringBuilder(cru.length());
        List<Trecho> trechos = new ArrayList<>();
        int negrito = -1;
        int codigo = -1;
        for (int i = 0; i < cru.length(); i++) {
            char c = cru.charAt(i);
            if (c != '\\' || i + 1 >= cru.length()) {
                s.append(c);
                continue;
            }
            char e = cru.charAt(++i);
            if (e == '\\') s.append('\\');
            else if (e == 'n') s.append('\n');
            else if (e == 'b') negrito = negrito < 0 ? s.length() : negrito;
            else if (e == 'c') codigo = codigo < 0 ? s.length() : codigo;
            else if (e == 'B') {
                if (negrito >= 0 && s.length() > negrito) trechos.add(new Trecho(NEGRITO, negrito, s.length()));
                negrito = -1;
            } else if (e == 'C') {
                if (codigo >= 0 && s.length() > codigo) trechos.add(new Trecho(CODIGO, codigo, s.length()));
                codigo = -1;
            } else s.append('\\').append(e);
        }
        // um destaque que ficou aberto (a resposta foi cortada no meio) vale até o fim
        if (negrito >= 0 && s.length() > negrito) trechos.add(new Trecho(NEGRITO, negrito, s.length()));
        if (codigo >= 0 && s.length() > codigo) trechos.add(new Trecho(CODIGO, codigo, s.length()));
        return new Marcado(s.toString(), trechos);
    }

    /** Um texto comum (a pergunta da pessoa) no mesmo formato: ler(escrever(t)).texto é sempre igual a t. */
    static String escrever(String texto) {
        return texto.replace("\\", "\\\\").replace("\r\n", "\n").replace('\r', '\n').replace("\n", "\\n");
    }
}
