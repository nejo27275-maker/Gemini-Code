package br.geminicode.app;

import android.annotation.TargetApi;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.MimeTypeMap;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Os arquivos que uma página manda para outro app (Compartilhados) ou baixa (uma imagem, a música, os cartões): ela manda em pedaços, eles se juntam num arquivo
 * só deste app e, no fim, vão para a pasta Downloads do aparelho (Android 10+) ou para onde a pessoa escolher (antes).
 * Nunca por cima de outro arquivo: com o mesmo nome, o Android numera.
 */
final class Arquivos {
    static final long MAX = 1L << 30;

    interface Fim {
        /** `erro` null: deu certo; `onde` é o endereço do arquivo salvo (null: falta escolher a pasta). */
        void fim(Uri onde, String nome, String tipo, String erro);
    }

    interface Prontos {
        /** `onde` null: não deu; `tipo`: o que serve para todos (image/*, se são fotos de tipos diferentes). */
        void prontos(ArrayList<Uri> onde, String tipo);
    }

    private static final class Aberto {
        File temporario;
        OutputStream saida;
        String nome;
        String tipo;
        long tamanho;
        long escrito;
    }

    private final Context contexto;
    private final Handler tela = new Handler(Looper.getMainLooper());
    private final ExecutorService fila = Executors.newSingleThreadExecutor();
    private final Map<Integer, Aberto> abertos = new HashMap<>(); // só na fila
    private int ultimo;
    private Aberto aEscolher; // Android 9 ou anterior: pronto, esperando a pessoa escolher a pasta

    Arquivos(Context contexto) {
        this.contexto = contexto.getApplicationContext();
    }

    private File pasta() {
        return new File(contexto.getCacheDir(), "salvar");
    }

    private void responder(final Fim f, final Uri onde, final Aberto a, final String erro) {
        tela.post(new Runnable() {
            @Override
            public void run() {
                f.fim(onde, a == null ? "" : a.nome, a == null ? "" : a.tipo, erro);
            }
        });
    }

    /** Um nome de arquivo que vale em qualquer aparelho, com a extensão do tipo se vier sem. */
    static String nomeLimpo(String nome, String tipo) {
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < nome.length() && s.length() < 120; i++) {
            char c = nome.charAt(i);
            s.append(c < 32 || c == 127 || "/\\:*?\"<>|".indexOf(c) >= 0 || Character.getType(c) == Character.FORMAT ? '-' : c);
        }
        String n = s.toString().trim().replaceAll("^\\.+", "").trim();
        if (n.isEmpty()) n = "arquivo";
        if (n.matches(".*\\.[A-Za-z0-9]{1,11}")) return n;
        String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(tipo);
        return ext == null ? n : n + "." + ext;
    }

    int comecar(final String nome, final String tipo, final long tamanho, final Fim f) {
        final int id = ++ultimo;
        fila.execute(new Runnable() {
            @Override
            public void run() {
                if (tamanho < 0 || tamanho > MAX) {
                    responder(f, null, null, "o arquivo é grande demais para o app salvar");
                    return;
                }
                Aberto a = new Aberto();
                a.tipo = tipo.matches("[a-z0-9.+-]+/[a-z0-9.+-]+") ? tipo : "application/octet-stream";
                a.nome = nomeLimpo(nome, a.tipo);
                a.tamanho = tamanho;
                try {
                    if (!pasta().isDirectory() && !pasta().mkdirs()) throw new IOException("sem pasta");
                    a.temporario = File.createTempFile("parte", null, pasta());
                    a.saida = new FileOutputStream(a.temporario);
                    abertos.put(id, a);
                    responder(f, null, a, null);
                } catch (IOException e) {
                    responder(f, null, a, "o aparelho não deixou criar o arquivo (falta espaço?)");
                }
            }
        });
        return id;
    }

    void parte(final int id, final String dados, final Fim f) {
        fila.execute(new Runnable() {
            @Override
            public void run() {
                Aberto a = abertos.get(id);
                String erro = null;
                if (a == null) erro = "o arquivo não está mais aberto";
                else try {
                    byte[] b = Base64.decode(dados, Base64.DEFAULT);
                    a.escrito += b.length;
                    if (a.escrito > a.tamanho) throw new IOException("passou do tamanho");
                    a.saida.write(b);
                } catch (IOException | IllegalArgumentException e) {
                    erro = "não deu para gravar (falta espaço no aparelho?)";
                    jogarFora(id);
                }
                responder(f, null, a, erro);
            }
        });
    }

    void fim(final int id, final Fim f) {
        fila.execute(new Runnable() {
            @Override
            public void run() {
                Aberto a = abertos.remove(id);
                if (a == null) {
                    responder(f, null, null, "o arquivo não está mais aberto");
                    return;
                }
                try {
                    a.saida.close();
                    if (a.escrito != a.tamanho) throw new IOException("faltou um pedaço");
                    if (Build.VERSION.SDK_INT >= 29) {
                        Uri u = emDownloads(a);
                        apagar(a.temporario);
                        responder(f, u, a, null);
                        return;
                    }
                    if (aEscolher != null) apagar(aEscolher.temporario);
                    aEscolher = a;
                    responder(f, null, a, null);
                } catch (IOException | RuntimeException e) {
                    apagar(a.temporario);
                    responder(f, null, a, "não deu para salvar em Downloads (falta espaço no aparelho?)");
                }
            }
        });
    }

    /** v0.115.0: os arquivos que a página acabou de passar vão para outro app, e não para Downloads. */
    void paraOutroApp(final List<Integer> ids, final Prontos f) {
        fila.execute(new Runnable() {
            @Override
            public void run() {
                ArrayList<Uri> l = new ArrayList<>();
                String tipo = null;
                Compartilhados.limpar(contexto);
                try {
                    for (int id : ids) {
                        Aberto a = abertos.remove(id);
                        if (a == null) throw new IOException("não está mais aberto");
                        a.saida.close();
                        if (a.escrito != a.tamanho) throw new IOException("faltou um pedaço");
                        l.add(Compartilhados.guardar(contexto, a.temporario, a.nome));
                        tipo = tipoDosDois(tipo, a.tipo);
                    }
                } catch (IOException | RuntimeException e) {
                    l = null;
                }
                final ArrayList<Uri> onde = l;
                final String deTodos = tipo;
                tela.post(new Runnable() {
                    @Override
                    public void run() {
                        f.prontos(onde, deTodos);
                    }
                });
            }
        });
    }

    /** O tipo que serve para os dois: o mesmo, a família (image/*) ou qualquer um. */
    static String tipoDosDois(String um, String outro) {
        if (um == null || um.equals(outro)) return outro;
        String familia = um.substring(0, um.indexOf('/') + 1);
        return outro.startsWith(familia) ? familia + "*" : "*/*";
    }

    void desistir(final int id) {
        fila.execute(new Runnable() {
            @Override
            public void run() {
                jogarFora(id);
            }
        });
    }

    private void jogarFora(int id) {
        Aberto a = abertos.remove(id);
        if (a == null) return;
        try {
            a.saida.close();
        } catch (IOException e) {
            // já não interessa
        }
        apagar(a.temporario);
    }

    private static void apagar(File f) {
        if (f != null && !f.delete()) f.deleteOnExit();
    }

    private static void copiar(File de, OutputStream para) throws IOException {
        try (InputStream e = new FileInputStream(de)) {
            byte[] b = new byte[65536];
            for (int n = e.read(b); n > 0; n = e.read(b)) para.write(b, 0, n);
        }
    }

    @TargetApi(29)
    private Uri emDownloads(Aberto a) throws IOException {
        ContentResolver r = contexto.getContentResolver();
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, a.nome);
        v.put(MediaStore.MediaColumns.MIME_TYPE, a.tipo);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        v.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri u = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        if (u == null) throw new IOException("sem a pasta Downloads");
        try (OutputStream s = r.openOutputStream(u)) {
            if (s == null) throw new IOException("não abriu");
            copiar(a.temporario, s);
        } catch (IOException | RuntimeException e) {
            r.delete(u, null, null);
            throw e;
        }
        ContentValues pronto = new ContentValues();
        pronto.put(MediaStore.MediaColumns.IS_PENDING, 0);
        r.update(u, pronto, null, null);
        return u;
    }

    /** Android 9 ou anterior: a pessoa escolheu onde salvar (null: desistiu). */
    void escolheu(final Uri onde, final Fim f) {
        fila.execute(new Runnable() {
            @Override
            public void run() {
                Aberto a = aEscolher;
                aEscolher = null;
                if (a == null) {
                    responder(f, null, null, "o arquivo não está mais aberto");
                    return;
                }
                String erro = onde == null ? "cancelado" : null;
                if (onde != null) try (OutputStream s = contexto.getContentResolver().openOutputStream(onde)) {
                    if (s == null) throw new IOException("não abriu");
                    copiar(a.temporario, s);
                } catch (IOException | RuntimeException e) {
                    erro = "não deu para gravar nessa pasta";
                }
                apagar(a.temporario);
                responder(f, onde, a, erro);
            }
        });
    }

    /** A página foi embora: o que ela não terminou de mandar sai do aparelho. */
    void limpar() {
        fila.execute(new Runnable() {
            @Override
            public void run() {
                for (Integer id : abertos.keySet().toArray(new Integer[0])) jogarFora(id);
                File[] sobras = pasta().listFiles();
                if (sobras != null) for (File s : sobras) if (aEscolher == null || !s.equals(aEscolher.temporario)) apagar(s);
            }
        });
    }
}
