import unittest

from estoque import Estoque


class TesteEstoque(unittest.TestCase):
    def test_entrar_e_sair(self):
        centro = Estoque("Centro", {"caneta": 10})
        centro.entrar("caneta", 5)
        centro.sair("caneta", 3)
        self.assertEqual(centro.total(), 12)

    def test_nao_sai_mais_do_que_ha(self):
        centro = Estoque("Centro", {"caneta": 1})
        with self.assertRaises(ValueError):
            centro.sair("caneta", 2)

    def test_lojas_novas_comecam_vazias(self):
        norte = Estoque("Norte")
        norte.entrar("lápis", 4)
        sul = Estoque("Sul")
        self.assertEqual(sul.total(), 0)


if __name__ == "__main__":
    unittest.main()
