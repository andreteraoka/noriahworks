"""Testes da Brincadeira dos Números. Execute com: python3 -m unittest -v test_server"""
import json
import os
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request

_dados = tempfile.TemporaryDirectory()
os.environ["BRINCADEIRA_DATA_DIR"] = _dados.name

import server  # noqa: E402


def aparelho(n):
    return f"aparelho-teste-{n:04d}-xx"


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Manipulador)
        cls.http.daemon_threads = True
        cls.url = f"http://127.0.0.1:{cls.http.server_address[1]}"
        threading.Thread(target=cls.http.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()

    def setUp(self):
        server.salas.clear()
        server.criacoes_por_ip.clear()
        server.encerradas.clear()

    def chamar(self, caminho, corpo=None, cabecalhos=None, prefixo=""):
        dados = None if corpo is None else json.dumps(corpo).encode()
        pedido = urllib.request.Request(self.url + prefixo + caminho, data=dados, headers=cabecalhos or {})
        if dados is not None:
            pedido.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(pedido, timeout=30) as resposta:
                return resposta.status, json.loads(resposta.read())
        except urllib.error.HTTPError as erro:
            return erro.code, json.loads(erro.read())

    def criar(self, joga=False):
        status, sala = self.chamar("/api/salas", {"nome": "Vó Ana", "joga": joga, "aceite": True, "dispositivo": aparelho(0)})
        self.assertEqual(status, 201)
        self.codigo, self.token = sala["codigo"], sala["token"]
        return sala

    def org(self, acao, **extra):
        return self.chamar(f"/api/salas/{self.codigo}/organizador", {"acao": acao, "token": self.token, **extra})

    def entrar(self, n, nome=None):
        return self.chamar(f"/api/salas/{self.codigo}/entrar", {"nome": nome or f"Pessoa {n}", "dispositivo": aparelho(n)})


class TestCartela(unittest.TestCase):
    def test_cartela_tradicional(self):
        grade = server.nova_cartela([])
        self.assertEqual(grade[2][2], 0)
        for c in range(5):
            coluna = [grade[l][c] for l in range(5) if grade[l][c]]
            self.assertTrue(all(c * 15 < n <= c * 15 + 15 for n in coluna))
            self.assertEqual(len(set(coluna)), len(coluna))
        self.assertEqual(sum(1 for linha in grade for n in linha if n), 24)

    def test_faltas(self):
        grade = server.nova_cartela([])
        self.assertEqual(server.faltas(grade, {0}), {"horizontal": 4, "vertical": 4, "cheia": 24})
        linha = set(grade[0]) | {0}
        self.assertEqual(server.faltas(grade, linha)["horizontal"], 0)


class TestSala(Base):
    def test_rotas_basicas(self):
        status, versao = self.chamar("/api/versao")
        self.assertEqual((status, versao["app"]), (200, "brincadeira-dos-numeros"))
        status, _ = self.chamar("/api/versao", prefixo="/brincadeira-dos-numeros")
        self.assertEqual(status, 200)
        with urllib.request.urlopen(self.url + "/") as resposta:
            self.assertIn(b"Brincadeira", resposta.read())
            self.assertIn("default-src 'self'", resposta.headers["Content-Security-Policy"])
        status, _ = self.chamar("/../server.py")
        self.assertEqual(status, 404)

    def test_exige_aceite(self):
        status, corpo = self.chamar("/api/salas", {"nome": "X", "dispositivo": aparelho(0)})
        self.assertEqual(status, 400)
        self.assertIn("apostas", corpo["erro"])

    def test_fluxo_e_limite(self):
        self.criar(joga=True)
        for n in range(1, 12):
            self.assertEqual(self.entrar(n)[0], 200)
        # Mesmo aparelho não ganha outra cartela; nome repetido é recusado.
        status, estado = self.entrar(1, "Outro nome")
        self.assertEqual(estado["eu"]["nome"], "Pessoa 1")
        self.assertEqual(self.entrar(50, "pessoa 1")[0], 409)
        # O aparelho do organizador continua com a própria cartela.
        self.assertEqual(self.entrar(0)[1]["eu"]["nome"], "Vó Ana")
        # Jogador não executa ações de organizador.
        status, _ = self.chamar(f"/api/salas/{self.codigo}/organizador", {"acao": "iniciar", "token": "x"})
        self.assertEqual(status, 403)

        status, estado = self.org("liberar_todos")
        self.assertEqual(estado["cartelas"], 11)  # organizador + 10
        pendentes = [j for j in estado["jogadores"] if j["status"] == "pendente"]
        self.assertEqual(len(pendentes), 1)
        self.assertEqual(self.org("liberar", id=pendentes[0]["id"])[0], 409)
        self.org("recusar", id=pendentes[0]["id"])

        _, visto = self.chamar(f"/api/salas/{self.codigo}/estado?d={aparelho(1)}")
        self.assertEqual(visto["eu"]["status"], "liberado")
        self.assertEqual(len(visto["eu"]["cartela"]), 5)
        self.assertIsNone(visto["org"])
        self.assertEqual({j["status"] for j in visto["jogadores"]}, {"liberado"})

        self.assertEqual(self.org("iniciar")[0], 200)
        self.assertEqual(self.entrar(60)[0], 409)  # rodada em andamento
        sorteios = 0
        while True:
            status, estado = self.org("sortear")
            if status != 200:
                break
            sorteios += 1
            for aviso in estado["org"]["avisos"]:
                self.org("lido", aviso=aviso["id"])
        _, estado = self.chamar(f"/api/salas/{self.codigo}/estado", cabecalhos={"X-Organizador": self.token})
        self.assertEqual(estado["org"]["avisos"], [])
        self.assertEqual(estado["fase"], "encerrada")
        self.assertEqual(set(estado["vencedores"]), set(server.PREMIOS))
        self.assertLessEqual(sorteios, 75)
        self.assertEqual(sorteios, max(v["ordem"] for v in estado["vencedores"].values()))

        status, estado = self.org("nova_rodada")
        self.assertEqual((estado["fase"], estado["rodada"], estado["sorteados"]), ("espera", 2, []))
        self.assertEqual(estado["cartelas"], 11)

    def test_empate_e_aviso(self):
        self.criar()
        self.entrar(1)
        self.entrar(2)
        self.org("liberar_todos")
        self.org("premios", premios=["horizontal"])
        sala = server.salas[self.codigo]
        # Mesma primeira linha nas duas cartelas para forçar empate.
        a, b = [j for j in sala["jogadores"]]
        b["cartela"][0] = list(a["cartela"][0])
        self.org("iniciar")
        sala["sorteados"] = [n for n in a["cartela"][0][:-1] if n]
        server.avaliar(sala, sala["sorteados"][-1])
        sala["sorteados"].append(a["cartela"][0][-1])
        server.avaliar(sala, a["cartela"][0][-1])
        aviso = sala["avisos"][-1]
        self.assertEqual(len(aviso["ganhadores"]), 2)
        self.assertEqual(sala["fase"], "encerrada")
        self.assertTrue(any("Empate" in f["texto"] for f in sala["feed"]))

    def test_azarao(self):
        self.criar()
        self.entrar(1)
        self.entrar(2)
        self.org("liberar_todos")
        self.org("premios", premios=["cheia", "azarao"])
        self.org("iniciar")
        while server.salas[self.codigo]["fase"] == "jogando":
            self.org("sortear")
        sala = server.salas[self.codigo]
        jogadores = server.com_cartela(sala)
        ultimo = max(j["completou"] for j in jogadores)
        azarao = sala["vencedores"]["azarao"]
        self.assertEqual(azarao["ordem"], ultimo)
        self.assertEqual(set(azarao["jogadores"]), {j["id"] for j in jogadores if j["completou"] == ultimo})

    def test_encerrar_sala(self):
        self.criar()
        self.entrar(1)
        codigo = self.codigo
        # Só o organizador encerra.
        status, _ = self.chamar(f"/api/salas/{codigo}/organizador", {"acao": "fechar_sala", "token": "errado"})
        self.assertEqual(status, 403)
        resultado = {}

        def esperar():
            _, estado = self.chamar(f"/api/salas/{codigo}/estado?d={aparelho(1)}")
            resultado["primeiro"] = self.chamar(f"/api/salas/{codigo}/estado?v={estado['versao']}&d={aparelho(1)}")

        fio = threading.Thread(target=esperar)
        fio.start()
        time.sleep(0.4)
        status, corpo = self.org("fechar_sala")
        self.assertEqual((status, corpo["encerrada"]), (200, True))
        fio.join(5)
        # Quem estava esperando recebe o aviso na hora.
        self.assertEqual(resultado["primeiro"][0], 404)
        self.assertIn("encerrada pelo organizador", resultado["primeiro"][1]["erro"])
        self.assertNotIn(codigo, server.salas)
        status, corpo = self.entrar(2)
        self.assertEqual(status, 404)
        self.assertIn("encerrada pelo organizador", corpo["erro"])
        self.assertEqual(self.org("iniciar")[0], 404)
        # O código não volta a ser sorteado enquanto o aviso vale.
        self.assertIn(codigo, server.encerradas)

    def test_long_polling(self):
        self.criar()
        _, estado = self.chamar(f"/api/salas/{self.codigo}/estado?v=0")
        versao = estado["versao"]
        resultado = {}

        def esperar():
            resultado["r"] = self.chamar(f"/api/salas/{self.codigo}/estado?v={versao}", cabecalhos={"X-Organizador": self.token})

        tarefa = threading.Thread(target=esperar)
        tarefa.start()
        self.entrar(1)
        tarefa.join(10)
        self.assertFalse(tarefa.is_alive())
        status, novo = resultado["r"]
        self.assertGreater(novo["versao"], versao)
        self.assertIsNotNone(novo["org"])

    def test_persistencia(self):
        self.criar(joga=True)
        server.gravar()
        server.salas.clear()
        server.carregar()
        self.assertIn(self.codigo, server.salas)


if __name__ == "__main__":
    unittest.main()
