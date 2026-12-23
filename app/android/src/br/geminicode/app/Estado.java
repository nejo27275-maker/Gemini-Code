package br.geminicode.app;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * O que o widget mostra: a conversa, se a IA está pensando e o problema, se houve. Cada mudança devolve outro Estado
 * (nunca muda este), e ele inteiro cabe num texto (escrever/ler), que o app guarda.
 * Um pedido por vez: a resposta de um pedido antigo (de antes do "Nova conversa", ou que já passou do prazo) não entra.
 * Java puro: testado sem o Android.
 */
final class Estado {
    static final int PARADO = 0;
    static final int PENSANDO = 1;
    static final int ERRO = 2;
    /** O que o botão do aviso faz: o que resolve aquele problema (conserto()). */
    static final int TENTAR = 0;
    static final int COLAR_CHAVE = 1;
    static final int TROCAR_CHAVE = 2;
    static final int ABRIR_CHAT = 3;
    static final int ESCREVER = 4;
    /** Depois disso sem resposta, o widget para de dizer "Pensando" (o gemini-code e a página do app desistem antes). */
    static final long PRAZO_MS = 4 * 60 * 1000;
    static final int MAX_FALAS = 14;

    final int situacao;
    final List<Bloco.Fala> falas;
    /** A última pergunta mandada, como a pessoa escreveu (para o "Tentar de novo"). */
    final String pergunta;
    /** A pergunta (a última ou a próxima) começa outra conversa. */
    final boolean nova;
    final String pedido;
    final long desde;
    final String motivo;
    final String problema;
    final String conversa;
    final boolean encerrada;

    private Estado(int situacao, List<Bloco.Fala> falas, String pergunta, boolean nova, String pedido, long desde, String motivo,
        String problema, String conversa, boolean encerrada) {
        this.situacao = situacao;
        this.falas = Collections.unmodifiableList(falas);
        this.pergunta = pergunta;
        this.nova = nova;
        this.pedido = pedido;
        this.desde = desde;
        this.motivo = motivo;
        this.problema = problema;
        this.conversa = conversa;
        this.encerrada = encerrada;
    }

    static Estado vazio() {
        return new Estado(PARADO, new ArrayList<Bloco.Fala>(), "", false, "", 0, "", "", "", false);
    }

    boolean pensando() {
        return situacao == PENSANDO;
    }

    boolean temConversa() {
        return !falas.isEmpty();
    }

    int conserto() {
        switch (motivo) {
            case "sem-chave": return COLAR_CHAVE;
            case "chave-recusada": return TROCAR_CHAVE;
            case "trancada":
            case "longa": return ABRIR_CHAT;
            case "segredo": return ESCREVER;
            default: return TENTAR;
        }
    }

    /** A última pergunta espera a chave: quando a pessoa volta do app, ela vai de novo sozinha. */
    boolean esperaChave() {
        return situacao == ERRO && !pergunta.isEmpty() && (conserto() == COLAR_CHAVE || conserto() == TROCAR_CHAVE);
    }

    /** A pessoa mandou uma pergunta: ela já aparece, e a IA está pensando. */
    Estado perguntou(String texto, String pedido, long agora) {
        List<Bloco.Fala> f = new ArrayList<>(nova || encerrada ? new ArrayList<Bloco.Fala>() : falas);
        f.add(new Bloco.Fala(true, Marcado.escrever(texto)));
        while (f.size() > MAX_FALAS) f.remove(0);
        return new Estado(PENSANDO, f, texto, nova || encerrada, pedido, agora, "", "", nova || encerrada ? "" : conversa, false);
    }

    /** Tentar de novo a última pergunta (a que ficou sem resposta): ela já está na conversa. */
    Estado tentando(String pedido, long agora) {
        return new Estado(PENSANDO, falas, pergunta, nova, pedido, agora, "", "", conversa, false);
    }

    /** O bloco que respondeu o pedido (ou a releitura da conversa, com `pedido` vazio). */
    Estado chegou(String pedido, Bloco b) {
        boolean releitura = pedido.isEmpty();
        if (releitura ? situacao != PARADO || nova : situacao != PENSANDO || !pedido.equals(this.pedido)) return this;
        if (!b.ok()) {
            String m = b.campo("motivo");
            // com a senha do app, o que o widget mostrava some também: a conversa só abre com ela
            if (m.equals("trancada")) return new Estado(releitura ? PARADO : ERRO, new ArrayList<Bloco.Fala>(), pergunta, nova, "", 0, m, b.campo("texto"), "", false);
            if (releitura) return this;
            // o texto com uma chave ou senha não foi para a IA e não fica aqui: nem na tela, nem guardado
            if (m.equals("segredo")) return new Estado(ERRO, semAUltima(), "", nova, "", 0, m, b.campo("texto"), conversa, false);
            if (m.equals("encerrada")) return new Estado(ERRO, falas, pergunta, true, "", 0, m, b.campo("texto"), conversa, true);
            return falhou(this.pedido, m.isEmpty() ? "falhou" : m, b.campo("texto"));
        }
        List<Bloco.Fala> f = b.falas;
        if (f.size() > MAX_FALAS) f = f.subList(f.size() - MAX_FALAS, f.size());
        return new Estado(PARADO, new ArrayList<>(f), releitura ? "" : pergunta, false, "", 0, "", "", b.campo("conversa"), b.campo("encerrada").equals("1"));
    }

    private List<Bloco.Fala> semAUltima() {
        List<Bloco.Fala> f = new ArrayList<>(falas);
        if (!f.isEmpty() && f.get(f.size() - 1).minha) f.remove(f.size() - 1);
        return f;
    }

    /** O pedido não deu certo: a pergunta continua na tela, com o motivo e o "Tentar de novo". */
    Estado falhou(String pedido, String motivo, String texto) {
        if (situacao != PENSANDO || !pedido.equals(this.pedido)) return this;
        return new Estado(ERRO, falas, pergunta, nova, "", 0, motivo, texto, conversa, encerrada);
    }

    /** Passou do prazo sem resposta (o Android fechou o app ou o Termux no meio). */
    Estado conferirPrazo(long agora) {
        if (situacao != PENSANDO || (agora >= desde && agora - desde < PRAZO_MS)) return this;
        return falhou(pedido, "demorou", "A resposta não chegou: o Android pode ter fechado o app no meio. Tente de novo.");
    }

    /** "Nova conversa": a tela fica vazia e a próxima pergunta começa outra (a antiga continua guardada). */
    Estado comecarOutra() {
        return new Estado(PARADO, new ArrayList<Bloco.Fala>(), "", true, "", 0, "", "", "", false);
    }

    String escrever() {
        StringBuilder s = new StringBuilder("estado 1\n");
        s.append("situacao=").append(situacao).append('\n');
        s.append("pergunta=").append(Marcado.escrever(pergunta)).append('\n');
        s.append("nova=").append(nova ? 1 : 0).append('\n');
        s.append("pedido=").append(pedido).append('\n');
        s.append("desde=").append(desde).append('\n');
        s.append("motivo=").append(Marcado.escrever(motivo)).append('\n');
        s.append("problema=").append(Marcado.escrever(problema)).append('\n');
        s.append("conversa=").append(conversa).append('\n');
        s.append("encerrada=").append(encerrada ? 1 : 0).append('\n');
        for (Bloco.Fala f : falas) s.append("fala=").append(f.minha ? "voce|" : "ia|").append(f.cru).append('\n');
        return s.append("fim\n").toString();
    }

    /** O estado guardado; se não abrir (outro formato, cortado), começa vazio. */
    static Estado ler(String texto) {
        Bloco b = Bloco.ler(texto, "estado 1");
        if (b == null) return vazio();
        int situacao;
        long desde;
        try {
            situacao = Integer.parseInt(b.campo("situacao"));
            desde = Long.parseLong(b.campo("desde"));
        } catch (NumberFormatException e) {
            return vazio();
        }
        if (situacao < PARADO || situacao > ERRO) return vazio();
        return new Estado(situacao, new ArrayList<>(b.falas), b.campo("pergunta"), b.campo("nova").equals("1"), b.campo("pedido"), desde,
            b.campo("motivo"), b.campo("problema"), b.campo("conversa"), b.campo("encerrada").equals("1"));
    }
}
