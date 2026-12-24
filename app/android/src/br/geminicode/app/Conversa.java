package br.geminicode.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArraySet;

/**
 * A conversa do widget: guarda o que ele mostra (Estado), manda a pergunta para quem responde — o gemini-code do
 * Termux ou a página dentro deste app (MotorDoWidget) — e redesenha o widget e o painel da pergunta a cada mudança.
 * Tudo na linha principal do app, um passo de cada vez.
 */
final class Conversa {
    interface Ouvinte {
        void mudou(Estado e);
    }

    private static final Set<Ouvinte> OUVINTES = new CopyOnWriteArraySet<>();

    private Conversa() { }

    static void ouvir(Ouvinte o, boolean sim) {
        if (sim) OUVINTES.add(o);
        else OUVINTES.remove(o);
    }

    private static SharedPreferences guardada(Context c) {
        return c.getSharedPreferences("widget", Context.MODE_PRIVATE);
    }

    static Estado agora(Context c) {
        return Estado.ler(guardada(c).getString("estado", ""));
    }

    private static void guardar(Context c, Estado antes, Estado depois) {
        if (depois == antes) return;
        guardada(c).edit().putString("estado", depois.escrever()).apply();
        if (antes.pensando() != depois.pensando()) Acao.marcarPrazo(c, depois.pensando());
        Widget.desenhar(c);
        for (Ouvinte o : OUVINTES) o.mudou(depois);
    }

    /** Manda uma pergunta (o texto já aparece no widget, com "Pensando"). */
    static void perguntar(Context c, String texto) {
        Estado antes = agora(c).conferirPrazo(System.currentTimeMillis());
        if (antes.pensando()) return;
        mandar(c, antes, antes.perguntou(texto, UUID.randomUUID().toString(), System.currentTimeMillis()));
    }

    static void tentarDeNovo(Context c) {
        Estado antes = agora(c);
        if (antes.pensando() || antes.pergunta.isEmpty()) return;
        mandar(c, antes, antes.tentando(UUID.randomUUID().toString(), System.currentTimeMillis()));
    }

    private static void mandar(Context c, Estado antes, final Estado e) {
        guardar(c, antes, e);
        if (!Escolhas.noTermux(c)) {
            if (!MotorDoWidget.pedir(c, e.pedido, e.pergunta, e.nova)) falhou(c, e.pedido, new Falha("recusou", "O Android não deixou começar agora. Tente de novo.", Falha.NADA, ""));
            return;
        }
        Falha f = Termux.rodar(c, e.nova ? Termux.Comando.WIDGET_NOVA : Termux.Comando.WIDGET, e.pergunta, Acao.resposta(c, Acao.DO_WIDGET, e.pedido));
        if (f != null) falhou(c, e.pedido, f);
    }

    static void comecarOutra(Context c) {
        Estado antes = agora(c);
        guardar(c, antes, antes.comecarOutra());
    }

    /** A pessoa trocou onde a IA roda: a conversa do widget é outra (a de lá). */
    static void trocouDeLugar(Context c) {
        guardar(c, agora(c), Estado.vazio());
        reler(c);
    }

    static void conferirPrazo(Context c) {
        Estado antes = agora(c);
        guardar(c, antes, antes.conferirPrazo(System.currentTimeMillis()));
    }

    /** O bloco que a página do app devolveu. */
    static void chegou(Context c, String pedido, String bloco) {
        Bloco b = Bloco.ler(bloco, Bloco.WIDGET);
        Estado antes = agora(c);
        guardar(c, antes, b == null ? antes.falhou(pedido, "falhou", "A resposta veio pela metade. Tente de novo.") : antes.chegou(pedido, b));
    }

    static void falhou(Context c, String pedido, Falha f) {
        Estado antes = agora(c);
        guardar(c, antes, antes.falhou(pedido, f.motivo, f.comando.isEmpty() ? f.texto : f.texto + "\n" + f.comando));
    }

    static void chegouDoTermux(Context c, String pedido, Termux.Saida s) {
        String p = pedido.startsWith(RELER) ? "" : pedido;
        Bloco b = s.bloco(Bloco.WIDGET);
        Estado antes = agora(c);
        if (b != null) guardar(c, antes, antes.chegou(p, b));
        else if (!p.isEmpty()) falhou(c, p, s.falha());
    }

    /**
     * A pessoa saiu do app: a conversa do widget pode ter continuado no chat. Se a última pergunta esperava a chave
     * (que ela pode ter acabado de colar), a pergunta vai de novo.
     */
    static void voltouDoApp(Context c) {
        Widget.desenhar(c);
        if (Widget.existe(c) && agora(c).esperaChave()) tentarDeNovo(c);
        else reler(c);
    }

    private static final String RELER = "reler-";

    /** Lê de novo a conversa guardada (ela pode ter continuado no chat). Sem IA; se não der, o widget fica como estava. */
    static void reler(final Context contexto) {
        final Context c = contexto.getApplicationContext();
        Estado e = agora(c);
        if (!Widget.existe(c) || e.pensando() || e.nova) return;
        if (Escolhas.noTermux(c)) Termux.rodar(c, Termux.Comando.WIDGET_VER, "", Acao.resposta(c, Acao.DO_WIDGET, RELER + System.nanoTime()));
        else if (e.temConversa()) new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override
            public void run() {
                MotorDoWidget.pedir(c, "", "", false);
            }
        });
    }
}
