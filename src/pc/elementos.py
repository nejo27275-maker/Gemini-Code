# src/pc/elementos.py (v0.107.0) — os botões, campos e links de uma janela do Linux, pela acessibilidade (AT-SPI).
# Quem chama: src/pc/linux.js, com "python3 -I" (nada da pasta atual é carregado).
#   elementos.py listar PID TITULO MAX MODO X Y   a janela desse processo com esse título (PID 0: a da frente)
#       MODO: tela (o X11 sabe a posição de cada um), janela (só dentro da janela, que está em X,Y) ou sem. Num app em GTK 4
#       é sempre sem: ele soma as posições sem contar as bordas e os espaços de dentro, e o clique cairia noutro lugar
#   elementos.py apertar PID CAMINHO NOME         aperta (ou põe o cursor em) um da lista, se ele ainda for o mesmo
#   elementos.py preencher PID CAMINHO NOME       escreve num campo o texto que vem pela entrada
# O que está escrito num campo de senha nunca sai daqui: o GTK 4 devolve a senha em texto puro no get_text, e por isso só se
# lê o que aparece na tela (get_string_at_offset, que vem com as bolinhas).
import json
import sys
import time
import warnings

import gi

warnings.simplefilter('ignore')
gi.require_version('Atspi', '2.0')
from gi.repository import Atspi  # noqa: E402

FIM = time.monotonic() + 14
SERVEM = {
    'push button': 'Button', 'button': 'Button', 'toggle button': 'Button', 'check box': 'CheckBox', 'radio button': 'RadioButton', 'switch': 'CheckBox',
    'menu': 'Menu', 'menu item': 'MenuItem', 'check menu item': 'MenuItem', 'radio menu item': 'MenuItem', 'link': 'Hyperlink', 'entry': 'Edit',
    'password text': 'Edit', 'text': 'Edit', 'combo box': 'ComboBox', 'list item': 'ListItem', 'page tab': 'TabItem', 'spin button': 'Spinner',
    'slider': 'Slider', 'heading': 'Text', 'label': 'Text', 'static': 'Text', 'table cell': 'Cell', 'tree item': 'TreeItem', 'icon': 'Image',
}
MARCAVEIS = ('check box', 'radio button', 'toggle button', 'switch', 'check menu item', 'radio menu item')
# o GTK 4 põe na lista de ações até "recortar" e "colar": só o que é um clique vale
CLIQUES = ('click', 'press', 'activate', 'toggle', 'open', 'jump', 'select', 'invoke')
BOLINHAS = set('\u25cf\u2022\u2219\u00b7\u2217*')


def seguro(f, padrao=None):
    try:
        return f()
    except Exception:
        return padrao


def filhos(o):
    for i in range(min(seguro(o.get_child_count, 0), 400)):
        f = seguro(lambda: o.get_child_at_index(i))
        if f is not None:
            yield i, f


def tem(o, estado):
    e = seguro(o.get_state_set)
    return bool(e and e.contains(estado))


def janelas():
    for _, app in filhos(Atspi.get_desktop(0)):
        pid = seguro(app.get_process_id, 0)
        for i, j in filhos(app):
            yield pid, i, j


def tem_foco(o, fundo=0):
    if tem(o, Atspi.StateType.FOCUSED):
        return True
    return fundo < 40 and time.monotonic() < FIM and any(tem_foco(f, fundo + 1) for _, f in filhos(o))


def achar(pid, titulo):
    todas = [t for t in janelas() if not pid or t[0] == pid]
    for serve in (lambda j: titulo and (seguro(j.get_name, '') or '') == titulo, lambda j: tem(j, Atspi.StateType.ACTIVE), tem_foco):
        for t in todas:
            if serve(t[2]):
                return t
    return todas[0] if todas and (pid or len(todas) == 1) else None


def escrito(o):
    r = seguro(lambda: Atspi.Text.get_string_at_offset(o, 0, Atspi.TextGranularity.LINE))
    return (r.content or '') if r is not None else ''


def valor_de(o, papel):
    if papel == 'password text':
        return '(senha)'
    if papel in MARCAVEIS:
        return 'marcado' if tem(o, Atspi.StateType.CHECKED) or tem(o, Atspi.StateType.PRESSED) else 'desmarcado'
    if papel in ('entry', 'text', 'spin button', 'combo box'):
        t = escrito(o)
        return '(senha)' if t and set(t.strip()) <= BOLINHAS and t.strip() else t
    return ''


def nome_de(o):
    n = seguro(o.get_name, '') or ''
    if n:
        return n
    # um campo sem nome: o rótulo que aponta para ele
    for r in seguro(o.get_relation_set, []) or []:
        if seguro(r.get_relation_type) == Atspi.RelationType.LABELLED_BY and seguro(r.get_n_targets, 0):
            return seguro(lambda: r.get_target(0).get_name(), '') or ''
    return seguro(o.get_description, '') or ''


def lugar(o, modo, x0, y0):
    if modo == 'sem':
        return None
    dentro = seguro(lambda: Atspi.Component.get_extents(o, Atspi.CoordType.WINDOW))
    if dentro is None or dentro.width < 1 or dentro.height < 1:
        return None
    if modo == 'tela':
        r = seguro(lambda: Atspi.Component.get_extents(o, Atspi.CoordType.SCREEN))
        # quem só sabe a posição dentro da janela diz 0,0 para todos na tela
        if r is not None and (r.x or r.y or not (dentro.x or dentro.y)):
            return r.x, r.y, r.width, r.height
    return x0 + dentro.x, y0 + dentro.y, dentro.width, dentro.height


def erra_o_lugar(janela):
    app = seguro(janela.get_application)
    versao = (seguro(lambda: app.get_toolkit_version(), '') or '').split('.')[0]
    return (seguro(lambda: app.get_toolkit_name(), '') or '').lower() == 'gtk' and versao.isdigit() and int(versao) >= 4


def listar(pid, titulo, maximo, modo, x0, y0):
    j = achar(pid, titulo)
    if j is None:
        return {'janela': '', 'itens': [], 'semJanela': True}
    dono, i0, raiz = j
    if erra_o_lugar(raiz):
        modo = 'sem'
    itens = []
    fila = [(raiz, str(i0), '')]
    while fila and len(itens) < maximo and time.monotonic() < FIM:
        o, caminho, do_pai = fila.pop(0)
        for i, f in filhos(o):
            if len(itens) >= maximo or time.monotonic() >= FIM:
                break
            if not tem(f, Atspi.StateType.SHOWING):
                continue
            papel = seguro(f.get_role_name, '') or ''
            aqui = caminho + '.' + str(i)
            nome = ''
            if papel in SERVEM:
                nome = nome_de(f)
                valor = valor_de(f, papel)
                # o texto de dentro de um botão é o próprio nome dele
                if (nome or valor) and not (SERVEM[papel] == 'Text' and nome == do_pai):
                    r = lugar(f, modo, x0, y0)
                    itens.append({
                        'tipo': SERVEM[papel], 'nome': nome[:160], 'valor': valor[:120], 'ligado': tem(f, Atspi.StateType.SENSITIVE),
                        **({'x': r[0], 'y': r[1], 'l': r[2], 'a': r[3]} if r else {}), 'pid': dono, 'caminho': aqui,
                    })
            fila.append((f, aqui, nome))
    return {'janela': seguro(raiz.get_name, '') or '', 'pid': dono, 'itens': itens}


def elemento(pid, caminho, nome):
    passos = [int(p) for p in caminho.split('.')]
    for dono, i, o in janelas():
        if dono != pid or i != passos[0]:
            continue
        for p in passos[1:]:
            o = seguro(lambda: o.get_child_at_index(p)) if o is not None else None
        if o is not None and nome_de(o)[:160] == nome:
            return o
    return None


def apertar(o):
    if (seguro(o.get_role_name, '') or '') not in ('entry', 'text', 'password text', 'spin button'):
        for i in range(min(seguro(lambda: Atspi.Action.get_n_actions(o), 0), 20)):
            if (seguro(lambda: Atspi.Action.get_action_name(o, i), '') or '').lower() in CLIQUES:
                return {'feito': bool(seguro(lambda: Atspi.Action.do_action(o, i), False))}
    seguro(lambda: Atspi.Component.grab_focus(o))
    time.sleep(0.05)
    return {'feito': tem(o, Atspi.StateType.FOCUSED)}


def preencher(o, texto):
    if valor_de(o, seguro(o.get_role_name, '') or '') == '(senha)':
        return {'feito': False, 'senha': True}
    seguro(lambda: Atspi.EditableText.set_text_contents(o, texto))
    time.sleep(0.05)
    return {'feito': escrito(o).rstrip('\n') == texto.split('\n')[0]}


a = sys.argv[1:]
if a[0] == 'listar':
    r = listar(int(a[1]), a[2], int(a[3]), a[4], int(a[5]), int(a[6]))
else:
    alvo = elemento(int(a[1]), a[2], a[3])
    if alvo is None:
        r = {'feito': False, 'sumiu': True}
    elif a[0] == 'preencher':
        r = preencher(alvo, sys.stdin.buffer.read().decode('utf-8', 'replace'))
    else:
        r = apertar(alvo)
print(json.dumps(r, ensure_ascii=True))
