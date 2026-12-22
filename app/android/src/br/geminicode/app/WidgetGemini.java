package br.geminicode.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/**
 * O widget da tela inicial (v0.105.0): cinco botões que abrem o Gemini Code — a conversa, o modo voz, as conversas
 * guardadas, o Meu dia e a câmera. Cada botão só abre uma atividade deste próprio app (que manda ao Termux um comando
 * fixo, como os ícones); o widget não lê nada, não usa a internet e não guarda nada.
 */
public class WidgetGemini extends AppWidgetProvider {
    @Override
    public void onUpdate(Context contexto, AppWidgetManager gerente, int[] ids) {
        for (int id : ids) {
            RemoteViews tela = new RemoteViews(contexto.getPackageName(), R.layout.widget_gemini);
            tela.setOnClickPendingIntent(R.id.w_conversa, abrir(contexto, Abrir.class.getName(), 1));
            tela.setOnClickPendingIntent(R.id.w_voz, abrir(contexto, AbrirVoz.class.getName(), 2));
            tela.setOnClickPendingIntent(R.id.w_conversas, abrir(contexto, AbrirConversas.class.getName(), 3));
            tela.setOnClickPendingIntent(R.id.w_dia, abrir(contexto, AbrirDia.class.getName(), 4));
            tela.setOnClickPendingIntent(R.id.w_camera, abrir(contexto, "br.geminicode.app.CameraNativa", 5));
            gerente.updateAppWidget(id, tela);
        }
    }

    /** Um toque que abre uma atividade deste app (explícita e imutável: ninguém de fora muda o destino). */
    static PendingIntent abrir(Context contexto, String atividade, int codigo) {
        Intent i = new Intent();
        i.setClassName(contexto.getPackageName(), atividade);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(contexto, codigo, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
