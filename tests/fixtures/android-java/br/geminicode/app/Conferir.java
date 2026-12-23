package br.geminicode.app;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

/**
 * Só para o teste (tests/apk.test.js): lê da entrada um pedido por linha ("nome base64 base64...") e escreve o que as
 * classes de Java puro do app entenderam, uma linha por pedido, com os textos em base64. Não vai para o APK.
 */
public final class Conferir {
    private Conferir() {
    }

    private static String b64(String t) {
        return Base64.getEncoder().encodeToString(t.getBytes(StandardCharsets.UTF_8));
    }

    /** As falas com o texto e os destaques: "voce:texto:tipo-inicio-fim,..." */
    private static String falas(Iterable<Bloco.Fala> falas) {
        StringBuilder s = new StringBuilder();
        for (Bloco.Fala f : falas) {
            Marcado m = Marcado.ler(f.cru);
            s.append(' ').append(f.minha ? "voce" : "ia").append(':').append(b64(m.texto)).append(':');
            for (Marcado.Trecho t : m.trechos) s.append(t.tipo).append('-').append(t.inicio).append('-').append(t.fim).append(',');
        }
        return s.toString();
    }

    private static String estado(Estado e) {
        return e.situacao + " " + b64(e.pergunta) + " " + (e.nova ? 1 : 0) + " " + b64(e.motivo) + " " + b64(e.problema) + " " + b64(e.conversa) + " " + (e.encerrada ? 1 : 0) + falas(e.falas);
    }

    private static String fazer(String nome, String[] v) {
        switch (nome) {
            case "bloco": {
                Bloco b = Bloco.ler(v[0], Bloco.WIDGET);
                return b == null ? "nada" : (b.ok() ? "ok " : "erro ") + b64(b.campo("motivo")) + " " + b64(b.campo("texto")) + " " + b64(b.campo("conversa")) + " " + b64(b.campo("encerrada")) + falas(b.falas);
            }
            case "vaievolta":
                return b64(Marcado.ler(Marcado.escrever(v[0])).texto);
            case "conversa": { // a pergunta, a resposta dela e o que ficou guardado
                Estado e = Estado.vazio().perguntou(v[0], "p1", 1000);
                Estado pensando = Estado.ler(e.escrever());
                Estado respondeu = Estado.ler(pensando.chegou("p1", Bloco.ler(v[1], Bloco.WIDGET)).escrever());
                Estado atrasada = respondeu.perguntou("outra", "p2", 2000).chegou("p1", Bloco.ler(v[1], Bloco.WIDGET));
                return estado(pensando) + " | " + estado(respondeu) + " | " + estado(atrasada) + " | " + estado(atrasada.conferirPrazo(2000 + Estado.PRAZO_MS)) + " | " + estado(respondeu.comecarOutra());
            }
            case "problema": { // a pergunta que não deu certo: o que fica na tela e o que o botão do aviso faz
                Estado e = Estado.vazio().perguntou("antes", "p1", 1000).chegou("p1", Bloco.ler(v[1], Bloco.WIDGET));
                e = Estado.ler(e.perguntou(v[0], "p2", 2000).chegou("p2", Bloco.ler(v[2], Bloco.WIDGET)).escrever());
                return e.conserto() + " " + (e.esperaChave() ? 1 : 0) + " " + estado(e);
            }
            case "indice": {
                Indice i = Indice.ler(v[0]);
                Indice.Pagina p = i.achar(v[1]);
                return b64(i.versao) + " " + (p == null ? "nada" : b64(p.arquivo) + " " + b64(p.tipo) + " " + b64(p.cabecalhos.toString()));
            }
            case "falha": {
                Falha f = Falha.doTermux(Integer.parseInt(v[0]), v[1], Integer.parseInt(v[2]), v[3]);
                return b64(f.motivo) + " " + b64(f.texto) + " " + b64(f.conserto) + " " + b64(f.comando);
            }
            default:
                throw new IllegalArgumentException(nome);
        }
    }

    public static void main(String[] args) throws IOException {
        ByteArrayOutputStream tudo = new ByteArrayOutputStream();
        byte[] parte = new byte[8192];
        for (int n = System.in.read(parte); n > 0; n = System.in.read(parte)) tudo.write(parte, 0, n);
        PrintStream saida = new PrintStream(System.out, true, "UTF-8");
        for (String linha : new String(tudo.toByteArray(), StandardCharsets.UTF_8).split("\n")) {
            String[] p = linha.split(" ", -1);
            String[] v = new String[p.length - 1];
            for (int i = 1; i < p.length; i++) v[i - 1] = new String(Base64.getDecoder().decode(p[i]), StandardCharsets.UTF_8);
            try {
                saida.println(fazer(p[0], v));
            } catch (IllegalArgumentException e) {
                saida.println("recusou " + b64(String.valueOf(e.getMessage())));
            }
        }
    }
}
