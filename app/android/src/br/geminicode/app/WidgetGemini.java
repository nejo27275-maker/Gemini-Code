package br.geminicode.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/**
 * O widget de botões (v0.105.0): cinco botões que abrem o Gemini Code — uma conversa nova, o modo voz, as conversas
 * guardadas, o Meu dia e a câmera. Cada botão só abre um lugar fixo deste próprio app (App.lugarDe, como os ícones); ele
 * não lê nada, não usa a internet e não guarda nada. O widget que pergunta e responde é o outro (Widget).
 */
public class WidgetGemini extends AppWidgetProvider {
    @Override
    public void onUpdate(Context contexto, AppWidgetManager gerente, int[] ids) {
        for (int id : ids) {
            RemoteViews tela = new RemoteViews(contexto.getPackageName(), R.layout.widget_gemini);
            tela.setOnClickPendingIntent(R.id.w_conversa, abrir(contexto, "br.geminicode.app.AbrirNova", 1));
            tela.setOnClickPendingIntent(R.id.w_voz, abrir(contexto, "br.geminicode.app.AbrirVoz", 2));
            tela.setOnClickPendingIntent(R.id.w_conversas, abrir(contexto, "br.geminicode.app.AbrirConversas", 3));
            tela.setOnClickPendingIntent(R.id.w_dia, abrir(contexto, "br.geminicode.app.AbrirDia", 4));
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
