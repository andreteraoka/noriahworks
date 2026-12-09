"""Testes da Roda de Perguntas. Execute com: python3 -m unittest -v test_server"""
import json
import os
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request

_dados = tempfile.TemporaryDirectory()
os.environ["RODA_DATA_DIR"] = _dados.name

import server  # noqa: E402

TEMAS_PEDIDOS = {
    "Português", "Literatura", "Ciências", "História", "Geografia", "Atualidades",
    "Música Brasileira", "Bíblia", "Matemática", "Conhecimentos Gerais",
    "Economia doméstica", "Saúde humana",
}


def aparelho(n):
    return f"aparelho-teste-{n:04d}-xx"


class TestBanco(unittest.TestCase):
    def test_perguntas_e_faixas_por_tema(self):
        temas_padrao = [t for t in server.TEMAS if t["padrao"]]
        self.assertEqual(len(server.BANCO), 456)
        self.assertEqual({t["nome"] for t in temas_padrao}, TEMAS_PEDIDOS)
        self.assertEqual([t["id"] for t in server.TEMAS if not t["padrao"]], ["encontros-cristaos"])
        for tema in temas_padrao:
            if tema["id"] in ("economia-domestica", "saude-humana"):
                self.assertEqual((tema["total"], tema["infantil"], tema["junior"]), (14, 0, 0))
                continue
            self.assertEqual(tema["total"], 34, tema["id"])
            self.assertEqual(tema["junior"], 6, tema["id"])
            # Partida só com perguntas infantis de um tema ainda tem o mínimo.
            self.assertGreaterEqual(tema["infantil"], 10, tema["id"])

    def test_formato_das_perguntas(self):
        textos = set()
        for pid, p in server.BANCO.items():
            alternativas = server.alternativas(p)
            self.assertIn(len(alternativas), (3, 4), pid)
            self.assertEqual(len(set(a.casefold() for a in alternativas)), len(alternativas), pid)
            self.assertTrue(all(a.strip() for a in alternativas), pid)
            self.assertIn(p["nivel"], ("infantil", "geral", "junior", "adulto"), pid)
            self.assertGreater(len(p["explicacao"]), 40, pid)
            self.assertTrue(p["pergunta"].strip(), pid)
            self.assertNotIn(p["pergunta"], textos, pid)
            textos.add(p["pergunta"])

    def test_escolha_sem_repeticao(self):
        temas = server.TEMAS_PADRAO
        vistas = [set(), set()]
        usadas = []
        vistas_total = set()
        for _ in range(24):  # 24 partidas × 15 = 360 de 368 questões padrão
            ids = server.escolher_perguntas(temas, "todas", vistas, usadas)
            self.assertEqual(len(ids), 15)
            self.assertFalse(vistas_total & set(ids))
            vistas_total |= set(ids)
            usadas += ids
        self.assertEqual(len(vistas_total), 360)
        ultimas = server.escolher_perguntas(temas, "todas", vistas, usadas, quantidade=8)
        self.assertEqual(len(ultimas), 8)
        self.assertFalse(vistas_total & set(ultimas))
        # Banco esgotado: ainda monta a partida, repetindo o mínimo.
        self.assertEqual(len(server.escolher_perguntas(temas, "todas", vistas, usadas[-100:])), 15)

    def test_escolha_evita_o_que_os_jogadores_viram(self):
        temas = [t["id"] for t in server.TEMAS]
        vista_por_alguem = set(list(server.BANCO)[:200])
        ids = server.escolher_perguntas(temas, "todas", [vista_por_alguem], [])
        self.assertFalse(set(ids) & vista_por_alguem)

    def test_escolha_mistura_temas(self):
        temas = server.TEMAS_PADRAO
        ids = server.escolher_perguntas(temas, "todas", [], [])
        por_tema = {}
        for pid in ids:
            por_tema[server.BANCO[pid]["tema"]] = por_tema.get(server.BANCO[pid]["tema"], 0) + 1
        self.assertEqual(len(por_tema), 12)
        self.assertLessEqual(max(por_tema.values()), 2)
        for a, b in zip(ids, ids[1:]):
            self.assertNotEqual(server.BANCO[a]["tema"], server.BANCO[b]["tema"])

    def test_banco_para_nove_a_dez_anos(self):
        temas = [t["id"] for t in server.TEMAS]
        junior = server.candidatas(temas, "junior")
        self.assertEqual(len(junior), 60)
        self.assertTrue(all(p["nivel"] == "junior" for p in junior))
        self.assertTrue(all(p["nivel"] != "junior" for p in server.candidatas(temas, "todas")))

    def test_filtro_adulto_exclui_questoes_de_outras_faixas(self):
        ids = server.escolher_perguntas(server.TEMAS_PADRAO, "adulto", [], [])
        self.assertEqual(len(ids), 15)
        self.assertTrue(all(server.BANCO[pid]["nivel"] == "adulto" for pid in ids))
        temas = [t["id"] for t in server.TEMAS]
        self.assertEqual(len(server.candidatas(temas, "adulto")), 191)
        self.assertEqual(len(server.candidatas(server.TEMAS_PADRAO, "adulto")), 173)
        self.assertTrue(all(t["adulto"] >= 5 for t in server.TEMAS))

    def test_filtro_infantil(self):
        temas = [t["id"] for t in server.TEMAS]
        ids = server.escolher_perguntas(temas, "infantil", [], [])
        self.assertEqual(len(ids), 15)
        self.assertTrue(all(server.BANCO[i]["nivel"] == "infantil" for i in ids))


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

    def criar(self, joga=True, **extra):
        status, sala = self.chamar("/api/salas", {"nome": "Vó Ana", "joga": joga, "dispositivo": aparelho(0), **extra})
        self.assertEqual(status, 201)
        self.codigo, self.token = sala["codigo"], sala["token"]
        return sala

    def org(self, acao, **extra):
        return self.chamar(f"/api/salas/{self.codigo}/organizador", {"acao": acao, "token": self.token, "dispositivo": aparelho(0), **extra})

    def entrar(self, n, nome=None, **extra):
        return self.chamar(f"/api/salas/{self.codigo}/entrar", {"nome": nome or f"Pessoa {n}", "dispositivo": aparelho(n), **extra})

    def responder(self, n, alternativa, pergunta=None):
        sala = server.salas[self.codigo]
        indice = sala["indice"] if pergunta is None else pergunta
        return self.chamar(f"/api/salas/{self.codigo}/responder", {"dispositivo": aparelho(n), "pergunta": indice, "alternativa": alternativa})

    def certa(self):
        sala = server.salas[self.codigo]
        return sala["perguntas"][sala["indice"]]["ordem"].index(0)

    def estado(self, n=0, token=None):
        cabecalhos = {"X-Organizador": token} if token else {}
        return self.chamar(f"/api/salas/{self.codigo}/estado?d={aparelho(n)}", cabecalhos=cabecalhos)


class TestSala(Base):
    def test_rotas_basicas(self):
        status, versao = self.chamar("/api/versao")
        self.assertEqual((status, versao["perguntas"]), (200, 456))
        status, temas = self.chamar("/api/temas", prefixo="/roda-de-perguntas")
        self.assertEqual((status, len(temas["temas"])), (200, 13))
        for caminho in ("/", "/app.js", "/estilo.css", "/vendor/qrcode.js", "/icone.svg"):
            with urllib.request.urlopen(self.url + "/roda-de-perguntas" + caminho) as resposta:
                self.assertEqual(resposta.status, 200)
        # Os arquivos de perguntas (com as respostas) não são servidos.
        for caminho in ("/perguntas/01-portugues.json", "/../perguntas/01-portugues.json", "/perguntas/legado/v1.json", "/server.py"):
            status, _ = self.chamar(caminho)
            self.assertEqual(status, 404, caminho)

    def test_encontros_cristaos_exige_selecao_e_comenta_alternativas_na_ordem(self):
        self.criar()
        _, estado = self.estado(token=self.token)
        self.assertEqual(estado["config"]["temas"], list(server.TEMAS_PADRAO))
        self.assertEqual(self.org("configurar", temas=["encontros-cristaos"])[0], 200)
        status, estado = self.org("iniciar")
        self.assertEqual((status, estado["total"]), (200, 15))
        pergunta = estado["pergunta"]
        self.assertEqual(pergunta["tema"], "encontros-cristaos")
        self.assertNotIn("motivos", pergunta)
        self.assertNotIn("fonte", pergunta)
        banco = server.BANCO[pergunta["id"]]
        _, estado = self.responder(0, self.certa())
        revelada = estado["pergunta"]
        self.assertEqual(revelada["fonte"], banco["fonte"])
        self.assertEqual(
            {revelada["alternativas"][m["alternativa"]]: m["texto"] for m in revelada["motivos"]},
            dict(zip(banco["erradas"], banco["motivos"])),
        )

    def test_retomada_preserva_pergunta_do_banco_anterior(self):
        self.criar()
        self.assertEqual(self.org("iniciar")[0], 200)
        sala = server.salas[self.codigo]
        antiga = server.BANCO_LEGADO["pt01"]
        ordem = list(reversed(range(len(server.alternativas(antiga)))))
        sala["perguntas"][0] = {"id": "pt01", "ordem": ordem}
        server.gravar()
        server.salas.clear()
        server.carregar()
        _, estado = self.estado(token=self.token)
        self.assertEqual(estado["fase"], "pergunta")
        self.assertEqual(estado["pergunta"]["texto"], antiga["pergunta"])
        self.assertEqual(estado["pergunta"]["alternativas"], server.alternativas(antiga)[::-1])
        _, revelada = self.responder(0, self.certa())
        self.assertEqual(revelada["pergunta"]["explicacao"], antiga["explicacao"])

    def test_cria_sala_so_adultos(self):
        self.criar(faixa="adulto")
        status, estado = self.org("iniciar")
        self.assertEqual((status, estado["total"]), (200, 15))
        self.assertEqual(estado["config"]["faixa"], "adulto")
        self.assertEqual(estado["config"]["faixa_nome"], "Só adultos")
        self.assertTrue(all(server.BANCO[p["id"]]["nivel"] == "adulto"
                            for p in server.salas[self.codigo]["perguntas"]))

    def test_cria_sala_junior_e_sorteia_perguntas_da_faixa(self):
        self.criar(faixa="junior")
        status, estado = self.org("iniciar")
        self.assertEqual((status, estado["total"]), (200, 15))
        self.assertEqual(estado["config"]["faixa"], "junior")
        for pergunta in server.salas[self.codigo]["perguntas"]:
            self.assertEqual(server.BANCO[pergunta["id"]]["nivel"], "junior")

    def test_fonte_de_saude_so_e_exibida_na_revelacao(self):
        self.criar()
        self.assertEqual(self.org("configurar", temas=["saude-humana"])[0], 200)
        status, estado = self.org("iniciar")
        self.assertEqual((status, estado["total"]), (200, 14))
        self.assertNotIn("fonte", estado["pergunta"])
        _, estado = self.responder(0, self.certa())
        self.assertIn("fonte", estado["pergunta"])

    def test_partida_completa(self):
        self.criar(joga=True)
        self.assertEqual(self.entrar(1)[0], 200)
        self.assertEqual(self.entrar(2, "pessoa 1")[0], 409)  # nome repetido (sem acento/caixa)
        self.assertEqual(self.entrar(2)[0], 200)
        status, estado = self.org("liberar_todos")
        self.assertEqual(estado["em_jogo"], 3)
        self.assertEqual(self.org("configurar", tempo=20)[0], 200)
        status, estado = self.org("iniciar")
        self.assertEqual((status, estado["fase"], estado["total"]), (200, "pergunta", 15))
        self.assertNotIn("certa", estado["pergunta"])
        self.assertNotIn("explicacao", estado["pergunta"])

        for numero in range(15):
            certa = self.certa()
            errada = (certa + 1) % len(estado["pergunta"]["alternativas"])
            self.assertEqual(self.responder(1, certa)[0], 200)
            self.assertEqual(self.responder(1, errada)[0], 409)  # não muda a resposta
            # Ninguém vê a resposta antes do fim.
            _, visto = self.estado(2)
            self.assertNotIn("certa", visto["pergunta"])
            self.assertEqual(self.responder(2, errada)[0], 200)
            _, estado = self.responder(0, certa)  # o organizador joga: último a responder revela
            self.assertEqual(estado["fase"], "revelacao")
            self.assertEqual(estado["pergunta"]["certa"], certa)
            self.assertTrue(estado["pergunta"]["explicacao"])
            self.assertEqual(self.responder(1, certa)[0], 409)
            _, estado = self.org("proxima")
        self.assertEqual(estado["fase"], "final")
        ranking = {r["nome"]: r for r in estado["ranking"]}
        self.assertEqual(ranking["Pessoa 1"]["acertos"], 15)
        self.assertEqual(ranking["Pessoa 2"]["acertos"], 0)
        self.assertEqual(ranking["Pessoa 2"]["pontos"], 0)
        self.assertGreaterEqual(ranking["Pessoa 1"]["pontos"], 1500)
        self.assertLessEqual(ranking["Pessoa 1"]["pontos"], 2250)
        self.assertEqual(ranking["Pessoa 2"]["posicao"], 3)
        _, eu = self.estado(2)
        self.assertEqual(eu["eu"]["historico"], [False] * 15)

        # Nova partida na mesma sala não repete nenhuma pergunta.
        primeiras = {p["id"] for p in server.salas[self.codigo]["perguntas"]}
        _, estado = self.org("iniciar")
        self.assertEqual(estado["fase"], "pergunta")
        self.assertEqual(estado["partida"], 2)
        segundas = {p["id"] for p in server.salas[self.codigo]["perguntas"]}
        self.assertFalse(primeiras & segundas)
        self.assertTrue(all(r["pontos"] == 0 for r in estado["ranking"]))

    def test_tempo_esgotado_e_empate(self):
        self.criar(joga=False)
        self.entrar(1)
        self.entrar(2)
        self.org("liberar_todos")
        self.org("configurar", tempo=15)
        self.org("iniciar")
        sala = server.salas[self.codigo]
        self.responder(1, self.certa())
        # Simula o fim do prazo: o próximo pedido revela a pergunta.
        sala["prazo"] = time.time() - 0.1
        sala["inicio"] = time.time() - 15
        _, estado = self.estado(1)
        self.assertEqual(estado["fase"], "revelacao")
        self.assertEqual(estado["eu"]["resposta"], self.certa())
        _, estado = self.estado(2)
        self.assertIsNone(estado["eu"]["resposta"])
        self.assertEqual(estado["eu"]["ganho"], 0)
        # Depois do prazo a resposta é recusada.
        self.assertEqual(self.responder(2, 0)[0], 409)

        self.org("proxima")
        # Os dois acertam na mesma hora: empate em pontos divide a posição.
        sala["respostas"] = {}
        sala["inicio"] = time.time()
        for jogador in server.em_jogo(sala):
            jogador["pontos"] = 0
        self.responder(1, self.certa())
        _, estado = self.responder(2, self.certa())
        self.assertEqual(estado["fase"], "revelacao")
        posicoes = [r["posicao"] for r in estado["ranking"]]
        if estado["ranking"][0]["pontos"] == estado["ranking"][1]["pontos"]:
            self.assertEqual(posicoes, [1, 1])

    def test_organizador_controla(self):
        self.criar(joga=False)
        self.assertEqual(self.org("iniciar")[0], 409)  # ninguém liberado
        self.entrar(1)
        self.assertEqual(self.chamar(f"/api/salas/{self.codigo}/organizador", {"acao": "iniciar", "token": "x"})[0], 403)
        self.assertEqual(self.org("configurar", temas=[])[0], 400)
        self.assertEqual(self.org("configurar", tempo=7)[0], 400)
        self.assertEqual(self.org("configurar", temas=["biblia"], faixa="infantil", tempo=0)[0], 200)
        self.org("liberar_todos")
        _, estado = self.org("iniciar")
        self.assertEqual(estado["total"], 15)
        ids = [p["id"] for p in server.salas[self.codigo]["perguntas"]]
        self.assertTrue(all(server.BANCO[i]["tema"] == "biblia" and server.BANCO[i]["nivel"] == "infantil" for i in ids))
        self.assertIsNone(estado["pergunta"]["restante"])  # sem limite de tempo
        self.assertEqual(self.org("configurar", tempo=30)[0], 409)  # no meio da partida
        _, estado = self.org("revelar")
        self.assertEqual(estado["fase"], "revelacao")
        # Entrada no meio da partida: entra com zero ponto.
        self.assertEqual(self.entrar(3)[0], 200)
        _, estado = self.org("liberar", id=server.jogador_do_aparelho(server.salas[self.codigo], aparelho(3))["id"])
        self.assertEqual(estado["em_jogo"], 2)
        self.org("proxima")
        _, estado = self.org("encerrar")
        self.assertEqual(estado["fase"], "final")
        _, estado = self.org("nova_partida")
        self.assertEqual((estado["fase"], estado["partida"]), ("espera", 2))

    def test_vistas_dos_aparelhos(self):
        temas = ["matematica"]
        ja_vistas = [p["id"] for p in server.BANCO.values() if p["tema"] == "matematica"][:15]
        self.criar(joga=False)
        self.entrar(1, vistas=ja_vistas + ["inexistente", 42])
        self.org("liberar_todos")
        self.org("configurar", temas=temas)
        self.org("iniciar")
        ids = {p["id"] for p in server.salas[self.codigo]["perguntas"]}
        self.assertEqual(len(ids), 15)
        self.assertFalse(ids & set(ja_vistas))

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
        _, estado = self.estado(0, self.token)
        versao = estado["versao"]
        resultado = {}

        def esperar():
            resultado["dados"] = self.chamar(f"/api/salas/{self.codigo}/estado?v={versao}&d={aparelho(0)}")

        fio = threading.Thread(target=esperar)
        fio.start()
        time.sleep(0.3)
        self.entrar(5)
        fio.join(5)
        self.assertGreater(resultado["dados"][1]["versao"], versao)

    def test_persistencia(self):
        self.criar()
        self.entrar(1)
        self.org("liberar_todos")
        self.org("iniciar")
        with server.condicao:
            server.gravar()
        copia = dict(server.salas)
        server.salas.clear()
        server.carregar()
        self.assertEqual(set(server.salas), set(copia))
        sala = server.salas[self.codigo]
        self.assertEqual(sala["fase"], "pergunta")
        self.assertGreater(sala["prazo"], time.time())


if __name__ == "__main__":
    unittest.main()
