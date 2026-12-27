"""Testes do RP Jogo de Imóveis. Execute com: python3 -m unittest -v test_server"""
import copy
import json
import os
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor
import unittest
import urllib.error
import urllib.request

_dados = tempfile.TemporaryDirectory()
os.environ["RPI_DATA_DIR"] = _dados.name

import cidade  # noqa: E402
import server  # noqa: E402

server.ESPERAR_CAMINHADA = False  # os testes jogam sem tela; a espera tem teste próprio
INICIAL = server.REGRAS["dinheiro_inicial"]
B = server.BAIRROS
PEDIDOS = {"eco-village", "santa-regina", "vila-ideal", "jardim-tarraf"}


def aparelho(n):
    return f"aparelho-teste-{n:04d}-xx"


def casa(bid):
    return server.TABULEIRO.index(bid)


class TestCidade(unittest.TestCase):
    def test_arquivo_valido_com_os_bairros_pedidos(self):
        dados = json.loads((cidade.PASTA / "rio-preto.json").read_text("utf-8"))
        self.assertEqual(cidade.validar(dados), [])
        self.assertTrue(PEDIDOS <= set(server.BAIRROS))
        self.assertEqual(len(server.TABULEIRO), 24)
        self.assertEqual(server.TABULEIRO[0], "inicio")
        nomes = {b["nome"] for b in dados["bairros"]}
        for nome in ("Eco Village", "Santa Regina", "Vila Ideal", "Jardim Tarraf"):
            self.assertIn(nome, nomes)

    def test_noticias_boas_e_ruins(self):
        valores = [e["efeito"]["valorizacao"] for e in server.EVENTOS.values()]
        self.assertTrue(any(v > 0 for v in valores) and any(v < 0 for v in valores))
        dinheiros = [e["efeito"]["dinheiro"] + e["efeito"]["dinheiro_por_bairro"] for e in server.EVENTOS.values()]
        self.assertTrue(any(v > 0 for v in dinheiros) and any(v < 0 for v in dinheiros))

    def test_validador_pega_erros(self):
        dados = json.loads((cidade.PASTA / "rio-preto.json").read_text("utf-8"))
        ruim = copy.deepcopy(dados)
        ruim["bairros"][0]["grupo"] = "nao-existe"
        ruim["tabuleiro"][5] = "inicio"
        ruim["eventos"][0]["alvo"] = {"tipo": "bairro", "id": "bairro-inventado"}
        ruim["eventos"][1]["efeito"]["valorizacao"] = 90
        erros = cidade.validar(ruim)
        self.assertTrue(any("grupo" in e for e in erros))
        self.assertTrue(any("tabuleiro" in e for e in erros))
        self.assertTrue(any("bairro-inventado" in e for e in erros))
        self.assertTrue(any("efeito" in e for e in erros))

    def test_esquema_para_saida_estruturada(self):
        # Saída estruturada estrita: todo objeto lista todos os campos e não aceita extras.
        esquema = json.loads((cidade.PASTA / "esquema.json").read_text("utf-8"))

        def conferir(no):
            if isinstance(no, dict):
                if no.get("type") == "object":
                    self.assertFalse(no["additionalProperties"])
                    self.assertEqual(sorted(no["required"]), sorted(no["properties"]))
                for valor in no.values():
                    conferir(valor)
            elif isinstance(no, list):
                for valor in no:
                    conferir(valor)
        conferir(esquema)
        dados = json.loads((cidade.PASTA / "rio-preto.json").read_text("utf-8"))
        self.assertEqual(sorted(esquema["properties"]), sorted(dados))

    def test_simulador_de_equilibrio(self):
        import collections
        import simular
        custo, recebido = collections.Counter(), collections.Counter()
        for _ in range(5):
            resultado = simular.partida(server, 4, 6, custo, recebido)
            self.assertGreater(resultado["turnos"], 20)
        self.assertTrue(set(custo) <= set(server.GRUPOS) and custo)

    def test_pedido_para_a_openai(self):
        import gerar_cidade
        atual = cidade.carregar()
        corpo = gerar_cidade.montar_pedido(atual, "modelo-teste", "Inclua mais notícias.")
        formato = corpo["text"]["format"]
        self.assertEqual((formato["type"], formato["strict"]), ("json_schema", True))
        self.assertNotIn("$schema", formato["schema"])
        self.assertIn("Inclua mais notícias.", corpo["input"][1]["content"])
        resposta = {"output": [{"type": "message", "content": [{"type": "output_text", "text": json.dumps(atual)}]}]}
        self.assertEqual(gerar_cidade.extrair_json(resposta), atual)
        with self.assertRaises(ValueError):
            gerar_cidade.extrair_json({"output": [{"content": [{"type": "refusal", "refusal": "não"}]}]})


class TestRegras(unittest.TestCase):
    """Regras sem HTTP, com dados fixos."""

    def setUp(self):
        server.salas.clear()
        server.criacoes_por_ip.clear()
        self.sala = server.criar_sala({"nome": "Ana", "dispositivo": aparelho(1), "joga": True}, "regras")
        self.bia = server.adicionar_jogador(self.sala, "Bia", aparelho(2), "liberado")
        self.ana = self.sala["jogadores"][0]
        self.ana["id"], self.bia["id"] = 1, 2  # ids fixos para os testes
        server.iniciar_partida(self.sala)
        self.sala["ordem"] = [1, 2]  # Ana começa
        self.sala["vez"] = 0
        self.dados = []
        self._rolar = server.rolar
        server.rolar = lambda: self.dados.pop(0)
        self.sala["baralho"] = []
        server.DUPLA_JOGA_DE_NOVO = False  # os testes usam dados iguais; a regra da dupla tem teste próprio
        # As notícias que cobram do dono mexem no dinheiro; ficam fora do sorteio (têm teste próprio).
        self.eventos = server.EVENTOS
        server.EVENTOS = {k: e for k, e in self.eventos.items() if not e["efeito"].get("dono_paga")}

    def tearDown(self):
        server.rolar = self._rolar
        server.DUPLA_JOGA_DE_NOVO = True
        server.EVENTOS = self.eventos

    def lance(self, jogador, d1, d2):
        self.dados.append((d1, d2))
        server.jogar_dados(self.sala, jogador)

    def test_sem_dinheiro_para_comprar(self):
        self.ana["dinheiro"] = 10
        self.lance(self.ana, 1, 1)  # Jardim Nazaré (casa 2), mais caro que R$ 10
        self.assertEqual(self.sala["etapa"], "rolar")
        self.assertEqual(self.sala["lance"]["resultado"]["tipo"], "sem_dinheiro")
        self.assertEqual(self.sala["lance"]["resultado"]["bairro"], "jardim-nazare")

    def test_compra_aluguel_e_grupo(self):
        self.lance(self.ana, 1, 1)  # Jardim Nazaré (casa 2)
        self.assertEqual(self.sala["etapa"], "comprar")
        with self.assertRaises(server.ErroJogo):
            server.jogar_dados(self.sala, self.ana)  # precisa decidir antes
        server.decidir(self.sala, self.ana, True)
        self.assertEqual(self.ana["dinheiro"], INICIAL - B["jardim-nazare"]["preco"])
        self.assertEqual(self.sala["imoveis"]["jardim-nazare"], {"dono": 1, "nivel": 0})
        # Bia cai no bairro da Ana e paga o aluguel.
        self.assertIsNone(self.sala["lance"]["resultado"])
        self.lance(self.bia, 1, 1)
        aluguel = B["jardim-nazare"]["aluguel"]
        # O lance conta o aluguel, para a tela mostrar quem pagou a quem depois da caminhada.
        self.assertEqual(self.sala["lance"]["resultado"], {"tipo": "aluguel", "valor": aluguel, "dono": 1, "bairro": "jardim-nazare"})
        self.assertEqual(self.bia["dinheiro"], INICIAL - aluguel)
        self.assertEqual(self.ana["dinheiro"], INICIAL - B["jardim-nazare"]["preco"] + aluguel)
        # Grupo completo: aluguel em dobro (valores de tabela; a notícia da rodada 2 já saiu).
        self.sala["valor"] = {b: 100 for b in server.BAIRROS}
        self.sala["imoveis"]["solo-sagrado"] = {"dono": 1, "nivel": 0}
        self.sala["imoveis"]["nova-esperanca"] = {"dono": 1, "nivel": 0}
        self.assertEqual(server.aluguel(self.sala, "jardim-nazare"), 2 * aluguel)
        # Melhoria: aluguel × 3 (sem o dobro do grupo).
        self.sala["imoveis"]["jardim-nazare"]["nivel"] = 1
        self.assertEqual(server.aluguel(self.sala, "jardim-nazare"), 3 * aluguel)

    def test_melhoria_no_proprio_bairro(self):
        self.sala["imoveis"]["eldorado"] = {"dono": 1, "nivel": 0}
        self.lance(self.ana, 2, 3)  # casa 5: Eldorado
        self.assertEqual(self.sala["etapa"], "melhorar")
        server.decidir(self.sala, self.ana, True)
        self.assertEqual(self.sala["imoveis"]["eldorado"]["nivel"], 1)
        self.assertEqual(self.ana["dinheiro"], INICIAL - B["eldorado"]["melhoria"])
        self.assertEqual(server.da_vez(self.sala), self.bia)

    def test_melhoria_antes_dos_dados(self):
        self.sala["imoveis"]["solo-sagrado"] = {"dono": 1, "nivel": 0}
        self.assertEqual(server.melhoraveis(self.sala, self.ana), ["solo-sagrado"])  # um único bairro basta
        self.sala["imoveis"]["jardim-nazare"] = {"dono": 1, "nivel": 3}  # já no máximo
        self.sala["imoveis"]["vila-italia"] = {"dono": 1, "nivel": 0}  # outra região também pode
        self.assertEqual(server.melhoraveis(self.sala, self.ana), ["solo-sagrado", "vila-italia"])
        self.assertEqual(server.melhoraveis(self.sala, self.bia), [])  # não é a vez dela
        server.melhorar_na_vez(self.sala, self.ana, "solo-sagrado")
        self.assertEqual(self.sala["imoveis"]["solo-sagrado"]["nivel"], 1)
        self.assertEqual(self.ana["dinheiro"], INICIAL - B["solo-sagrado"]["melhoria"])
        self.assertEqual(server.da_vez(self.sala), self.ana)  # a vez continua: falta jogar os dados
        with self.assertRaises(server.ErroJogo):
            server.melhorar_na_vez(self.sala, self.ana, "solo-sagrado")  # uma por vez
        self.lance(self.ana, 6, 6)  # Represa
        self.lance(self.bia, 6, 6)
        self.assertEqual(server.melhoraveis(self.sala, self.ana), ["solo-sagrado", "vila-italia"])  # nova vez, nova melhoria
        self.ana["dinheiro"] = B["solo-sagrado"]["melhoria"] - 1
        self.assertNotIn("solo-sagrado", server.melhoraveis(self.sala, self.ana))  # sem dinheiro para esta obra
        self.ana["dinheiro"] = INICIAL
        self.lance(self.ana, 2, 3)  # Eldorado, à venda
        with self.assertRaises(server.ErroJogo):
            server.melhorar_na_vez(self.sala, self.ana, "solo-sagrado")  # depois dos dados, não
        server.decidir(self.sala, self.ana, False)

    def test_salario_ao_passar_pela_saida(self):
        self.ana["posicao"] = 22
        self.lance(self.ana, 2, 2)  # vai para a casa 2
        self.assertEqual(self.ana["posicao"], 2)
        self.assertEqual(self.ana["dinheiro"], INICIAL + server.REGRAS["salario"])
        self.assertTrue(self.sala["lance"]["salario"])
        server.decidir(self.sala, self.ana, False)
        self.lance(self.bia, 1, 2)
        self.assertFalse(self.sala["lance"]["salario"])

    def test_noticia_muda_valor_e_aluguel(self):
        self.sala["imoveis"]["eco-village"] = {"dono": 2, "nivel": 0}
        antes = server.aluguel(self.sala, "eco-village")
        server.aplicar_evento(self.sala, server.EVENTOS["e12"])  # trilha ecológica: +10% no Eco Village
        self.assertEqual(self.sala["valor"]["eco-village"], 110)
        self.assertEqual(server.valor_bairro(self.sala, "eco-village"), round(B["eco-village"]["preco"] * 1.1))
        self.assertGreater(server.aluguel(self.sala, "eco-village"), antes)
        server.aplicar_evento(self.sala, server.EVENTOS["e21"])  # obras no Tarraf
        self.assertEqual(self.sala["valor"]["jardim-tarraf"], 90)
        self.assertIn("Jardim Tarraf", self.sala["noticia"]["detalhe"])
        self.assertFalse(self.sala["noticia"]["bom"])
        for _ in range(20):  # a valorização fica entre o mínimo e o máximo
            server.mudar_valor(self.sala, "centro", -30)
        self.assertEqual(self.sala["valor"]["centro"], server.REGRAS["valorizacao_minima"])

    def test_ninguem_joga_antes_da_ficha_chegar(self):
        server.ESPERAR_CAMINHADA = True
        try:
            self.lance(self.ana, 2, 3)  # Eldorado, à venda
            server.decidir(self.sala, self.ana, False)  # a vez passa para Bia na hora
            self.assertIs(server.da_vez(self.sala), self.bia)
            with self.assertRaises(server.ErroJogo) as erro:
                self.lance(self.bia, 1, 2)  # a ficha de Ana ainda anda na tela
            self.assertIn("Ana", str(erro.exception))
            self.dados.clear()
            self.sala["livre_em"] = 0  # chegou
            self.lance(self.bia, 1, 2)
            self.assertEqual(self.sala["lance"]["jogador"], self.bia["id"])
        finally:
            server.ESPERAR_CAMINHADA = False

    def test_noticia_da_rodada_espera_a_anterior_ser_lida(self):
        import time
        server.ESPERAR_CAMINHADA = True
        try:
            self.sala["baralho"] = ["e29"]  # manutenção: Ana cai na Notícia no fim da rodada
            self.sala["vez"] = 1
            self.bia["posicao"] = 0
            self.lance(self.bia, 2, 2)  # casa 4: notícia, e a rodada acaba
            noticia = self.sala["noticia"]
            self.assertEqual(noticia["titulo"], "Manutenção")
            self.assertTrue(self.sala["noticia_da_rodada"])  # a da rodada ainda não saiu
            self.assertGreaterEqual(self.sala["livre_em"] - time.time(), server.LEITURA_NOTICIA)
            self.assertFalse(server.passo_do_tempo(self.sala, time.time()))  # ainda lendo
            self.assertIs(self.sala["noticia"], noticia)
            with self.assertRaises(server.ErroJogo):
                self.lance(self.ana, 1, 2)
            self.dados.clear()
            depois = self.sala["livre_em"] + 0.1
            self.assertTrue(server.passo_do_tempo(self.sala, depois))  # agora sai a notícia da rodada
            self.assertNotEqual(self.sala["noticia"]["n"], noticia["n"])
            self.assertFalse(self.sala.get("noticia_da_rodada"))
            self.assertAlmostEqual(self.sala["livre_em"], depois + server.LEITURA_NOTICIA)
        finally:
            server.ESPERAR_CAMINHADA = False

    def test_sem_dinheiro_o_banco_compra_e_a_tela_sabe(self):
        self.sala["imoveis"]["centro"] = {"dono": 2, "nivel": 0}
        self.sala["imoveis"]["eldorado"] = {"dono": 1, "nivel": 1}
        self.ana["dinheiro"] = 5
        server.pagar(self.sala, self.ana, 60)
        venda = self.sala["vendas"][-1]
        self.assertEqual((venda["tipo"], venda["jogador"], venda["falta"]), ("venda", 1, 55))
        self.assertEqual(venda["bairros"][0]["bairro"], "eldorado")
        self.assertNotIn("eldorado", self.sala["imoveis"])
        self.ana["dinheiro"] = 0
        server.pagar(self.sala, self.ana, 30)  # sem bairros: recomeça do zero
        self.assertEqual(self.sala["vendas"][-1]["tipo"], "zerou")
        visao = server.visao(self.sala, aparelho(1), None)
        self.assertEqual([v["tipo"] for v in visao["vendas"]], ["venda", "zerou"])

    def test_robo_propoe_compra_e_venda(self):
        robo = server.adicionar_robo(self.sala, "rafinha")
        grupo = B["centro"]["grupo"]
        do_grupo = [b for b in B if B[b]["grupo"] == grupo]
        for b in do_grupo[:2]:
            self.sala["imoveis"][b] = {"dono": robo["id"], "nivel": 0}
        self.sala["imoveis"][do_grupo[2]] = {"dono": self.ana["id"], "nivel": 0}
        self.assertTrue(server.robo_propoe(self.sala, robo))
        proposta = self.sala["propostas"][-1]
        self.assertEqual((proposta["de"], proposta["para"], proposta["quero_bairros"]), (robo["id"], 1, [do_grupo[2]]))
        self.assertGreater(proposta["dou_dinheiro"], server.valor_bairro(self.sala, do_grupo[2]))
        self.assertFalse(server.robo_propoe(self.sala, robo))  # uma a cada duas rodadas
        # Venda: Bia tem dois bairros de um grupo e o robô tem o terceiro.
        self.sala["rodada"] += 2
        outro = next(g for g in server.GRUPOS if g != grupo)
        bairros = [b for b in B if B[b]["grupo"] == outro]
        self.sala["imoveis"][bairros[0]] = {"dono": robo["id"], "nivel": 0}
        for b in bairros[1:]:
            self.sala["imoveis"][b] = {"dono": self.bia["id"], "nivel": 0}
        robo["ja_propos"].append([1, do_grupo[2]])  # a compra já foi oferecida
        self.assertTrue(server.robo_propoe(self.sala, robo))
        proposta = self.sala["propostas"][-1]
        self.assertEqual((proposta["para"], proposta["dou_bairros"]), (self.bia["id"], [bairros[0]]))

    def test_robo_joga_sozinho_e_responde_troca(self):
        robo = server.adicionar_robo(self.sala, "rafinha")
        self.assertTrue(robo["robo"])
        self.assertIn("🤖", robo["nome"])
        self.assertIn(robo["id"], self.sala["ordem"])
        self.assertIsNone(server.jogador_do_aparelho(self.sala, None))
        server.rolar = self._rolar
        self.sala["vez"] = self.sala["ordem"].index(robo["id"])
        import time
        agora = time.time()  # o mesmo relógio do servidor (livre_em)
        self.sala["livre_em"] = 0
        self.assertFalse(server.robos_jogam(self.sala, agora))  # primeiro ele "pensa"
        self.assertIs(server.da_vez(self.sala), robo)
        for _ in range(12):  # cada chamada avança o relógio; o robô termina a vez sem ajuda
            agora += 30
            server.robos_jogam(self.sala, agora)
            if server.da_vez(self.sala) is not robo:
                break
        self.assertIsNot(server.da_vez(self.sala), robo)
        self.assertEqual(self.sala["lance"]["jogador"], robo["id"])
        # Troca: dá um bairro barato por um caro do robô? Recusa. Oferece muito mais? Aceita.
        self.sala["imoveis"]["solo-sagrado"] = {"dono": robo["id"], "nivel": 0}
        self.sala["imoveis"]["eco-village"] = {"dono": self.ana["id"], "nivel": 0}
        server.propor(self.sala, self.ana, {"para": robo["id"], "dou_bairros": [], "quero_bairros": ["solo-sagrado"],
                                            "dou_dinheiro": 10})
        server.robos_jogam(self.sala, self.sala["propostas"][0]["t"] + 60)
        self.assertEqual(self.sala["propostas"], [])
        self.assertEqual(self.sala["imoveis"]["solo-sagrado"]["dono"], robo["id"])
        server.propor(self.sala, self.ana, {"para": robo["id"], "dou_bairros": ["eco-village"], "quero_bairros": ["solo-sagrado"]})
        server.robos_jogam(self.sala, self.sala["propostas"][0]["t"] + 60)
        self.assertEqual(self.sala["imoveis"]["solo-sagrado"]["dono"], self.ana["id"])
        self.assertEqual(self.sala["imoveis"]["eco-village"]["dono"], robo["id"])

    def test_sorteio_da_ordem_com_desempate(self):
        caio = {"id": 3, "nome": "Caio"}
        ana, bia = {"id": 1, "nome": "Ana"}, {"id": 2, "nome": "Bia"}
        self.dados[:] = [(3, 4), (6, 5), (2, 5), (1, 1), (6, 6)]  # Ana 7, Bia 11, Caio 7; desempate: Ana 2, Caio 12
        ordem, sorteio = server.sortear_ordem([ana, bia, caio])
        self.assertEqual([j["nome"] for j in ordem], ["Bia", "Caio", "Ana"])
        self.assertEqual(sorteio["ordem"], [2, 3, 1])
        self.assertEqual([r["desempate"] for r in sorteio["rodadas"]], [False, True])
        self.assertEqual([l["id"] for l in sorteio["rodadas"][1]["lances"]], [1, 3])  # só os empatados
        server.rolar = lambda: (3, 3)  # sempre empata: não trava
        ordem, sorteio = server.sortear_ordem([ana, bia, caio])
        self.assertEqual(sorted(j["id"] for j in ordem), [1, 2, 3])

    def test_dados_iguais_dao_tempo_de_ver_o_aviso(self):
        self.sala["lance"] = {"dupla": True}
        n, v = self.sala["noticia_n"], 0
        self.assertEqual(server.tempo_de_aviso(self.sala, n, v), server.AVISO_DUPLA)
        self.sala["lance"] = {"dupla": False}
        self.assertEqual(server.tempo_de_aviso(self.sala, n, v), 0)

    def test_carta_heranca_da_um_bairro_a_venda(self):
        self.sala["fase"], self.sala["noticia_n"] = "jogando", 0
        for b in list(server.BAIRROS)[1:]:
            self.sala["imoveis"][b] = {"dono": self.bia["id"], "nivel": 0}
        ultimo = list(server.BAIRROS)[0]
        server.aplicar_carta(self.sala, server.CARTAS["c19"], self.ana)
        self.assertEqual(self.sala["imoveis"][ultimo]["dono"], self.ana["id"])
        self.assertEqual(self.sala["noticia"]["bairros"], [ultimo])
        antes = self.ana["dinheiro"]
        server.aplicar_carta(self.sala, server.CARTAS["c19"], self.ana)  # nada à venda: recebe dinheiro
        self.assertEqual(self.ana["dinheiro"], antes + server.CARTAS["c19"]["acao"]["valor"])

    def test_carta_desaba_derruba_uma_construcao(self):
        self.sala["fase"], self.sala["noticia_n"] = "jogando", 0
        antes = self.ana["dinheiro"]
        server.aplicar_carta(self.sala, server.CARTAS["c20"], self.ana)  # sem imóveis: nada cai
        self.assertEqual(self.ana["dinheiro"], antes)
        b1, b2 = list(server.BAIRROS)[:2]
        self.sala["imoveis"][b1] = {"dono": self.ana["id"], "nivel": 0}
        server.aplicar_carta(self.sala, server.CARTAS["c20"], self.ana)  # só terreno: paga a limpeza
        self.assertEqual(self.ana["dinheiro"], antes - server.CARTAS["c20"]["acao"]["valor"])
        self.sala["imoveis"][b2] = {"dono": self.ana["id"], "nivel": 2}
        server.aplicar_carta(self.sala, server.CARTAS["c20"], self.ana)
        self.assertEqual(self.sala["imoveis"][b2]["nivel"], 1)
        self.assertEqual(self.sala["imoveis"][b1]["nivel"], 0)
        self.assertEqual(self.sala["noticia"]["bairros"], [b2])
        self.assertFalse(self.sala["noticia"]["bom"])

    def test_sala_salva_com_personagem_que_saiu(self):
        robo = server.adicionar_robo(self.sala, "manoel")
        self.bia["personagem"] = "citrico"
        robo["personagem"], robo["nome"] = "citrico", "Lavador Cítrico 🤖"
        self.sala["atualizada"] = server.time.time()
        (server.DADOS / "salas.json").write_text(json.dumps({"salas": {"ZZZZ": self.sala}}), "utf-8")
        server.salas.clear()
        server.carregar()
        jogadores = server.salas["ZZZZ"]["jogadores"]
        por_nome = {j["nome"]: j["personagem"] for j in jogadores}
        self.assertEqual((por_nome["Bia"], por_nome["Rafinha 🤖"]), ("rafinha", "rafinha"))
        (server.DADOS / "salas.json").unlink()

    def test_partida_comeca_pelo_sorteio(self):
        self.dados[:] = [(1, 2), (6, 6)]  # Ana 3, Bia 12: Bia começa
        self.sala["fase"] = "espera"
        server.iniciar_partida(self.sala)
        self.assertEqual(self.sala["ordem"], [2, 1])
        self.assertIs(server.da_vez(self.sala), self.bia)
        self.assertEqual(server.visao(self.sala, aparelho(1), None)["sorteio"]["ordem"], [2, 1])
        self.assertTrue(any("Bia tirou mais e começa" in f["texto"] for f in self.sala["feed"]))

    def test_noticia_cobra_do_dono(self):
        pote = self.sala.get("pote", 0)
        server.aplicar_evento(self.sala, self.eventos["e36"])  # capivara, sem nenhum bairro com dono
        self.assertIn("ninguém paga", self.sala["noticia"]["detalhe"])
        self.assertEqual(self.sala.get("pote", 0), pote)
        self.sala["imoveis"]["centro"] = {"dono": 2, "nivel": 0}
        server.aplicar_evento(self.sala, self.eventos["e36"])  # cai no único bairro com dono
        self.assertEqual(self.sala["noticia"]["bairros"], ["centro"])
        self.assertEqual(self.bia["dinheiro"], INICIAL - 100)
        self.assertEqual(self.sala["pote"], pote + 100)
        self.assertFalse(self.sala["noticia"]["bom"])
        self.assertIn("Bia paga", self.sala["noticia"]["detalhe"])
        # Dupla sertaneja num grupo: cada dono paga uma vez, mesmo com dois bairros lá.
        grupo = B["centro"]["grupo"]
        do_grupo = [b for b in B if B[b]["grupo"] == grupo]
        self.sala["imoveis"][do_grupo[1] if do_grupo[0] == "centro" else do_grupo[0]] = {"dono": 2, "nivel": 0}
        evento = dict(self.eventos["e39"], alvo={"tipo": "grupo", "id": grupo})
        server.aplicar_evento(self.sala, evento)
        self.assertEqual(self.bia["dinheiro"], INICIAL - 200)
        self.assertEqual(self.sala["valor"]["centro"], 100)  # não muda o preço

    def test_casa_de_noticia_e_iptu(self):
        self.sala["baralho"] = ["e29"]  # manutenção: paga 20 por bairro
        self.sala["imoveis"]["centro"] = {"dono": 1, "nivel": 2}
        self.lance(self.ana, 2, 2)  # casa 4: notícia
        self.assertEqual(self.ana["dinheiro"], INICIAL - 20)
        self.assertEqual(self.sala["noticia"]["titulo"], "Manutenção")
        self.lance(self.bia, 4, 4)  # casa 8: IPTU sem imóveis
        self.assertEqual(self.bia["dinheiro"], INICIAL)
        self.ana["posicao"] = 4
        self.lance(self.ana, 2, 2)  # IPTU: escolhe como pagar
        self.assertEqual(self.sala["etapa"], "iptu")
        opcoes = self.sala["pendente"]["opcoes"]
        self.assertEqual(opcoes["imovel"], 40)  # 20 por bairro + 10 por melhoria
        self.assertEqual(opcoes["percentual"], round(server.patrimonio(self.sala, self.ana) / 10))
        self.assertEqual(opcoes["recurso"], 80)
        with self.assertRaises(server.ErroJogo):
            server.decidir_iptu(self.sala, self.ana, "nada")
        server.decidir_iptu(self.sala, self.ana, "imovel")
        self.assertEqual(self.ana["dinheiro"], INICIAL - 20 - 40)
        self.assertEqual(self.sala["lance"]["resultado"], {"tipo": "iptu", "valor": 40, "opcao": "imovel"})
        self.assertEqual(self.sala["pote"], 40)  # o IPTU fica na Represa
        self.assertEqual(server.da_vez(self.sala), self.bia)

    def test_iptu_recurso_isencao_e_represa(self):
        self.sala["imoveis"]["centro"] = {"dono": 1, "nivel": 0}
        sorte = server.sorte.random
        try:
            server.sorte.random = lambda: 0.1  # ganha o recurso
            self.lance(self.ana, 4, 4)
            server.decidir_iptu(self.sala, self.ana, "recurso")
            self.assertEqual((self.ana["dinheiro"], self.sala["pote"]), (INICIAL, 0))
            self.lance(self.bia, 6, 6)  # Represa vazia
            self.ana["posicao"] = 0
            server.sorte.random = lambda: 0.9  # perde o recurso: paga o dobro
            self.lance(self.ana, 4, 4)
            server.decidir_iptu(self.sala, self.ana, "recurso")
            self.assertEqual((self.ana["dinheiro"], self.sala["pote"]), (INICIAL - 40, 40))
        finally:
            server.sorte.random = sorte
        # Bia para na Represa e leva o pote.
        self.bia["posicao"] = 0
        self.lance(self.bia, 6, 6)
        self.assertEqual((self.bia["dinheiro"], self.sala["pote"]), (INICIAL + 40, 0))
        self.assertEqual(self.sala["lance"]["resultado"], {"tipo": "pote", "valor": 40})
        # Isenção guardada: não paga e nem escolhe.
        self.ana["cartas"] = ["isencao_iptu"]
        self.ana["posicao"] = 0
        self.lance(self.ana, 4, 4)
        self.assertEqual((self.ana["dinheiro"], self.ana["cartas"], self.sala["etapa"]), (INICIAL - 40, [], "rolar"))
        self.assertEqual(self.sala["lance"]["resultado"]["tipo"], "isencao")

    def test_dados_iguais_jogam_de_novo_uma_vez(self):
        server.DUPLA_JOGA_DE_NOVO = True
        self.lance(self.ana, 6, 6)  # Represa
        self.assertTrue(self.sala["lance"]["dupla"])
        self.assertEqual(server.da_vez(self.sala), self.ana)
        self.lance(self.ana, 3, 3)  # segunda dupla na mesma vez: não joga de novo
        self.assertFalse(self.sala["lance"]["dupla"])
        server.decidir(self.sala, self.ana, False)  # casa 18 à venda
        self.assertEqual(server.da_vez(self.sala), self.bia)
        self.lance(self.bia, 1, 1)  # a Bia tem a sua própria dupla
        server.decidir(self.sala, self.bia, False)
        self.assertEqual(server.da_vez(self.sala), self.bia)
        self.lance(self.bia, 1, 2)
        server.decidir(self.sala, self.bia, False)
        self.assertEqual(server.da_vez(self.sala), self.ana)

    def vez_da_bia(self):
        """A Bia passa a vez sem mexer em nada: cai no Parque Nova Esperança, à venda, e não compra."""
        self.bia["posicao"] = 0
        self.lance(self.bia, 1, 2)
        server.decidir(self.sala, self.bia, False)

    def carta(self, cid):
        self.sala["cartas"] = [cid]
        self.ana["posicao"] = 12  # Represa: 2 + 2 leva ao Imprevisto (casa 16)
        self.lance(self.ana, 2, 2)

    def test_cartas_de_imprevisto(self):
        self.assertEqual(server.TABULEIRO[16], "imprevisto")
        self.carta("c01")  # aniversário: 30 de cada jogador
        self.assertEqual((self.ana["dinheiro"], self.bia["dinheiro"]), (INICIAL + 30, INICIAL - 30))
        self.assertTrue(self.sala["noticia"]["carta"])
        self.vez_da_bia()
        self.carta("c03")  # carona até a Saída: recebe o salário
        self.assertEqual((self.ana["posicao"], self.ana["dinheiro"]), (0, INICIAL + 30 + server.REGRAS["salario"]))
        self.assertEqual(self.sala["lance"]["carta_passos"], 8)
        self.vez_da_bia()
        self.sala["imoveis"]["jardim-yolanda"] = {"dono": 2, "nivel": 0}
        antes = self.ana["dinheiro"]
        self.carta("c05")  # volta 3 casas: Jardim Yolanda, da Bia → paga aluguel
        self.assertEqual(self.ana["posicao"], 13)
        self.assertEqual(self.ana["dinheiro"], antes - server.aluguel(self.sala, "jardim-yolanda"))
        self.assertEqual(self.sala["lance"]["resultado"]["tipo"], "aluguel")
        self.vez_da_bia()
        self.carta("c07")  # guarda o vale-aluguel
        self.assertEqual(self.ana["cartas"], ["vale_aluguel"])
        self.vez_da_bia()
        antes = self.ana["dinheiro"]
        self.carta("c05")  # cai de novo no Jardim Yolanda: usa o vale
        self.assertEqual((self.ana["dinheiro"], self.ana["cartas"]), (antes, []))
        self.assertEqual(self.sala["lance"]["resultado"]["tipo"], "vale")
        self.vez_da_bia()
        self.sala["imoveis"]["centro"] = {"dono": 1, "nivel": 2}
        antes = self.ana["dinheiro"]
        self.carta("c10")  # reforma: 25 por melhoria e 10 por bairro
        self.assertEqual(self.ana["dinheiro"], antes - 2 * 25 - 10)
        self.vez_da_bia()
        antes = self.ana["dinheiro"]
        self.carta("c11")  # multa: vai para a Represa
        self.assertEqual((self.ana["dinheiro"], self.sala["pote"]), (antes - 60, 60))
        self.vez_da_bia()
        self.carta("c16")  # mutirão: melhoria grátis no Centro
        self.assertEqual(self.sala["imoveis"]["centro"]["nivel"], 3)
        self.vez_da_bia()
        self.carta("c04")  # vai para a Represa e leva o pote
        self.assertEqual((self.ana["posicao"], self.sala["pote"]), (12, 0))
        self.assertEqual(self.sala["lance"]["resultado"], {"tipo": "pote", "valor": 60})
        self.assertEqual(server.da_vez(self.sala), self.bia)

    def test_divida_vende_bairros_e_ninguem_sai(self):
        self.sala["imoveis"]["eco-village"] = {"dono": 2, "nivel": 3}
        self.sala["imoveis"]["solo-sagrado"] = {"dono": 1, "nivel": 0}
        self.ana["dinheiro"] = 50
        self.ana["posicao"] = 20
        self.lance(self.ana, 1, 2)  # Eco Village com 3 melhorias: aluguel bem maior que o que ela tem
        self.assertNotIn("solo-sagrado", self.sala["imoveis"])  # vendido ao banco pela metade
        self.assertEqual(self.ana["dinheiro"], 0)
        self.assertEqual(self.bia["dinheiro"], INICIAL + 50 + B["solo-sagrado"]["preco"] // 2)  # recebe o que a Ana tinha
        self.assertIn(1, self.sala["ordem"])

    def test_negociacao(self):
        self.sala["imoveis"]["vila-ideal"] = {"dono": 1, "nivel": 0}
        self.sala["imoveis"]["jardim-tarraf"] = {"dono": 2, "nivel": 1}
        with self.assertRaises(server.ErroJogo):
            server.propor(self.sala, self.ana, {"para": 2, "dou_bairros": ["jardim-tarraf"]})  # não é dela
        server.propor(self.sala, self.ana, {"para": 2, "dou_bairros": ["vila-ideal"], "dou_dinheiro": 200,
                                            "quero_bairros": ["jardim-tarraf"]})
        proposta = self.sala["propostas"][0]
        with self.assertRaises(server.ErroJogo):
            server.responder_proposta(self.sala, self.ana, {"proposta": proposta["id"], "resposta": "aceitar"})
        server.responder_proposta(self.sala, self.bia, {"proposta": proposta["id"], "resposta": "aceitar"})
        self.assertEqual(self.sala["imoveis"]["vila-ideal"]["dono"], 2)
        self.assertEqual(self.sala["imoveis"]["jardim-tarraf"], {"dono": 1, "nivel": 1})
        self.assertEqual((self.ana["dinheiro"], self.bia["dinheiro"]), (INICIAL - 200, INICIAL + 200))
        self.assertEqual(self.sala["propostas"], [])
        # Recusa e proposta que deixa de valer.
        server.propor(self.sala, self.bia, {"para": 1, "quero_bairros": ["jardim-tarraf"], "dou_dinheiro": 100})
        server.responder_proposta(self.sala, self.ana, {"proposta": self.sala["propostas"][0]["id"], "resposta": "recusar"})
        server.propor(self.sala, self.bia, {"para": 1, "quero_bairros": ["jardim-tarraf"], "dou_dinheiro": 100})
        pid = self.sala["propostas"][0]["id"]
        self.bia["dinheiro"] = 10
        with self.assertRaises(server.ErroJogo):
            server.responder_proposta(self.sala, self.ana, {"proposta": pid, "resposta": "aceitar"})
        self.assertEqual(self.sala["propostas"], [])

    def test_fim_por_rodadas_e_ranking(self):
        self.sala["config"]["rodadas"] = 2
        self.sala["imoveis"]["centro"] = {"dono": 2, "nivel": 1}
        for _ in range(2):
            self.lance(self.ana, 6, 6)  # casa 12: Represa
            self.assertEqual(self.sala["fase"], "jogando")
            self.ana["posicao"] = 0
            self.lance(self.bia, 6, 6)
            self.bia["posicao"] = 0
        self.assertEqual(self.sala["fase"], "final")
        primeiro = server.ranking(self.sala)[0]
        self.assertEqual(primeiro["nome"], "Bia")
        valor = server.valor_bairro(self.sala, "centro")
        self.assertEqual(primeiro["patrimonio"], self.bia["dinheiro"] + valor + server.BAIRROS["centro"]["melhoria"])
        self.assertIsNotNone(self.sala["noticia"])  # notícia da rodada 2

    def test_saida_no_meio_devolve_bairros(self):
        self.sala["imoveis"]["centro"] = {"dono": 1, "nivel": 0}
        server.tirar(self.sala, self.ana)
        self.assertNotIn("centro", self.sala["imoveis"])
        self.assertEqual(server.da_vez(self.sala), self.bia)
        self.assertEqual(self.sala["ordem"], [2])


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Manipulador)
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
        self._rolar = server.rolar

    def tearDown(self):
        server.rolar = self._rolar

    def chamar(self, caminho, corpo=None, cabecalhos=None, prefixo=""):
        dados = None if corpo is None else json.dumps(corpo).encode()
        pedido = urllib.request.Request(self.url + prefixo + caminho, data=dados, headers={
            "Content-Type": "application/json", **(cabecalhos or {})})
        try:
            with urllib.request.urlopen(pedido, timeout=30) as resposta:
                return resposta.status, json.loads(resposta.read())
        except urllib.error.HTTPError as erro:
            return erro.code, json.loads(erro.read())

    def criar(self, joga=True):
        status, dados = self.chamar("/api/salas", {"nome": "Ana", "dispositivo": aparelho(0), "joga": joga})
        self.assertEqual(status, 201)
        self.codigo, self.token = dados["codigo"], dados["token"]

    def org(self, acao, **extra):
        return self.chamar(f"/api/salas/{self.codigo}/organizador",
                           {"acao": acao, "token": self.token, "dispositivo": aparelho(0), **extra})

    def entrar(self, n, nome):
        return self.chamar(f"/api/salas/{self.codigo}/entrar", {"nome": nome, "dispositivo": aparelho(n)})

    def jogar(self, n, acao, **extra):
        return self.chamar(f"/api/salas/{self.codigo}/jogar", {"acao": acao, "dispositivo": aparelho(n), **extra})


class TestHTTP(Base):
    def test_rotas_basicas(self):
        status, versao = self.chamar("/api/versao", prefixo="/rp-jogo-de-imoveis")
        self.assertEqual((status, versao["app"], versao["bairros"]), (200, "rp-jogo-de-imoveis", 18))
        status, dados = self.chamar("/api/cidade")
        self.assertEqual(status, 200)
        self.assertNotIn("eventos", dados)  # o baralho não vai para os aparelhos
        self.assertEqual([lugar["id"] for lugar in dados["lugares"]],
                         ["catedral", "represa", "cristo", "ponte", "estacao", "rodoviaria", "teixeirao", "zoobotanico", "biblioteca"])
        self.assertTrue(all(lugar["nome"] and lugar["local"] and lugar["texto"] and lugar["fontes"] for lugar in dados["lugares"]))
        for caminho in ("/", "/app.js", "/estilo.css", "/vendor/qrcode.js", "/sons/tema.mp3",
                        *(f"/sons/dados-{n}.mp3" for n in (1, 2, 3)), *(f"/sons/passo-{n}.mp3" for n in range(4)),
                        *(f"/construcoes/{t}-{n}.webp" for t in ("casas", "comercio", "predios", "escola", "hospital") for n in (1, 2, 3)),
                        *(f"/lugares/{lugar['id']}.webp" for lugar in dados["lugares"]),
                        *(f"/personagens/{p}{sufixo}.webp" for p in server.PERSONAGENS for sufixo in ("", "-rosto"))):
            with urllib.request.urlopen(self.url + "/rp-jogo-de-imoveis" + caminho) as resposta:
                self.assertEqual(resposta.status, 200)
        # O navegador guarda os arquivos e só baixa de novo o que mudou.
        with urllib.request.urlopen(self.url + "/app.js") as resposta:
            etag = resposta.headers["ETag"]
        with self.assertRaises(urllib.error.HTTPError) as nada_mudou:
            urllib.request.urlopen(urllib.request.Request(self.url + "/app.js", headers={"If-None-Match": etag}))
        self.assertEqual(nada_mudou.exception.code, 304)
        for caminho in ("/cidade/rio-preto.json", "/cidade/lugares.json", "/server.py", "/../server.py", "/dados/salas.json", "/gerar_construcoes.py"):
            with self.assertRaises(urllib.error.HTTPError):
                urllib.request.urlopen(self.url + caminho)

    def test_partida_pela_api(self):
        self.criar()
        self.entrar(1, "Bia")
        status, _ = self.org("iniciar")
        self.assertEqual(status, 409)  # Bia ainda não foi liberada
        status, estado = self.org("liberar_todos")
        self.assertEqual(estado["em_jogo"], 2)
        self.org("configurar", rodadas=12)
        status, estado = self.org("iniciar")
        self.assertEqual((status, estado["fase"], estado["rodada"]), (200, "jogando", 1))
        server.rolar = lambda: (1, 1)
        server.DUPLA_JOGA_DE_NOVO = False
        self.addCleanup(setattr, server, "DUPLA_JOGA_DE_NOVO", True)
        quem = {j["id"]: (0 if j["organizador"] else 1) for j in estado["jogadores"]}
        primeiro = quem[estado["vez"]]
        status, erro = self.jogar(1 - primeiro, "rolar")
        self.assertEqual(status, 409)  # não é a vez
        status, estado = self.jogar(primeiro, "rolar")
        self.assertEqual((estado["etapa"], estado["pendente"]["bairro"]), ("comprar", "jardim-nazare"))
        status, estado = self.jogar(primeiro, "comprar")
        self.assertEqual(estado["imoveis"]["jardim-nazare"]["aluguel"], B["jardim-nazare"]["aluguel"])
        segundo = 1 - primeiro
        status, estado = self.jogar(segundo, "rolar")  # paga aluguel
        dinheiro = {quem[j["id"]]: j["dinheiro"] for j in estado["jogadores"]}
        self.assertEqual(dinheiro[segundo], INICIAL - B["jardim-nazare"]["aluguel"])
        # Negociação pela API.
        id_segundo = next(i for i, n in quem.items() if n == segundo)
        status, estado = self.jogar(primeiro, "propor", para=id_segundo, dou_bairros=["jardim-nazare"], quero_dinheiro=100)
        self.assertEqual(status, 200)
        pid = estado["propostas"][0]["id"]
        status, estado = self.jogar(segundo, "proposta", proposta=pid, resposta="aceitar")
        self.assertEqual(estado["imoveis"]["jardim-nazare"]["dono"], id_segundo)
        # Melhoria antes dos dados: apenas um bairro próprio basta.
        id_primeiro = next(i for i, n in quem.items() if n == primeiro)
        status, erro = self.jogar(primeiro, "melhorar", bairro="solo-sagrado")
        self.assertEqual(status, 409)
        server.salas[self.codigo]["imoveis"].update({
            "solo-sagrado": {"dono": id_primeiro, "nivel": 0}})
        status, estado = self.chamar(f"/api/salas/{self.codigo}/estado?v=0&d={aparelho(primeiro)}")
        self.assertEqual(estado["eu"]["melhoraveis"], ["solo-sagrado"])
        status, estado = self.jogar(primeiro, "melhorar", bairro="solo-sagrado")
        self.assertEqual((status, estado["imoveis"]["solo-sagrado"]["nivel"], estado["eu"]["melhoraveis"]), (200, 1, []))
        # Organizador destrava a vez e encerra.
        status, estado = self.org("jogar_por")
        self.assertEqual(status, 200)
        status, estado = self.org("encerrar")
        self.assertEqual(estado["fase"], "final")
        self.assertEqual(len(estado["ranking"]), 2)
        status, estado = self.org("nova_partida")
        self.assertEqual((estado["fase"], estado["imoveis"]), ("espera", {}))

    def test_jogador_sem_token_melhora_fora_da_casa(self):
        self.criar(joga=False)
        self.entrar(1, "Bia")
        self.entrar(2, "Caio")
        self.org("liberar_todos")
        self.org("iniciar")
        sala = server.salas[self.codigo]
        jogador = server.jogador_do_aparelho(sala, aparelho(1))
        outro = server.jogador_do_aparelho(sala, aparelho(2))
        sala["ordem"] = [jogador["id"], outro["id"]]
        sala["vez"] = 0
        sala["imoveis"] = {
            "vila-italia": {"dono": jogador["id"], "nivel": 0},
            "centro": {"dono": outro["id"], "nivel": 0},
            "solo-sagrado": {"dono": jogador["id"], "nivel": server.REGRAS["max_melhorias"]},
        }
        dinheiro = jogador["dinheiro"]
        self.assertNotEqual(jogador["posicao"], casa("vila-italia"))
        status, estado = self.chamar(f"/api/salas/{self.codigo}/estado?v=0&d={aparelho(1)}")
        self.assertEqual((status, estado["org"], estado["eu"]["organizador"]), (200, None, False))
        self.assertEqual(estado["eu"]["melhoraveis"], ["vila-italia"])
        # Nem fora da vez, nem em imóvel alheio ou já no limite.
        for n, bairro in [(2, "centro"), (1, "centro"), (1, "solo-sagrado")]:
            self.assertEqual(self.jogar(n, "melhorar", bairro=bairro)[0], 409)
        status, estado = self.jogar(1, "melhorar", bairro="vila-italia")
        self.assertEqual(status, 200)
        self.assertEqual(estado["imoveis"]["vila-italia"]["nivel"], 1)
        self.assertEqual(jogador["dinheiro"], dinheiro - B["vila-italia"]["melhoria"])
        self.assertEqual((estado["vez"], estado["etapa"], jogador["posicao"]), (jogador["id"], "rolar", 0))
        self.assertEqual(estado["eu"]["melhoraveis"], [])
        self.assertEqual(self.jogar(1, "melhorar", bairro="vila-italia")[0], 409)
        # A melhoria não impede o mesmo jogador de lançar os dados.
        server.rolar = lambda: (1, 2)
        self.assertEqual(self.jogar(1, "rolar")[0], 200)

    def test_pedidos_estranhos_respondem_com_erro(self):
        self.criar()
        self.entrar(1, "Bia")
        url = f"/api/salas/{self.codigo}"
        casos = [
            (url + "/organizador", {"acao": "iniciar", "token": "çé🎲"}, 403),
            (url + "/organizador", {"acao": "iniciar", "token": 12345}, 403),
            (url + "/organizador", {"acao": "iniciar", "token": ["x"]}, 403),
            (url + "/entrar", {"nome": "Cris", "dispositivo": aparelho(2), "personagem": {"a": 1}}, 200),
            (url + "/entrar", {"nome": ["Cris"], "dispositivo": aparelho(3), "personagem": [1]}, 200),
            (url + "/sair", {"dispositivo": aparelho(1), "token": "ãã"}, 200),
        ]
        for caminho, corpo, esperado in casos:
            with self.subTest(corpo=corpo):
                status, dados = self.chamar(caminho, corpo)
                self.assertEqual(status, esperado, dados)
        status, dados = self.chamar(f"{url}/estado?v=0&d=x", cabecalhos={"X-Organizador": "\xe9\xe9"})
        self.assertEqual(status, 200)
        # Uma falha inesperada vira resposta 500 com mensagem, sem derrubar a conexão.
        original = server.acao_jogador
        self.addCleanup(setattr, server, "acao_jogador", original)
        server.acao_jogador = lambda *a: 1 / 0
        self.addCleanup(setattr, server.traceback, "print_exc", server.traceback.print_exc)
        server.traceback.print_exc = lambda: None
        status, dados = self.jogar(2, "rolar")
        self.assertEqual(status, 500)
        self.assertIn("erro", dados)

    def test_cliques_simultaneos_valem_uma_vez(self):
        self.criar()
        self.entrar(1, "Bia")
        self.org("liberar_todos")
        status, estado = self.org("iniciar")
        quem = {j["id"]: (0 if j["organizador"] else 1) for j in estado["jogadores"]}
        primeiro = quem[estado["vez"]]
        server.rolar = lambda: (1, 2)
        with ThreadPoolExecutor(10) as pool:
            respostas = list(pool.map(lambda _: self.jogar(primeiro, "rolar"), range(10)))
        self.assertEqual(sum(s == 200 for s, _ in respostas), 1)
        sala = server.salas[self.codigo]
        eu = next(j for j in sala["jogadores"] if j["id"] == estado["vez"])
        self.assertEqual((eu["posicao"], sala["etapa"]), (3, "comprar"))
        antes = eu["dinheiro"]
        with ThreadPoolExecutor(10) as pool:
            respostas = list(pool.map(lambda _: self.jogar(primeiro, "comprar"), range(10)))
        self.assertEqual(sum(s == 200 for s, _ in respostas), 1)
        self.assertEqual(sala["imoveis"][server.TABULEIRO[3]]["dono"], eu["id"])
        self.assertLess(eu["dinheiro"], antes)
        self.assertGreater(eu["dinheiro"], antes - 2 * server.BAIRROS[server.TABULEIRO[3]]["preco"])

    def test_organizador_controla(self):
        self.criar(joga=False)
        status, _ = self.chamar(f"/api/salas/{self.codigo}/organizador", {"acao": "iniciar", "token": "x" * 32})
        self.assertEqual(status, 403)
        for n, nome in enumerate(["Bia", "Caio", "Duda", "Edu", "Fábio", "Gil", "Hugo"], 1):
            self.entrar(n, nome)
        status, estado = self.org("liberar_todos")
        self.assertEqual(estado["em_jogo"], server.MAX_JOGADORES)
        status, _ = self.entrar(9, "bia")
        self.assertEqual(status, 409)  # nome repetido
        status, estado = self.org("iniciar")
        self.assertEqual(len({j["cor"] for j in estado["jogadores"] if j["status"] == "liberado"}), 6)
        alvo = next(j for j in estado["jogadores"] if j["nome"] == "Caio")
        status, estado = self.org("recusar", id=alvo["id"])
        self.assertEqual(estado["em_jogo"], 5)
        self.assertEqual(status, 200)

    def test_personagens(self):
        self.criar()  # Ana joga e fica com o primeiro personagem livre
        entrar = lambda n, nome, p: self.chamar(f"/api/salas/{self.codigo}/entrar",
                                                {"nome": nome, "dispositivo": aparelho(n), "personagem": p})
        status, estado = entrar(1, "Bia", "rafinha")
        self.assertEqual((status, estado["eu"]["personagem"]), (200, "rafinha"))
        status, estado = entrar(2, "Caio", "rafinha")  # já tem dono: recebe outro livre
        self.assertNotIn(estado["eu"]["personagem"], ("rafinha", "salim"))
        status, estado = entrar(1, "Bia", "enzo")  # troca antes da partida
        self.assertEqual(estado["eu"]["personagem"], "enzo")
        status, _ = entrar(2, "Caio", "salim")
        self.assertEqual(status, 409)
        self.org("liberar_todos")
        status, estado = self.org("iniciar")
        cores = {j["personagem"]: j["cor"] for j in estado["jogadores"]}
        self.assertEqual(len(cores), 3)
        for personagem, cor in cores.items():
            self.assertEqual(cor, server.PERSONAGENS[personagem]["cor"])
        status, _ = entrar(1, "Bia", "mortgage")
        self.assertEqual(status, 409)  # durante a partida, não troca
        status, dados = self.chamar("/api/cidade")
        self.assertEqual([p["id"] for p in dados["personagens"]], list(server.PERSONAGENS))

    def test_encerrar_sala(self):
        self.criar()
        self.entrar(1, "Bia")
        status, dados = self.org("fechar_sala")
        self.assertEqual((status, dados["encerrada"]), (200, True))
        status, dados = self.chamar(f"/api/salas/{self.codigo}/estado?v=0&d={aparelho(1)}")
        self.assertEqual(status, 404)
        self.assertIn("encerrada", dados["erro"])

    def test_long_polling(self):
        self.criar()
        _, estado = self.chamar(f"/api/salas/{self.codigo}/estado?v=0&d={aparelho(1)}")
        resultado = {}

        def esperar():
            resultado["dados"] = self.chamar(f"/api/salas/{self.codigo}/estado?v={estado['versao']}&d={aparelho(1)}")
        tarefa = threading.Thread(target=esperar)
        tarefa.start()
        self.entrar(1, "Bia")
        tarefa.join(10)
        self.assertGreater(resultado["dados"][1]["versao"], estado["versao"])

    def test_persistencia(self):
        self.criar()
        self.entrar(1, "Bia")
        self.org("liberar_todos")
        self.org("iniciar")
        with server.condicao:
            server.gravar()
            server.salas.clear()
            server.carregar()
        status, estado = self.chamar(f"/api/salas/{self.codigo}/estado?v=0&d={aparelho(1)}")
        self.assertEqual((status, estado["fase"]), (200, "jogando"))


if __name__ == "__main__":
    unittest.main()
