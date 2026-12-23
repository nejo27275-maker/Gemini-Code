package br.geminicode.app;

import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.util.ArrayList;
import java.util.List;

/** As falas do widget no Android de antes do 12 (do 12 em diante, elas vão junto com o desenho: Widget.por). */
public final class ServicoDaLista extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent i) {
        return new Linhas(getApplicationContext());
    }

    private static final class Linhas implements RemoteViewsFactory {
        private final Context c;
        private List<RemoteViews> linhas = new ArrayList<>();

        Linhas(Context c) {
            this.c = c;
        }

        @Override
        public void onDataSetChanged() {
            Estado e = Conversa.agora(c);
            linhas = Widget.linhas(c, e, !e.temConversa() && !e.nova && e.situacao == Estado.PARADO);
        }

        @Override
        public RemoteViews getViewAt(int i) {
            return i >= 0 && i < linhas.size() ? linhas.get(i) : null;
        }

        @Override
        public void onCreate() { }

        @Override
        public void onDestroy() { }

        @Override
        public int getCount() {
            return linhas.size();
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 3;
        }

        @Override
        public long getItemId(int i) {
            return i;
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
