package br.geminicode.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;

import java.io.File;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * v0.115.0: um arquivo novo da Gemini Câmera. Do Android 10 em diante ele nasce na galeria (Imagens ou Filmes ›
 * GeminiCode), escondido até ficar pronto: um que falhou nunca aparece pela metade. Antes disso, fica na pasta do app (a
 * galeria pediria a permissão de mexer em todos os arquivos).
 */
final class NaGaleria {
    static final String PASTA = "GeminiCode";
    final String nome;
    final String tipo;
    final boolean video;
    final Uri uri; // null na pasta do app
    final File arquivo; // null na galeria
    private final Context contexto;

    private NaGaleria(Context contexto, String nome, boolean video, Uri uri, File arquivo) {
        this.contexto = contexto;
        this.nome = nome;
        this.video = video;
        this.tipo = video ? "video/mp4" : "image/jpeg";
        this.uri = uri;
        this.arquivo = arquivo;
    }

    static NaGaleria novo(Context c, boolean video) throws IOException {
        Context contexto = c.getApplicationContext();
        String nome = "gemini-code-" + new SimpleDateFormat("yyyyMMdd-HHmmss-SSS", Locale.US).format(new Date()) + (video ? ".mp4" : ".jpg");
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, nome);
            v.put(MediaStore.MediaColumns.MIME_TYPE, video ? "video/mp4" : "image/jpeg");
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, (video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES) + "/" + PASTA);
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri onde = video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
            Uri u = contexto.getContentResolver().insert(onde, v);
            if (u == null) throw new IOException("a galeria não aceitou o arquivo");
            return new NaGaleria(contexto, nome, video, u, null);
        }
        File pasta = contexto.getExternalFilesDir(video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES);
        if (pasta == null) pasta = contexto.getFilesDir();
        if (!pasta.isDirectory() && !pasta.mkdirs()) throw new IOException("a pasta do app não abriu");
        return new NaGaleria(contexto, nome, video, null, new File(pasta, nome));
    }

    /** Aberto para escrever (o vídeo volta ao começo do arquivo no fim, para completar o cabeçalho). */
    ParcelFileDescriptor abrir() throws IOException {
        ParcelFileDescriptor p = uri == null
            ? ParcelFileDescriptor.open(arquivo, ParcelFileDescriptor.MODE_READ_WRITE | ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE)
            : contexto.getContentResolver().openFileDescriptor(uri, "rw");
        if (p == null) throw new IOException("o arquivo não abriu");
        return p;
    }

    /** Pronto: a galeria passa a mostrar. */
    void publicar() {
        if (uri == null) return;
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.IS_PENDING, 0);
        contexto.getContentResolver().update(uri, v, null, null);
    }

    void descartar() {
        try {
            ContentResolver r = contexto.getContentResolver();
            if (uri != null) r.delete(uri, null, null);
            else if (arquivo.exists() && !arquivo.delete()) arquivo.deleteOnExit();
        } catch (RuntimeException e) {
            // a galeria apaga sozinha, em uma semana, um arquivo que nunca ficou pronto
        }
    }
}
