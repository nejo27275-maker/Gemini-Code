package br.geminicode.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

/**
 * O que chega fora de uma tela: o toque num botão do widget, a resposta do Termux e o prazo de uma resposta. Não é
 * exportado: só os PendingIntents deste app chegam aqui (o do Termux é de um uso só e vale para um pedido).
 */
public final class Acao extends BroadcastReceiver {
    static final String NOVA = "br.geminicode.app.NOVA";
    static final String TENTAR = "br.geminicode.app.TENTAR";
    static final String PRAZO = "br.geminicode.app.PRAZO";
    static final String DO_WIDGET = "br.geminicode.app.DO_WIDGET";
    static final String DO_SITE = "br.geminicode.app.DO_SITE";
    static final String FIXADO = "br.geminicode.app.FIXADO";
    private static final String PEDIDO = "pedido";

    @Override
    public void onReceive(Context c, Intent i) {
        String acao = i.getAction() == null ? "" : i.getAction();
        String pedido = i.getStringExtra(PEDIDO);
        if (pedido == null) pedido = "";
        switch (acao) {
            case NOVA:
                Conversa.comecarOutra(c);
                break;
            case TENTAR:
                Conversa.tentarDeNovo(c);
                break;
            case PRAZO:
                Conversa.conferirPrazo(c);
                break;
            case DO_WIDGET:
                Conversa.chegouDoTermux(c, pedido, new Termux.Saida(i));
                break;
            case DO_SITE:
                Site.chegou(pedido, new Termux.Saida(i));
                break;
            case FIXADO:
                Widget.desenhar(c);
                break;
            default:
                break;
        }
    }

    private static Intent intent(Context c, String acao, String pedido) {
        Intent i = new Intent(c, Acao.class).setAction(acao).putExtra(PEDIDO, pedido);
        // cada pedido com o endereço dele: sem isso, dois PendingIntents iguais seriam o mesmo
        return i.setData(Uri.fromParts("geminicode", acao + "/" + pedido, null));
    }

    /** Um botão do widget (ninguém de fora muda nada nele). */
    static PendingIntent botao(Context c, String acao) {
        return PendingIntent.getBroadcast(c, 0, intent(c, acao, ""), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Para onde o Termux manda a saída de um pedido: um uso só, e ele precisa poder pôr a saída (mutável). */
    static PendingIntent resposta(Context c, String acao, String pedido) {
        int mutavel = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        return PendingIntent.getBroadcast(c, 0, intent(c, acao, pedido), PendingIntent.FLAG_ONE_SHOT | PendingIntent.FLAG_UPDATE_CURRENT | mutavel);
    }

    /** Marca (ou desmarca) a hora de conferir se a resposta chegou. */
    static void marcarPrazo(Context c, boolean marcar) {
        AlarmManager relogio = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent p = botao(c, PRAZO);
        relogio.cancel(p);
        if (marcar) relogio.setAndAllowWhileIdle(AlarmManager.RTC, System.currentTimeMillis() + Estado.PRAZO_MS + 1000, p);
    }
}
