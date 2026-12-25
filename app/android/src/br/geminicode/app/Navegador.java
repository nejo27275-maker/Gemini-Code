package br.geminicode.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.webkit.WebSettings;
import android.webkit.WebView;

/** O navegador interno (WebView) do jeito que as páginas precisam, igual na tela do app e no que responde o widget. */
final class Navegador {
    private Navegador() { }

    static String versao(Context c) {
        try {
            String v = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
            return v != null && v.matches("[0-9][0-9.]{0,15}") ? v : "0";
        } catch (PackageManager.NameNotFoundException e) {
            return "0";
        }
    }

    /** Só páginas nossas rodam nele: sem arquivos do aparelho, sem conteúdo misturado, sem janelas novas. */
    @SuppressLint("SetJavaScriptEnabled")
    static void preparar(WebView w) {
        Context c = w.getContext();
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // o cofre, as conversas e os cartões ficam no armazenamento do navegador
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setGeolocationEnabled(false);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMediaPlaybackRequiresUserGesture(false); // o apito do treino e a voz tocam na hora, sem outro toque
        s.setBuiltInZoomControls(true); // o zoom com dois dedos, como no Chrome, sem os botões
        s.setDisplayZoomControls(false);
        // é por aqui que as páginas sabem que estão no app (app-ponte.js e o site do gemini-code)
        s.setUserAgentString(s.getUserAgentString() + " GeminiCodeApp/" + versao(c));
        // só numa construção de teste (aapt2 --debug-mode): o APK de verdade nunca deixa inspecionar as páginas
        if ((c.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
    }
}
