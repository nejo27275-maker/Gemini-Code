package br.geminicode.app;

import android.content.Context;
import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * As páginas que vêm dentro do app (assets/web), servidas num endereço só do aparelho: nada sai para a internet para
 * abrir uma página. O endereço é o que o Google reserva para isso (nunca é um site de verdade) e é https: as páginas
 * usam o cofre do navegador (IndexedDB e WebCrypto), que só existe num endereço seguro.
 */
final class Paginas {
    static final String CASA = "appassets.androidplatform.net";
    static final String ORIGEM = "https://" + CASA;

    private static Paginas unica;
    private final AssetManager assets;
    private final Indice indice;

    private Paginas(AssetManager assets, Indice indice) {
        this.assets = assets;
        this.indice = indice;
    }

    static synchronized Paginas de(Context contexto) {
        if (unica == null) {
            AssetManager assets = contexto.getApplicationContext().getAssets();
            try (InputStream e = assets.open("web/indice.txt")) {
                ByteArrayOutputStream s = new ByteArrayOutputStream();
                byte[] parte = new byte[16384];
                for (int n = e.read(parte); n > 0; n = e.read(parte)) s.write(parte, 0, n);
                unica = new Paginas(assets, Indice.ler(new String(s.toByteArray(), StandardCharsets.UTF_8)));
            } catch (IOException erro) {
                throw new IllegalStateException("o app veio sem as páginas", erro);
            }
        }
        return unica;
    }

    String versao() {
        return indice.versao;
    }

    static boolean ehNosso(Uri u) {
        return u != null && "https".equals(u.getScheme()) && CASA.equalsIgnoreCase(u.getHost()) && u.getPort() == -1;
    }

    /** A resposta de um pedido ao nosso endereço (404 se a página não existe), ou null se o pedido é para outro lugar. */
    WebResourceResponse responder(WebResourceRequest pedido) {
        if (!ehNosso(pedido.getUrl())) return null;
        Indice.Pagina p = "GET".equals(pedido.getMethod()) ? indice.achar(pedido.getUrl().getPath()) : null;
        if (p != null) {
            try {
                return new WebResourceResponse(p.tipo, p.ehTexto() ? "utf-8" : null, 200, "OK", p.cabecalhos, assets.open("web/" + p.arquivo));
            } catch (IOException e) {
                // o arquivo do índice não abriu: o mesmo que não existir
            }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.<String, String>emptyMap(),
            new ByteArrayInputStream("Esta página não existe no app.".getBytes(StandardCharsets.UTF_8)));
    }
}
