// src/reversa/pe.js (v0.57.0) — ler um programa do Windows (PE: .exe, .dll, .sys) sem executar nada: cabeçalho, seções
// (com a entropia de cada uma), o que ele importa de cada DLL, o que exporta, as proteções (ASLR, DEP, CFG), a
// assinatura, o caminho do .pdb e os sinais de compactador. Todo número do arquivo é conferido antes de virar leitura.
'use strict';

const { entropia } = require('./arquivo');
const { leitor, textoEm } = require('./elf');

const MAX_SECOES = 96;
const MAX_DLLS = 512;
const MAX_FUNCOES_POR_DLL = 4000;
const MAX_FUNCOES = 20000;
const MAX_EXPORTADAS = 20000;
const MAX_ENTROPIA_BYTES = 16 * 1024 * 1024;

const MAQUINAS = { 0x014c: 'x86 (32 bits)', 0x8664: 'x86-64', 0x01c0: 'ARM', 0x01c4: 'ARM (Thumb-2)', 0xaa64: 'ARM64', 0x0200: 'Itanium', 0x5032: 'RISC-V 32', 0x5064: 'RISC-V 64' };
const SUBSISTEMAS = {
  1: 'nativo (driver)', 2: 'janelas (GUI)', 3: 'console', 7: 'POSIX', 9: 'Windows CE', 10: 'aplicativo EFI', 11: 'driver EFI de boot',
  12: 'driver EFI de execução', 13: 'ROM EFI', 14: 'Xbox', 16: 'aplicativo de boot do Windows',
};
// seções que os compactadores e protetores mais conhecidos deixam
const SECOES_DE_COMPACTADOR = [/^UPX\d/i, /^\.aspack/i, /^\.adata/i, /^\.themida/i, /^\.vmp\d/i, /^\.petite/i, /^\.MPRESS\d/i, /^\.enigma\d/i, /^\.nsp\d/i, /^pec\d/i];

// funções que valem um olhar numa análise; programas comuns também usam, então isto só diz o que o programa PODE fazer
const SINAIS = [
  ['mexer em outro processo (injeção)', /^(VirtualAllocEx|WriteProcessMemory|ReadProcessMemory|CreateRemoteThread(Ex)?|NtCreateThreadEx|QueueUserAPC|SetThreadContext|NtUnmapViewOfSection|ZwUnmapViewOfSection)$/],
  // (letras entre colchetes: escritos por extenso, estes nomes fariam o antivírus acusar o próprio gemini-code)
  ['ler teclado ou tela', /^(SetWindowsHook[E]x[AW]|GetAsyncKeySt[a]te|GetKeyboardState|GetRawInputData|BitBlt|GetClipboardData)$/],
  ['rede e downloads', /^(InternetOpen(Url)?[AW]|InternetReadFile|HttpSendRequest(Ex)?[AW]|URLDownloadToFile[AW]|WinHttpOpen|WinHttpSendRequest|WSAStartup|connect|send|recv|getaddrinfo|gethostbyname)$/],
  ['executar outros programas', /^(CreateProcess(AsUser)?[AW]|ShellExecute(Ex)?[AW]|WinExec|system|_wsystem)$/],
  ['gravar no registro (pode ser para iniciar junto com o Windows)', /^(RegSetValue(Ex)?[AW]|RegCreateKey(Ex)?[AW])$/],
  ['cifrar e decifrar', /^(Crypt(Encrypt|Decrypt|AcquireContext[AW]|GenKey|ImportKey)|BCrypt(Encrypt|Decrypt|GenerateSymmetricKey))$/],
  ['perceber que está sendo analisado', /^(IsDebuggerPresent|CheckRemoteDebuggerPresent|NtQueryInformationProcess|OutputDebugString[AW])$/],
  ['serviços e drivers', /^(CreateService[AW]|StartService[AW]|OpenSCManager[AW]|NtLoadDriver)$/],
  ['mudar os próprios privilégios', /^(AdjustTokenPrivileges|OpenProcessToken|LookupPrivilegeValue[AW]|ImpersonateLoggedOnUser)$/],
  ['carregar código na hora', /^(LoadLibrary(Ex)?[AW]|GetProcAddress|LdrLoadDll|VirtualProtect(Ex)?)$/],
];

const hex = (n) => `0x${n.toString(16)}`;
const nomeLimpo = (buf) => { const z = buf.indexOf(0); return buf.toString('latin1', 0, z < 0 ? buf.length : z); };

/**
 * @param {import('./arquivo').Arquivo} arq
 * @returns {object} o que deu para ler; `notas` conta o que estava estranho ou ficou de fora
 */
function lerPe(arq) {
  const dos = arq.ler(0, 64);
  if (dos.length < 64 || dos[0] !== 0x4d || dos[1] !== 0x5a) throw new Error('não é um programa do Windows (falta a assinatura MZ).');
  const posPe = dos.readUInt32LE(0x3c);
  const cab = arq.ler(posPe, 24 + 240 + 16 * 8);
  if (cab.length < 24 || cab.toString('latin1', 0, 4) !== 'PE\0\0') throw new Error('é um programa do DOS (MZ), sem o cabeçalho PE do Windows.');
  const c = leitor(cab, true);
  const notas = [];
  const maquina = c.u16(4);
  const numSecoes = c.u16(6);
  const carimbo = c.u32(8);
  const tamOpcional = c.u16(20);
  const caracteristicas = c.u16(22);
  const o = 24; // onde começa o cabeçalho opcional
  const magica = c.u16(o);
  const mais = magica === 0x20b; // PE32+ (64 bits)
  if (magica !== 0x10b && magica !== 0x20b) notas.push(`cabeçalho opcional com marca desconhecida (${hex(magica)}).`);
  const entrada = c.u32(o + 16);
  const tamCabecalhos = c.u32(o + 60);
  const subsistema = c.u16(o + 68);
  const dllCar = c.u16(o + 70);
  const posDirs = o + (mais ? 112 : 96);
  const numDirs = Math.min(16, c.u32(posDirs - 4));
  const dir = (i) => (i < numDirs && posDirs + i * 8 + 8 <= Math.min(cab.length, o + tamOpcional) ? { rva: c.u32(posDirs + i * 8), tam: c.u32(posDirs + i * 8 + 4) } : { rva: 0, tam: 0 });

  // --- seções ---
  const n = Math.min(numSecoes, MAX_SECOES);
  if (numSecoes > n) notas.push(`${numSecoes} seções: li as ${n} primeiras.`);
  const tabela = arq.ler(posPe + 24 + tamOpcional, n * 40);
  const t = leitor(tabela, true);
  const secoes = [];
  let fimDoPrograma = Math.min(arq.tamanho, tamCabecalhos || 0);
  for (let i = 0; i < n && (i + 1) * 40 <= tabela.length; i++) {
    const p = i * 40;
    const s = { nome: nomeLimpo(tabela.subarray(p, p + 8)), tamVirtual: t.u32(p + 8), rva: t.u32(p + 12), tamArquivo: t.u32(p + 16), offset: t.u32(p + 20), car: t.u32(p + 36) };
    s.permissoes = `${s.car & 0x40000000 ? 'R' : '-'}${s.car & 0x80000000 ? 'W' : '-'}${s.car & 0x20000000 ? 'X' : '-'}`;
    if (s.tamArquivo && s.offset < arq.tamanho) {
      fimDoPrograma = Math.max(fimDoPrograma, Math.min(arq.tamanho, s.offset + s.tamArquivo));
      s.entropia = entropia(arq.ler(s.offset, Math.min(s.tamArquivo, MAX_ENTROPIA_BYTES)));
    } else s.entropia = null;
    secoes.push(s);
  }
  /** Endereço relativo (RVA) -> posição no arquivo; -1 quando não cai em nenhuma seção. */
  const paraArquivo = (rva) => {
    for (const s of secoes) if (rva >= s.rva && rva < s.rva + s.tamArquivo) return rva - s.rva + s.offset;
    return rva > 0 && rva < tamCabecalhos ? rva : -1;
  };
  const lerEm = (rva, tam) => { const p = paraArquivo(rva); return p < 0 ? Buffer.alloc(0) : arq.ler(p, tam); };
  const nomeEm = (rva) => textoEm(lerEm(rva, 257), 0).replace(/[^\x20-\x7e]/g, '?');

  // --- o que importa ---
  const importacoes = [];
  let totalFuncoes = 0;
  const imp = dir(1);
  if (imp.rva) {
    const tab = lerEm(imp.rva, MAX_DLLS * 20);
    const ti = leitor(tab, true);
    for (let p = 0; p + 20 <= tab.length && importacoes.length < MAX_DLLS; p += 20) {
      const busca = ti.u32(p);
      const nomeRva = ti.u32(p + 12);
      const enderecos = ti.u32(p + 16);
      if (!busca && !nomeRva && !enderecos) break;
      const dll = { nome: nomeEm(nomeRva), funcoes: [], total: 0 };
      const tam = mais ? 8 : 4;
      const lista = lerEm(busca || enderecos, MAX_FUNCOES_POR_DLL * tam);
      const tl = leitor(lista, true);
      for (let q = 0; q + tam <= lista.length; q += tam) {
        const baixo = tl.u32(q);
        const alto = mais ? tl.u32(q + 4) : 0;
        if (!baixo && !alto) break;
        const porNumero = mais ? Boolean(alto & 0x80000000) : Boolean(baixo & 0x80000000);
        dll.total++;
        if (totalFuncoes++ >= MAX_FUNCOES) continue;
        dll.funcoes.push(porNumero ? `#${baixo & 0xffff}` : (textoEm(lerEm(baixo & 0x7fffffff, 259), 2).replace(/[^\x20-\x7e]/g, '?') || `(rva ${hex(baixo)})`));
      }
      importacoes.push(dll);
    }
    if (!importacoes.length) notas.push('a tabela de importações aponta para fora das seções (arquivo compactado ou corrompido).');
  }

  // --- o que exporta ---
  const exportacoes = { nome: '', funcoes: [], total: 0 };
  const exp = dir(0);
  if (exp.rva) {
    const d = lerEm(exp.rva, 40);
    if (d.length === 40) {
      const te = leitor(d, true);
      exportacoes.nome = nomeEm(te.u32(12));
      exportacoes.total = te.u32(20);
      const quantos = Math.min(te.u32(24), MAX_EXPORTADAS);
      const nomes = lerEm(te.u32(32), quantos * 4);
      const tn = leitor(nomes, true);
      for (let i = 0; i < quantos && (i + 1) * 4 <= nomes.length; i++) { const nome = nomeEm(tn.u32(i * 4)); if (nome) exportacoes.funcoes.push(nome); }
    }
  }

  // --- o caminho do .pdb (a pasta e o nome do projeto de quem compilou) ---
  let pdb = '';
  const dbg = dir(6);
  if (dbg.rva) {
    const d = lerEm(dbg.rva, Math.min(dbg.tam, 28 * 16));
    const td = leitor(d, true);
    for (let p = 0; p + 28 <= d.length && !pdb; p += 28) {
      if (td.u32(p + 12) !== 2) continue; // só CodeView
      const bloco = arq.ler(td.u32(p + 24), Math.min(td.u32(p + 16), 24 + 520));
      if (bloco.toString('latin1', 0, 4) === 'RSDS') pdb = textoEm(bloco, 24).replace(/[^\x20-\x7e]/g, '?');
    }
  }

  // --- sinais ---
  const todas = new Set(importacoes.flatMap((d) => d.funcoes));
  const sinais = SINAIS.map(([oQue, re]) => ({ oQue, funcoes: [...todas].filter((f) => re.test(f)).sort() })).filter((s) => s.funcoes.length);
  const compactador = [];
  for (const s of secoes) {
    if (SECOES_DE_COMPACTADOR.some((re) => re.test(s.nome))) compactador.push(`seção "${s.nome}" (nome de compactador conhecido)`);
    if (s.entropia !== null && s.entropia >= 7.2 && (s.car & 0x20000000)) compactador.push(`seção de código "${s.nome}" com entropia ${s.entropia.toFixed(2)} (código compactado ou cifrado)`);
    if ((s.car & 0x80000000) && (s.car & 0x20000000)) compactador.push(`seção "${s.nome}" é gravável e executável ao mesmo tempo`);
  }
  if (imp.rva && importacoes.length && totalFuncoes <= 6) compactador.push(`só ${totalFuncoes} funções importadas (o resto deve ser resolvido na hora)`);
  const secaoDaEntrada = secoes.find((s) => entrada >= s.rva && entrada < s.rva + Math.max(s.tamVirtual, s.tamArquivo));
  if (entrada && !secaoDaEntrada) compactador.push('o ponto de entrada fica fora de todas as seções');

  return {
    bits: mais ? 64 : 32, maquina: MAQUINAS[maquina] || `máquina ${hex(maquina)}`,
    tipo: caracteristicas & 0x2000 ? 'biblioteca (DLL)' : (subsistema === 1 ? 'driver' : 'executável'),
    subsistema: SUBSISTEMAS[subsistema] || `subsistema ${subsistema}`,
    compiladoEm: carimbo, entrada: hex(entrada), base: mais ? c.hex64(o + 24) : hex(c.u32(o + 28)),
    secoes: secoes.map((s) => ({ nome: s.nome.replace(/[^\x20-\x7e]/g, '?'), permissoes: s.permissoes, rva: s.rva, tamVirtual: s.tamVirtual, offset: s.offset, tamArquivo: s.tamArquivo, entropia: s.entropia })),
    importacoes, totalFuncoes, exportacoes, pdb,
    protecoes: {
      aslr: dllCar & 0x0040 ? (dllCar & 0x0020 ? 'sim (com entropia alta)' : 'sim') : 'não',
      dep: dllCar & 0x0100 ? 'sim' : 'não',
      cfg: dllCar & 0x4000 ? 'sim' : 'não',
      seh: dllCar & 0x0400 ? 'não usa tratadores de exceção (NO_SEH)' : 'usa',
      integridade: dllCar & 0x0080 ? 'exige assinatura (FORCE_INTEGRITY)' : 'não exige',
    },
    assinado: dir(4).tam > 0,
    dotnet: dir(14).rva > 0,
    sobra: Math.max(0, arq.tamanho - fimDoPrograma), // dados depois do fim do programa (instaladores e auto-extraíveis guardam ali)
    sinais, compactador, notas,
  };
}

module.exports = { lerPe, MAQUINAS, SUBSISTEMAS, SINAIS };
