package br.geminicode.app;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.widget.Toast;

/**
 * O ícone "Gemini Code" (v0.59.0): pede ao Termux para rodar o gemini-code (o site) e sai. O site é o app de verdade:
 * ele roda no Termux e abre no navegador. Nada aqui lê dados, usa a internet ou guarda algo.
 *
 * Como o Termux recebe o pedido: o intent RUN_COMMAND (com.termux.app.RunCommandService). Precisa de duas coisas, as
 * duas dadas pela pessoa: allow-external-apps = true no ~/.termux/termux.properties (o comando
 * "gemini-code app android preparar" liga, perguntando) e a permissão "Executar comandos no Termux" deste app.
 */
public class Abrir extends Activity {
    static final String TERMUX = "com.termux";
    static final String SERVICO = "com.termux.app.RunCommandService";
    static final String PERMISSAO = "com.termux.permission.RUN_COMMAND";
    static final String PREFIXO = "/data/data/com.termux/files/usr";
    static final String CASA = "/data/data/com.termux/files/home";
    static final int PEDIDO = 59;

    /** O comando que este ícone roda no Termux (texto fixo: nada de fora entra nele). */
    protected String comando() {
        return "gemini-code site --abrir";
    }

    protected String rotulo() {
        return "Gemini Code";
    }

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        if (!termuxInstalado()) {
            avisar("Instale o Termux (F-Droid ou GitHub) e, nele, o gemini-code. Depois toque aqui de novo.");
            abrirLink("https://f-droid.org/packages/com.termux/");
            finish();
            return;
        }
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(PERMISSAO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { PERMISSAO }, PEDIDO);
            return;
        }
        rodar();
    }

    @Override
    public void onRequestPermissionsResult(int pedido, String[] permissoes, int[] resultados) {
        if (pedido != PEDIDO) return;
        if (resultados.length > 0 && resultados[0] == PackageManager.PERMISSION_GRANTED) {
            rodar();
        } else {
            avisar("Sem a permissão \"Executar comandos no Termux\" não dá para abrir o gemini-code. "
                + "Dê em Configurações > Apps > " + rotulo() + " > Permissões. Se ela não aparecer, instale este app de novo depois do Termux.");
            finish();
        }
    }

    private void rodar() {
        Intent pedido = new Intent();
        pedido.setClassName(TERMUX, SERVICO);
        pedido.setAction("com.termux.RUN_COMMAND");
        pedido.putExtra("com.termux.RUN_COMMAND_PATH", PREFIXO + "/bin/bash");
        pedido.putExtra("com.termux.RUN_COMMAND_ARGUMENTS", new String[] { "-lc", comando() });
        pedido.putExtra("com.termux.RUN_COMMAND_WORKDIR", CASA);
        // numa sessão do terminal, na frente: a pessoa vê o site subir (e para com Ctrl+C), e o Termux na frente
        // consegue abrir o navegador
        pedido.putExtra("com.termux.RUN_COMMAND_BACKGROUND", false);
        pedido.putExtra("com.termux.RUN_COMMAND_SESSION_ACTION", "0");
        pedido.putExtra("com.termux.RUN_COMMAND_LABEL", rotulo());
        try {
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(pedido);
            else startService(pedido);
            avisar("Abrindo o " + rotulo() + " no Termux... Se nada abrir: no Termux, rode \"gemini-code app android preparar\".");
        } catch (SecurityException e) {
            avisar("O Termux recusou: rode \"gemini-code app android preparar\" no Termux e dê a permissão a este app.");
        } catch (RuntimeException e) {
            avisar("Não deu para falar com o Termux agora: abra o Termux uma vez e toque aqui de novo.");
        }
        finish();
    }

    private boolean termuxInstalado() {
        try {
            getPackageManager().getPackageInfo(TERMUX, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private void abrirLink(String endereco) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(endereco));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (RuntimeException e) {
            // sem navegador: o aviso já disse o que fazer
        }
    }

    private void avisar(String texto) {
        Toast.makeText(getApplicationContext(), texto, Toast.LENGTH_LONG).show();
    }
}
