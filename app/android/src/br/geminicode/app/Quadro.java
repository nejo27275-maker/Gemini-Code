package br.geminicode.app;

import android.content.Context;
import android.util.AttributeSet;
import android.widget.FrameLayout;

/** v0.115.0: a moldura da câmera: do tamanho que couber, com a proporção da imagem (a prévia não estica nem corta). */
public final class Quadro extends FrameLayout {
    private float proporcao = 0.75f;

    public Quadro(Context contexto, AttributeSet atributos) {
        super(contexto, atributos);
        setClipToOutline(true);
    }

    /** Largura dividida pela altura. Devolve se mudou (e então a tela se arruma de novo). */
    boolean proporcao(float nova) {
        if (nova <= 0 || Math.abs(nova - proporcao) < 0.001f) return false;
        proporcao = nova;
        requestLayout();
        return true;
    }

    @Override
    protected void onMeasure(int larguraPedida, int alturaPedida) {
        int l = MeasureSpec.getSize(larguraPedida);
        int a = MeasureSpec.getSize(alturaPedida);
        if (l > a * proporcao) l = Math.round(a * proporcao);
        else a = Math.round(l / proporcao);
        super.onMeasure(MeasureSpec.makeMeasureSpec(l, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(a, MeasureSpec.EXACTLY));
    }
}
