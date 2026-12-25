'use strict';
// Liga um mouse de mentira numa área de trabalho Wayland sem nenhum (o Sway dos testes): sem um, os apps não criam o ponteiro e
// nenhum clique chega a eles. Num computador de verdade, é o mouse ou o touchpad dele. Fala o protocolo do Wayland direto pelo
// socket (o "virtual pointer" do wlroots) e segura o mouse ligado enquanto este programa estiver aberto.
const net = require('node:net');
const path = require('node:path');

const s = net.connect(path.resolve(process.env.XDG_RUNTIME_DIR || '', process.env.WAYLAND_DISPLAY || 'wayland-0'));
const n = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
const texto = (t) => { const b = Buffer.alloc(Math.ceil((t.length + 1) / 4) * 4); b.write(t); return Buffer.concat([n(t.length + 1), b]); };
const mandar = (objeto, pedido, ...partes) => { const corpo = Buffer.concat(partes); s.write(Buffer.concat([n(objeto, ((8 + corpo.length) << 16) | pedido), corpo])); };
const [TELA, LISTA, FIM, FABRICA, MOUSE] = [1, 2, 3, 4, 5];

mandar(TELA, 1, n(LISTA)); // get_registry
mandar(TELA, 0, n(FIM)); // sync: depois dele, a lista está completa
let resto = Buffer.alloc(0);
let achei = false;
s.on('data', (d) => {
  resto = Buffer.concat([resto, d]);
  while (resto.length >= 8) {
    const cabeca = resto.readUInt32LE(4);
    const tamanho = cabeca >>> 16;
    if (resto.length < tamanho) break;
    const [objeto, evento, corpo] = [resto.readUInt32LE(0), cabeca & 0xffff, resto.subarray(8, tamanho)];
    resto = resto.subarray(tamanho);
    if (objeto === TELA && evento === 0) { console.error('o Wayland recusou:', corpo.subarray(12).toString()); process.exit(1); }
    if (objeto === LISTA && evento === 0) {
      const t = corpo.readUInt32LE(4);
      const nome = corpo.toString('utf8', 8, 8 + t - 1);
      if (nome !== 'zwlr_virtual_pointer_manager_v1') continue;
      achei = true;
      mandar(LISTA, 0, corpo.subarray(0, 4), texto(nome), n(1, FABRICA));
      mandar(FABRICA, 0, n(0, MOUSE));
    }
    if (objeto === FIM) { if (!achei) { console.error('este ambiente não aceita um mouse virtual'); process.exit(1); } console.log('mouse ligado'); }
  }
});
s.on('error', (e) => { console.error(e.message); process.exit(1); });
s.on('close', () => process.exit(0));
