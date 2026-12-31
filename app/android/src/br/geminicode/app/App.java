package br.geminicode.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.tts.Voice;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JsResult;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * O app do Gemini Code (v0.107.0): o chat com as conversas e todos os modos (a voz, a voz ao vivo, a medicina, o cyber,
 * o estudo, o xadrez, a música, o treino, o design, a Bíblia, o Meu dia, as automações, o editor de vídeo, o criador de
 * sites) numa tela só, sem abrir o navegador.
 *
 * As páginas vêm dentro do app (Paginas) e falam direto com o Gemini, com a chave da pessoa cifrada nelas; ou, se a
 * pessoa escolher em "App e widget", a tela mostra o gemini-code completo que roda no Termux (Site): os arquivos e os
 * comandos do celular, e as automações com o app fechado, só existem lá.
 *
 * O que as páginas não têm no navegador interno do Android — a voz que lê e a que escuta, salvar um arquivo, a tela
 * acesa, o "voltar" — chega a elas pela Ponte.
 */
public final class App extends Activity implements Ponte.Dono, Site.Ouvinte, Leitor.Ouvinte, Escuta.Ouvinte {
    private static final String CONVERSA = "br.geminicode.app.CONVERSA";
    private static final String CHAVE = "br.geminicode.app.CHAVE";
    private static final Pattern CONVERSA_OK = Pattern.compile("c_[A-Za-z0-9_-]{4,60}");
    private static final Pattern COR_OK = Pattern.compile("#[0-9a-f]{6}");

    private static final int PEDIR_MICROFONE = 1;
    private static final int PEDIR_TERMUX = 2;
    private static final int ESCOLHER_ARQUIVO = 3;
    private static final int ONDE_SALVAR = 4;
    private static final int PEDIR_CAMERA = 5;

    /** Uma página que um ícone, um atalho ou o widget abre: sempre uma destas, nunca um endereço de fora. */
    private static final class Lugar {
        final String caminho;
        final String parte; // o que vai depois do # ("c=...", "nova", "modo=...", "painel=conversas" ou "recebido")
        final boolean soTrazer; // o ícone principal: volta para onde a pessoa estava

        Lugar(String caminho, String parte, boolean soTrazer) {
            this.caminho = caminho;
            this.parte = parte;
            this.soTrazer = soTrazer;
        }

        Lugar(String caminho, String parte) {
            this(caminho, parte, false);
        }
    }

    private final Handler tela = new Handler(Looper.getMainLooper());
    private FrameLayout raiz;
    private View painel;
    private View abrindo; // o símbolo do app por cima do navegador interno, até a primeira página aparecer
    private View salvo;
    private WebView web;
    private Ponte ponte;
    private Leitor leitor;
    private Escuta escuta;
    private Arquivos arquivos;
    private Galeria galeria;

    private Recebido chegou; // o que outro app mandou, até a página do chat pegar
    private Recebido entregue; // o que ela pegou por último: os arquivos ela lê aos pedaços
    private boolean veioDaCamera; // o "voltar" leva de novo à câmera

    private Lugar lugar;
    private boolean noTermux; // de onde vem a página que está na tela
    private String base = Paginas.ORIGEM;
    private String chaveDoSite = "";
    private boolean limparHistorico;
    private Falha falha;

    private View cheia; // o que uma página pôs na tela cheia
    private WebChromeClient.CustomViewCallback sairDaCheia;
    private ValueCallback<Uri[]> escolhendo;
    private Uri foto;
    private Uri video;
    private final List<Runnable> comMicrofone = new ArrayList<>();
    private final List<Runnable> semMicrofone = new ArrayList<>();
    private PermissionRequest pedidoDaCamera; // uma página nossa quer a câmera (a voz ao vivo, o avatar)

    // ------------------------------------------------------------------------------------------------------------
    // Abrir
    // ------------------------------------------------------------------------------------------------------------

    /** O "abrir" do widget e do painel dele: a conversa dele no chat (ou uma nova, se ele ainda não tem). */
    static Intent daConversa(Context c, String conversa) {
        return new Intent(c, App.class).setAction(CONVERSA).putExtra("conversa", conversa).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    static PendingIntent abrirConversa(Context c, String conversa) {
        return PendingIntent.getActivity(c, 0, daConversa(c, conversa), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** O botão do aviso do widget que se resolve no app: a página da chave ou o chat (que, sem chave, pede uma). */
    static Intent doConserto(Context c, Estado e) {
        if (e.conserto() != Estado.TROCAR_CHAVE) return daConversa(c, e.conversa);
        return new Intent(c, App.class).setAction(CHAVE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    static PendingIntent abrirConserto(Context c, Estado e) {
        return PendingIntent.getActivity(c, 0, doConserto(c, e), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Guarda o que outro app mandou neste pedido (reaberto pela lista de apps recentes, o pedido já foi atendido). */
    private void receber(Intent i) {
        String quem = i == null || i.getComponent() == null ? "" : i.getComponent().getShortClassName();
        veioDaCamera = daCamera(quem, i);
        if (!quem.equals(".Receber") && !quem.equals(".TextoSelecionado") && !veioDaCamera) return;
        if ((i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        if (chegou != null) chegou.fechar();
        chegou = Recebido.de(this, i, veioDaCamera);
    }

    /** O "Perguntar à IA" da nossa câmera: vem direto a esta tela, que os outros apps não conseguem abrir. */
    private static boolean daCamera(String quem, Intent i) {
        return quem.equals(".App") && Intent.ACTION_SEND.equals(i.getAction());
    }

    private Lugar lugarDe(Intent i) {
        String quem = i == null || i.getComponent() == null ? "" : i.getComponent().getShortClassName();
        switch (quem) {
            case ".AbrirNova": return new Lugar("/chat", "nova");
            case ".AbrirConversas": return new Lugar("/chat", "painel=conversas");
            case ".AbrirMedicina": return new Lugar("/chat", "modo=medicina");
            case ".AbrirCyber": return new Lugar("/chat", "modo=cyber");
            case ".AbrirVoz": return new Lugar("/voz", "");
            case ".AbrirDesign": return new Lugar("/design", "");
            case ".AbrirXadrez": return new Lugar("/xadrez", "");
            case ".AbrirBiblia": return new Lugar("/biblia", "");
            case ".AbrirTreino": return new Lugar("/treino", "");
            case ".AbrirMusica": return new Lugar("/musica", "");
            case ".AbrirDia": return new Lugar("/dia", "");
            case ".AbrirAutomacoes": return new Lugar("/automacoes", "");
            // v0.115.0: o "Compartilhar" e o texto selecionado de outro app: o que veio fica em `chegou`, e só o chat mostra
            case ".Receber":
            case ".TextoSelecionado": return new Lugar("/chat", chegou == null ? "" : "recebido", chegou == null);
            default: break;
        }
        if (daCamera(quem, i)) return new Lugar("/chat", chegou == null ? "" : "recebido", chegou == null);
        // só o widget e o painel dele pedem uma conversa (o id só passa neste formato) ou a página da chave
        if (quem.equals(".App") && CHAVE.equals(i.getAction())) return Escolhas.noTermux(this) ? new Lugar("/chaves", "") : new Lugar("/web", "chave");
        if (!quem.equals(".App") || !CONVERSA.equals(i.getAction())) return new Lugar("/chat", "", true);
        String c = i.getStringExtra("conversa");
        return new Lugar("/chat", c != null && CONVERSA_OK.matcher(c).matches() ? "c=" + c : "");
    }

    @Override
    protected void attachBaseContext(android.content.Context base) {
        super.attachBaseContext(Escolhas.comTema(base)); // o tema que a pessoa escolheu nas páginas
    }

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        setContentView(R.layout.app);
        raiz = findViewById(R.id.raiz);
        painel = findViewById(R.id.painel);
        abrindo = findViewById(R.id.abrindo);
        salvo = findViewById(R.id.salvo);
        ponte = new Ponte(this);
        leitor = new Leitor(this, this);
        escuta = new Escuta(this, this);
        arquivos = new Arquivos(this);
        arquivos.limpar();
        galeria = new Galeria(this);
        galeria.limpar();
        pintarComoOApp();
        botao(R.id.painel_tentar, new Runnable() {
            @Override
            public void run() {
                abrir(lugar);
            }
        });
        botao(R.id.painel_consertar, new Runnable() {
            @Override
            public void run() {
                consertar();
            }
        });
        botao(R.id.painel_app, new Runnable() {
            @Override
            public void run() {
                Escolhas.noTermux(App.this, false);
                Conversa.trocouDeLugar(App.this);
                abrir(lugar);
            }
        });
        botao(R.id.painel_comando, new Runnable() {
            @Override
            public void run() {
                if (falha != null) copiar(falha.comando);
                avisar(getString(R.string.copiado));
            }
        });
        if (guardado == null) receber(getIntent());
        Lugar l = lugarDe(getIntent());
        if (guardado != null && guardado.getString("caminho", "").matches("/[a-z]{0,20}")) {
            l = new Lugar(guardado.getString("caminho"), "");
        }
        abrir(l);
    }

    private void botao(int id, final Runnable fazer) {
        findViewById(id).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                fazer.run();
            }
        });
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        receber(i);
        Lugar l = lugarDe(i);
        if (l.soTrazer || (l.parte.isEmpty() && web != null && l.caminho.equals(caminhoAberto()))) return;
        abrir(l);
    }

    @Override
    protected void onResume() {
        super.onResume();
        // a pessoa trocou, em "App e widget", onde a IA roda
        if (lugar != null && noTermux != Escolhas.noTermux(this)) abrir(new Lugar("/chat", ""));
        else if (falha != null && Falha.PERMISSAO.equals(falha.conserto) && Termux.temPermissao(this)) abrir(lugar);
        else if (ponte.aberta()) contarEstado();
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (!isChangingConfigurations()) Conversa.voltouDoApp(this);
    }

    @Override
    protected void onSaveInstanceState(Bundle b) {
        super.onSaveInstanceState(b);
        String c = caminhoAberto();
        b.putString("caminho", c.isEmpty() ? lugar.caminho : c);
    }

    @Override
    protected void onDestroy() {
        Site.parar();
        tela.removeCallbacksAndMessages(null);
        escuta.cancelar();
        leitor.fechar();
        fecharWeb();
        if (chegou != null) chegou.fechar();
        if (entregue != null) entregue.fechar();
        super.onDestroy();
    }

    private String caminhoAberto() {
        String u = web == null ? null : web.getUrl();
        String c = u == null || !u.startsWith(base + "/") ? null : Uri.parse(u).getPath();
        return c == null ? "" : c;
    }

    private void abrir(Lugar l) {
        lugar = l;
        falha = null;
        boolean termux = Escolhas.noTermux(this);
        if (termux != noTermux || web == null) limparHistorico = true;
        noTermux = termux;
        if (termux) {
            mostrarPainel(getString(R.string.ligando), getString(R.string.ligando_texto), null);
            Site.ligar(this, this);
            return;
        }
        Site.parar();
        base = Paginas.ORIGEM;
        chaveDoSite = "";
        carregar(l.caminho, l.parte);
    }

    @Override
    public void ligado(String endereco, String chave) {
        base = endereco;
        chaveDoSite = chave;
        // no gemini-code, o modo voz é a página principal
        carregar(lugar.caminho.equals("/voz") ? "/" : lugar.caminho.equals("/web") ? "/chaves" : lugar.caminho, lugar.parte);
    }

    @Override
    public void naoLigou(Falha f) {
        falha = f;
        mostrarPainel(getString(R.string.nao_ligou), f.texto, f);
    }

    private void carregar(String caminho, String parte) {
        if (web == null && !criarWeb()) return;
        painel.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        String chave = chaveDoSite.isEmpty() ? "" : "t=" + chaveDoSite;
        String depois = chave + (chave.isEmpty() || parte.isEmpty() ? "" : "&") + parte;
        web.loadUrl(base + caminho + (depois.isEmpty() ? "" : "#" + depois));
    }

    // ------------------------------------------------------------------------------------------------------------
    // O aviso por cima de tudo: ligando o Termux, ou o que deu errado e o conserto
    // ------------------------------------------------------------------------------------------------------------

    private void mostrarPainel(String titulo, String texto, Falha f) {
        ((TextView) findViewById(R.id.painel_titulo)).setText(titulo);
        ((TextView) findViewById(R.id.painel_texto)).setText(texto);
        findViewById(R.id.painel_girando).setVisibility(f == null ? View.VISIBLE : View.GONE);
        findViewById(R.id.painel_tentar).setVisibility(f == null ? View.GONE : View.VISIBLE);
        TextView comando = findViewById(R.id.painel_comando);
        comando.setVisibility(f == null || f.comando.isEmpty() ? View.GONE : View.VISIBLE);
        comando.setText(f == null ? "" : f.comando);
        TextView conserto = findViewById(R.id.painel_consertar);
        conserto.setVisibility(f == null || f.conserto.isEmpty() ? View.GONE : View.VISIBLE);
        if (f != null) conserto.setText(Falha.INSTALAR_TERMUX.equals(f.conserto) ? R.string.instalar_termux : Falha.PERMISSAO.equals(f.conserto) ? R.string.dar_permissao : R.string.abrir_termux);
        painel.setVisibility(View.VISIBLE);
        if (web != null) web.setVisibility(View.INVISIBLE);
        pintarComoOApp();
    }

    private void consertar() {
        if (falha == null) return;
        if (Falha.PERMISSAO.equals(falha.conserto)) {
            requestPermissions(new String[] { Termux.PERMISSAO }, PEDIR_TERMUX);
            return;
        }
        if (Falha.INSTALAR_TERMUX.equals(falha.conserto)) {
            abrirFora(Uri.parse("https://f-droid.org/packages/com.termux/"));
            return;
        }
        if (!falha.comando.isEmpty()) copiar(falha.comando);
        Intent i = Termux.abrir(this);
        if (i != null) startActivity(i);
    }

    // ------------------------------------------------------------------------------------------------------------
    // O navegador interno
    // ------------------------------------------------------------------------------------------------------------

    private boolean criarWeb() {
        try {
            web = new WebView(this);
            Navegador.preparar(web);
            web.setWebViewClient(new Cliente(Paginas.de(this)));
            web.setWebChromeClient(new Janela());
        } catch (RuntimeException e) { // o WebView está sendo atualizado, ou o aparelho não tem
            web = null;
            falha = new Falha("sem-navegador", getString(R.string.sem_navegador), Falha.NADA, "");
            mostrarPainel(getString(R.string.nao_abriu), falha.texto, falha);
            return false;
        }
        web.setBackgroundColor(cor(R.color.fundo));
        raiz.addView(web, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        abrindo.setVisibility(View.VISIBLE);
        tela.postDelayed(new Runnable() {
            @Override
            public void run() {
                findViewById(R.id.abrindo_girando).setVisibility(View.VISIBLE);
            }
        }, 2500);
        return true;
    }

    /** A página já está pronta: o símbolo sai quando ela estiver mesmo desenhada. */
    private void apareceu(WebView w) {
        if (abrindo.getVisibility() != View.VISIBLE) return;
        w.postVisualStateCallback(0, new WebView.VisualStateCallback() {
            @Override
            public void onComplete(long pedido) {
                abrindo.setVisibility(View.GONE);
            }
        });
    }

    private void fecharWeb() {
        ponte.fechar();
        if (web == null) return;
        raiz.removeView(web);
        web.destroy();
        web = null;
    }

    /** Uma página nossa: das que vêm no app, ou do gemini-code ligado neste aparelho. */
    private boolean ehNossa(Uri u) {
        if (u == null) return false;
        return noTermux ? !base.equals(Paginas.ORIGEM) && u.toString().startsWith(base + "/") : Paginas.ehNosso(u);
    }

    private final class Cliente extends WebViewClient {
        private final Paginas paginas;

        Cliente(Paginas paginas) {
            this.paginas = paginas;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
            return paginas.responder(r);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
            if (ehNossa(r.getUrl())) return false;
            if (r.isForMainFrame()) abrirFora(r.getUrl());
            return true; // nem a prévia do criador de sites sai da página dela
        }

        @Override
        public void onPageStarted(WebView w, String endereco, android.graphics.Bitmap icone) {
            // a página de antes foi embora: a voz, o microfone, a tela acesa e os arquivos dela também
            ponte.fechar();
            leitor.calar();
            escuta.cancelar();
            arquivos.limpar();
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }

        @Override
        public void onPageFinished(WebView w, String endereco) {
            if (!ehNossa(Uri.parse(endereco))) return;
            if (limparHistorico) w.clearHistory();
            limparHistorico = false;
            if (!ponte.aberta()) ponte.abrir(w, base);
            apareceu(w);
        }

        @Override
        public void onReceivedError(WebView w, WebResourceRequest r, WebResourceError e) {
            if (!r.isForMainFrame()) return;
            // só acontece com o site do Termux (as páginas do app não dependem de rede): ele parou
            naoLigou(new Falha("parou", getString(R.string.termux_parou), Falha.ABRIR_TERMUX, ""));
        }

        @Override
        public boolean onRenderProcessGone(WebView w, RenderProcessGoneDetail d) {
            // o Android fechou o navegador interno para poupar memória (ou ele caiu): abre a mesma página de novo
            String caminho = caminhoAberto();
            sairDaTelaCheia();
            fecharWeb();
            limparHistorico = true;
            abrir(new Lugar(caminho.isEmpty() ? lugar.caminho : caminho, ""));
            return true;
        }
    }

    private final class Janela extends WebChromeClient {
        /** A câmera e os vídeos antes da primeira imagem: nada, em vez do desenho cinza que o Android põe sozinho. */
        @Override
        public Bitmap getDefaultVideoPoster() {
            return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
        }

        @Override
        public boolean onJsAlert(WebView w, String endereco, String texto, final JsResult r) {
            return perguntarNaTela(texto, r, false);
        }

        @Override
        public boolean onJsConfirm(WebView w, String endereco, String texto, JsResult r) {
            return perguntarNaTela(texto, r, true);
        }

        @Override
        public void onShowCustomView(View v, CustomViewCallback sair) {
            if (cheia != null) {
                sair.onCustomViewHidden();
                return;
            }
            cheia = v;
            sairDaCheia = sair;
            raiz.addView(v, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            barrasDoSistema(false);
        }

        @Override
        public void onHideCustomView() {
            sairDaTelaCheia();
        }

        @Override
        public void onPermissionRequest(final PermissionRequest r) {
            // o microfone (a voz ao vivo, a gravação do estúdio de música) e a câmera (a voz ao vivo, o avatar), e só
            // para uma página nossa; mais nada
            final boolean[] quer = new boolean[2]; // o microfone, a câmera
            boolean outra = false;
            for (String o : r.getResources()) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(o)) quer[0] = true;
                else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(o)) quer[1] = true;
                else outra = true;
            }
            if (outra || !(quer[0] || quer[1]) || !ehNossa(Uri.parse(r.getOrigin().toString().replaceAll("/?$", "/")))) {
                r.deny();
                return;
            }
            final Runnable nao = new Runnable() {
                @Override
                public void run() {
                    r.deny();
                }
            };
            final Runnable daCamera = new Runnable() {
                @Override
                public void run() {
                    if (quer[1]) camera(r);
                    else r.grant(r.getResources());
                }
            };
            if (quer[0]) microfone(daCamera, nao);
            else daCamera.run();
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest r) {
            if (r == pedidoDaCamera) pedidoDaCamera = null; // a página foi embora antes da resposta
        }

        @Override
        public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> pronto, FileChooserParams p) {
            return escolher(pronto, p);
        }
    }

    private boolean perguntarNaTela(String texto, final JsResult r, boolean comNao) {
        AlertDialog.Builder b = new AlertDialog.Builder(this).setMessage(texto)
            .setPositiveButton(comNao ? R.string.sim : R.string.ok, new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface d, int qual) {
                    r.confirm();
                }
            })
            .setOnCancelListener(new DialogInterface.OnCancelListener() {
                @Override
                public void onCancel(DialogInterface d) {
                    r.cancel();
                }
            });
        if (comNao) b.setNegativeButton(R.string.cancelar, new DialogInterface.OnClickListener() {
            @Override
            public void onClick(DialogInterface d, int qual) {
                r.cancel();
            }
        });
        b.show();
        return true;
    }

    private void sairDaTelaCheia() {
        if (cheia == null) return;
        raiz.removeView(cheia);
        cheia = null;
        barrasDoSistema(true);
        WebChromeClient.CustomViewCallback s = sairDaCheia;
        sairDaCheia = null;
        if (s != null) s.onCustomViewHidden();
    }

    @SuppressWarnings("deprecation") // funciona em todos os Androids que o app aceita
    private void barrasDoSistema(boolean mostrar) {
        getWindow().getDecorView().setSystemUiVisibility(mostrar ? 0 : View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        if (mostrar) pintarBarras(corDeCima, corDeBaixo);
    }

    private int corDeCima = Color.BLACK;
    private int corDeBaixo = Color.BLACK;

    private static boolean ehClara(int cor) {
        return Color.red(cor) * 299 + Color.green(cor) * 587 + Color.blue(cor) * 114 > 150000;
    }

    /** As barras do sistema da cor da página em cada ponta, com os ícones claros ou escuros conforme o fundo. */
    @SuppressWarnings("deprecation")
    private void pintarBarras(int topo, int embaixo) {
        corDeCima = topo;
        corDeBaixo = embaixo;
        Window j = getWindow();
        j.setStatusBarColor(topo);
        // antes do Android 8 não há ícones escuros na barra de baixo: ela fica preta com um fundo claro
        boolean escuros = Build.VERSION.SDK_INT >= 26;
        j.setNavigationBarColor(ehClara(embaixo) && !escuros ? Color.BLACK : embaixo);
        int bits = ehClara(topo) ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : 0;
        if (ehClara(embaixo) && escuros) bits |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        if (cheia == null) j.getDecorView().setSystemUiVisibility(bits);
    }

    private void pintarComoOApp() {
        pintarBarras(cor(R.color.fundo), cor(R.color.fundo));
    }

    /** Uma cor das telas do app no tema de agora: o que a pessoa escolheu nas páginas ou, sem escolha, o do aparelho. */
    private int cor(int qual) {
        return Escolhas.comTema(getApplicationContext()).getColor(qual);
    }

    @Override
    public void onConfigurationChanged(Configuration nova) {
        super.onConfigurationChanged(nova);
        vestir();
    }

    /** O tema claro ou escuro mudou: as telas do próprio app se pintam de novo (as páginas mudam sozinhas). */
    private void vestir() {
        raiz.setBackgroundColor(cor(R.color.fundo));
        if (web != null) web.setBackgroundColor(cor(R.color.fundo));
        painel.setBackgroundColor(cor(R.color.fundo));
        abrindo.setBackgroundColor(cor(R.color.fundo));
        ((TextView) findViewById(R.id.painel_titulo)).setTextColor(cor(R.color.texto));
        ((TextView) findViewById(R.id.painel_texto)).setTextColor(cor(R.color.texto_2));
        if (painel.getVisibility() == View.VISIBLE) pintarComoOApp();
    }

    /** Um link para fora do app abre no aplicativo dele (o navegador, o telefone, o e-mail). */
    private void abrirFora(Uri u) {
        String s = u.getScheme() == null ? "" : u.getScheme().toLowerCase(java.util.Locale.ROOT);
        Intent i;
        if (s.equals("https") || s.equals("http")) i = new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE);
        else if (s.equals("tel")) i = new Intent(Intent.ACTION_DIAL, u);
        else if (s.equals("sms") || s.equals("mailto")) i = new Intent(Intent.ACTION_SENDTO, u);
        else if (s.equals("intent") && u.toString().equals("intent:#Intent;package=com.termux;end")) i = Termux.abrir(this);
        else return;
        try {
            if (i != null) startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException | SecurityException e) {
            avisar(getString(R.string.sem_app_para_isso));
        }
    }

    // ------------------------------------------------------------------------------------------------------------
    // O "voltar"
    // ------------------------------------------------------------------------------------------------------------

    @Override
    @SuppressWarnings("deprecation") // o jeito sem biblioteca de fora, que vale em todos os Androids que o app aceita
    public void onBackPressed() {
        if (cheia != null) {
            sairDaTelaCheia();
            return;
        }
        Runnable sair = new Runnable() {
            @Override
            public void run() {
                if (web != null && painel.getVisibility() != View.VISIBLE && web.canGoBack()) web.goBack();
                else if (veioDaCamera) {
                    veioDaCamera = false;
                    startActivity(new Intent(App.this, CameraNativa.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)); // a conversa fica como está
                } else moveTaskToBack(true); // como os outros apps: fica aberto atrás, na mesma página
            }
        };
        if (painel.getVisibility() == View.VISIBLE || !ponte.voltar(sair)) sair.run();
    }

    // ------------------------------------------------------------------------------------------------------------
    // O que a página pede (app-ponte.js)
    // ------------------------------------------------------------------------------------------------------------

    @Override
    public void pronta(String caminho) {
        contarEstado();
    }

    private void contarEstado() {
        boolean podeWidget = Build.VERSION.SDK_INT >= 26 && android.appwidget.AppWidgetManager.getInstance(this).isRequestPinAppWidgetSupported();
        ponte.evento("estado", "modo", noTermux ? "termux" : "app", "termux", Termux.instalado(this), "podeWidget", podeWidget);
    }

    private static float numero(JSONObject d, String nome, double min, double max) {
        double v = d.optDouble(nome, 1);
        return (float) (Double.isNaN(v) ? 1 : Math.max(min, Math.min(max, v)));
    }

    @Override
    public void pediu(String acao, final int id, final JSONObject d) {
        switch (acao) {
            case "vozes":
                leitor.vozes(new Leitor.Vozes() {
                    @Override
                    public void prontas(List<Voice> vozes, Voice padrao) {
                        JSONArray l = new JSONArray();
                        for (Voice v : vozes) {
                            l.put(Ponte.json("nome", v.getName(), "idioma", v.getLocale().toLanguageTag(), "local", !v.isNetworkConnectionRequired(),
                                "padrao", padrao != null && v.getName().equals(padrao.getName())));
                        }
                        ponte.ok(id, "vozes", l);
                    }
                });
                break;
            case "falar":
                leitor.falar(d.optInt("fala"), d.optString("texto"), d.optString("idioma", "pt-BR"), d.optString("voz"),
                    numero(d, "velocidade", 0.3, 3), numero(d, "tom", 0.3, 2), numero(d, "volume", 0, 1));
                break;
            case "calar":
                leitor.calar();
                break;
            case "microfone":
                microfone(new Runnable() {
                    @Override
                    public void run() {
                        ponte.ok(id);
                    }
                }, new Runnable() {
                    @Override
                    public void run() {
                        ponte.erro(id, getString(R.string.sem_microfone), "app-sem-microfone");
                    }
                });
                break;
            case "ouvir":
                final int voz = d.optInt("voz");
                microfone(new Runnable() {
                    @Override
                    public void run() {
                        escuta.comecar(voz, d.optString("idioma", "pt-BR"), d.optBoolean("parciais"));
                    }
                }, new Runnable() {
                    @Override
                    public void run() {
                        escuta(voz, "erro", "app-sem-microfone");
                    }
                });
                break;
            case "parar-ouvir":
                escuta.parar(d.optInt("voz"));
                break;
            case "cancelar-ouvir":
                escuta.cancelar();
                break;
            case "tela-acesa":
                if (d.optBoolean("sim")) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                break;
            case "cor":
                String topo = d.optString("topo");
                String embaixo = d.optString("base");
                if (COR_OK.matcher(topo).matches() && COR_OK.matcher(embaixo).matches() && painel.getVisibility() != View.VISIBLE) {
                    pintarBarras(Color.parseColor(topo), Color.parseColor(embaixo));
                }
                break;
            case "tema": // claro, escuro ou o do aparelho: a escolha da pessoa na página vale nas telas do app também
                if (!Escolhas.tema(this).equals(d.optString("tema"))) {
                    Escolhas.tema(this, d.optString("tema"));
                    vestir();
                }
                break;
            case "copiar":
                copiar(d.optString("texto"));
                ponte.ok(id);
                break;
            case "compartilhar":
                compartilhar(id, d);
                break;
            case "recebido":
                if (chegou == null) {
                    ponte.ok(id, "tem", false);
                    break;
                }
                if (entregue != null) entregue.fechar();
                entregue = chegou;
                chegou = null; // uma vez só: recarregar a página não traz de novo
                entregue.contar(responderRecebido(id));
                break;
            case "recebido-parte":
                if (entregue == null) ponte.erro(id, "não há mais nada para ler", "arquivo");
                else entregue.parte(d.optInt("arquivo", -1), responderRecebido(id));
                break;
            case "aviso":
                avisar(d.optString("texto"));
                break;
            case "arquivo":
                receberArquivo(id, d);
                break;
            case "arquivo-parte":
                arquivos.parte(d.optInt("arquivo"), d.optString("dados"), responder(id));
                break;
            case "arquivo-fim":
                salvar(id, d.optInt("arquivo"));
                break;
            case "arquivo-desistir":
                arquivos.desistir(d.optInt("arquivo"));
                break;
            case "ajustes":
                startActivity(new Intent(this, Ajustes.class));
                break;
            case "por-widget":
                if (!Widget.fixar(this)) startActivity(new Intent(this, Ajustes.class));
                break;
            case "religar":
                if (noTermux) abrir(lugar);
                break;
            default:
                ponte.erro(id, "o app não conhece esse pedido (atualize o app)", "desconhecido");
                break;
        }
    }

    @Override
    public void fala(int id, String tipo, int em, String codigo) {
        ponte.evento("fala", "fala", id, "tipo", tipo, "em", em, "codigo", codigo);
    }

    @Override
    public void escuta(int id, String tipo, String texto) {
        boolean erro = tipo.equals("erro");
        ponte.evento("voz", "voz", id, "tipo", tipo, erro ? "codigo" : "texto", texto);
    }

    private void microfone(Runnable sim, Runnable nao) {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            sim.run();
            return;
        }
        comMicrofone.add(sim);
        semMicrofone.add(nao);
        if (comMicrofone.size() == 1) requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, PEDIR_MICROFONE);
    }

    /** A câmera para a página que está na tela (quem liga e desliga é a pessoa, na página). */
    private void camera(PermissionRequest r) {
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            r.grant(r.getResources());
            return;
        }
        if (pedidoDaCamera != null) pedidoDaCamera.deny();
        pedidoDaCamera = r;
        requestPermissions(new String[] { Manifest.permission.CAMERA }, PEDIR_CAMERA);
    }

    @Override
    public void onRequestPermissionsResult(int pedido, String[] permissoes, int[] r) {
        boolean deu = r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED;
        if (pedido == PEDIR_MICROFONE) {
            List<Runnable> agora = new ArrayList<>(deu ? comMicrofone : semMicrofone);
            comMicrofone.clear();
            semMicrofone.clear();
            for (Runnable x : agora) x.run();
        } else if (pedido == PEDIR_CAMERA) {
            PermissionRequest da = pedidoDaCamera;
            pedidoDaCamera = null;
            if (da != null && deu) da.grant(da.getResources());
            else if (da != null) da.deny();
        } else if (pedido == PEDIR_TERMUX) {
            if (deu) abrir(lugar);
            else abrirPermissoes(this); // o Android não pergunta mais: a pessoa dá na tela do app
        }
    }

    static void abrirPermissoes(Activity a) {
        a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", a.getPackageName(), null)));
    }

    private void copiar(String texto) {
        ClipboardManager area = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        area.setPrimaryClip(ClipData.newPlainText("Gemini Code", texto));
    }

    private void compartilhar(Intent i) {
        startActivity(outrosApps(this, i));
    }

    /** A lista de quem recebe, sem o próprio Gemini Code (que também recebe, mas de outros apps). */
    static Intent outrosApps(Context c, Intent i) {
        return Intent.createChooser(i, null).putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, new ComponentName[] { new ComponentName(c, c.getPackageName() + ".Receber") });
    }

    /** v0.115.0: uma foto ou um vídeo da Gemini Câmera na bandeja do chat, pela mesma porta do que chega de outro app. */
    static Intent perguntarSobre(Context c, Uri onde, String tipo) {
        return new Intent(c, App.class).setAction(Intent.ACTION_SEND).setType(tipo).putExtra(Intent.EXTRA_STREAM, onde);
    }

    /** O que a página manda para outro app: um texto, arquivos ou os dois (v0.115.0). */
    private void compartilhar(final int id, JSONObject d) {
        final String texto = d.optString("texto");
        JSONArray passados = d.optJSONArray("arquivos");
        if (passados == null || passados.length() == 0) {
            compartilhar(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, texto));
            ponte.ok(id);
            return;
        }
        List<Integer> ids = new ArrayList<>();
        for (int i = 0; i < passados.length(); i++) ids.add(passados.optInt(i));
        arquivos.paraOutroApp(ids, new Arquivos.Prontos() {
            @Override
            public void prontos(ArrayList<Uri> onde, String tipo) {
                if (onde == null) {
                    ponte.erro(id, "não deu para preparar o arquivo (falta espaço no aparelho?)", "arquivo");
                    return;
                }
                Intent i = new Intent(onde.size() > 1 ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND).setType(tipo).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                if (onde.size() > 1) i.putParcelableArrayListExtra(Intent.EXTRA_STREAM, onde);
                else i.putExtra(Intent.EXTRA_STREAM, onde.get(0));
                if (!texto.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, texto);
                ClipData licenca = ClipData.newRawUri("", onde.get(0)); // a licença vai junto mesmo por dentro da escolha
                for (int k = 1; k < onde.size(); k++) licenca.addItem(new ClipData.Item(onde.get(k)));
                i.setClipData(licenca);
                compartilhar(i);
                ponte.ok(id);
            }
        });
    }

    private Recebido.Pronto responderRecebido(final int id) {
        return new Recebido.Pronto() {
            @Override
            public void pronto(JSONObject d) {
                if (d == null) ponte.erro(id, "o outro app não deixou ler o arquivo", "arquivo");
                else ponte.ok(id, d);
            }
        };
    }

    private void avisar(String texto) {
        Toast.makeText(getApplicationContext(), texto, Toast.LENGTH_LONG).show();
    }

    // ------------------------------------------------------------------------------------------------------------
    // Baixar um arquivo da página
    // ------------------------------------------------------------------------------------------------------------

    private Arquivos.Fim responder(final int id) {
        return new Arquivos.Fim() {
            @Override
            public void fim(Uri onde, String nome, String tipo, String erro) {
                if (erro == null) ponte.ok(id);
                else ponte.erro(id, erro, "arquivo");
            }
        };
    }

    private void receberArquivo(final int id, JSONObject d) {
        final int[] arquivo = new int[1];
        arquivo[0] = arquivos.comecar(d.optString("nome"), d.optString("tipo"), d.optLong("tamanho", -1), new Arquivos.Fim() {
            @Override
            public void fim(Uri onde, String nome, String tipo, String erro) {
                if (erro == null) ponte.ok(id, "arquivo", arquivo[0]);
                else ponte.erro(id, erro, "arquivo");
            }
        });
    }

    private int salvando;

    private void salvar(final int id, int arquivo) {
        arquivos.fim(arquivo, new Arquivos.Fim() {
            @Override
            @SuppressWarnings("deprecation")
            public void fim(Uri onde, String nome, String tipo, String erro) {
                if (erro != null) ponte.erro(id, erro, "arquivo");
                else if (onde != null) {
                    ponte.ok(id);
                    mostrarSalvo(onde, nome, tipo);
                } else { // Android 9 ou anterior
                    salvando = id;
                    try {
                        startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(tipo).putExtra(Intent.EXTRA_TITLE, nome), ONDE_SALVAR);
                    } catch (ActivityNotFoundException e) {
                        escolheuOnde(null);
                    }
                }
            }
        });
    }

    private void escolheuOnde(Uri onde) {
        final int id = salvando;
        arquivos.escolheu(onde, new Arquivos.Fim() {
            @Override
            public void fim(Uri u, String nome, String tipo, String erro) {
                if (erro != null) {
                    ponte.erro(id, erro, erro.equals("cancelado") ? "cancelado" : "arquivo");
                    return;
                }
                ponte.ok(id);
                mostrarSalvo(u, nome, tipo);
            }
        });
    }

    /** A faixa de baixo, por uns segundos: o nome do arquivo, "Abrir" e "Compartilhar". */
    private void mostrarSalvo(final Uri onde, String nome, final String tipo) {
        ((TextView) findViewById(R.id.salvo_nome)).setText(getString(R.string.salvo, nome));
        botao(R.id.salvo_abrir, new Runnable() {
            @Override
            public void run() {
                salvo.setVisibility(View.GONE);
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(onde, tipo).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                } catch (ActivityNotFoundException e) {
                    avisar(getString(R.string.sem_app_para_isso));
                }
            }
        });
        botao(R.id.salvo_compartilhar, new Runnable() {
            @Override
            public void run() {
                salvo.setVisibility(View.GONE);
                compartilhar(new Intent(Intent.ACTION_SEND).setType(tipo).putExtra(Intent.EXTRA_STREAM, onde).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            }
        });
        salvo.setVisibility(View.VISIBLE);
        salvo.announceForAccessibility(getString(R.string.salvo, nome));
        tela.removeCallbacks(esconderSalvo);
        tela.postDelayed(esconderSalvo, 8000);
    }

    private final Runnable esconderSalvo = new Runnable() {
        @Override
        public void run() {
            salvo.setVisibility(View.GONE);
        }
    };

    // ------------------------------------------------------------------------------------------------------------
    // Escolher um arquivo para mandar à página (ou tirar uma foto, ou gravar um vídeo)
    // ------------------------------------------------------------------------------------------------------------

    @SuppressWarnings("deprecation")
    private boolean escolher(ValueCallback<Uri[]> pronto, WebChromeClient.FileChooserParams p) {
        if (escolhendo != null) escolhendo.onReceiveValue(null);
        escolhendo = pronto;
        Set<String> tipos = new LinkedHashSet<>();
        boolean qualquer = false;
        for (String t : p.getAcceptTypes()) {
            for (String um : t.split(",")) {
                String s = um.trim().toLowerCase(java.util.Locale.ROOT);
                if (s.isEmpty()) continue;
                if (s.startsWith(".")) {
                    s = MimeTypeMap.getSingleton().getMimeTypeFromExtension(s.substring(1));
                    // uma extensão que o Android não conhece (.usfm, .design.json): mostra todos os arquivos, e a página confere
                    if (s == null) qualquer = true;
                }
                if (s != null) tipos.add(s);
            }
        }
        foto = null;
        video = null;
        // v0.116.0: só fotos e vídeos (o "Fotos e vídeos" do clipe): no Android 13+, a galeria do próprio Android, em que a pessoa marca
        // várias e o app não vê as outras. A câmera, nesse menu, é outra opção
        boolean galeria = !qualquer && tipos.size() == 2 && tipos.contains("image/*") && tipos.contains("video/*")
            && p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE;
        if (galeria && Build.VERSION.SDK_INT >= 33) {
            try {
                startActivityForResult(new Intent("android.provider.action.PICK_IMAGES").putExtra("android.provider.extra.PICK_IMAGES_MAX", 10), ESCOLHER_ARQUIVO);
                return true;
            } catch (ActivityNotFoundException e) {
                galeria = false; // este Android não tem: a escolha de sempre
            }
        }
        Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(qualquer || tipos.isEmpty() ? "*/*" : tipos.size() == 1 ? tipos.iterator().next() : "*/*")
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE);
        if (!qualquer && tipos.size() > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, tipos.toArray(new String[0]));
        List<Intent> camera = new ArrayList<>();
        foto = tipos.contains("image/*") ? daCamera(MediaStore.ACTION_IMAGE_CAPTURE, "jpg", camera) : null;
        video = tipos.contains("video/*") ? daCamera(MediaStore.ACTION_VIDEO_CAPTURE, "mp4", camera) : null;
        try {
            startActivityForResult(Intent.createChooser(i, getString(R.string.escolher)).putExtra(Intent.EXTRA_INITIAL_INTENTS, camera.toArray(new Intent[0])), ESCOLHER_ARQUIVO);
            return true;
        } catch (ActivityNotFoundException e) {
            escolhendo = null;
            avisar(getString(R.string.sem_app_para_isso));
            return false;
        }
    }

    private Uri daCamera(String acao, String extensao, List<Intent> camera) {
        Intent i = new Intent(acao);
        if (i.resolveActivity(getPackageManager()) == null) return null;
        Uri u = Fotos.nova(this, extensao);
        if (u == null) return null;
        i.putExtra(MediaStore.EXTRA_OUTPUT, u).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(ClipData.newRawUri("", u)); // a licença vai junto mesmo por dentro da escolha
        camera.add(i);
        return u;
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int pedido, int resultado, Intent d) {
        super.onActivityResult(pedido, resultado, d);
        if (pedido == ONDE_SALVAR) escolheuOnde(resultado == RESULT_OK && d != null ? d.getData() : null);
        if (pedido != ESCOLHER_ARQUIVO || escolhendo == null) return;
        List<Uri> l = new ArrayList<>();
        if (resultado == RESULT_OK) {
            ClipData varios = d == null ? null : d.getClipData();
            if (varios != null) for (int i = 0; i < varios.getItemCount(); i++) if (varios.getItemAt(i).getUri() != null) l.add(varios.getItemAt(i).getUri());
            if (l.isEmpty() && d != null && d.getData() != null) l.add(d.getData());
            if (l.isEmpty()) { // da câmera: o arquivo está onde pedimos para gravar
                if (Fotos.gravou(this, foto)) l.add(foto);
                else if (Fotos.gravou(this, video)) l.add(video);
            }
        }
        final ValueCallback<Uri[]> pronto = escolhendo;
        escolhendo = null;
        if (!Galeria.temDela(l)) {
            pronto.onReceiveValue(l.isEmpty() ? null : l.toArray(new Uri[0]));
            return;
        }
        final Runnable demora = new Runnable() { // um vídeo grande leva uns segundos para copiar
            @Override
            public void run() {
                avisar(getString(R.string.preparando));
            }
        };
        tela.postDelayed(demora, 700);
        galeria.copiar(l, new Galeria.Pronto() {
            @Override
            public void pronto(Uri[] onde) {
                tela.removeCallbacks(demora);
                pronto.onReceiveValue(onde);
            }
        });
    }
}
