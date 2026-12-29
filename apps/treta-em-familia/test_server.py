"""Testes das regras, dos robôs, do sigilo das cartas e do servidor da Treta em Família."""
import json
import threading
import time
import unittest
import urllib.error
import urllib.request
from collections import Counter
from http.server import ThreadingHTTPServer

import robo
import server
import treta
from falas import HUMOR, NOME_ESTILO, PERSONAGENS, SITUACOES, audio_de, todas

APARELHO = ["aparelho-numero-%04d" % i for i in range(8)]
FAMILIA = {"tao", "rafa", "hector", "micke", "carol", "tera", "massa"}


def rodada(maos, topo="V5", acumula=True, monte=None):
    r = treta.nova_rodada(len(maos), 0, acumula)
    r.update(maos=[list(m) for m in maos], descarte=[topo], cor=topo[0], monte=list(monte or ["Z1", "Z2", "Z3", "Z4", "Z6", "Z8", "Z9", "A1"]))
    return r


class Regras(unittest.TestCase):
    def test_baralho_e_distribuicao(self):
        self.assertEqual(len(treta.BARALHO), 116)
        for n in range(2, 7):
            for _ in range(30):
                r = treta.nova_rodada(n, 0)
                self.assertEqual([len(m) for m in r["maos"]], [7] * n)
                self.assertTrue(treta.topo(r)[1].isdigit())
                self.assertEqual(Counter(c for m in r["maos"] for c in m) + Counter(r["monte"]) + Counter(r["descarte"]), Counter(treta.BARALHO))
        for n in (1, 7):
            with self.assertRaises(treta.ErroRegra):
                treta.nova_rodada(n, 0)

    def test_possiveis(self):
        r = rodada([["V1", "A5", "A6", "*C", "VS", "GB"], ["V1"] * 3])
        self.assertEqual(treta.possiveis(r, 0), ["V1", "A5", "*C", "VS"])
        r.update(descarte=["AS"], cor="A")
        self.assertEqual(treta.possiveis(r, 0), ["A5", "A6", "*C", "VS"])
        r.update(descarte=["*C"], cor="G")
        self.assertEqual(treta.possiveis(r, 0), ["*C", "GB"])

    def test_recusas(self):
        r = rodada([["V1", "A6", "*C", "*T"], ["V1", "V2"]])
        for args in [(1, "V1"), (0, "Z9"), (0, "A6"), (0, "*C"), (0, "*C", "X"), (0, "*T", "V"), (0, "*T", "V", 0), (0, "*T", "V", True)]:
            with self.assertRaises(treta.ErroRegra):
                treta.jogar(r, *args)
        with self.assertRaises(treta.ErroRegra):
            treta.passar(r, 0)
        self.assertEqual((len(r["maos"][0]), r["vez"]), (4, 0))

    def test_soneca_e_meia_volta(self):
        r = rodada([["VS", "V1", "V2"], ["V1"] * 3, ["VM", "V1", "V2"], ["V1"] * 3])
        treta.jogar(r, 0, "VS")
        self.assertEqual(r["vez"], 2)
        treta.jogar(r, 2, "VM")
        self.assertEqual((r["vez"], r["sentido"]), (1, -1))
        r = rodada([["VM", "V1", "V2"], ["V1"] * 3])
        treta.jogar(r, 0, "VM")
        self.assertEqual(r["vez"], 0)  # entre dois, joga de novo

    def test_conta_acumula(self):
        r = rodada([["VB", "V1", "V2"], ["AB", "V1", "V2"], ["*V", "V1", "ZB"], ["GB", "V1", "V2"]])
        treta.jogar(r, 0, "VB")
        self.assertEqual(treta.possiveis(r, 1), ["AB"])
        treta.jogar(r, 1, "AB")
        self.assertEqual(treta.possiveis(r, 2), ["*V", "ZB"])
        treta.jogar(r, 2, "*V", "G")
        self.assertEqual((r["pena"], treta.possiveis(r, 3)), (8, []))  # visita só se rebate com visita
        with self.assertRaises(treta.ErroRegra):
            treta.jogar(r, 3, "GB")
        treta.comprar(r, 3)
        self.assertEqual((len(r["maos"][3]), r["pena"], r["vez"]), (11, 0, 0))

    def test_conta_na_hora(self):
        r = rodada([["VB", "V1", "V2"], ["AB", "V1", "V2"], ["V1", "V2"]], acumula=False)
        evento = treta.jogar(r, 0, "VB")
        self.assertEqual((evento["compraram"], len(r["maos"][1]), r["vez"], r["pena"]), ([[1, 2]], 5, 2, 0))

    def test_faxina_chinelada_e_marmita(self):
        r = rodada([["VF", "V1", "V2", "A3"], ["V1", "V2"], ["V1", "V2"]])
        self.assertEqual(treta.jogar(r, 0, "VF")["faxina"], 2)
        self.assertEqual((r["maos"][0], treta.topo(r)), (["A3"], "VF"))
        r = rodada([["VF", "V1"], ["V1", "V2"]])
        treta.jogar(r, 0, "VF")
        self.assertEqual(r["vencedor"], 0)
        r = rodada([["*H", "V1", "V2"], ["V1", "V2"], ["V1", "V2"]])
        treta.jogar(r, 0, "*H", "Z")
        self.assertEqual(([len(m) for m in r["maos"]], r["cor"]), ([2, 3, 3], "Z"))
        r = rodada([["*T", "V1", "V2", "V3"], ["A1", "A2"], ["V9", "V2"]])
        treta.jogar(r, 0, "*T", "A", 2)
        self.assertEqual((r["maos"][0], r["maos"][2]), (["V9", "V2"], ["V1", "V2", "V3"]))

    def test_comprar_e_jogar_a_comprada(self):
        r = rodada([["A1", "A2"], ["V1", "V2"]], monte=["Z1", "V9"])
        treta.comprar(r, 0)
        self.assertEqual((r["comprada"], r["vez"], treta.possiveis(r, 0)), ("V9", 0, ["V9"]))
        with self.assertRaises(treta.ErroRegra):
            treta.comprar(r, 0)
        treta.passar(r, 0)
        self.assertEqual((r["vez"], r["comprada"]), (1, None))
        r = rodada([["A1", "A2"], ["V1", "V2"]], monte=["Z1"])
        treta.comprar(r, 0)
        self.assertEqual(r["vez"], 1)  # não serviu: passa sozinho

    def test_monte_vazio(self):
        r = rodada([["A1", "A2"], ["V1", "V2"]])
        r.update(monte=[], descarte=["G1", "G2", "V5"])
        treta.puxar(r, 0, 5)
        self.assertEqual((len(r["maos"][0]), r["descarte"]), (4, ["V5"]))
        self.assertTrue(r["embaralhou"])

    def test_monte_acaba_com_seis_na_mesa(self):
        """Mesa cheia, monte esgotado várias vezes: nenhuma carta some nem se repete."""
        r = treta.nova_rodada(6, 0)
        voltas = 0
        for _ in range(400):
            r["descarte"][:0], r["maos"][r["vez"]] = r["maos"][r["vez"]][7:], r["maos"][r["vez"]][:7]
            r["pena"], topo = 9, treta.topo(r)
            treta.comprar(r, r["vez"])
            self.assertEqual(treta.topo(r), topo)
            self.assertEqual(Counter(c for m in r["maos"] for c in m) + Counter(r["monte"]) + Counter(r["descarte"]), Counter(treta.BARALHO))
            voltas += bool(r.pop("embaralhou", None))
        self.assertGreater(voltas, 5)

    def test_ta_cabando(self):
        r = rodada([["V1", "V2"], ["V3", "V4", "V6"], ["V7", "V8", "V9"]])
        treta.gritar(r, 0)
        treta.jogar(r, 0, "V1")
        self.assertEqual(r["devendo"], [])
        r = rodada([["V1", "V2"], ["V3", "V4", "V6"], ["V7", "V8", "V9"]])
        treta.jogar(r, 0, "V1")
        self.assertEqual(r["devendo"], [0])
        with self.assertRaises(treta.ErroRegra):
            treta.dedurar(r, 0, 0)
        treta.dedurar(r, 2, 0)
        self.assertEqual((len(r["maos"][0]), r["devendo"]), (3, []))
        r = rodada([["V1", "V2"], ["V3", "V4", "V6"]])
        treta.jogar(r, 0, "V1")
        treta.gritar(r, 0)  # lembrou antes de alguém dedurar
        with self.assertRaises(treta.ErroRegra):
            treta.dedurar(r, 1, 0)
        r = rodada([["V1", "V2"], ["V3", "V4", "V6"]])
        treta.jogar(r, 0, "V1")
        treta.jogar(r, 1, "V3")
        self.assertEqual(r["devendo"], [])  # voltou a vez: escapou
        with self.assertRaises(treta.ErroRegra):
            treta.gritar(r, 1)

    def test_ultima_carta_vence_sem_conta(self):
        r = rodada([["VB"], ["V3", "V4"]])
        treta.jogar(r, 0, "VB")
        self.assertEqual((r["vencedor"], r["pena"], len(r["maos"][1])), (0, 0, 2))
        r = rodada([["*T"], ["V3", "V4"]])
        treta.jogar(r, 0, "*T", "V")
        self.assertEqual(r["vencedor"], 0)

    def test_sentar_no_meio(self):
        r = treta.nova_rodada(2, 0)
        treta.sentar(r)
        self.assertEqual([len(m) for m in r["maos"]], [7, 7, 7])


class Robos(unittest.TestCase):
    def test_so_ve_a_propria_mao(self):
        r = rodada([["V1", "V2"], ["A7", "G7"], ["Z9", "Z7", "*V"]])
        v = json.dumps(robo.ponto_de_vista(r, 0))
        for carta in ("A7", "G7", "Z9", "*V"):
            self.assertNotIn(carta, v)

    def test_partidas_inteiras(self):
        for n in range(2, 7):
            for k in range(30):
                r = treta.nova_rodada(n, k, k % 2)
                for _ in range(3000):
                    if r["vencedor"] is not None:
                        break
                    i = r["vez"]
                    d = robo.jogada(robo.ponto_de_vista(r, i), list(robo.ESTILOS)[(i + k) % 7], .1, k % 3 == 0)
                    if d["carta"]:
                        treta.jogar(r, i, d["carta"], d["cor"], d["alvo"])
                    elif r["comprada"]:
                        treta.passar(r, i)
                    else:
                        treta.comprar(r, i)
                    self.assertEqual(sum(map(len, r["maos"])) + len(r["monte"]) + len(r["descarte"]), 116)
                self.assertIsNotNone(r["vencedor"])

    def test_segura_quem_vai_ganhar(self):
        r = rodada([["V1", "VB", "V3", "A2"], ["G1"], ["V1"] * 5])
        self.assertEqual(robo.jogada(robo.ponto_de_vista(r, 0))["carta"], "VB")

    def test_estilos_escolhem_diferente(self):
        """Mesma mão, sem ninguém perto de ganhar: quem pressiona manda o boleto, quem espera guarda."""
        r = rodada([["VB", "V1", "V3", "A2", "G4"], ["G1"] * 7, ["Z1"] * 7])
        joga = lambda estilo: {robo.jogada(robo.ponto_de_vista(r, 0), estilo)["carta"] for _ in range(20)}
        self.assertEqual(joga("pressao"), {"VB"})
        self.assertNotIn("VB", joga("oportunista"))
        self.assertNotIn("VB", joga("paciente"))
        r["maos"][1] = ["G1"]  # o próximo vai ganhar: todos os estilos seguram
        for estilo in robo.ESTILOS:
            self.assertEqual(joga(estilo), {"VB"}, estilo)

    def test_todo_personagem_tem_estilo(self):
        self.assertEqual({p["estilo"] for p in PERSONAGENS.values()}, set(robo.ESTILOS))
        self.assertEqual(set(NOME_ESTILO), set(robo.ESTILOS))
        self.assertEqual(len({p["estilo"] for p in PERSONAGENS.values() if p["grupo"] == "familia"}), 7)

    def test_troca_so_quando_compensa(self):
        r = rodada([["*T", "V1", "A2", "A3", "G4", "G6"], ["G1"], ["V1"] * 5])
        d = robo.jogada(robo.ponto_de_vista(r, 0))
        self.assertEqual((d["carta"], d["alvo"]), ("*T", 1))
        r = rodada([["*T", "V1"], ["G1"] * 6])
        self.assertEqual(robo.jogada(robo.ponto_de_vista(r, 0))["carta"], "V1")


class Conteudo(unittest.TestCase):
    def test_personagens_completos(self):
        self.assertEqual({p for p, d in PERSONAGENS.items() if d["grupo"] == "familia"}, FAMILIA)
        self.assertEqual(len(PERSONAGENS), 18)
        for pid, p in PERSONAGENS.items():
            self.assertEqual(set(p["falas"]), SITUACOES, pid)
            for humor in {*HUMOR.values(), "calmo"}:
                self.assertTrue((server.WEB / "personagens" / f"{pid}-{humor}.webp").exists(), f"{pid}-{humor}")
            self.assertTrue(all("TÁ CABANDO" in t for t in p["falas"]["uma"]), pid)

    def test_falas_cabem_no_balao_e_nao_se_repetem(self):
        for pid, p in PERSONAGENS.items():
            ditas = [t for lista in p["falas"].values() for t in lista]
            self.assertEqual(len(ditas), len(set(ditas)), pid)
            self.assertLessEqual(max(map(len, ditas)), 70, pid)
            self.assertTrue(all("TÁ CABANDO" in t for t in p["falas"]["uma"]), pid)

    def test_toda_fala_tem_audio(self):
        nomes = [audio_de(p, t) for p, _s, t in todas()]
        self.assertEqual(len(nomes), len(set(nomes)))
        pasta = server.WEB / "sons" / "vozes"
        self.assertEqual({f"{n}.mp3" for n in nomes}, {f.name for f in pasta.glob("*.mp3")})

    def test_toda_carta_tem_desenho(self):
        nomes = [*(f"n{i}" for i in range(10)), "soneca", "volta", "boleto", "faxina", "camaleao", "familia", "chinelada", "marmita", "verso", "trofeu"]
        self.assertTrue(all((server.WEB / "cartas" / f"{n}.webp").exists() for n in nomes))


class Mesa(unittest.TestCase):
    def setUp(self):
        for d in (server.salas, server.encerradas, server.criacoes_por_ip, server.presenca):
            d.clear()

    def nova(self, modo="amigos", **extra):
        return server.criar_sala({"nome": "Ana", "dispositivo": APARELHO[0], "modo": modo, "personagem": "rafa", **extra}, "1.1.1.1")

    def entra(self, sala, i, nome=None):
        server.entrar(sala, {"nome": nome or f"P{i}", "dispositivo": APARELHO[i], "personagem": "tao"})

    def faz(self, sala, nome, i=0, **extra):
        return server.acao(sala, {"dispositivo": APARELHO[i], "acao": nome, **extra})

    def test_numero_livre_de_jogadores(self):
        for robos in range(1, 6):
            self.assertEqual(len(self.nova("robos", robos=robos)["lugares"]), robos + 1)
        for ruim in (0, 9, "2", None, True):
            self.assertEqual(len(self.nova("robos", robos=ruim)["lugares"]), 4)

    def test_espera_com_e_sem_robos(self):
        sala = self.nova()
        with self.assertRaises(server.ErroJogo):
            self.faz(sala, "comecar")
        self.faz(sala, "mais_robo")
        self.entra(sala, 1)
        self.assertEqual(len(sala["lugares"]), 3)
        with self.assertRaises(server.ErroJogo):
            self.faz(sala, "menos_robo", lugar=0)
        with self.assertRaises(server.ErroJogo):
            self.faz(sala, "mais_robo", 1)
        self.faz(sala, "menos_robo", lugar=1)
        self.assertEqual([l["nome"] for l in sala["lugares"]], ["Ana", "P1"])
        self.faz(sala, "comecar")
        self.assertEqual(len(sala["rodada"]["maos"]), 2)

    def test_entrar_no_meio_e_mesa_cheia(self):
        sala = self.nova("robos", robos=4)
        self.entra(sala, 1)
        self.assertEqual([len(m) for m in sala["rodada"]["maos"]], [7] * 6)
        self.entra(sala, 2)  # cheia: assume o lugar de um robô
        self.assertEqual((len(sala["lugares"]), len(server.humanos(sala))), (6, 3))
        for i in (3, 4, 5):
            self.entra(sala, i)
        with self.assertRaises(server.ErroJogo):
            self.entra(sala, 6)
        self.assertEqual(len({l["personagem"] for l in sala["lugares"]}), 6)

    def test_sair(self):
        sala = self.nova()
        self.entra(sala, 1)
        server.sair(sala, APARELHO[0])
        self.assertEqual((len(sala["lugares"]), sala["dono"]), (1, APARELHO[1]))
        self.entra(sala, 2)
        self.faz(sala, "comecar", 1)
        server.sair(sala, APARELHO[2])
        self.assertEqual((len(sala["lugares"]), server.humanos(sala)), (2, [0]))
        with server.condicao:
            server.sair(sala, APARELHO[1])
        self.assertNotIn(sala["codigo"], server.salas)

    def test_sigilo(self):
        sala = self.nova("robos", robos=2)
        sala["rodada"]["maos"] = [["V1", "V2"], ["A7", "G7"], ["Z8", "*V"]]
        sala["rodada"].update(descarte=["V5"], cor="V", vez=1, comprada="A7")
        v = server.visao(sala, APARELHO[0])
        texto = json.dumps(v)
        for carta in ("A7", "G7", "Z8", "*V"):
            self.assertNotIn(f'"{carta}"', texto)
        self.assertEqual((v["rodada"]["minha"], v["rodada"]["quantas"]), (["V1", "V2"], [2, 2, 2]))
        self.assertNotIn(APARELHO[0], texto)
        self.assertEqual(server.visao(sala, "")["rodada"]["minha"], [])

    def test_jogar_pela_acao_e_toque_atrasado(self):
        sala = self.nova("robos", robos=1)
        sala["rodada"].update(maos=[["V1", "V2", "V3"], ["A7", "G7"]], descarte=["V5"], cor="V", vez=0)
        ref = server.referencia(sala)
        self.assertEqual(server.visao(sala, APARELHO[0])["rodada"]["possiveis"], ["V1", "V2", "V3"])
        self.faz(sala, "jogar", carta="V1", ref=ref)
        sala["rodada"]["vez"] = 0
        with self.assertRaises(server.ErroJogo):
            self.faz(sala, "jogar", carta="V2", ref=ref)
        for carta in (None, 3, ["V2"], "*V"):
            with self.assertRaises((treta.ErroRegra, server.ErroJogo)):
                self.faz(sala, "jogar", carta=carta)

    def test_dedurar_espera_a_folga(self):
        sala = self.nova()
        self.entra(sala, 1)
        self.faz(sala, "comecar")
        sala["rodada"].update(maos=[["V1", "V2"], ["A7", "G7", "G8"]], descarte=["V5"], cor="V", vez=0)
        self.faz(sala, "jogar", carta="V1")
        with self.assertRaises(server.ErroJogo):
            self.faz(sala, "dedurar", 1, alvo=0)
        self.assertEqual(server.visao(sala, APARELHO[1])["rodada"]["dedurar"], [])
        self.assertGreater(server.visao(sala, APARELHO[0])["rodada"]["folga"], 1.8)
        sala["devendo_desde"]["0"] -= 2  # os dois segundos de quem esqueceu são só dele
        with self.assertRaises(server.ErroJogo):
            self.faz(sala, "dedurar", 1, alvo=0)
        self.assertTrue(server.visao(sala, APARELHO[0])["rodada"]["pode_gritar"])
        sala["devendo_desde"]["0"] -= .4
        self.assertEqual(server.visao(sala, APARELHO[1])["rodada"]["dedurar"], [0])
        self.faz(sala, "dedurar", 1, alvo=0)
        self.assertEqual((len(sala["rodada"]["maos"][0]), sala["stats"][1]["deduradas"]), (3, 1))

    def test_rodadas_ate_a_meta_e_mudar_a_mesa(self):
        sala = self.nova("robos", robos=1, meta=2)
        for esperado in ("jogando", "fim"):
            sala["rodada"].update(maos=[["V1"], ["A7", "G7"]], descarte=["V5"], cor="V", vez=0)
            self.faz(sala, "jogar", carta="V1")
            self.assertEqual(sala["fase"], esperado)
            self.assertIsNotNone(server.visao(sala, APARELHO[0])["rodada"]["maos"])
            if esperado == "jogando":
                self.faz(sala, "seguir")
        self.assertEqual((sala["vencedor"], sala["vitorias"]), (0, [1, 0]))
        self.faz(sala, "mudar_mesa")
        self.faz(sala, "mais_robo")
        self.faz(sala, "comecar")
        self.assertEqual((len(sala["rodada"]["maos"]), sala["pontos"]), (3, [0, 0, 0]))

    def test_robos_jogam_partida_inteira(self):
        sala = self.nova("robos", robos=5, meta=1)
        agora = time.time()
        for _ in range(4000):
            if sala["fase"] == "fim":
                break
            agora += 20
            server.presenca[sala["codigo"], APARELHO[0]] = agora
            sala["quando"] = sala["quando"] or 1  # com uma pessoa só não há prazo: força a vez dela
            server.passo(sala["codigo"], agora)
        self.assertEqual(sala["fase"], "fim")
        json.dumps(sala)

    def test_aviso_sai_uma_vez_so(self):
        for p in server.PERSONAGENS.values():
            for fala in p["falas"]["uma"]:
                self.assertEqual(fala.upper().count("CABANDO"), 1, fala)  # repetido, parece defeito do som

    def test_apertar_de_novo_nao_repete_o_aviso(self):
        sala = self.nova()
        self.entra(sala, 1)
        self.faz(sala, "comecar")
        avisos = lambda: sum(f["tipo"] == "uma" for f in sala["feed"])
        sala["rodada"].update(maos=[["V1", "V2"], ["A7", "G7", "G8"]], descarte=["V5"], cor="V", vez=0)
        self.faz(sala, "gritar")
        with self.assertRaises(treta.ErroRegra):
            self.faz(sala, "gritar")
        self.faz(sala, "jogar", carta="V1", cor=None)
        with self.assertRaises(treta.ErroRegra):  # avisou antes: depois de jogar não precisa avisar outra vez
            self.faz(sala, "gritar")
        self.assertEqual(avisos(), 1)

    def test_mesa_avisa_quando_embaralha(self):
        sala = self.nova()
        self.entra(sala, 1)
        self.faz(sala, "comecar")
        r = sala["rodada"]
        r.update(maos=[["A1", "A2"], ["G7", "G8"]], descarte=["Z1", "Z2", "V5"], cor="V", vez=0, monte=[])
        server.contar(sala, treta.comprar(r, 0))
        self.assertEqual(sum("embaralhadas" in f["texto"] for f in sala["feed"]), 1)

    def test_sair_e_voltar_devolve_o_lugar(self):
        sala = self.nova()
        self.entra(sala, 1)
        self.faz(sala, "comecar")
        sala["rodada"]["maos"][1] = ["V1"] * 20
        sala["pontos"][1] = 1
        server.sair(sala, APARELHO[1])
        self.assertTrue(server.visao(sala, APARELHO[1])["guardado"])
        self.entra(sala, 2)  # outra pessoa não toma o lugar guardado nem as cartas
        self.entra(sala, 1, "Outro nome")
        self.assertEqual([l["dispositivo"] for l in sala["lugares"]], [APARELHO[0], APARELHO[1], APARELHO[2]])
        self.assertEqual((len(sala["rodada"]["maos"][1]), sala["pontos"][1]), (20, 1))
        server.sair(sala, APARELHO[1])
        self.entra(sala, 3, "outro nome")  # de outro aparelho, vale o nome
        self.assertEqual(server.lugar_do(sala, APARELHO[3]), 1)

    def test_conexao_instavel_e_retomada_pelo_nome(self):
        sala = self.nova()
        self.entra(sala, 1, "Bia")
        self.faz(sala, "comecar")
        with self.assertRaises(server.ErroJogo) as erro:
            self.entra(sala, 2, "Bia")
        self.assertEqual(erro.exception.motivo, "xara")
        server.presenca[sala["codigo"], APARELHO[1]] = time.time() - server.INSTAVEL - 1
        self.assertTrue(server.conferir_presenca(sala, time.time()))
        lugar = server.visao(sala, APARELHO[0])["lugares"][1]
        self.assertEqual((lugar["instavel"], lugar["ausente"]), (True, False))
        self.entra(sala, 2, "bia")
        self.assertEqual(server.lugar_do(sala, APARELHO[2]), 1)

    def test_ausente_e_mesa_parada(self):
        sala = self.nova()
        self.entra(sala, 1)
        self.faz(sala, "comecar")
        sala["rodada"]["vez"] = 1
        agora = time.time() + 30
        self.assertIsNone(server.tarefa_de(sala, agora))  # todos caíram: a mesa espera
        server.presenca[sala["codigo"], APARELHO[0]] = agora
        self.assertEqual(server.tarefa_de(sala, agora), "robo")
        server.conferir_presenca(sala, agora)
        self.assertTrue(server.visao(sala, APARELHO[0])["lugares"][1]["ausente"])

    def test_estado_sobrevive_ao_json(self):
        sala = self.nova("robos", robos=3)
        copia = json.loads(json.dumps(sala))
        server.salas[sala["codigo"]] = copia
        for _ in range(40):
            if copia["fase"] == "jogando" and copia["rodada"]["vencedor"] is None:
                server.executar(copia, copia["rodada"]["vez"], server.pensar(copia, copia["rodada"]["vez"]))
        server.visao(copia, APARELHO[0])


class Http(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.servidor = ThreadingHTTPServer(("127.0.0.1", 0), server.Manipulador)
        cls.base = f"http://127.0.0.1:{cls.servidor.server_port}"
        threading.Thread(target=cls.servidor.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.servidor.shutdown()
        cls.servidor.server_close()

    def pede(self, caminho, corpo=None):
        dados = json.dumps(corpo).encode() if corpo is not None else None
        try:
            with urllib.request.urlopen(urllib.request.Request(self.base + caminho, dados), timeout=15) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as erro:
            with erro:
                return erro.code, erro.read()

    def test_paginas_e_api(self):
        for caminho in ("/", "/treta-em-familia/", "/app.js", "/estilo.css", "/capa.webp", "/sons/musica.mp3", "/app.webmanifest", "/icone-192.png", "/regras.mp4", "/regras.webp", "/api/personagens"):
            self.assertEqual(self.pede(caminho)[0], 200, caminho)
        self.assertEqual(json.loads(self.pede("/treta-em-familia/api/versao")[1])["app"], "treta-em-familia")
        for caminho in ("/../server.py", "/%2e%2e/server.py", "/nada", "/api/nada", "/api/salas/ZZZZ/estado"):
            self.assertEqual(self.pede(caminho)[0], 404, caminho)

    def test_partida_pela_rede(self):
        status, corpo = self.pede("/api/salas", {"nome": "Ana", "dispositivo": APARELHO[0], "modo": "robos", "robos": 2})
        self.assertEqual(status, 201)
        codigo = json.loads(corpo)["codigo"]
        status, corpo = self.pede(f"/api/salas/{codigo}/estado?v=0&d={APARELHO[0]}")
        estado = json.loads(corpo)
        self.assertEqual((status, len(estado["lugares"]), len(estado["rodada"]["minha"])), (200, 3, 7))
        self.assertEqual(self.pede(f"/api/salas/{codigo}/acao", {"acao": "comprar", "dispositivo": APARELHO[5]})[0], 403)
        self.assertEqual(self.pede(f"/api/salas/{codigo}/acao", {"acao": "passar", "dispositivo": APARELHO[0]})[0], 409)
        self.assertEqual(self.pede(f"/api/salas/{codigo}/sair", {"dispositivo": APARELHO[0]})[0], 200)
        self.assertEqual(self.pede(f"/api/salas/{codigo}/estado")[0], 404)


if __name__ == "__main__":
    unittest.main()
