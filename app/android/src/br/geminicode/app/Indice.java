package br.geminicode.app;

import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * O índice das páginas que vêm dentro do app (assets/web/indice.txt, escrito por src/appWeb.js): cada endereço com o
 * arquivo, o tipo e os cabeçalhos dele (a política de segurança de cada página). Só o que está nele é servido.
 * Java puro: testado sem o Android (tests/apk.test.js).
 */
final class Indice {
    static final String MARCA = "@gemini-code-paginas 1";

    /** Um endereço do índice. */
    static final class Pagina {
        final String arquivo;
        final String tipo;
        final Map<String, String> cabecalhos;

        Pagina(String arquivo, String tipo, Map<String, String> cabecalhos) {
            this.arquivo = arquivo;
            this.tipo = tipo;
            this.cabecalhos = Collections.unmodifiableMap(cabecalhos);
        }

        boolean ehTexto() {
            return tipo.startsWith("text/");
        }
    }

    final String versao;
    private final Map<String, Pagina> paginas;

    private Indice(String versao, Map<String, Pagina> paginas) {
        this.versao = versao;
        this.paginas = paginas;
    }

    /** Lê o índice; um arquivo cortado ou de outro formato é um erro (nunca uma página pela metade). */
    static Indice ler(String texto) {
        String[] linhas = texto.split("\n");
        String[] cabeca = linhas[0].split("\t");
        if (cabeca.length != 2 || !MARCA.equals(cabeca[0])) throw new IllegalArgumentException("índice das páginas de outro formato");
        if (!"fim".equals(linhas[linhas.length - 1])) throw new IllegalArgumentException("índice das páginas cortado");
        Map<String, Pagina> paginas = new HashMap<>();
        for (int i = 1; i < linhas.length - 1; i++) {
            String[] campos = linhas[i].split("\t");
            if (campos.length < 3 || !campos[0].startsWith("/") || !campos[1].matches("[A-Za-z0-9][A-Za-z0-9._-]*")) {
                throw new IllegalArgumentException("linha estranha no índice das páginas: " + (i + 1));
            }
            Map<String, String> cab = new LinkedHashMap<>();
            for (int c = 3; c < campos.length; c++) {
                int dois = campos[c].indexOf(": ");
                if (dois <= 0) throw new IllegalArgumentException("cabeçalho estranho no índice das páginas: " + (i + 1));
                cab.put(campos[c].substring(0, dois), campos[c].substring(dois + 2));
            }
            paginas.put(campos[0], new Pagina(campos[1], campos[2], cab));
        }
        if (!paginas.containsKey("/chat")) throw new IllegalArgumentException("o índice das páginas não tem o chat");
        return new Indice(cabeca[1], paginas);
    }

    /** A página de um endereço (só o caminho, sem o que vem depois de ? ou #), ou null. */
    Pagina achar(String caminho) {
        return caminho == null ? null : paginas.get(caminho);
    }
}
