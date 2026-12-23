// A janela dos testes de verdade no Mac (tests/computadorDeVerdade.test.js), em JavaScript do osascript: um campo, um campo de senha e um
// botão que grava o que foi escrito.
/* global ObjC, $ */
ObjC.import('Cocoa');
// eslint-disable-next-line no-unused-vars -- quem chama é o osascript
function run(argv) {
  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy(0);
  const w = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(200, 300, 420, 200), 15, 2, false);
  w.title = $('Cadastro do teste');
  const campo = function (classe, nome, y) {
    const c = classe.alloc.initWithFrame($.NSMakeRect(140, y, 250, 24));
    c.setAccessibilityLabel($(nome));
    w.contentView.addSubview(c);
    return c;
  };
  const nome = campo($.NSTextField, 'Nome', 150);
  campo($.NSSecureTextField, 'Senha', 110);
  ObjC.registerSubclass({
    name: 'GcAlvoDoTeste',
    methods: { 'enviar:': { types: ['void', ['id']], implementation: function () { nome.stringValue.writeToFileAtomicallyEncodingError($(argv[0]), true, 4, null); } } },
  });
  const alvo = $.GcAlvoDoTeste.alloc.init;
  const b = $.NSButton.alloc.initWithFrame($.NSMakeRect(280, 20, 110, 32));
  b.title = $('Enviar'); b.bezelStyle = 1; b.target = alvo; b.action = 'enviar:';
  w.contentView.addSubview(b);
  // o menu Editar que todo app tem: é ele que atende o cmd+A
  const menu = $.NSMenu.alloc.init;
  menu.addItem($.NSMenuItem.alloc.init);
  const editar = $.NSMenu.alloc.initWithTitle($('Edit'));
  for (const [titulo, acao, letra] of [['Cut', 'cut:', 'x'], ['Copy', 'copy:', 'c'], ['Paste', 'paste:', 'v'], ['Select All', 'selectAll:', 'a']]) editar.addItemWithTitleActionKeyEquivalent($(titulo), acao, $(letra));
  const doEditar = $.NSMenuItem.alloc.init;
  doEditar.submenu = editar;
  menu.addItem(doEditar);
  app.mainMenu = menu;
  w.makeKeyAndOrderFront(null);
  app.activateIgnoringOtherApps(true);
  app.run;
}
