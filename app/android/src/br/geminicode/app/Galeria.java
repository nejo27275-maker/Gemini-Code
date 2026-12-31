package br.geminicode.app;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * v0.116.0: as fotos e os vídeos que a pessoa marcou na galeria do próprio Android (13 ou mais novo), numa cópia só deste app.
 *
 * A galeria entrega um arquivo de mentira, que o Android faz na hora e que muda de data a cada consulta. O navegador anota a
 * data quando a pessoa escolhe e, se ela muda, recusa todas as leituras dali em diante: a foto ou o vídeo falhava de vez em
 * quando, sem um motivo que a pessoa pudesse ver. A cópia não muda, e sai na próxima vez que o app abrir (a página que a
 * usava já não existe). O que não der para copiar vai pelo endereço da galeria, como antes.
 */
final class Galeria {
    private static final long FOLGA = 200L * 1024 * 1024; // o que tem de sobrar livre no aparelho

    interface Pronto {
        void pronto(Uri[] onde);
    }

    private final Handler tela = new Handler(Looper.getMainLooper());
    private final ExecutorService fila = Executors.newSingleThreadExecutor();
    private final Context contexto;

    Galeria(Context contexto) {
        this.contexto = contexto.getApplicationContext();
    }

    /** O endereço é da galeria do Android? ("10@media" é ela vista de outro perfil do aparelho) */
    static boolean eDela(String esquema, String autoridade, String caminho) {
        return "content".equals(esquema) && autoridade != null && autoridade.substring(autoridade.lastIndexOf('@') + 1).equals("media")
            && caminho != null && caminho.startsWith("/picker");
    }

    static boolean temDela(List<Uri> onde) {
        for (Uri u : onde) if (eDela(u.getScheme(), u.getAuthority(), u.getPath())) return true;
        return false;
    }

    /** A galeria esconde o nome do arquivo e diz só um número: no lugar dele vai o dia e a hora em que a foto foi tirada. */
    static String nome(String dela, String tipo, long quando) {
        String d = dela == null ? "" : dela;
        if (!d.matches("\\d*(\\.[A-Za-z0-9]{1,8})?")) return d;
        String data = quando > 0 ? new SimpleDateFormat("-yyyy-MM-dd-HHmmss", Locale.ROOT).format(new Date(quando)) : "";
        int ponto = d.lastIndexOf('.');
        return (tipo.startsWith("video/") ? "video" : "foto") + data + (ponto < 0 ? "" : d.substring(ponto).toLowerCase(Locale.ROOT));
    }

    /** O mesmo nome duas vezes na mesma escolha (duas fotos no mesmo segundo): a segunda leva "-2". */
    static String semRepetir(String nome, Set<String> usados) {
        int ponto = nome.lastIndexOf('.');
        String n = nome;
        for (int i = 2; !usados.add(n); i++) n = ponto < 0 ? nome + "-" + i : nome.substring(0, ponto) + "-" + i + nome.substring(ponto);
        return n;
    }

    /** As cópias de antes: a página que as usava já não existe. */
    void limpar() {
        fila.execute(new Runnable() {
            @Override
            public void run() {
                Compartilhados.limparEscolhidos(contexto);
            }
        });
    }

    void copiar(List<Uri> onde, final Pronto p) {
        final Uri[] l = onde.toArray(new Uri[0]);
        fila.execute(new Runnable() {
            @Override
            public void run() {
                Set<String> usados = new HashSet<>();
                for (int i = 0; i < l.length; i++) {
                    if (!eDela(l[i].getScheme(), l[i].getAuthority(), l[i].getPath())) continue;
                    try {
                        Uri copia = copiar(l[i], usados);
                        if (copia != null) l[i] = copia;
                    } catch (IOException | RuntimeException e) {
                        // esta vai pelo endereço da galeria
                    }
                }
                tela.post(new Runnable() {
                    @Override
                    public void run() {
                        p.pronto(l);
                    }
                });
            }
        });
    }

    /** @return o endereço da cópia, ou null se não cabe no aparelho */
    private Uri copiar(Uri u, Set<String> usados) throws IOException {
        ContentResolver r = contexto.getContentResolver();
        String tipo = r.getType(u);
        if (tipo == null) tipo = "";
        String dela = null;
        long tamanho = 0;
        long quando = 0;
        try (Cursor c = r.query(u, new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE, "datetaken" }, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                dela = c.getString(0);
                tamanho = c.getLong(1);
                quando = c.getLong(2);
            }
        }
        File pasta = Compartilhados.escolhidos(contexto);
        if (!pasta.isDirectory() && !pasta.mkdirs()) return null;
        if (pasta.getUsableSpace() < tamanho + FOLGA) return null;
        File copia = File.createTempFile("copia", null, pasta);
        try {
            long foi = 0;
            try (InputStream de = r.openInputStream(u); OutputStream para = new FileOutputStream(copia)) {
                if (de == null) throw new IOException("a galeria não abriu");
                byte[] b = new byte[512 * 1024];
                for (int n = de.read(b); n >= 0; n = de.read(b)) {
                    para.write(b, 0, n);
                    foi += n;
                }
            }
            if (foi == 0 || (tamanho > 0 && foi != tamanho)) throw new IOException("veio pela metade");
            return Compartilhados.guardar(contexto, pasta, copia, semRepetir(Arquivos.nomeLimpo(nome(dela, tipo, quando), tipo), usados));
        } finally {
            if (copia.exists() && !copia.delete()) copia.deleteOnExit(); // (a que deu certo já saiu daqui)
        }
    }
}
