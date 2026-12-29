"""Testes das regras, dos robôs, do sigilo das cartas e do servidor do Truco Paulista."""
import json
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import robo
import server
import truco
from falas import HUMOR, PERSONAGENS, SITUACOES, audio_de, todas

APARELHO = ["aparelho-numero-%04d" % i for i in range(5)]


def mao_com(maos, vira="4O", pe=3, pontos=(0, 0)):
    mao = truco.nova_mao(pe, list(pontos), [c for m in maos for c in m] + [vira])
    mao.update(quem_pediu=[], blefes={})
    return mao


class Regras(unittest.TestCase):
    def test_manilha_e_forca(self):
        self.assertEqual([truco.manilha_de(v + "O") for v in "473Q2"], ["5", "Q", "4", "J", "3"])
        ordem = [truco.forca_carta("5" + n, "5") for n in "OECP"]
        self.assertEqual(ordem, [10, 11, 12, 13])
        self.assertGreater(truco.forca_carta("5O", "5"), truco.forca_carta("3P", "5"))
        self.assertEqual(len(set(truco.BARALHO)), 40)

    def test_quem_leva_a_mao(self):
        E = truco.EMPATE
        for res, fim in [([0], None), ([0, 0], 0), ([0, 1], None), ([None, 1], 1), ([1, None], 1), ([None, None], None),
                         ([0, 1, 1], 1), ([0, 1, None], 0), ([None, None, 1], 1), ([None, None, None], E)]:
            self.assertEqual(truco.decidir_mao(res), fim, res)

    def test_vaza_empatada_e_saida(self):
        self.assertEqual(truco.avaliar_vaza([(0, 9), (1, 9), (2, 1), (3, 2)]), (None, 1))
        self.assertEqual(truco.avaliar_vaza([(0, 9), (1, 1), (2, 9), (3, 2)]), (0, 0))

    def test_sequencia_de_pedidos(self):
        mao = mao_com([["4P", "4E", "4C"], ["6O", "6E", "6C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"]])
        self.assertEqual(truco.pedir(mao, 0), 3)
        with self.assertRaises(truco.ErroRegra):
            truco.pedir(mao, 2)  # o parceiro não aumenta o próprio pedido
        self.assertEqual(truco.pedir(mao, 1), 6)
        self.assertEqual(truco.pedir(mao, 2), 9)
        truco.responder(mao, 3, True)
        self.assertEqual((mao["valor"], mao["etapa"], mao["vez"]), (9, "jogar", 0))
        self.assertFalse(truco.pode_pedir(mao, 0))
        truco.jogar(mao, 0, 0)
        self.assertEqual(truco.pedir(mao, 1), 12)
        truco.responder(mao, 0, False)
        self.assertEqual((mao["vencedor"], mao["ganhos"]), (1, 9))

    def test_correr_do_primeiro_truco_vale_um(self):
        mao = mao_com([["4P", "4E", "4C"], ["6O", "6E", "6C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"]])
        truco.pedir(mao, 0)
        truco.responder(mao, 1, False)
        self.assertEqual((mao["vencedor"], mao["ganhos"]), (0, 1))

    def test_mao_de_onze_e_de_ferro(self):
        mao = truco.nova_mao(0, [11, 5])
        self.assertEqual((mao["tipo"], mao["etapa"], mao["time_onze"]), ("onze", "onze", 0))
        with self.assertRaises(truco.ErroRegra):
            truco.decidir_onze(mao, 1, True)
        truco.decidir_onze(mao, 2, True)
        self.assertEqual(mao["valor"], 3)
        self.assertFalse(any(truco.pode_pedir(mao, i) for i in range(4)))
        self.assertEqual(truco.nova_mao(0, [11, 11])["tipo"], "ferro")

    def test_carta_coberta_perde_e_so_vale_depois_da_primeira(self):
        mao = mao_com([["3P", "3E", "3C"], ["6O", "6E", "6C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"]])
        with self.assertRaises(truco.ErroRegra):
            truco.jogar(mao, 0, 0, True)
        for i in range(4):
            truco.jogar(mao, i, 0)
        truco.seguir(mao)
        truco.jogar(mao, 0, 0, True)
        for i in (1, 2, 3):
            truco.jogar(mao, i, 0)
        self.assertEqual(mao["vazas"][1]["time"], 1)


class Robos(unittest.TestCase):
    def test_nao_ve_cartas_alheias(self):
        a = mao_com([["4P", "3E", "2C"], ["6O", "6E", "6C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"]])
        b = mao_com([["4P", "3E", "2C"], ["5P", "5C", "5E"], ["AO", "AE", "AC"], ["KO", "KE", "KC"]])
        self.assertEqual(robo.ponto_de_vista(a, 0, [0, 0]), robo.ponto_de_vista(b, 0, [0, 0]))

    def test_ganha_com_a_carta_certa(self):
        # Última carta da vaza decisiva: basta o 3, e o zap fica guardado.
        mao = mao_com([["6O", "6E", "6C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"], ["5P", "3E", "4C"]])
        for i in range(3):
            truco.jogar(mao, i, 0)
        jeito = {"agressao": 0, "blefe": 0}
        mao["ultimo_time"] = 1  # sem direito a pedir: só a carta importa
        escolhas = [robo.jogada(robo.ponto_de_vista(mao, 3, [0, 0]), jeito)["indice"] for _ in range(8)]
        self.assertGreaterEqual(escolhas.count(1), 7)

    def test_corre_sem_nada_e_aceita_com_tudo(self):
        for cartas, esperado in ((["4P", "4E", "6C"], "correr"), (["5P", "5C", "3E"], "aceitar")):
            mao = mao_com([["7O", "7E", "7C"], cartas, ["QO", "QE", "QC"], ["6O", "6E", "4C"]])
            truco.pedir(mao, 0)
            mao["quem_pediu"] = [0]
            nota = robo.avaliar_pedido(robo.ponto_de_vista(mao, 1, [0, 0]), 400)
            self.assertEqual("aceitar" if nota["aceitar"] > nota["correr"] else "correr", esperado, nota)

    def test_blefa_as_vezes(self):
        jeito = {"agressao": .7, "blefe": 1}  # 3,5% por jogada: em 300, a chance de nenhum blefe é desprezível
        mao = mao_com([["4P", "6E", "7C"], ["7O", "7E", "4C"], ["QO", "QE", "QC"], ["6O", "6P", "4E"]], pontos=(3, 9))
        pv = robo.ponto_de_vista(mao, 0, [3, 9])
        pedidos = sum(robo.jogada(pv, jeito)["pedir"] for _ in range(300))
        self.assertGreater(pedidos, 0)
        self.assertEqual(sum(robo.jogada(pv, {"agressao": .3, "blefe": 0})["pedir"] for _ in range(20)), 0)


class Falas(unittest.TestCase):
    def test_todo_personagem_tem_tudo(self):
        self.assertEqual(set(HUMOR), SITUACOES)
        for pid, p in PERSONAGENS.items():
            self.assertEqual(set(p["falas"]), SITUACOES, pid)
            for humor in set(HUMOR.values()):
                self.assertTrue((server.WEB / "personagens" / f"{pid}-{humor}.webp").is_file(), (pid, humor))
        for pid, _s, texto in todas():
            self.assertTrue((server.WEB / "sons" / "vozes" / f"{audio_de(pid, texto)}.mp3").is_file(), texto)


class Mesa(unittest.TestCase):
    def setUp(self):
        server.salas.clear()
        server.criacoes_por_ip.clear()

    def abrir(self, **extra):
        return server.criar_sala({"nome": "Ana", "dispositivo": APARELHO[0], "personagem": "cida", **extra}, "1.1.1.1")

    def test_personagens_nao_se_repetem(self):
        for _ in range(20):
            sala = self.abrir(modo="amigos")
            server.entrar(sala, {"nome": "Bia", "dispositivo": APARELHO[1], "personagem": sala["lugares"][1]["personagem"]})
            self.assertEqual(len({l["personagem"] for l in sala["lugares"]}), 4)
            server.criacoes_por_ip.clear()

    def test_visao_esconde_cartas(self):
        sala = self.abrir()
        sala["mao"] = mao_com([["3P", "3E", "3C"], ["6O", "6E", "6C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"]])
        texto = json.dumps(server.visao(sala, APARELHO[0]))
        for escondida in ("6O", "7O", "QC"):
            self.assertNotIn(escondida, texto)
        self.assertNotIn(APARELHO[0], texto)
        self.assertEqual(server.visao(sala, "intruso-qualquer-1")["mao"]["minha"], [])
        for i in range(4):
            truco.jogar(sala["mao"], i, 0)
        truco.seguir(sala["mao"])
        truco.jogar(sala["mao"], 0, 1)
        truco.jogar(sala["mao"], 1, 1, True)
        self.assertNotIn("6C", json.dumps(server.visao(sala, APARELHO[0])))

    def test_parceiro_visivel_so_na_mao_de_onze(self):
        sala = self.abrir()
        sala["mao"] = mao_com([["3P", "4P", "3C"], ["6O", "6E", "6C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"]])
        self.assertIsNone(server.visao(sala, APARELHO[0])["mao"]["parceiro"])
        for _ in range(2):
            for _i in range(4):
                truco.jogar(sala["mao"], sala["mao"]["vez"], 0)
            truco.seguir(sala["mao"])
        self.assertEqual(server.visao(sala, APARELHO[0])["mao"]["minha"], ["3C"])
        self.assertIsNone(server.visao(sala, APARELHO[0])["mao"]["parceiro"])
        sala["mao"] = truco.nova_mao(0, [11, 3])
        self.assertEqual(len(server.visao(sala, APARELHO[0])["mao"]["parceiro"]), 3)
        sala["mao"] = truco.nova_mao(0, [11, 11])
        self.assertEqual(server.visao(sala, APARELHO[0])["mao"]["minha"], [None] * 3)

    def test_sinal_e_palpite_so_para_a_dupla(self):
        sala = self.abrir(modo="amigos")
        for i in (1, 2):
            server.entrar(sala, {"nome": f"P{i}", "dispositivo": APARELHO[i]})
        server.comecar(sala)
        server.dar_sinal(sala, 0, "zap")
        ve = lambda lugar: any(f["tipo"] == "sinal" and f["lugar"] == 0
                               for f in server.visao(sala, sala["lugares"][lugar]["dispositivo"])["feed"])
        self.assertTrue(ve(2))
        self.assertFalse(ve(1))

    def test_provoca_quem_demora(self):
        sala = self.abrir()
        sala["mao"] = mao_com([["3P", "3E", "3C"], ["6O", "6E", "6C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"]])
        server.agendar(sala)
        for espera in (15, 33, 60, 200):
            server.presenca[sala["codigo"], APARELHO[0]] = time.time() + espera
            server.passo(sala["codigo"], time.time() + espera)
        self.assertEqual([f["situacao"] for f in sala["feed"]].count("demora"), 3)

    def test_partidas_completas(self):
        """Joga partidas inteiras pelo mesmo caminho do servidor, com a pessoa no automático."""
        original, robo.MUNDOS = robo.MUNDOS, 25
        try:
            for _ in range(6):
                server.criacoes_por_ip.clear()
                sala = self.abrir()
                sala["lugares"][0]["dispositivo"] = None
                server.agendar(sala)
                for _p in range(3000):
                    if sala["fase"] == "fim":
                        break
                    server.passo(sala["codigo"], time.time() + 100)
                self.assertEqual(sala["fase"], "fim")
                self.assertEqual(max(sala["pontos"]), 12)
                self.assertLess(min(sala["pontos"]), 12)
                json.dumps(sala)
        finally:
            robo.MUNDOS = original

    def dupla_na_mesa(self):
        sala = self.abrir(modo="amigos")
        server.entrar(sala, {"nome": "Bia", "dispositivo": APARELHO[1]})
        server.comecar(sala)
        sala["mao"] = mao_com([["3P", "3E", "3C"], ["6O", "6E", "6C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"]], pe=1)
        server.agendar(sala)  # vez do lugar 2, da Bia
        return sala

    def test_robo_nao_blefa_contra_carta_vencedora_aberta(self):
        # Eles fizeram a primeira e já puseram o zap na mesa na segunda: a mão acabou.
        jeito = {"agressao": 1, "blefe": 1}
        mao = mao_com([["5E", "5C", "4P"], ["5O", "6E", "6O"], ["4C", "6C", "6P"], ["4E", "JE", "JC"]], vira="7O")
        m = mao["manilha"]
        mao["vazas"] = [{"cartas": [], "fechada": True, "time": 1, "quem": 3},
                        {"cartas": [{"lugar": 3, "carta": m + "P", "coberta": False}], "fechada": False, "time": None, "quem": None}]
        mao["maos"] = [["5E", "5C"], ["5O", "6E"], ["4C", "6C"], ["4E"]]
        mao.update(vez=0, etapa="jogar", quem_pediu=[])
        self.assertEqual(m, "Q")
        for _ in range(150):
            self.assertFalse(server.robo.jogada(server.robo.ponto_de_vista(mao, 0, [5, 5]), jeito, 40)["pedir"])
        mao["pedido"], mao["etapa"] = {"quem": 3, "time": 1, "valor": 3}, "pedido"
        for _ in range(60):
            notas = [server.robo.avaliar_pedido(server.robo.ponto_de_vista(mao, l, [5, 5]), 40) for l in (0, 2)]
            self.assertEqual(server.robo.resposta(notas, jeito), "correr")

    def test_robo_nao_desperdica_carta_sobre_o_parceiro(self):
        jeito = {"agressao": .5, "blefe": 0}
        carta = lambda lugar, c: {"lugar": lugar, "carta": c, "coberta": False}

        def decide(mesa, minhas, lugar):
            mao = mao_com([["5E", "5C", "4P"], ["5O", "6E", "6O"], ["4C", "6C", "6P"], ["4E", "JE", "JC"]], vira="7O")
            mao["vazas"][-1]["cartas"] = [carta(l, c) for l, c in mesa]
            for l, _c in mesa:
                mao["maos"][l] = mao["maos"][l][:2]
            mao["maos"][lugar] = minhas
            mao["vez"] = lugar
            pv = server.robo.ponto_de_vista(mao, lugar, [0, 0])
            pv["pode_pedir"] = False
            return minhas[server.robo.jogada(pv, jeito)["indice"]]

        for _ in range(15):
            # Último a jogar e o parceiro ganhando: guarda o zap e o três.
            self.assertEqual(decide([(3, "5O"), (0, "AE"), (1, "6E")], ["QP", "3C", "4C"], 2), "4C")
            # Terceiro, com o três do parceiro na mesa: não gasta manilha.
            self.assertNotIn(decide([(0, "3E"), (1, "6E")], ["QP", "QO", "4C"], 2), ("QP", "QO"))

    def test_correr_do_ultimo_pedido_de_quem_ja_jogou_tudo(self):
        # O robô 1 já abriu a última carta, pediu seis e a dupla corre: a mão tem de fechar sem erro.
        for _ in range(12):
            sala = self.abrir()
            mao = sala["mao"] = mao_com([["3P", "4P", "3C"], ["6O", "6E", "6C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"]], pe=0)
            mao["maos"] = [["3P"], [], ["7O"], ["QO"]]
            mao["vazas"] = [{"cartas": [], "fechada": True, "time": t, "quem": t} for t in (0, 1)] + [
                {"cartas": [{"lugar": 1, "carta": "6O", "coberta": False}], "fechada": False, "time": None, "quem": None}]
            mao.update(vez=2, etapa="jogar")
            server.fazer_pedido(sala, 2)
            server.fazer_pedido(sala, 1)
            server.responder(sala, 0, False)
            self.assertEqual((mao["etapa"], sala["pontos"]), ("fim_mao", [0, 3]))

    def test_memoria_de_blefe_so_com_cartas_vistas(self):
        sala = self.abrir()
        mao = sala["mao"] = mao_com([["3P", "4P", "3C"], ["6O", "6E", "4C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"]], pe=0)
        server.fazer_pedido(sala, 1)
        self.assertTrue(mao["blefes"]["1"])
        antes = server.visao_robo(sala, 0)["blefes"][1]
        server.responder(sala, 0, True)
        mao.update(etapa="fim_mao", vencedor=0, ganhos=3, motivo="cartas")
        server.fim_da_mao(sala)
        self.assertEqual(sala["perfil"][1]["vistos"], 0)  # ninguém viu as cartas
        server.mostrar(sala, 1)
        server.aprender_blefe(sala, 1, True)
        self.assertEqual((sala["perfil"][1]["vistos"], sala["perfil"][1]["blefes"]), (1, 1))
        self.assertGreater(server.visao_robo(sala, 0)["blefes"][1], antes)

    def test_zap_na_mesa_nao_e_blefe(self):
        sala = self.abrir()
        mao = sala["mao"] = mao_com([["3P", "4P", "3C"], ["6O", "6E", "4C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"]], pe=0)
        mao["maos"][1] = ["4C"]
        mao["vazas"] = [{"cartas": [], "fechada": True, "time": 1, "quem": 1},
                        {"cartas": [{"lugar": 1, "carta": "5P", "coberta": False}], "fechada": False, "time": None, "quem": None}]
        mao["vez"] = 2
        server.fazer_pedido(sala, 2)
        server.fazer_pedido(sala, 1)
        self.assertFalse(mao["blefes"]["1"])

    def test_aumento_que_nao_custa_nada(self):
        # Perder valendo 3 já entrega a partida aos rivais com 9: o robô aumenta.
        mao = mao_com([["3P", "4P", "3C"], ["6O", "6E", "6C"], ["7O", "7E", "7C"], ["QO", "QE", "QC"]], pe=3, pontos=(3, 9))
        mao.update(valor=3, ultimo_time=1)
        d = server.robo.jogada(server.robo.ponto_de_vista(mao, 0, [3, 9]), {"agressao": .3, "blefe": .05}, 60)
        self.assertTrue(d["pedir"])

    def test_carta_coberta_so_aparece_para_quem_jogou(self):
        sala = self.abrir()
        mao = sala["mao"]
        lugar = server.lugar_do(sala, APARELHO[0])
        mao["vazas"] = [{"cartas": [{"lugar": lugar, "carta": "5P", "coberta": True}, {"lugar": 1, "carta": "6P", "coberta": True}],
                         "fechada": False, "time": None, "quem": None}]
        self.assertEqual(server.visao(sala, APARELHO[0])["mao"]["cobertas"], ["5P"])
        self.assertEqual(server.visao(sala, None)["mao"]["cobertas"], [])
        mao["tipo"] = "ferro"
        self.assertEqual(server.visao(sala, APARELHO[0])["mao"]["cobertas"], [])

    def test_robo_segura_as_cartas_de_quem_caiu(self):
        sala = self.dupla_na_mesa()
        agora = time.time()
        self.assertIsNone(server.tarefa_de(sala, agora + 5))
        server.presenca[sala["codigo"], APARELHO[1]] = 0
        self.assertTrue(server.conferir_presenca(sala, agora))
        self.assertTrue(server.visao(sala, APARELHO[0])["lugares"][2]["ausente"])
        self.assertTrue(server.passo(sala["codigo"], agora + 5))
        self.assertNotEqual((sala["mao"]["vez"], sala["mao"]["etapa"]), (2, "jogar"))
        server.dar_sinal_de_vida(sala["codigo"], APARELHO[1])
        self.assertTrue(server.conferir_presenca(sala, agora))
        self.assertIn("voltou", sala["feed"][-1]["texto"])

    def test_mesa_espera_se_todos_cairem(self):
        sala = self.dupla_na_mesa()
        for a in APARELHO[:2]:
            server.presenca[sala["codigo"], a] = 0
        self.assertIsNone(server.tarefa_de(sala, time.time() + 500))

    def test_retoma_o_lugar_pelo_nome_so_se_caiu(self):
        sala = self.dupla_na_mesa()
        volta = {"nome": "bia", "dispositivo": APARELHO[3]}
        with self.assertRaises(server.ErroJogo):
            server.entrar(sala, volta)
        server.presenca[sala["codigo"], APARELHO[1]] = 0
        server.entrar(sala, volta)
        self.assertEqual(server.lugar_do(sala, APARELHO[3]), 2)

    def test_dono_sumido_passa_a_mesa(self):
        sala = self.abrir(modo="amigos")
        server.entrar(sala, {"nome": "Bia", "dispositivo": APARELHO[1]})
        server.presenca[sala["codigo"], APARELHO[0]] = 0
        server.conferir_presenca(sala, time.time())
        self.assertEqual(sala["dono"], APARELHO[1])
        server.dar_sinal_de_vida(sala["codigo"], APARELHO[0])
        server.conferir_presenca(sala, time.time())
        self.assertEqual(sala["dono"], APARELHO[0])

    def test_toque_atrasado_nao_vale(self):
        sala = self.dupla_na_mesa()
        pedido = {"acao": "jogar", "indice": 0, "dispositivo": APARELHO[1], "ref": server.referencia(sala)}
        server.acao(sala, pedido)
        sala["mao"].update(vez=2, etapa="jogar")
        sala["mao"]["valor"] = 3
        with self.assertRaises(server.ErroJogo):
            server.acao(sala, pedido)

    def test_sair_passa_o_lugar_e_fecha(self):
        sala = self.abrir(modo="amigos")
        server.entrar(sala, {"nome": "Bia", "dispositivo": APARELHO[1]})
        server.comecar(sala)
        with server.condicao:
            server.sair(sala, APARELHO[0])
            self.assertEqual(sala["dono"], APARELHO[1])
            server.sair(sala, APARELHO[1])
        self.assertNotIn(sala["codigo"], server.salas)


class Http(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server.salas.clear()
        server.criacoes_por_ip.clear()
        cls.servidor = ThreadingHTTPServer(("127.0.0.1", 0), server.Manipulador)
        cls.servidor.daemon_threads = True
        threading.Thread(target=cls.servidor.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.servidor.server_port}/truco-paulista/"

    @classmethod
    def tearDownClass(cls):
        cls.servidor.shutdown()
        cls.servidor.server_close()

    def pedir(self, caminho, corpo=None, **cabecalhos):
        dados = None if corpo is None else json.dumps(corpo).encode()
        try:
            with urllib.request.urlopen(urllib.request.Request(self.url + caminho, dados, cabecalhos), timeout=5) as r:
                return r.status, r.read(), r.headers
        except urllib.error.HTTPError as erro:
            with erro:
                return erro.code, erro.read(), erro.headers

    def test_fluxo_e_erros(self):
        status, corpo, _ = self.pedir("api/salas", {"nome": "Ana", "dispositivo": APARELHO[0]})
        self.assertEqual(status, 201)
        codigo = json.loads(corpo)["codigo"]
        estado = json.loads(self.pedir(f"api/salas/{codigo}/estado?v=0&d={APARELHO[0]}")[1])
        self.assertEqual((estado["eu"], len(estado["mao"]["minha"])), (0, 3))
        self.assertEqual(self.pedir(f"api/salas/{codigo}/acao", {"acao": "jogar", "indice": 0, "dispositivo": APARELHO[4]})[0], 403)
        for ruim in ("0", None, 9, -1, True):
            self.assertEqual(self.pedir(f"api/salas/{codigo}/acao", {"acao": "jogar", "indice": ruim, "dispositivo": APARELHO[0]})[0], 409)
        self.assertEqual(self.pedir("api/salas/ZZZZ/estado")[0], 404)

    def test_arquivos(self):
        self.assertEqual(self.pedir("api/versao")[0], 200)
        for fora in ("../server.py", "%2e%2e/server.py", "sons/", "nada%00.js"):
            self.assertEqual(self.pedir(fora)[0], 404)
        status, corpo, cab = self.pedir("sons/carta.mp3", Range="bytes=0-99")
        self.assertEqual((status, len(corpo)), (206, 100))
        self.assertTrue(cab["Content-Range"].startswith("bytes 0-99/"))


if __name__ == "__main__":
    unittest.main()
