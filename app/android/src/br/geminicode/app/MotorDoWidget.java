package br.geminicode.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;

/**
 * Responde o widget dentro do app, sem tela: um trabalho do Android abre a página /widget (widget-motor.js) num
 * navegador que não aparece, entrega a pergunta pelo canal e devolve o bloco que ela responde. A chave e as conversas
 * são as do app (cifradas no armazenamento das páginas): nada passa por aqui a não ser a pergunta e a resposta.
 */
public final class MotorDoWidget extends JobService {
    private static final int PERGUNTAR = 59;
    private static final int RELER = 60;
    /** A página desiste antes disso (150 s). */
    private static final long PRAZO_MS = 170000;

    private final Map<Integer, Sessao> abertas = new HashMap<>();

    /** Marca o trabalho para agora. `pedido` vazio: só ler de novo a conversa guardada. */
    static boolean pedir(Context c, String pedido, String pergunta, boolean nova) {
        PersistableBundle d = new PersistableBundle();
        d.putString("pedido", pedido);
        d.putString("pergunta", pergunta);
        d.putBoolean("nova", nova);
        JobInfo.Builder b = new JobInfo.Builder(pedido.isEmpty() ? RELER : PERGUNTAR, new ComponentName(c, MotorDoWidget.class)).setExtras(d);
        if (Build.VERSION.SDK_INT >= 31 && !pedido.isEmpty()) b.setExpedited(true);
        else b.setOverrideDeadline(0);
        JobScheduler agenda = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        try {
            return agenda.schedule(b.build()) == JobScheduler.RESULT_SUCCESS;
        } catch (RuntimeException e) {
            return false;
        }
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        Sessao s = new Sessao(p);
        abertas.put(p.getJobId(), s);
        s.comecar();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) {
        Sessao s = abertas.get(p.getJobId());
        if (s != null) s.acabar("fechado", "O Android parou a resposta no meio. Tente de novo.");
        return false;
    }

    private final class Sessao implements Ponte.Dono, Runnable {
        private final JobParameters trabalho;
        private final String pedido;
        private final Handler relogio = new Handler(Looper.getMainLooper());
        private final Ponte ponte = new Ponte(this);
        private WebView web;
        private boolean mandou;
        private boolean acabou;

        Sessao(JobParameters trabalho) {
            this.trabalho = trabalho;
            this.pedido = trabalho.getExtras().getString("pedido", "");
        }

        void comecar() {
            relogio.postDelayed(this, PRAZO_MS);
            try {
                final Paginas paginas = Paginas.de(MotorDoWidget.this);
                web = new WebView(getApplicationContext());
                Navegador.preparar(web);
                web.setWebViewClient(new WebViewClient() {
                    @Override
                    public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                        return paginas.responder(r);
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                        return true; // esta página nunca vai para outra
                    }

                    @Override
                    public void onPageFinished(WebView w, String endereco) {
                        if (!acabou && !ponte.aberta()) ponte.abrir(w, Paginas.ORIGEM);
                    }

                    @Override
                    public boolean onRenderProcessGone(WebView w, RenderProcessGoneDetail d) {
                        acabar("fechado", "O Android fechou a resposta no meio para poupar memória. Tente de novo.");
                        return true;
                    }
                });
                web.loadUrl(Paginas.ORIGEM + "/widget");
            } catch (RuntimeException e) { // o WebView do Android está sendo atualizado, ou não há
                acabar("sem-navegador", "O navegador interno do Android (WebView) não abriu. Se ele estiver atualizando, tente de novo em um minuto.");
            }
        }

        @Override
        public void pronta(String caminho) {
            if (mandou || acabou) return;
            mandou = true;
            PersistableBundle d = trabalho.getExtras();
            ponte.evento("widget", "pedido", pedido, "acao", pedido.isEmpty() ? "ver" : "perguntar", "pergunta", d.getString("pergunta", ""), "nova", d.getBoolean("nova"));
        }

        @Override
        public void pediu(String acao, int id, JSONObject d) {
            if (acabou || !acao.equals("widget-saida") || !pedido.equals(d.optString("pedido"))) return;
            String bloco = d.optString("bloco");
            fechar();
            Conversa.chegou(MotorDoWidget.this, pedido, bloco);
        }

        @Override
        public void run() {
            acabar("demorou", "A resposta demorou demais. Tente de novo.");
        }

        void acabar(String motivo, String texto) {
            if (acabou) return;
            fechar();
            if (!pedido.isEmpty()) Conversa.falhou(MotorDoWidget.this, pedido, new Falha(motivo, texto, Falha.NADA, ""));
        }

        private void fechar() {
            acabou = true;
            relogio.removeCallbacks(this);
            abertas.remove(trabalho.getJobId());
            ponte.fechar();
            if (web != null) web.destroy();
            web = null;
            jobFinished(trabalho, false);
        }
    }
}
