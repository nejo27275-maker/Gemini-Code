package br.geminicode.app;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;

/**
 * Pede ao Termux para rodar um comando do gemini-code (o serviço RUN_COMMAND dele) e recebe a saída.
 * Os comandos são os de Comando, de texto fixo: nada de fora (a pergunta, um link, outro app) entra num comando. A
 * pergunta do widget vai pela entrada padrão, e a saída volta por um PendingIntent que só este app recebe.
 * Precisa de duas licenças, dadas pela pessoa: allow-external-apps = true no Termux ("gemini-code app android
 * preparar" liga, perguntando) e a permissão "Executar comandos no Termux" deste app.
 */
final class Termux {
    static final String PACOTE = "com.termux";
    static final String PERMISSAO = "com.termux.permission.RUN_COMMAND";
    static final String SERVICO = "com.termux.app.RunCommandService";
    private static final String EXTRA = "com.termux.RUN_COMMAND_";
    static final String PREFIXO = "/data/data/com.termux/files/usr";
    static final String PASTA = "/data/data/com.termux/files/home";

    /** Tudo o que este app pode pedir ao Termux. */
    enum Comando {
        WIDGET("gemini-code widget"),
        WIDGET_NOVA("gemini-code widget --nova"),
        WIDGET_VER("gemini-code widget --ver"),
        SITE("gemini-code site --app"),
        SITE_ENDERECO("gemini-code site --endereco");

        final String texto;

        Comando(String texto) {
            this.texto = texto;
        }
    }

    private Termux() { }

    static boolean instalado(Context c) {
        try {
            c.getPackageManager().getPackageInfo(PACOTE, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    static boolean temPermissao(Context c) {
        return c.checkSelfPermission(PERMISSAO) == PackageManager.PERMISSION_GRANTED;
    }

    /**
     * Roda um comando em segundo plano no Termux. `resposta` recebe a saída (Acao); `entrada` é a entrada padrão.
     * @return o que impede de rodar agora, ou null se o pedido foi
     */
    static Falha rodar(Context c, Comando comando, String entrada, PendingIntent resposta) {
        if (!instalado(c)) return Falha.semTermux();
        if (!temPermissao(c)) return Falha.semPermissao();
        Intent pedido = new Intent();
        pedido.setClassName(PACOTE, SERVICO);
        pedido.setAction("com.termux.RUN_COMMAND");
        pedido.putExtra(EXTRA + "PATH", PREFIXO + "/bin/bash");
        pedido.putExtra(EXTRA + "ARGUMENTS", new String[] { "-lc", comando.texto });
        pedido.putExtra(EXTRA + "STDIN", entrada == null ? "" : entrada);
        pedido.putExtra(EXTRA + "WORKDIR", PASTA);
        pedido.putExtra(EXTRA + "BACKGROUND", true);
        pedido.putExtra(EXTRA + "COMMAND_LABEL", "Gemini Code");
        pedido.putExtra(EXTRA + "PENDING_INTENT", resposta);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(pedido);
            else c.startService(pedido);
            return null;
        } catch (SecurityException e) {
            return Falha.semPermissao();
        } catch (RuntimeException e) {
            return Falha.recusou();
        }
    }

    /** O que o Termux devolveu (o Bundle "result" que ele põe no Intent da resposta). */
    static final class Saida {
        final int err;
        final String errmsg;
        final int saiuCom;
        final String stdout;
        final String stderr;

        Saida(Intent i) {
            Bundle b = i.getBundleExtra("result");
            if (b == null) b = new Bundle();
            err = b.getInt("err", -1);
            errmsg = texto(b, "errmsg");
            saiuCom = b.getInt("exitCode", 0);
            stdout = texto(b, "stdout");
            stderr = texto(b, "stderr");
        }

        private static String texto(Bundle b, String nome) {
            String v = b.getString(nome);
            return v == null ? "" : v;
        }

        Bloco bloco(String marca) {
            return Bloco.ler(stdout, marca);
        }

        Falha falha() {
            return Falha.doTermux(err, errmsg, saiuCom, stdout + "\n" + stderr);
        }
    }

    /** O Termux na tela (a pessoa digita ou cola um comando lá). */
    static Intent abrir(Context c) {
        Intent i = c.getPackageManager().getLaunchIntentForPackage(PACOTE);
        return i == null ? null : i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }
}
