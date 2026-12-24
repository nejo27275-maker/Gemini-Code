package br.geminicode.app;

import android.content.Context;
import android.content.SharedPreferences;

/** O que a pessoa escolheu na tela "App e widget": onde a IA roda (neste app ou no gemini-code do Termux). */
final class Escolhas {
    private Escolhas() { }

    private static SharedPreferences guardadas(Context c) {
        return c.getSharedPreferences("escolhas", Context.MODE_PRIVATE);
    }

    /** true: a conversa, os modos e o widget usam o gemini-code do Termux (o completo). */
    static boolean noTermux(Context c) {
        return guardadas(c).getBoolean("termux", false);
    }

    static void noTermux(Context c, boolean sim) {
        guardadas(c).edit().putBoolean("termux", sim).apply();
    }
}
