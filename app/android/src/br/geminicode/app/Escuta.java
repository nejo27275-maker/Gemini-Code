package br.geminicode.app;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import java.util.ArrayList;

/**
 * A voz que escuta: o reconhecedor de voz do aparelho (quase sempre o do app Google, que usa a internet). Uma escuta
 * por vez; cada uma termina com o texto final ou com um código de erro que as páginas já conhecem.
 */
final class Escuta {
    interface Ouvinte {
        /** `tipo`: inicio, som, calou, parcial e final (com o texto) ou erro (com o código). */
        void escuta(int id, String tipo, String texto);
    }

    private final Context contexto;
    private final Ouvinte ouvinte;
    private final Handler tela = new Handler(Looper.getMainLooper());
    private SpeechRecognizer ouvido;
    private int atual;

    Escuta(Context contexto, Ouvinte ouvinte) {
        this.contexto = contexto;
        this.ouvinte = ouvinte;
    }

    static boolean existe(Context c) {
        return SpeechRecognizer.isRecognitionAvailable(c);
    }

    void comecar(final int id, String idioma, boolean parciais) {
        cancelar();
        if (!existe(contexto)) {
            ouvinte.escuta(id, "erro", "service-not-allowed");
            return;
        }
        atual = id;
        ouvido = SpeechRecognizer.createSpeechRecognizer(contexto);
        ouvido.setRecognitionListener(new Ouvido(id));
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, idioma);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, parciais);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, contexto.getPackageName());
        try {
            ouvido.startListening(i);
        } catch (RuntimeException e) {
            terminar(id, "erro", "service-not-allowed");
        }
    }

    /** Para de ouvir e entrega o que entendeu até aqui. */
    void parar(int id) {
        if (ouvido != null && id == atual) ouvido.stopListening();
    }

    void cancelar() {
        final SpeechRecognizer o = ouvido;
        ouvido = null;
        atual = 0;
        if (o == null) return;
        o.cancel();
        o.destroy();
    }

    private void terminar(int id, String tipo, String texto) {
        if (id != atual) return;
        final SpeechRecognizer o = ouvido;
        ouvido = null;
        atual = 0;
        if (o != null) tela.post(new Runnable() { // nunca de dentro do aviso dele
            @Override
            public void run() {
                o.destroy();
            }
        });
        ouvinte.escuta(id, tipo, texto);
    }

    private static String textoDe(Bundle b) {
        ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return l == null || l.isEmpty() || l.get(0) == null ? "" : l.get(0);
    }

    /** O código de erro do navegador (comum.js, mensagemDeErroDeVoz) para o do Android. */
    static String codigo(int erro) {
        switch (erro) {
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                return "no-speech";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
            case SpeechRecognizer.ERROR_SERVER:
                return "network";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "reconhecedor-recusou"; // a permissão deste app já foi conferida: falta a do app que entende a fala
            case 12: // ERROR_LANGUAGE_NOT_SUPPORTED (Android 12)
            case 13: // ERROR_LANGUAGE_UNAVAILABLE
                return "language-not-supported";
            default:
                return "audio-capture";
        }
    }

    private final class Ouvido implements RecognitionListener {
        private final int id;

        Ouvido(int id) {
            this.id = id;
        }

        private void avisar(String tipo, String texto) {
            if (id == atual) ouvinte.escuta(id, tipo, texto);
        }

        @Override
        public void onReadyForSpeech(Bundle b) {
            avisar("inicio", "");
        }

        @Override
        public void onBeginningOfSpeech() {
            avisar("som", "");
        }

        @Override
        public void onEndOfSpeech() {
            avisar("calou", "");
        }

        @Override
        public void onPartialResults(Bundle b) {
            avisar("parcial", textoDe(b));
        }

        @Override
        public void onResults(Bundle b) {
            String t = textoDe(b);
            terminar(id, t.isEmpty() ? "erro" : "final", t.isEmpty() ? "no-speech" : t);
        }

        @Override
        public void onError(int erro) {
            terminar(id, "erro", codigo(erro));
        }

        @Override
        public void onRmsChanged(float db) { }

        @Override
        public void onBufferReceived(byte[] som) { }

        @Override
        public void onEvent(int tipo, Bundle b) { }
    }
}
