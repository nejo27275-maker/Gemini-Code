package br.geminicode.app;

import android.app.UiModeManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.os.Build;

/** O que a pessoa escolheu: onde a IA roda (na tela "App e widget": neste app ou no gemini-code do Termux) e o tema (nas páginas). */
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

    /** "claro", "escuro" ou "" (o do aparelho): a escolha que a pessoa fez nas páginas (tema.js), para as telas do app também. */
    static String tema(Context c) {
        String t = guardadas(c).getString("tema", "");
        return "claro".equals(t) || "escuro".equals(t) ? t : "";
    }

    static void tema(Context c, String t) {
        boolean escuro = "escuro".equals(t);
        boolean claro = "claro".equals(t);
        guardadas(c).edit().putString("tema", escuro || claro ? t : "").apply();
        if (Build.VERSION.SDK_INT < 31) return;
        // o Android 12 em diante guarda a escolha do app: até a tela de abertura, antes de qualquer código nosso, já vem nela
        UiModeManager m = (UiModeManager) c.getSystemService(Context.UI_MODE_SERVICE);
        if (m != null) m.setApplicationNightMode(escuro ? UiModeManager.MODE_NIGHT_YES : claro ? UiModeManager.MODE_NIGHT_NO : UiModeManager.MODE_NIGHT_AUTO);
    }

    /** O mesmo contexto, com as cores do tema escolhido (sem escolha, ele mesmo: as do aparelho). */
    static Context comTema(Context c) {
        String t = tema(c);
        if (t.isEmpty()) return c;
        Configuration nova = new Configuration();
        nova.fontScale = 0; // 0: o tamanho da letra continua o do aparelho
        nova.uiMode = t.equals("escuro") ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO;
        return c.createConfigurationContext(nova);
    }
}
