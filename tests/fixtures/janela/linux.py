# A janela dos testes de verdade no Linux (tests/computadorDeVerdade.test.js), em GTK 3: um campo, um campo de senha e um botão que
# entrega o que foi escrito. O outro teste usa o zenity, que é GTK 4.
import gi
gi.require_version('Gtk', '3.0')
from gi.repository import Gtk

j = Gtk.Window(title='Cadastro do teste')
j.set_default_size(420, 200)
j.move(160, 120)
g = Gtk.Grid(row_spacing=8, column_spacing=8, margin=16)
nome, senha = Gtk.Entry(), Gtk.Entry(visibility=False, input_purpose=Gtk.InputPurpose.PASSWORD)
for i, (rotulo, campo) in enumerate((('Nome', nome), ('Senha', senha))):
    r = Gtk.Label(label=rotulo)
    r.set_mnemonic_widget(campo)
    campo.set_hexpand(True)
    g.attach(r, 0, i, 1, 1)
    g.attach(campo, 1, i, 1, 1)
b = Gtk.Button(label='Enviar')
b.connect('clicked', lambda _: print(nome.get_text(), flush=True))
g.attach(b, 1, 2, 1, 1)
j.add(g)
j.connect('destroy', Gtk.main_quit)
j.show_all()
Gtk.main()
