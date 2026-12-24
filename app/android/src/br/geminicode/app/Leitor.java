package br.geminicode.app;

import android.content.Context;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** A voz que lê: o TextToSpeech do aparelho (as páginas não têm voz no navegador interno do Android). */
final class Leitor extends UtteranceProgressListener implements TextToSpeech.OnInitListener {
    interface Ouvinte {
        /** `tipo`: inicio, palavra (com a posição em `em`), fim ou erro (com o código). */
        void fala(int id, String tipo, int em, String codigo);
    }

    interface Vozes {
        void prontas(List<Voice> vozes, Voice padrao);
    }

    private final Handler tela = new Handler(Looper.getMainLooper());
    private final Ouvinte ouvinte;
    private final Context contexto;
    private final List<Runnable> esperando = new ArrayList<>();
    private TextToSpeech tts;
    private Boolean pronto; // null: ainda abrindo

    Leitor(Context contexto, Ouvinte ouvinte) {
        this.contexto = contexto.getApplicationContext();
        this.ouvinte = ouvinte;
    }

    private void quandoPronto(Runnable r) {
        if (pronto != null) {
            r.run();
            return;
        }
        esperando.add(r);
        if (tts == null) tts = new TextToSpeech(contexto, this);
    }

    @Override
    public void onInit(final int estado) {
        tela.post(new Runnable() { // pode chegar antes de o construtor devolver
            @Override
            public void run() {
                if (tts == null) return;
                pronto = estado == TextToSpeech.SUCCESS;
                if (pronto) tts.setOnUtteranceProgressListener(Leitor.this);
                List<Runnable> agora = new ArrayList<>(esperando);
                esperando.clear();
                for (Runnable r : agora) r.run();
            }
        });
    }

    void vozes(final Vozes v) {
        quandoPronto(new Runnable() {
            @Override
            public void run() {
                List<Voice> l = new ArrayList<>();
                Voice padrao = null;
                try {
                    Set<Voice> todas = pronto ? tts.getVoices() : null;
                    if (todas != null) for (Voice x : todas) {
                        if (!x.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) l.add(x);
                    }
                    if (pronto) padrao = tts.getDefaultVoice();
                } catch (RuntimeException e) {
                    // um leitor de terceiros que falha ao listar: sem escolha de voz, mas fala
                }
                v.prontas(l, padrao);
            }
        });
    }

    void falar(final int id, final String texto, final String idioma, final String voz, final float velocidade, final float tom, final float volume) {
        quandoPronto(new Runnable() {
            @Override
            public void run() {
                if (!pronto) {
                    ouvinte.fala(id, "erro", 0, "synthesis-unavailable");
                    return;
                }
                try {
                    if (!usarVoz(voz) && tts.setLanguage(Locale.forLanguageTag(idioma)) < TextToSpeech.LANG_AVAILABLE) {
                        ouvinte.fala(id, "erro", 0, "language-unavailable");
                        return;
                    }
                    tts.setSpeechRate(velocidade);
                    tts.setPitch(tom);
                    Bundle b = new Bundle();
                    b.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume);
                    if (tts.speak(texto, TextToSpeech.QUEUE_ADD, b, String.valueOf(id)) != TextToSpeech.SUCCESS) ouvinte.fala(id, "erro", 0, "synthesis-failed");
                } catch (RuntimeException e) {
                    ouvinte.fala(id, "erro", 0, "synthesis-failed");
                }
            }
        });
    }

    private boolean usarVoz(String nome) {
        if (nome.isEmpty()) return false;
        Set<Voice> todas = tts.getVoices();
        if (todas != null) for (Voice v : todas) if (v.getName().equals(nome)) return tts.setVoice(v) == TextToSpeech.SUCCESS;
        return false;
    }

    void calar() {
        esperando.clear();
        if (tts != null && pronto != null) tts.stop();
    }

    void fechar() {
        esperando.clear();
        if (tts != null) tts.shutdown();
        tts = null;
        pronto = null;
    }

    private void avisar(final String id, final String tipo, final int em, final String codigo) {
        tela.post(new Runnable() { // o leitor avisa em outra linha de execução
            @Override
            public void run() {
                try {
                    ouvinte.fala(Integer.parseInt(id), tipo, em, codigo);
                } catch (NumberFormatException e) {
                    // não é uma fala nossa
                }
            }
        });
    }

    @Override
    public void onStart(String id) {
        avisar(id, "inicio", 0, "");
    }

    @Override
    public void onRangeStart(String id, int inicio, int fim, int quadro) {
        avisar(id, "palavra", inicio, "");
    }

    @Override
    public void onDone(String id) {
        avisar(id, "fim", 0, "");
    }

    @Override
    @Deprecated
    public void onError(String id) {
        avisar(id, "erro", 0, "synthesis-failed");
    }

    @Override
    public void onError(String id, int codigo) {
        avisar(id, "erro", 0, codigo == TextToSpeech.ERROR_NETWORK || codigo == TextToSpeech.ERROR_NETWORK_TIMEOUT ? "network" : "synthesis-failed");
    }
}
