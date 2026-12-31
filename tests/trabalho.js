// trabalho.js — quanto uma conta deu de trabalho, em milissegundos do processador (e não do relógio). Os testes de "um texto feito para
// travar não trava" medem com isto: numa máquina ocupada por outros programas (as do GitHub ficam), o relógio anda sozinho, e uma
// conta de 0,4 s já passou de 4. Só para o que é conta mesmo: quem espera a rede, o disco ou um prazo mede com o relógio.
'use strict';

function trabalhado() {
  const { user, system } = process.cpuUsage();
  return Math.round((user + system) / 1000);
}

module.exports = { trabalhado };
