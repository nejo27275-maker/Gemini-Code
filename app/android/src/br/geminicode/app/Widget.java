package br.geminicode.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.StyleSpan;
import android.text.style.TypefaceSpan;
import android.view.View;
import android.widget.RemoteViews;

import java.util.ArrayList;
import java.util.List;

/**
 * O widget da tela inicial: a conversa (a pergunta e a resposta), "Pergunte ao Gemini Code…" e o microfone. Tocar na
 * barra abre o painel da pergunta (Perguntar); a resposta aparece aqui, e a próxima pergunta continua a conversa.
 */
public final class Widget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager gerente, int[] ids) {
        Conversa.conferirPrazo(c);
        desenhar(c);
    }

    @Override
    public void onEnabled(Context c) {
        Conversa.reler(c);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager gerente, int id, Bundle novas) {
        desenhar(c);
    }

    private static int[] ids(Context c) {
        AppWidgetManager g = AppWidgetManager.getInstance(c);
        return g == null ? new int[0] : g.getAppWidgetIds(new ComponentName(c, Widget.class));
    }

    static boolean existe(Context c) {
        return ids(c).length > 0;
    }

    static void desenhar(Context contexto) {
        final Context c = contexto.getApplicationContext();
        final int[] ids = ids(c);
        if (ids.length == 0) return;
        final AppWidgetManager g = AppWidgetManager.getInstance(c);
        final Estado e = Conversa.agora(c);
        for (int id : ids) mostrar(c, g, id, e, Build.VERSION.SDK_INT >= 31);
        if (Build.VERSION.SDK_INT >= 31) return;
        // antes do Android 12, as linhas chegam depois do desenho: só com elas na tela dá para rolar
        avisarLista(g, ids);
        tela.removeCallbacksAndMessages(null);
        tela.postDelayed(new Runnable() {
            @Override
            public void run() {
                for (int id : ids) mostrar(c, g, id, e, true);
            }
        }, 900);
    }

    private static void mostrar(Context c, AppWidgetManager g, int id, Estado e, boolean rolar) {
        Bundle o = g.getAppWidgetOptions(id);
        // em pé o widget é estreito e alto; deitado, largo e baixo (as medidas vêm em dp)
        g.updateAppWidget(id, new RemoteViews(
            montar(c, e, medida(o, AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH), medida(o, AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT), rolar),
            montar(c, e, medida(o, AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), medida(o, AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT), rolar)));
    }

    private static int medida(Bundle o, String nome) {
        int v = o.getInt(nome, 0);
        return v == 0 ? 300 : v;
    }

    private static final Handler tela = new Handler(Looper.getMainLooper());
    private static final int COM_CABECALHO = 168; // dp: num widget mais baixo que isso, o cabeçalho some

    @SuppressWarnings("deprecation") // o jeito de antes do Android 12 (no 12 em diante, as linhas vão no próprio desenho)
    private static void avisarLista(AppWidgetManager g, int[] ids) {
        g.notifyAppWidgetViewDataChanged(ids, R.id.lista);
    }

    /** O desenho inteiro para um tamanho (em dp): num widget baixo, só o que cabe. */
    private static RemoteViews montar(Context c, Estado e, int largura, int altura, boolean rolar) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        boolean soBarra = altura < 104;
        v.setViewVisibility(R.id.cabecalho, altura < COM_CABECALHO ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.meio, soBarra ? View.GONE : View.VISIBLE);
        boolean exemplo = !e.temConversa() && !e.nova && e.situacao == Estado.PARADO;
        boolean vazio = !e.temConversa() && !exemplo;
        v.setViewVisibility(R.id.lista, vazio ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.vazio, vazio && e.situacao == Estado.PARADO ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.vazio, c.getText("trancada".equals(e.motivo) ? R.string.widget_trancado : R.string.widget_vazio));
        v.setViewVisibility(R.id.pensando, e.pensando() ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.erro, e.situacao == Estado.ERRO ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.erro_texto, e.problema);
        // numa barra só, a barra diz o que está acontecendo
        v.setTextViewText(R.id.perguntar, c.getText(!soBarra || e.situacao == Estado.PARADO ? R.string.pergunte : e.pensando() ? R.string.pensando : R.string.nao_deu));

        PendingIntent painel = Perguntar.abrir(c, false);
        v.setOnClickPendingIntent(R.id.perguntar, painel);
        v.setOnClickPendingIntent(R.id.vazio, painel);
        v.setOnClickPendingIntent(R.id.microfone, Perguntar.abrir(c, true));
        v.setOnClickPendingIntent(R.id.nova, Acao.botao(c, Acao.NOVA));
        v.setTextViewText(R.id.tentar, c.getText(rotulo(e.conserto())));
        v.setOnClickPendingIntent(R.id.tentar, e.conserto() == Estado.TENTAR ? Acao.botao(c, Acao.TENTAR) : e.conserto() == Estado.ESCREVER ? painel : App.abrirConserto(c, e));
        v.setOnClickPendingIntent(R.id.abrir, App.abrirConversa(c, e.conversa));
        v.setPendingIntentTemplate(R.id.lista, painel);
        por(c, v, e, exemplo);
        if (rolar) v.setScrollPosition(R.id.lista, exemplo ? 0 : ondeParar(c, e, largura, altura));
        return v;
    }

    /** O que está escrito no botão do aviso (o painel da pergunta usa o mesmo). */
    static int rotulo(int conserto) {
        switch (conserto) {
            case Estado.COLAR_CHAVE: return R.string.colar_chave;
            case Estado.TROCAR_CHAVE: return R.string.trocar_chave;
            case Estado.ABRIR_CHAT: return R.string.abrir_o_chat;
            case Estado.ESCREVER: return R.string.escrever_de_novo;
            default: return R.string.tentar;
        }
    }

    private static void por(Context c, RemoteViews v, Estado e, boolean exemplo) {
        if (Build.VERSION.SDK_INT >= 31) {
            // primeiro nenhuma linha, depois as de verdade: num widget que acabou de aparecer, é a troca que faz a lista
            // guardar a rolagem para depois de desenhar as linhas (sem troca e sem linhas, ela ignora o pedido)
            v.setRemoteAdapter(R.id.lista, new RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(3).build());
            RemoteViews.RemoteCollectionItems.Builder itens = new RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(3);
            List<RemoteViews> linhas = linhas(c, e, exemplo);
            for (int i = 0; i < linhas.size(); i++) itens.addItem(i, linhas.get(i));
            v.setRemoteAdapter(R.id.lista, itens.build());
        } else porServico(c, v);
    }

    @SuppressWarnings("deprecation") // o jeito de antes do Android 12
    private static void porServico(Context c, RemoteViews v) {
        v.setRemoteAdapter(R.id.lista, new Intent(c, ServicoDaLista.class));
    }

    /** A linha da última pergunta (o painel da pergunta também começa por ela). */
    static int ultimaPergunta(Estado e) {
        for (int i = e.falas.size() - 1; i > 0; i--) if (e.falas.get(i).minha) return i;
        return 0;
    }

    /**
     * A linha que fica no alto. A lista vai sempre para o fim (transcriptMode) e daí sobe só o que falta para essa linha
     * aparecer inteira: com uma resposta comprida, até a pergunta, e a leitura começa pelo começo; com uma que cabe no
     * widget, só até a resposta, que aparece toda. A conta das linhas é por alto: serve para escolher entre as duas.
     */
    private static int ondeParar(Context c, Estado e, int largura, int altura) {
        int resposta = e.falas.size() - 1;
        int pergunta = ultimaPergunta(e);
        if (resposta <= pergunta) return pergunta;
        float letra = c.getResources().getConfiguration().fontScale;
        int porLinha = Math.max(8, Math.round((largura - 54) / (7 * letra)));
        int linhas = 0;
        for (String l : Marcado.ler(e.falas.get(resposta).cru).texto.split("\n", -1)) linhas += Math.max(1, (l.length() + porLinha - 1) / porLinha);
        return linhas * 20 * letra + 20 <= altura - (altura < COM_CABECALHO ? 68 : 108) ? resposta : pergunta;
    }

    /** As linhas da lista: uma por fala (ou a conversa de exemplo, antes da primeira pergunta). */
    static List<RemoteViews> linhas(Context c, Estado e, boolean exemplo) {
        List<RemoteViews> l = new ArrayList<>();
        if (exemplo) {
            RemoteViews r = new RemoteViews(c.getPackageName(), R.layout.linha_rotulo);
            r.setOnClickFillInIntent(R.id.texto, new Intent());
            l.add(r);
            CharSequence[] falas = c.getResources().getTextArray(R.array.exemplo);
            for (int i = 0; i < falas.length; i++) l.add(linha(c, i % 2 == 0, falas[i]));
        } else for (Bloco.Fala f : e.falas) l.add(linha(c, f.minha, texto(f)));
        return l;
    }

    private static RemoteViews linha(Context c, boolean minha, CharSequence texto) {
        RemoteViews r = new RemoteViews(c.getPackageName(), minha ? R.layout.linha_voce : R.layout.linha_ia);
        r.setTextViewText(R.id.texto, texto);
        r.setOnClickFillInIntent(R.id.texto, new Intent()); // tocar numa fala abre o painel, com a conversa inteira
        return r;
    }

    /** O texto de uma fala, com o negrito e o código. */
    static CharSequence texto(Bloco.Fala f) {
        Marcado m = Marcado.ler(f.cru);
        SpannableString s = new SpannableString(m.texto);
        for (Marcado.Trecho t : m.trechos) {
            s.setSpan(t.tipo == Marcado.NEGRITO ? new StyleSpan(Typeface.BOLD) : new TypefaceSpan("monospace"), t.inicio, t.fim, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        return s;
    }

    /** Pede à tela inicial para pôr o widget (Android 8+). @return false se ela não deixa (a pessoa põe segurando a tela) */
    static boolean fixar(Context c) {
        AppWidgetManager g = AppWidgetManager.getInstance(c);
        if (Build.VERSION.SDK_INT < 26 || g == null || !g.isRequestPinAppWidgetSupported()) return false;
        Bundle extras = new Bundle();
        extras.putParcelable(AppWidgetManager.EXTRA_APPWIDGET_PREVIEW, new RemoteViews(c.getPackageName(), R.layout.widget_exemplo));
        return g.requestPinAppWidget(new ComponentName(c, Widget.class), extras, Acao.botao(c, Acao.FIXADO));
    }
}
