package br.geminicode.app;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.Parcelable;
import android.provider.OpenableColumns;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * v0.115.0: o que outro app mandou: "Compartilhar" › Gemini Code (um texto, fotos, áudios, vídeos, documentos) ou um texto
 * selecionado › "Perguntar ao Gemini Code". Fica aqui até a página do chat pegar, uma vez: ela põe na caixa de mensagem e
 * na bandeja, e quem manda para a IA é a pessoa.
 *
 * Tudo isto é de fora: vale só o endereço content: de outro app (um app mal-intencionado não faz este ler os próprios
 * arquivos), com limite de quantos, de tamanho e de texto, e ler acontece fora da tela.
 */
final class Recebido {
    static final int MAX_ARQUIVOS = 10; // como na mensagem do chat
    static final int MAX_TEXTO = 500000;
    static final long MAX_BYTES = 300L * 1024 * 1024; // todos juntos
    private static final int PARTE = 384 * 1024; // múltiplo de 3: os pedaços em base64 não levam enchimento no meio

    interface Pronto {
        /** `d` null: deu errado (o outro app apagou, ou tirou a licença). */
        void pronto(JSONObject d);
    }

    private final Handler tela = new Handler(Looper.getMainLooper());
    private final ExecutorService fila = Executors.newSingleThreadExecutor();
    private final Context contexto;
    private final String texto;
    private final List<Uri> onde;
    private final int fora;
    private final boolean daqui; // da nossa câmera, e não de outro app
    private int lendo = -1; // só na fila, como os três de baixo
    private InputStream entrada;
    private long lidos;

    private Recebido(Context contexto, String texto, List<Uri> onde, int fora, boolean daqui) {
        this.contexto = contexto.getApplicationContext();
        this.texto = texto;
        this.onde = onde;
        this.fora = fora;
        this.daqui = daqui;
    }

    /** O que veio neste pedido, ou null se não veio nada. */
    static Recebido de(Context c, Intent i, boolean daqui) {
        String acao = i.getAction();
        // (os extras são de fora: um tipo errado, ou uma classe que este app não tem, lança um erro)
        try {
            List<Uri> onde = new ArrayList<>();
            String texto;
            int fora = 0;
            if (Intent.ACTION_PROCESS_TEXT.equals(acao)) texto = juntar(i.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT), null);
            else if (Intent.ACTION_SEND.equals(acao) || Intent.ACTION_SEND_MULTIPLE.equals(acao)) {
                texto = juntar(i.getCharSequenceExtra(Intent.EXTRA_SUBJECT), i.getCharSequenceExtra(Intent.EXTRA_TEXT));
                List<Parcelable> l = new ArrayList<>();
                if (Intent.ACTION_SEND.equals(acao)) l.add(i.getParcelableExtra(Intent.EXTRA_STREAM));
                else {
                    ArrayList<Parcelable> varios = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                    if (varios != null) l.addAll(varios);
                }
                for (Parcelable p : l) {
                    if (!(p instanceof Uri)) continue;
                    Uri u = (Uri) p;
                    if (onde.size() < MAX_ARQUIVOS && deOutroApp(u.getScheme(), u.getAuthority(), c.getPackageName())) onde.add(u);
                    else fora++;
                }
            } else return null;
            return texto.isEmpty() && onde.isEmpty() && fora == 0 ? null : new Recebido(c, texto, onde, fora, daqui);
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** O título e o texto, sem repetir (o Chrome manda o título da página e o endereço; o Android, às vezes, os dois iguais). */
    static String juntar(CharSequence titulo, CharSequence corpo) {
        String t = titulo == null ? "" : titulo.toString().trim();
        String c = corpo == null ? "" : corpo.toString().trim();
        return t.isEmpty() || c.contains(t) ? c : c.isEmpty() ? t : t + "\n" + c;
    }

    /** Um arquivo que outro app entregou? ("10@autoridade" é a mesma autoridade, vista de outro perfil do aparelho) */
    static boolean deOutroApp(String esquema, String autoridade, String nosso) {
        if (!"content".equals(esquema) || autoridade == null) return false;
        String a = autoridade.substring(autoridade.lastIndexOf('@') + 1);
        return !a.isEmpty() && !a.equals(nosso) && !a.startsWith(nosso + ".");
    }

    private void responder(final Pronto p, final JSONObject d) {
        tela.post(new Runnable() {
            @Override
            public void run() {
                p.pronto(d);
            }
        });
    }

    /** O texto e, de cada arquivo, o nome e o tipo que o outro app diz (a página confere pelos bytes). */
    void contar(final Pronto p) {
        fila.execute(new Runnable() {
            @Override
            public void run() {
                JSONArray l = new JSONArray();
                for (Uri u : onde) {
                    String tipo = null;
                    String nome = null;
                    ContentResolver r = contexto.getContentResolver();
                    try {
                        tipo = r.getType(u);
                    } catch (RuntimeException e) {
                        // sem o tipo, a página decide pelos bytes
                    }
                    try (Cursor c = r.query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                        if (c != null && c.moveToFirst()) nome = c.getString(0);
                    } catch (RuntimeException e) {
                        // sem o nome, vai um nosso
                    }
                    String t = tipo != null && tipo.matches("[a-zA-Z0-9.+-]+/[a-zA-Z0-9.+-]+") ? tipo.toLowerCase(java.util.Locale.ROOT) : "";
                    l.put(Ponte.json("nome", Arquivos.nomeLimpo(nome == null ? "" : nome, t), "tipo", t));
                }
                responder(p, Ponte.json("tem", true, "texto", texto.length() > MAX_TEXTO ? texto.substring(0, MAX_TEXTO) : texto,
                    "cortado", texto.length() > MAX_TEXTO, "fora", fora, "daqui", daqui, "arquivos", l));
            }
        });
    }

    /** O próximo pedaço de um arquivo, em base64; o último vem com fim. A página pede um depois do outro. */
    void parte(final int n, final Pronto p) {
        fila.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    if (n < 0 || n >= onde.size()) throw new IOException("não existe");
                    if (lendo != n) {
                        largar();
                        entrada = contexto.getContentResolver().openInputStream(onde.get(n));
                        if (entrada == null) throw new IOException("não abriu");
                        lendo = n;
                    }
                    byte[] b = new byte[PARTE];
                    int tem = 0;
                    for (int k = 0; tem < PARTE && k >= 0; tem += Math.max(k, 0)) k = entrada.read(b, tem, PARTE - tem);
                    lidos += tem;
                    if (lidos > MAX_BYTES) throw new IOException("grande demais");
                    boolean fim = tem < PARTE;
                    if (fim) largar();
                    responder(p, Ponte.json("dados", Base64.encodeToString(b, 0, tem, Base64.NO_WRAP), "fim", fim));
                } catch (IOException | RuntimeException e) {
                    largar();
                    responder(p, null);
                }
            }
        });
    }

    private void largar() {
        lendo = -1;
        if (entrada == null) return;
        try {
            entrada.close();
        } catch (IOException | RuntimeException e) {
            // já não interessa
        }
        entrada = null;
    }

    /** Ninguém mais vai ler. */
    void fechar() {
        fila.execute(new Runnable() {
            @Override
            public void run() {
                largar();
            }
        });
        fila.shutdown();
    }
}
