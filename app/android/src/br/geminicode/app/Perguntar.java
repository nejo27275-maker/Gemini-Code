package br.geminicode.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognizerIntent;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.KeyEvent;
import android.view.LayoutInflater;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.List;

/**
 * O painel da pergunta do widget: sobe de baixo da tela com a conversa (dá para copiar e ouvir), o campo e o
 * microfone. Mandar a pergunta fecha o painel, e a resposta aparece no widget.
 */
public final class Perguntar extends Activity implements Conversa.Ouvinte, Leitor.Ouvinte {
    private static final String FALAR = "br.geminicode.app.FALAR";
    private static final String ESCREVER = "br.geminicode.app.ESCREVER";
    private static final int OUVIR = 1;
    private static final int MAX = 4000; // o mesmo do gemini-code (widget-nucleo.js, MAX_PERGUNTA)

    private EditText campo;
    private LinearLayout falas;
    private ScrollView rolagem;
    private Leitor leitor;
    private TextView botaoOuvir;
    private int lendo;
    private int partes;

    /** O PendingIntent do widget que abre este painel; `falar`: já com o microfone. */
    static PendingIntent abrir(Context c, boolean falar) {
        Intent i = new Intent(c, Perguntar.class).setAction(falar ? FALAR : ESCREVER)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    protected void attachBaseContext(android.content.Context base) {
        super.attachBaseContext(Escolhas.comTema(base)); // o tema que a pessoa escolheu nas páginas
    }

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        setContentView(R.layout.perguntar);
        campo = findViewById(R.id.campo);
        falas = findViewById(R.id.falas);
        rolagem = findViewById(R.id.rolagem);
        findViewById(R.id.fora).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                finish();
            }
        });
        findViewById(R.id.nova).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (!Conversa.agora(Perguntar.this).pensando()) Conversa.comecarOutra(Perguntar.this);
            }
        });
        findViewById(R.id.abrir).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                startActivity(App.daConversa(Perguntar.this, Conversa.agora(Perguntar.this).conversa));
                finish();
            }
        });
        findViewById(R.id.enviar).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                mandar(campo.getText().toString());
            }
        });
        findViewById(R.id.microfone).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                ouvir();
            }
        });
        findViewById(R.id.tentar).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                Estado e = Conversa.agora(Perguntar.this);
                if (e.conserto() == Estado.ESCREVER) {
                    mostrarTeclado();
                    return;
                }
                if (e.conserto() == Estado.TENTAR) Conversa.tentarDeNovo(Perguntar.this);
                else startActivity(App.doConserto(Perguntar.this, e));
                finish();
            }
        });
        campo.setOnEditorActionListener(new TextView.OnEditorActionListener() {
            @Override
            public boolean onEditorAction(TextView v, int acao, KeyEvent tecla) {
                if (acao != EditorInfo.IME_ACTION_SEND) return false;
                mandar(campo.getText().toString());
                return true;
            }
        });
        campo.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int i, int n, int d) { }

            @Override
            public void onTextChanged(CharSequence s, int i, int a, int n) { }

            @Override
            public void afterTextChanged(Editable s) {
                botoes();
            }
        });
        Conversa.ouvir(this, true);
        mudou(Conversa.agora(this).conferirPrazo(System.currentTimeMillis()));
        if (FALAR.equals(getIntent().getAction()) && guardado == null) ouvir();
        else mostrarTeclado();
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        if (FALAR.equals(i.getAction())) ouvir();
    }

    @Override
    protected void onDestroy() {
        Conversa.ouvir(this, false);
        if (leitor != null) leitor.fechar();
        super.onDestroy();
    }

    @SuppressWarnings("deprecation") // ADJUST_RESIZE: do Android 11 em diante há outro jeito, mas este vale em todos
    private void mostrarTeclado() {
        campo.requestFocus();
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE | WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    }

    /** O microfone dá lugar ao "Mandar" quando há o que mandar; enquanto a IA pensa, nenhum dos dois manda outra. */
    private void botoes() {
        boolean tem = !campo.getText().toString().trim().isEmpty();
        boolean pensando = Conversa.agora(this).pensando();
        View enviar = findViewById(R.id.enviar);
        View mic = findViewById(R.id.microfone);
        enviar.setVisibility(tem || !temMicrofone() ? View.VISIBLE : View.GONE);
        mic.setVisibility(tem || !temMicrofone() ? View.GONE : View.VISIBLE);
        enviar.setEnabled(tem && !pensando);
        enviar.setAlpha(tem && !pensando ? 1f : 0.4f);
        mic.setEnabled(!pensando);
        mic.setAlpha(pensando ? 0.4f : 1f);
    }

    private static Intent pedidoDeFala() {
        return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR");
    }

    private boolean temMicrofone() {
        return pedidoDeFala().resolveActivity(getPackageManager()) != null;
    }

    @SuppressWarnings("deprecation") // o jeito sem biblioteca de fora de esperar a tela de outro app
    private void ouvir() {
        if (Conversa.agora(this).pensando()) return;
        try {
            startActivityForResult(pedidoDeFala().putExtra(RecognizerIntent.EXTRA_PROMPT, getString(R.string.pode_falar)), OUVIR);
        } catch (ActivityNotFoundException e) {
            avisar(getString(R.string.sem_reconhecimento));
            mostrarTeclado();
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int pedido, int resultado, Intent dados) {
        super.onActivityResult(pedido, resultado, dados);
        if (pedido != OUVIR) return;
        ArrayList<String> l = resultado == RESULT_OK && dados != null ? dados.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        if (l != null && !l.isEmpty() && l.get(0) != null && !l.get(0).trim().isEmpty()) mandar(l.get(0));
        else mostrarTeclado();
    }

    private void mandar(String texto) {
        String t = texto.trim();
        if (t.isEmpty() || Conversa.agora(this).pensando()) return;
        if (t.length() > MAX) {
            avisar(getString(R.string.pergunta_longa));
            return;
        }
        campo.setText("");
        Conversa.perguntar(getApplicationContext(), t);
        // sem um widget na tela (o painel veio de um atalho), a resposta aparece aqui mesmo
        if (Widget.existe(this)) finish();
    }

    @Override
    public void mudou(Estado e) {
        falas.removeAllViews();
        LayoutInflater inflar = getLayoutInflater();
        for (Bloco.Fala f : e.falas) {
            TextView v = (TextView) inflar.inflate(f.minha ? R.layout.painel_voce : R.layout.painel_ia, falas, false);
            v.setText(Widget.texto(f));
            falas.addView(v);
        }
        boolean respondeu = e.situacao == Estado.PARADO && e.temConversa() && !e.falas.get(e.falas.size() - 1).minha;
        if (respondeu) falas.addView(acoes(e.falas.get(e.falas.size() - 1)));
        findViewById(R.id.rolagem).setVisibility(e.temConversa() ? View.VISIBLE : View.GONE);
        findViewById(R.id.pensando).setVisibility(e.pensando() ? View.VISIBLE : View.GONE);
        findViewById(R.id.erro).setVisibility(e.situacao == Estado.ERRO ? View.VISIBLE : View.GONE);
        ((TextView) findViewById(R.id.erro_texto)).setText(e.problema);
        ((TextView) findViewById(R.id.tentar)).setText(Widget.rotulo(e.conserto()));
        findViewById(R.id.nova).setVisibility(e.temConversa() && !e.pensando() ? View.VISIBLE : View.GONE);
        botoes();
        irParaAUltima();
    }

    private void irParaAUltima() {
        rolagem.post(new Runnable() {
            @Override
            public void run() {
                int i = Widget.ultimaPergunta(Conversa.agora(Perguntar.this));
                if (i < falas.getChildCount()) rolagem.scrollTo(0, falas.getChildAt(i).getTop());
            }
        });
    }

    /** Copiar, Ouvir e Compartilhar, embaixo da última resposta. */
    private View acoes(Bloco.Fala f) {
        final String texto = Marcado.ler(f.cru).texto;
        View v = getLayoutInflater().inflate(R.layout.painel_acoes, falas, false);
        v.findViewById(R.id.copiar).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View b) {
                ClipboardManager area = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                area.setPrimaryClip(ClipData.newPlainText("Gemini Code", texto));
                if (Build.VERSION.SDK_INT < 33) avisar(getString(R.string.copiado)); // do 13 em diante, o Android já avisa
            }
        });
        v.findViewById(R.id.compartilhar).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View b) {
                startActivity(App.outrosApps(Perguntar.this, new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, texto)));
            }
        });
        botaoOuvir = v.findViewById(R.id.ouvir);
        botaoOuvir.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View b) {
                ler(texto);
            }
        });
        return v;
    }

    private void ler(String texto) {
        if (leitor == null) leitor = new Leitor(this, this);
        if (lendo > 0) {
            leitor.calar();
            pararDeLer();
            return;
        }
        List<String> l = pedacos(texto);
        partes = l.size();
        lendo = 1;
        botaoOuvir.setText(R.string.parar);
        for (int i = 0; i < l.size(); i++) leitor.falar(i + 1, l.get(i), "pt-BR", "", 1f, 1f, 1f);
    }

    private void pararDeLer() {
        lendo = 0;
        if (botaoOuvir != null) botaoOuvir.setText(R.string.ouvir);
    }

    /** O leitor aceita até 4000 letras por vez: corta no fim de uma frase. */
    static List<String> pedacos(String texto) {
        List<String> l = new ArrayList<>();
        String t = texto.trim();
        while (t.length() > 3000) {
            int corte = Math.max(t.lastIndexOf('\n', 3000), t.lastIndexOf(". ", 3000) + 1);
            if (corte < 500) corte = 3000;
            l.add(t.substring(0, corte));
            t = t.substring(corte).trim();
        }
        if (!t.isEmpty()) l.add(t);
        return l;
    }

    @Override
    public void fala(int id, String tipo, int em, String codigo) {
        if (tipo.equals("erro") && lendo > 0) {
            pararDeLer();
            avisar(getString(R.string.sem_voz));
        } else if (tipo.equals("fim") && id == partes) pararDeLer();
    }

    private void avisar(String texto) {
        Toast.makeText(getApplicationContext(), texto, Toast.LENGTH_LONG).show();
    }
}
