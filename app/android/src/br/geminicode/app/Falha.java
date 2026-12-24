package br.geminicode.app;

/**
 * O que deu errado ao falar com o Termux, em palavras e com o conserto. O que o Termux devolve: `err` (-1: sem erro
 * dele; os outros são recusas ou falhas do próprio Termux, com o texto em `errmsg`) e, se o comando rodou, `exitCode`
 * e as saídas. Nada do que o comando escreveu aparece aqui, a não ser o motivo já traduzido.
 * Java puro: testado sem o Android.
 */
final class Falha {
    static final String PREPARAR = "gemini-code app android preparar";
    static final String INSTALAR_TERMUX = "instalar-termux";
    static final String ABRIR_TERMUX = "abrir-termux";
    static final String PERMISSAO = "permissao";
    static final String NADA = "";

    final String motivo;
    final String texto;
    /** O que o botão do aviso faz: instalar o Termux, abrir o Termux, dar a permissão ou nada além de tentar de novo. */
    final String conserto;
    /** O comando que a pessoa cola no Termux, se houver ('' se não). */
    final String comando;

    Falha(String motivo, String texto, String conserto, String comando) {
        this.motivo = motivo;
        this.texto = texto;
        this.conserto = conserto;
        this.comando = comando;
    }

    static Falha semTermux() {
        return new Falha("sem-termux", "O Termux não está instalado. Instale o Termux (pelo F-Droid ou pelo GitHub dele) e, nele, o gemini-code.", INSTALAR_TERMUX, "");
    }

    static Falha semPermissao() {
        return new Falha("sem-permissao", "Falta a permissão \"Executar comandos no Termux\". Toque em \"Dar a permissão\". Se o Android não perguntar, instale este app de novo depois do Termux.", PERMISSAO, "");
    }

    static Falha recusou() {
        return new Falha("recusou", "O Android não deixou falar com o Termux agora. Abra o Termux uma vez e tente de novo.", ABRIR_TERMUX, "");
    }

    static Falha demorou() {
        return new Falha("demorou", "O gemini-code não respondeu a tempo. Abra o Termux para ver se ele está rodando e tente de novo.", ABRIR_TERMUX, "");
    }

    /** O motivo de um comando que não devolveu o bloco dele. */
    static Falha doTermux(int err, String errmsg, int saiuCom, String saidas) {
        String e = errmsg == null ? "" : errmsg;
        String s = saidas == null ? "" : saidas;
        if (e.contains("allow-external-apps")) {
            return new Falha("sem-licenca", "O Termux ainda não deixa outros apps rodarem comandos. Abra o Termux, cole o comando abaixo e responda \"s\".", ABRIR_TERMUX, PREPARAR);
        }
        if (saiuCom == 127 || s.contains("gemini-code: command not found") || s.contains("gemini-code: not found")) {
            return new Falha("sem-gemini-code", "O gemini-code não está instalado no Termux. Abra o Termux e instale (o jeito está na página do projeto).", ABRIR_TERMUX, "");
        }
        if (s.contains("Comando desconhecido") || s.contains("opção desconhecida") || s.contains("comando desconhecido")) {
            return new Falha("antigo", "O gemini-code do Termux é de antes deste app. Abra o Termux e atualize com o comando abaixo.", ABRIR_TERMUX, "gemini-code atualizar");
        }
        if (saiuCom == 137 || saiuCom == 143 || err == 0) {
            return new Falha("fechado", "O Android fechou o Termux no meio. Tire o Termux da economia de bateria (Configurações › Apps › Termux › Bateria › Sem restrições) e tente de novo.", ABRIR_TERMUX, "");
        }
        if (err != -1 && !e.isEmpty()) {
            return new Falha("termux", "O Termux não rodou o comando. Abra o Termux uma vez e tente de novo.", ABRIR_TERMUX, "");
        }
        return new Falha("sem-saida", "O gemini-code não respondeu como esperado. Abra o Termux e veja se ele roda: digite o comando abaixo.", ABRIR_TERMUX, "gemini-code testar");
    }
}
