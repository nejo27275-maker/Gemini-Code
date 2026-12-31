package br.geminicode.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.CompoundButton;
import android.widget.RadioGroup;
import android.widget.Switch;
import android.widget.TextView;

/**
 * "App e widget": pôr o widget na tela inicial, escolher onde a IA roda (neste app ou no gemini-code do Termux), os
 * ícones separados de cada modo e as permissões.
 */
public final class Ajustes extends Activity implements Site.Ouvinte {
    /** Os ícones de cada modo na lista de apps (o principal, "Gemini Code", fica sempre). */
    private static final String[] ICONES = { ".AbrirDesign", ".AbrirXadrez", ".AbrirBiblia", ".AbrirAutomacoes", ".AbrirTreino", ".AbrirMusica", ".AbrirDia" };

    private boolean conferindo;

    @Override
    protected void attachBaseContext(android.content.Context base) {
        super.attachBaseContext(Escolhas.comTema(base)); // o tema que a pessoa escolheu nas páginas
    }

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        setContentView(R.layout.ajustes);
        if (getActionBar() != null) getActionBar().setDisplayHomeAsUpEnabled(true);
        findViewById(R.id.por_widget).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (!Widget.fixar(Ajustes.this)) dizer(getString(R.string.widget_na_mao));
            }
        });
        RadioGroup onde = findViewById(R.id.onde);
        onde.check(Escolhas.noTermux(this) ? R.id.no_termux : R.id.no_app);
        onde.setOnCheckedChangeListener(new RadioGroup.OnCheckedChangeListener() {
            @Override
            public void onCheckedChanged(RadioGroup g, int id) {
                Escolhas.noTermux(Ajustes.this, id == R.id.no_termux);
                Conversa.trocouDeLugar(Ajustes.this);
                mostrar();
            }
        });
        findViewById(R.id.conferir_termux).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                conferir();
            }
        });
        Switch icones = findViewById(R.id.icones);
        icones.setChecked(temIcones());
        icones.setOnCheckedChangeListener(new CompoundButton.OnCheckedChangeListener() {
            @Override
            public void onCheckedChanged(CompoundButton b, boolean sim) {
                for (String i : ICONES) {
                    getPackageManager().setComponentEnabledSetting(new ComponentName(getPackageName(), getPackageName() + i),
                        sim ? PackageManager.COMPONENT_ENABLED_STATE_DEFAULT : PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
                }
            }
        });
        findViewById(R.id.permissoes).setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                App.abrirPermissoes(Ajustes.this);
            }
        });
        ((TextView) findViewById(R.id.sobre)).setText(getString(R.string.sobre, Navegador.versao(this), Paginas.de(this).versao()));
    }

    @Override
    public boolean onNavigateUp() {
        finish();
        return true;
    }

    private boolean temIcones() {
        return getPackageManager().getComponentEnabledSetting(new ComponentName(getPackageName(), getPackageName() + ICONES[0])) != PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
    }

    @Override
    protected void onResume() {
        super.onResume();
        mostrar();
        Widget.desenhar(this); // se o Android perdeu o desenho (os dados do app apagados, por exemplo), ele volta aqui
    }

    @Override
    protected void onDestroy() {
        if (conferindo) Site.parar();
        super.onDestroy();
    }

    private void mostrar() {
        findViewById(R.id.conferir_termux).setVisibility(Escolhas.noTermux(this) ? View.VISIBLE : View.GONE);
        boolean posto = Widget.existe(this);
        findViewById(R.id.widget_posto).setVisibility(posto ? View.VISIBLE : View.GONE);
        // v0.115.0: com o widget já na tela, pôr outro deixa de ser o botão principal daqui
        TextView por = findViewById(R.id.por_widget);
        por.setText(posto ? R.string.por_outro_widget : R.string.por_widget);
        por.setBackgroundResource(posto ? R.drawable.botao : R.drawable.botao_principal);
        por.setTextColor(getColor(posto ? R.color.texto : R.color.acento_texto));
        boolean mic = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
        String termux = !Termux.instalado(this) ? getString(R.string.termux_nao_tem) : getString(Termux.temPermissao(this) ? R.string.permitido : R.string.nao_permitido);
        ((TextView) findViewById(R.id.lista_permissoes)).setText(getString(R.string.permissoes_agora, getString(mic ? R.string.permitido : R.string.nao_permitido), termux));
    }

    /** Liga o gemini-code do Termux e diz o que falta, se faltar. */
    private void conferir() {
        if (conferindo) return;
        conferindo = true;
        TextView b = findViewById(R.id.conferir_termux);
        b.setEnabled(false);
        b.setText(R.string.conferindo);
        Site.ligar(this, this);
    }

    private void conferiu() {
        conferindo = false;
        TextView b = findViewById(R.id.conferir_termux);
        b.setEnabled(true);
        b.setText(R.string.conferir_termux);
    }

    @Override
    public void ligado(String base, String chave) {
        conferiu();
        dizer(getString(R.string.termux_ok));
        Conversa.reler(this);
    }

    @Override
    public void naoLigou(final Falha f) {
        conferiu();
        AlertDialog.Builder b = new AlertDialog.Builder(this).setMessage(f.comando.isEmpty() ? f.texto : f.texto + "\n\n" + f.comando).setNegativeButton(R.string.ok, null);
        if (!f.conserto.isEmpty()) {
            int rotulo = Falha.PERMISSAO.equals(f.conserto) ? R.string.dar_permissao : Falha.INSTALAR_TERMUX.equals(f.conserto) ? R.string.instalar_termux : R.string.abrir_termux;
            b.setPositiveButton(rotulo, new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface d, int qual) {
                    consertar(f);
                }
            });
        }
        if (!isFinishing()) b.show();
    }

    private void consertar(Falha f) {
        if (Falha.PERMISSAO.equals(f.conserto)) {
            requestPermissions(new String[] { Termux.PERMISSAO }, 1);
            return;
        }
        Intent i = Falha.INSTALAR_TERMUX.equals(f.conserto)
            ? new Intent(Intent.ACTION_VIEW, Uri.parse("https://f-droid.org/packages/com.termux/")) : Termux.abrir(this);
        if (!f.comando.isEmpty()) {
            android.content.ClipboardManager area = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            area.setPrimaryClip(android.content.ClipData.newPlainText("Gemini Code", f.comando));
        }
        try {
            if (i != null) startActivity(i);
        } catch (android.content.ActivityNotFoundException e) {
            dizer(getString(R.string.sem_app_para_isso));
        }
    }

    @Override
    public void onRequestPermissionsResult(int pedido, String[] permissoes, int[] r) {
        if (r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) conferir();
        else App.abrirPermissoes(this);
    }

    private void dizer(String texto) {
        if (!isFinishing()) new AlertDialog.Builder(this).setMessage(texto).setPositiveButton(R.string.ok, null).show();
    }
}
