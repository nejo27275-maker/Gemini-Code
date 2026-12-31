package br.geminicode.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

/**
 * v0.115.0: o que a página manda para outro app pelo "Compartilhar" (uma imagem, um áudio, a conversa). O arquivo fica
 * numa pasta só deste app (nada vai para Downloads), e o app que a pessoa escolheu só lê aquele, com a licença daquele
 * envio (o provedor não é exportado). Os de mais de um dia saem.
 *
 * v0.116.0: também entrega à própria página as cópias do que a pessoa escolheu na galeria do Android (ver Galeria), que
 * ficam noutra pasta e saem quando o app abre de novo.
 */
public final class Compartilhados extends ContentProvider {
    private static final String AUTORIDADE = "br.geminicode.app.compartilhados";
    private static final String ENVIO_OK = "[0-9a-f-]{36}";

    private static File pasta(Context c) {
        return new File(c.getCacheDir(), "compartilhados");
    }

    static File escolhidos(Context c) {
        return new File(c.getCacheDir(), "escolhidos");
    }

    static Uri guardar(Context c, File pronto, String nome) throws IOException {
        return guardar(c, pasta(c), pronto, nome);
    }

    /** Guarda o arquivo pronto (ele sai de onde estava). @return o endereço que vai para o outro app, ou para a página */
    static Uri guardar(Context c, File pasta, File pronto, String nome) throws IOException {
        String n = nome;
        while (n.getBytes(StandardCharsets.UTF_8).length > 200) n = n.substring(1); // o disco aceita 255 bytes; a extensão fica
        File envio = new File(pasta, UUID.randomUUID().toString());
        if (!envio.mkdirs()) throw new IOException("sem pasta");
        if (!pronto.renameTo(new File(envio, n))) throw new IOException("não guardou");
        return new Uri.Builder().scheme("content").authority(AUTORIDADE).appendPath(envio.getName()).appendPath(n).build();
    }

    /** Tira os envios de mais de um dia: o outro app já leu. */
    static void limpar(Context c) {
        limpar(pasta(c), 24 * 3600 * 1000L);
    }

    static void limparEscolhidos(Context c) {
        limpar(escolhidos(c), 0);
    }

    private static void limpar(File pasta, long idade) {
        File[] envios = pasta.listFiles();
        if (envios == null) return;
        for (File envio : envios) {
            if (System.currentTimeMillis() - envio.lastModified() < idade) continue;
            File[] dentro = envio.listFiles();
            if (dentro != null) for (File f : dentro) if (!f.delete()) f.deleteOnExit();
            if (!envio.delete()) envio.deleteOnExit();
        }
    }

    private File arquivo(Uri u) {
        List<String> p = u.getPathSegments();
        Context c = getContext();
        if (c == null || p.size() != 2 || !p.get(0).matches(ENVIO_OK)) return null;
        String nome = p.get(1); // (um "%2F" no endereço vira "/" aqui)
        if (nome.isEmpty() || nome.startsWith(".") || nome.indexOf('/') >= 0) return null;
        File f = new File(new File(pasta(c), p.get(0)), nome);
        if (!f.isFile()) f = new File(new File(escolhidos(c), p.get(0)), nome);
        return f.isFile() ? f : null;
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public String getType(Uri u) {
        String nome = u.getLastPathSegment();
        int ponto = nome == null ? -1 : nome.lastIndexOf('.');
        String tipo = ponto < 0 ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(nome.substring(ponto + 1).toLowerCase(java.util.Locale.ROOT));
        return tipo == null ? "application/octet-stream" : tipo;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri u, String modo) throws FileNotFoundException {
        File f = "r".equals(modo) ? arquivo(u) : null;
        if (f == null) throw new FileNotFoundException("não existe");
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri u, String[] colunas, String onde, String[] valores, String ordem) {
        File f = arquivo(u);
        MatrixCursor c = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE });
        if (f != null) c.addRow(new Object[] { f.getName(), f.length() });
        return c;
    }

    @Override
    public Uri insert(Uri u, ContentValues v) {
        return null;
    }

    @Override
    public int delete(Uri u, String onde, String[] valores) {
        return 0;
    }

    @Override
    public int update(Uri u, ContentValues v, String onde, String[] valores) {
        return 0;
    }
}
