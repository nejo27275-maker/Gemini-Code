"""Um controle simples de estoque, por loja."""


class Estoque:
    def __init__(self, loja, itens=None):
        self.loja = loja
        self.itens = {} if itens is None else dict(itens)

    def entrar(self, produto, quantidade):
        if quantidade <= 0:
            raise ValueError("a quantidade precisa ser maior que zero")
        self.itens[produto] = self.itens.get(produto, 0) + quantidade

    def sair(self, produto, quantidade):
        if quantidade <= 0:
            raise ValueError("a quantidade precisa ser maior que zero")
        if self.itens.get(produto, 0) < quantidade:
            raise ValueError(f"só há {self.itens.get(produto, 0)} de {produto} em {self.loja}")
        self.itens[produto] -= quantidade

    def total(self):
        return sum(self.itens.values())
