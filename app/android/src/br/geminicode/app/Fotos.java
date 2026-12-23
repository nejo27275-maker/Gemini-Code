package br.geminicode.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.util.UUID;

/**
 * Onde o app de câmera grava a foto ou o vídeo que a pessoa tirou para mandar no chat: um arquivo só deste app, com um
 * nome ao acaso, que o app de câmera só abre com a licença daquele pedido (o provedor não é exportado).
 */
public final class Fotos extends ContentProvider {
    private static final String AUTORIDADE = "br.geminicode.app.fotos";
    private static final String NOME_OK = "[0-9a-f-]{36}\\.(jpg|mp4)";

    private static File pasta(Context c) {
        return new File(c.getCacheDir(), "camera");
    }

    /** Um lugar novo para uma foto (.jpg) ou um vídeo (.mp4); os de antes, de mais de um dia, saem. */
    static Uri nova(Context c, String extensao) {
        File pasta = pasta(c);
        if (!pasta.isDirectory() && !pasta.mkdirs()) return null;
        File[] velhas = pasta.listFiles();
        if (velhas != null) for (File f : velhas) if (System.currentTimeMillis() - f.lastModified() > 24 * 3600 * 1000L && !f.delete()) f.deleteOnExit();
        return Uri.parse("content://" + AUTORIDADE + "/" + UUID.randomUUID() + "." + extensao);
    }

    /** O app de câmera gravou alguma coisa nesse lugar? */
    static boolean gravou(Context c, Uri u) {
        File f = u == null ? null : arquivo(c, u);
        return f != null && f.length() > 0;
    }

    private static File arquivo(Context c, Uri u) {
        String nome = u.getLastPathSegment();
        return AUTORIDADE.equals(u.getAuthority()) && nome != null && nome.matches(NOME_OK) && u.getPathSegments().size() == 1 ? new File(pasta(c), nome) : null;
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public String getType(Uri u) {
        String nome = u.getLastPathSegment();
        return nome != null && nome.endsWith(".mp4") ? "video/mp4" : "image/jpeg";
    }

    @Override
    public ParcelFileDescriptor openFile(Uri u, String modo) throws FileNotFoundException {
        File f = getContext() == null ? null : arquivo(getContext(), u);
        if (f == null) throw new FileNotFoundException("não existe");
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.parseMode(modo));
    }

    @Override
    public Cursor query(Uri u, String[] colunas, String onde, String[] valores, String ordem) {
        File f = getContext() == null ? null : arquivo(getContext(), u);
        MatrixCursor c = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE });
        if (f != null) c.addRow(new Object[] { f.getName().endsWith(".mp4") ? "video-da-camera.mp4" : "foto-da-camera.jpg", f.length() });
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
