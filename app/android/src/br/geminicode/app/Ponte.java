package br.geminicode.app;

import android.net.Uri;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * O canal com a página aberta (src/site/publico/app-ponte.js): mensagens em JSON por um WebMessagePort, entregue só à
 * página principal do endereço certo. Não há nenhum objeto Java dentro da página (addJavascriptInterface): um iframe
 * — a prévia do criador de sites roda código que a IA escreveu — não alcança o aparelho.
 */
final class Ponte {
    interface Dono {
        /** A página carregou e recebeu o canal. */
        void pronta(String caminho);

        /** Um pedido da página; `id` 0 se ela não espera resposta. */
        void pediu(String acao, int id, JSONObject d);
    }

    private final Dono dono;
    private WebMessagePort porta;
    private Runnable semVoltar;

    Ponte(Dono dono) {
        this.dono = dono;
    }

    /** Entrega um canal novo à página principal (ela fica com o primeiro que receber). */
    void abrir(WebView w, String origem) {
        WebMessagePort[] canal = w.createWebMessageChannel();
        final WebMessagePort minha = canal[0];
        minha.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override
            public void onMessage(WebMessagePort p, WebMessage m) {
                receber(minha, m.getData());
            }
        });
        w.postWebMessage(new WebMessage("gemini-code-app", new WebMessagePort[] { canal[1] }), Uri.parse(origem));
    }

    /** A página de antes foi embora: o que for dito agora não vai para lugar nenhum. */
    void fechar() {
        if (porta != null) porta.close();
        porta = null;
        semVoltar = null;
    }

    boolean aberta() {
        return porta != null;
    }

    private void receber(WebMessagePort de, String texto) {
        JSONObject d;
        try {
            d = new JSONObject(texto == null ? "" : texto);
        } catch (JSONException e) {
            return;
        }
        String acao = d.optString("acao");
        if (acao.equals("pronta")) {
            if (porta != null && porta != de) porta.close();
            porta = de;
            dono.pronta(d.optString("pagina"));
        } else if (de == porta) {
            if (acao.equals("voltou")) {
                Runnable r = semVoltar;
                semVoltar = null;
                if (r != null && !d.optBoolean("tratou")) r.run();
            } else dono.pediu(acao, d.optInt("id"), d);
        }
    }

    private void mandar(JSONObject d) {
        if (porta != null) porta.postMessage(new WebMessage(d.toString()));
    }

    /** Um JSON com pares nome, valor. */
    static JSONObject json(Object... pares) {
        JSONObject d = new JSONObject();
        try {
            for (int i = 0; i + 1 < pares.length; i += 2) d.put((String) pares[i], pares[i + 1]);
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
        return d;
    }

    void evento(String nome, Object... pares) {
        JSONObject d = json(pares);
        try {
            d.put("evento", nome);
        } catch (JSONException e) {
            return;
        }
        mandar(d);
    }

    void ok(int id, Object... pares) {
        ok(id, json(pares));
    }

    void ok(int id, JSONObject d) {
        if (id == 0) return;
        try {
            d.put("id", id).put("ok", true);
        } catch (JSONException e) {
            return;
        }
        mandar(d);
    }

    void erro(int id, String texto, String codigo) {
        if (id != 0) mandar(json("id", id, "ok", false, "erro", texto, "codigo", codigo));
    }

    /**
     * Pergunta à página se ela cuida do "voltar" (um diálogo ou a gaveta aberta). Se ela disser que não, `senao` roda.
     * @return false se não há página para perguntar, ou se a pergunta anterior ficou sem resposta (a página travou)
     */
    boolean voltar(Runnable senao) {
        if (porta == null || semVoltar != null) {
            semVoltar = null;
            return false;
        }
        semVoltar = senao;
        evento("voltar");
        return true;
    }
}
