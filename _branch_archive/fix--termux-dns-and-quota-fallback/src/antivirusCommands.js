// src/antivirusCommands.js (v0.60.0) — "gemini-code antivirus ...": varrer, vigiar os downloads, a quarentena, a chave do
// VirusTotal e o ClamAV. Isolar, devolver e apagar perguntam sempre. Guia: docs/ANTIVIRUS.md.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const L = (nivel, texto) => ({ nivel, texto });
const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });
const sim = (r) => /^\s*(s|sim|y|yes)\s*$/i.test(String(r || ''));

const USO = [
  'Uso: gemini-code antivirus [verificar] CAMINHO   varre um arquivo ou uma pasta (APK, programa, script, documento, ZIP...)',
  '     gemini-code antivirus downloads             varre a pasta de downloads do aparelho',
  '     gemini-code antivirus vigiar [PASTA] [--agir]   vigia os downloads: avisa (e com --agir isola) o que chegar com vírus',
  '     gemini-code antivirus isolar ARQUIVO         põe na quarentena (sai do lugar, sem apagar; pergunta antes)',
  '     gemini-code antivirus quarentena            o que está isolado',
  '     gemini-code antivirus restaurar ID [--para CAMINHO]   devolve um arquivo isolado (pergunta antes)',
  '     gemini-code antivirus apagar ID             apaga de vez um arquivo isolado (pergunta antes)',
  '     gemini-code antivirus chave                 a sua chave do VirusTotal (grátis; digitada sem aparecer)',
  '     gemini-code antivirus clamav                o ClamAV (antivírus livre): está instalado? como instalar e atualizar',
  '     gemini-code antivirus teste                 confere se o antivírus pega o arquivo de teste EICAR (inofensivo)',
  '  Opções da varredura: --sem-internet (nenhuma consulta), --sem-clamav, --vt N (consultas ao VirusTotal; padrão 4), --todos',
];

function lerFlags(args, { valor = [], bool = [] } = {}) {
  const f = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (!a.startsWith('--')) { f._.push(a); continue; }
    const nome = a.slice(2);
    if (bool.includes(nome)) f[nome] = true;
    else if (valor.includes(nome)) {
      if (i + 1 >= args.length) throw new Error(`falta o valor de ${a}`);
      f[nome] = String(args[++i]);
    } else throw new Error(`opção desconhecida: ${a}. Veja: gemini-code antivirus ajuda`);
  }
  return f;
}

/**
 * @param {string[]} args
 * @param {{ av?, quarentena?, motores?, ask?, perguntarSegredos?, imprimir?, sinal?, home? }} deps
 */
async function executar(args, deps = {}) {
  const av = deps.av || require('./antivirus');
  const q = deps.quarentena || require('./antivirus/quarentena');
  const motores = deps.motores || require('./antivirus/motores');
  const ask = deps.ask || ((p) => require('./ui/prompt').ask(p));
  const comum = require('./antivirus/comum');
  let [sub, ...resto] = args;
  const SUBS = ['verificar', 'varrer', 'downloads', 'vigiar', 'isolar', 'quarentena', 'restaurar', 'apagar', 'chave', 'clamav', 'teste', 'ajuda', 'help', '--help'];
  if (sub !== undefined && !SUBS.includes(sub)) { resto = [sub, ...resto]; sub = 'verificar'; }
  try {
    switch (sub) {
      case undefined: case 'ajuda': case 'help': case '--help':
        return { linhas: USO.map((t) => L('texto', t)), codigo: 0 };

      case 'verificar': case 'varrer': case 'downloads': {
        const f = lerFlags(resto, { valor: ['vt'], bool: ['sem-internet', 'sem-clamav', 'todos'] });
        let alvo = f._[0];
        if (sub === 'downloads') {
          alvo = av.pastaDownloads({ home: deps.home || os.homedir() });
          if (!alvo) return falha('não achei a pasta de downloads. No Termux, rode uma vez: termux-setup-storage (e permita o acesso aos arquivos).');
        }
        if (!alvo) return falha('diga o que varrer: gemini-code antivirus verificar ARQUIVO_OU_PASTA (ou: gemini-code antivirus downloads)');
        const vt = f.vt !== undefined ? Number(f.vt) : undefined;
        if (vt !== undefined && (!Number.isInteger(vt) || vt < 0 || vt > 500)) return falha('--vt precisa ser um número de 0 a 500');
        const v = await av.varrer(alvo, { consultar: !f['sem-internet'], clamav: !f['sem-clamav'], ...(vt !== undefined ? { maxVirusTotal: vt } : {}) });
        return { linhas: av.linhasDoRelatorio(v, { todos: Boolean(f.todos) }), codigo: v.contagem.perigo ? 1 : 0 };
      }

      case 'vigiar': {
        const f = lerFlags(resto, { valor: ['intervalo'], bool: ['agir'] });
        const pasta = f._[0] ? path.resolve(f._[0]) : av.pastaDownloads({ home: deps.home || os.homedir() });
        if (!pasta) return falha('não achei a pasta de downloads (no Termux: termux-setup-storage). Ou diga a pasta: gemini-code antivirus vigiar PASTA');
        const intervalo = f.intervalo !== undefined ? Number(f.intervalo) : 15;
        if (!Number.isFinite(intervalo) || intervalo < 5 || intervalo > 3600) return falha('--intervalo em segundos, de 5 a 3600');
        if (f.agir && !sim(await ask(`Vigiar ${comum.limpar(pasta, 200)} e ISOLAR sozinho (quarentena, dá para devolver) o que um antivírus detectar ou vier disfarçado? (s/N) `))) {
          return { linhas: [L('dim', 'Nada feito.')], codigo: 0 };
        }
        const imprimir = deps.imprimir || ((l) => console.log(l));
        imprimir(`Vigiando ${comum.limpar(pasta, 200)} a cada ${intervalo} s${f.agir ? ' (isola o que for detectado)' : ' (só avisa)'}. Ctrl+C para parar.`);
        await av.vigiar({
          pasta, intervaloMs: intervalo * 1000, agir: Boolean(f.agir), signal: deps.sinal,
          aoEvento: (e) => {
            if (e.tipo === 'inicio') imprimir(`${e.arquivos} arquivo(s) já estavam lá (não são varridos de novo).`);
            else if (e.tipo === 'varrido') imprimir(`${comum.ROTULO[e.nivel]}  ${comum.limpar(path.basename(e.caminho), 120)}`);
            else if (e.tipo === 'isolado') imprimir(`Isolado: ${comum.limpar(path.basename(e.caminho), 120)} (id ${e.id}; devolver: gemini-code antivirus restaurar ${e.id})`);
            else if (e.tipo === 'erro') imprimir(`Não li ${comum.limpar(path.basename(e.caminho), 120)}: ${comum.limpar(e.erro, 200)}`);
          },
        });
        return { linhas: [L('dim', 'Vigilância parada.')], codigo: 0 };
      }

      case 'isolar': {
        const alvo = resto[0];
        if (!alvo) return falha('diga o arquivo: gemini-code antivirus isolar ARQUIVO');
        if (!sim(await ask(`Isolar ${comum.limpar(path.resolve(alvo), 300)}? Ele sai de onde está e vai para a quarentena (dá para devolver). (s/N) `))) return { linhas: [L('dim', 'Nada feito.')], codigo: 0 };
        const it = q.isolar(alvo, { motivo: 'isolado por você no terminal' });
        return { linhas: [L('ok', `Isolado (id ${it.id}).`), L('dim', `Devolver: gemini-code antivirus restaurar ${it.id}   Apagar de vez: gemini-code antivirus apagar ${it.id}`)], codigo: 0 };
      }

      case 'quarentena': {
        const itens = q.listar();
        if (!itens.length) return { linhas: [L('ok', 'A quarentena está vazia.')], codigo: 0 };
        return {
          linhas: [L('texto', `${itens.length} arquivo(s) isolado(s):`), ...itens.map((it) => L('texto', `  ${it.id}  ${comum.limpar(it.nome, 120)}  (${new Date(it.quando).toLocaleString('pt-BR')}; era ${comum.limpar(it.original, 200)})${it.motivo ? ` — ${comum.limpar(it.motivo, 160)}` : ''}`))],
          codigo: 0,
        };
      }

      case 'restaurar': {
        const f = lerFlags(resto, { valor: ['para'] });
        if (!f._[0]) return falha('diga o id: gemini-code antivirus restaurar ID (a lista: gemini-code antivirus quarentena)');
        const item = q.listar().find((x) => x.id === f._[0]);
        if (!item) return falha('esse id não existe na quarentena (veja: gemini-code antivirus quarentena)');
        const destino = path.resolve(f.para || item.original);
        if (!sim(await ask(`Devolver ${comum.limpar(item.nome, 120)} para ${comum.limpar(destino, 300)}? Ele foi isolado porque: ${comum.limpar(item.motivo || 'você pediu', 200)}. (s/N) `))) return { linhas: [L('dim', 'Nada feito.')], codigo: 0 };
        const r = q.restaurar(item.id, { para: f.para || null });
        return { linhas: [L('ok', `Devolvido para ${comum.limpar(r.restauradoEm, 300)} (sem permissão de execução).`)], codigo: 0 };
      }

      case 'apagar': {
        if (!resto[0]) return falha('diga o id: gemini-code antivirus apagar ID');
        const item = q.listar().find((x) => x.id === resto[0]);
        if (!item) return falha('esse id não existe na quarentena (veja: gemini-code antivirus quarentena)');
        if (!sim(await ask(`Apagar DE VEZ ${comum.limpar(item.nome, 120)} (não dá para desfazer)? (s/N) `))) return { linhas: [L('dim', 'Nada feito.')], codigo: 0 };
        q.apagar(item.id);
        return { linhas: [L('ok', 'Apagado.')], codigo: 0 };
      }

      case 'chave': {
        if (resto.length) return falha('a chave nunca vai na linha de comando: rode só "gemini-code antivirus chave" e cole quando ela pedir');
        const perguntar = deps.perguntarSegredos || ((ps) => require('./ui/prompt').perguntarSegredos(ps));
        const [chave] = await perguntar([{ pergunta: 'Chave da API do VirusTotal (virustotal.com > seu perfil > API key; não aparece ao colar): ' }]);
        if (!chave || !String(chave).trim()) return { linhas: [L('dim', 'Nada mudou.')], codigo: 0 };
        motores.salvarChaveVirusTotal(chave);
        return { linhas: [L('ok', 'Chave do VirusTotal guardada (só neste aparelho; a IA não lê). Só o SHA-256 dos arquivos é consultado, nunca o arquivo.')], codigo: 0 };
      }

      case 'clamav': {
        const prog = motores.acharClamscan();
        const linhas = [prog ? L('ok', `ClamAV instalado: ${prog}`) : L('aviso', 'O ClamAV não está instalado (ou está numa pasta que o gemini-code não usa por segurança).')];
        linhas.push(
          L('texto', 'Instalar: no Termux, "pkg install clamav" (se o pacote existir para o seu aparelho); no Linux, "sudo apt install clamav clamav-freshclam".'),
          L('texto', 'Depois, baixe a base de vírus (uns 300 MB) com: freshclam. O gemini-code usa o ClamAV sozinho nas varreduras.'),
          L('dim', 'Sem o ClamAV, o antivírus usa as listas online (Team Cymru e, com a sua chave, o VirusTotal) e os sinais.'),
        );
        return { linhas, codigo: 0 };
      }

      case 'teste': {
        // o arquivo de teste dos antivírus, numa pasta temporária: tem de ser detectado (e é apagado depois)
        const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-eicar-'));
        try {
          const arq = path.join(pasta, 'eicar.com.txt');
          fs.writeFileSync(arq, comum.EICAR, { mode: 0o600 });
          const v = await av.varrer(arq, { consultar: false });
          const ok = v.resultados[0] && v.resultados[0].nivel === 'perigo';
          return {
            linhas: [ok ? L('ok', 'Funcionando: o arquivo de teste EICAR (inofensivo) foi detectado.') : L('erro', 'O arquivo de teste NÃO foi detectado: algo está errado.'), ...av.linhasDoRelatorio(v).slice(1, -2)],
            codigo: ok ? 0 : 1,
          };
        } finally { fs.rmSync(pasta, { recursive: true, force: true }); }
      }

      default:
        return falha(`não conheço "${sub}". Veja: gemini-code antivirus ajuda`);
    }
  } catch (e) {
    return falha(String((e && e.message) || e));
  }
}

module.exports = { executar, USO };
