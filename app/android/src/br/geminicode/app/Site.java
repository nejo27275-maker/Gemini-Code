package br.geminicode.app;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import java.util.regex.Pattern;

/**
 * O site do gemini-code completo, que roda no Termux deste aparelho: liga ("gemini-code site --app", que fica rodando)
 * e pergunta onde ele está ("gemini-code site --endereco") até ele responder. O endereço só vale se for 127.0.0.1, e a
 * chave da página vem direto do gemini-code para este app: não fica guardada aqui.
 */
final class Site {
    interface Ouvinte {
        void ligado(String base, String chave);

        void naoLigou(Falha f);
    }

    private static final Pattern BASE_OK = Pattern.compile("http://127\\.0\\.0\\.1:[0-9]{2,5}");
    private static final Pattern CHAVE_OK = Pattern.compile("[A-Za-z0-9_-]{16,200}");
    private static final long INTERVALO_MS = 1500;
    private static final long PRAZO_MS = 45000;
    private static Site atual; // só há uma tela do app, e um pedido de ligar por vez

    private final Context contexto;
    private final Ouvinte ouvinte;
    private final String nome = Long.toHexString(System.nanoTime());
    private final Handler relogio = new Handler(Looper.getMainLooper());
    private final long desde = System.currentTimeMillis();
    private boolean mandouLigar;
    private int pergunta;

    private Site(Context contexto, Ouvinte ouvinte) {
        this.contexto = contexto.getApplicationContext();
        this.ouvinte = ouvinte;
    }

    static void ligar(Context c, Ouvinte o) {
        parar();
        atual = new Site(c, o);
        atual.perguntar();
    }

    /** Desiste (a tela fechou ou foi para outra página): as respostas que ainda vierem não valem. */
    static void parar() {
        if (atual != null) atual.relogio.removeCallbacksAndMessages(null);
        atual = null;
    }

    private void perguntar() {
        final String pedido = nome + "/endereco/" + (++pergunta);
        Falha f = Termux.rodar(contexto, Termux.Comando.SITE_ENDERECO, "", Acao.resposta(contexto, Acao.DO_SITE, pedido));
        if (f != null) {
            naoDeu(f);
            return;
        }
        relogio.postDelayed(new Runnable() { // o Termux pode não responder (fechado no meio, sem bateria liberada)
            @Override
            public void run() {
                naoDeu(Falha.demorou());
            }
        }, PRAZO_MS);
    }

    private void naoDeu(Falha f) {
        if (atual != this) return;
        parar();
        ouvinte.naoLigou(f);
    }

    /** A saída de um dos dois comandos. */
    static void chegou(String pedido, Termux.Saida s) {
        Site site = atual;
        if (site == null || !pedido.startsWith(site.nome + "/")) return;
        if (pedido.endsWith("/ligar")) { // o site terminou: 0 é "já havia um aberto"
            if (s.err != -1 || s.saiuCom != 0) site.naoDeu(s.stderr.contains("guardada com senha") ? trancada() : s.falha());
            return;
        }
        if (!pedido.equals(site.nome + "/endereco/" + site.pergunta)) return;
        site.respondeu(s);
    }

    private static Falha trancada() {
        return new Falha("trancada", "A chave do Gemini está guardada com senha no gemini-code. Abra o Termux, rode o comando abaixo, digite a senha e volte aqui.", Falha.ABRIR_TERMUX, "gemini-code site");
    }

    private void respondeu(Termux.Saida s) {
        relogio.removeCallbacksAndMessages(null);
        Bloco b = s.bloco(Bloco.SITE);
        if (b == null) {
            naoDeu(s.falha());
            return;
        }
        String base = b.campo("endereco");
        String chave = b.campo("chave");
        if (b.ok() && BASE_OK.matcher(base).matches() && CHAVE_OK.matcher(chave).matches()) {
            parar();
            ouvinte.ligado(base, chave);
        } else if (b.campo("estado").equals("trancada")) naoDeu(trancada());
        else if (System.currentTimeMillis() - desde > PRAZO_MS) naoDeu(Falha.demorou());
        else {
            if (!mandouLigar) {
                mandouLigar = true;
                Falha f = Termux.rodar(contexto, Termux.Comando.SITE, "", Acao.resposta(contexto, Acao.DO_SITE, nome + "/ligar"));
                if (f != null) {
                    naoDeu(f);
                    return;
                }
            }
            relogio.postDelayed(new Runnable() {
                @Override
                public void run() {
                    perguntar();
                }
            }, INTERVALO_MS);
        }
    }
}
