"""Truco Paulista: quatro lugares, duas duplas, com amigos e robôs.

Servidor HTTP sem dependências externas (Python 3.12). As regras ficam em truco.py, os robôs
em robo.py e as falas em falas.py. O servidor nunca envia a um aparelho cartas que aquela
pessoa não pode ver. Os aparelhos acompanham a mesa por long polling em ``api/salas/<código>/estado``.
"""
import copy
import json
import os
import re
import secrets
import signal
import sys
import threading
import time
import traceback
import unicodedata
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import robo
import truco
from falas import HUMOR, PERSONAGENS, audio_de
from truco import ErroRegra, time_de

VERSAO = "1.4.0"
HOST = os.environ.get("TRUCO_HOST", "127.0.0.1")
PORTA = int(os.environ.get("TRUCO_PORT", "8040"))
REVISAO = os.environ.get("TRUCO_REVISION", "")
DADOS = Path(os.environ.get("TRUCO_DATA_DIR", Path(__file__).with_name("dados")))
WEB = Path(__file__).with_name("web").resolve()
PREFIXO = "/truco-paulista"

MAX_SALAS = 120
SALAS_POR_IP_HORA = 40
VALIDADE_SALA = 12 * 3600
OCIOSA = 1800  # com a casa cheia, a mesa parada há mais tempo que isto dá lugar a outra
ESPERA_MAXIMA = 10  # curta de propósito: é também o sinal de vida de cada aparelho
SUMIU = 17  # segundos sem notícia para considerar que a pessoa caiu
ESPERA_AUSENTE = 3.5  # o robô joga por quem caiu depois disto
PASSA_MESA = 90  # dono sumido fora da partida: outra pessoa assume
MAX_ESPERANDO = 400
PAUSA_VAZA, PAUSA_MAO, PRAZO_PESSOA = 1.9, 8.0, 75.0
DEMORA = (14, 32, 58)  # segundos parados que rendem provocação
SINAL_PEGO = .12  # chance de um robô rival flagrar o sinal
ALFABETO_CODIGO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
NIVEIS = {"sossegado": .35, "raiz": 1.0}
PROVOCACOES = {"provoca", "demora", "parceiro", "ganha"}
NOME_SINAL = {"zap": "tenho o zap", "copas": "tenho a copas", "espadilha": "tenho a espadilha",
              "ouros": "tenho o pica-fumo", "tres": "tenho um três", "nada": "não tenho nada"}

PERFIL_ZERO = {"vistos": 0, "blefes": 0, "respostas": 0, "corridas": 0}

sorte = secrets.SystemRandom()
condicao = threading.Condition(threading.RLock())
salas = {}
encerradas = {}
criacoes_por_ip = {}
INICIO = time.time()
SESSAO = secrets.token_hex(4)  # muda a cada início: avisa os aparelhos que a versão pode ter voltado
presenca = {}  # (código, aparelho) -> último sinal de vida; só em memória
estado_global = {"sujo": False, "esperando": 0}


class ErroJogo(Exception):
    def __init__(self, mensagem, status=HTTPStatus.BAD_REQUEST):
        super().__init__(mensagem)
        self.status = status


# ---------------------------------------------------------------- entradas

def normalizar_nome(valor):
    nome = " ".join("".join(c for c in str(valor or "") if unicodedata.category(c)[0] != "C").split())[:16].strip()
    if not nome:
        raise ErroJogo("Digite um nome.")
    return nome


def validar_dispositivo(valor):
    valor = str(valor or "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{16,64}", valor):
        raise ErroJogo("Aparelho não identificado. Recarregue a página.")
    return valor


def alterar(sala):
    sala["versao"] += 1
    estado_global["sujo"] = True
    condicao.notify_all()


# ---------------------------------------------------------------- presença

def dar_sinal_de_vida(codigo, dispositivo):
    if dispositivo:
        presenca[codigo, dispositivo] = time.time()


def ausencia(sala, lugar, agora):
    """Segundos sem notícia do aparelho deste lugar (0 para robôs)."""
    dispositivo = sala["lugares"][lugar]["dispositivo"]
    return agora - presenca.get((sala["codigo"], dispositivo), INICIO) if dispositivo else 0


def presentes(sala, agora):
    return [i for i in humanos(sala) if ausencia(sala, i, agora) <= SUMIU]


def conferir_presenca(sala, agora):
    """Anuncia quem caiu e quem voltou. Devolve True se algo mudou."""
    aqui = presentes(sala, agora)
    fora = [sala["lugares"][i]["dispositivo"] for i in humanos(sala) if i not in aqui]
    antes = sala.get("ausentes", [])
    mudou = fora != antes
    for i in humanos(sala):
        lugar = sala["lugares"][i]
        if i in aqui and lugar["dispositivo"] in antes:
            registrar(sala, None, f"{lugar['nome']} voltou para a mesa!")
        elif i not in aqui and lugar["dispositivo"] not in antes and aqui:
            registrar(sala, None, f"{lugar['nome']} caiu. O robô segura as cartas até voltar.")
    sala["ausentes"] = fora
    titular = lugar_do(sala, sala.get("dono_titular"))
    if titular in aqui:  # quem abriu a mesa voltou (foi mandar o link, atender o telefone)
        sala["dono"] = sala.pop("dono_titular")
        mudou = True
    dono = lugar_do(sala, sala["dono"])
    if sala["fase"] != "jogando" and aqui and dono is not None and ausencia(sala, dono, agora) > PASSA_MESA:
        sala.setdefault("dono_titular", sala["dono"])
        sala["dono"] = sala["lugares"][aqui[0]]["dispositivo"]
        registrar(sala, None, f"{sala['lugares'][aqui[0]]['nome']} agora cuida da mesa.")
        mudou = True
    return mudou


# ---------------------------------------------------------------- salas

def lugar_robo(personagem):
    return {"nome": PERSONAGENS[personagem]["nome"], "personagem": personagem, "dispositivo": None,
            "veia": round(sorte.uniform(-.12, .12), 2)}  # cada robô nasce um pouco mais ou menos ousado


def personagem_livre(sala):
    usados = {l["personagem"] for l in sala["lugares"] if l}
    return sorte.choice([p for p in PERSONAGENS if p not in usados])


def escolher_personagem(sala, pedido):
    if pedido not in PERSONAGENS:
        return personagem_livre(sala)
    for i, l in enumerate(sala["lugares"]):
        if l and l["personagem"] == pedido:
            if l["dispositivo"]:
                return personagem_livre(sala)
            sala["lugares"][i] = None  # robô cede o personagem a quem chegou
            sala["lugares"][i] = lugar_robo(sorte.choice(
                [p for p in PERSONAGENS if p != pedido and p not in {x["personagem"] for x in sala["lugares"] if x}]))
    return pedido


def criar_sala(dados, ip):
    agora = time.time()
    recentes = [t for t in criacoes_por_ip.get(ip, []) if agora - t < 3600]
    if len(recentes) >= SALAS_POR_IP_HORA:
        raise ErroJogo("Muitas mesas abertas por esta rede. Tente mais tarde.", HTTPStatus.TOO_MANY_REQUESTS)
    nome = normalizar_nome(dados.get("nome"))
    dispositivo = validar_dispositivo(dados.get("dispositivo"))
    if len(salas) >= MAX_SALAS:
        antiga = min(salas.values(), key=lambda s: s["atualizada"])
        if agora - antiga["atualizada"] < OCIOSA:
            raise ErroJogo("O salão está cheio agora. Tente em alguns minutos.", HTTPStatus.SERVICE_UNAVAILABLE)
        fechar_sala(antiga)
    criacoes_por_ip[ip] = [*recentes, agora]
    while True:
        codigo = "".join(sorte.choice(ALFABETO_CODIGO) for _ in range(4))
        if codigo not in salas and codigo not in encerradas:
            break
    sala = {
        "codigo": codigo, "criada": agora, "atualizada": agora, "versao": 1, "seq": 0,
        "dono": dispositivo, "fase": "espera", "lugares": [None] * 4, "pontos": [0, 0], "vitorias": [0, 0],
        "opcoes": {"nivel": dados.get("nivel") if dados.get("nivel") in NIVEIS else "raiz"},
        "mao": None, "numero_mao": 0, "vencedor": None, "feed": [], "ditas": [], "sinais": [],
        "quando": None, "provocacoes": 0, "vez_desde": agora, "conselho": None,
        "stats": novas_stats(), "perfil": novo_perfil(),
    }
    salas[codigo] = sala
    personagem = escolher_personagem(sala, dados.get("personagem"))
    sala["lugares"][0] = {"nome": nome, "personagem": personagem, "dispositivo": dispositivo}
    dar_sinal_de_vida(codigo, dispositivo)
    for i in (1, 2, 3):
        sala["lugares"][i] = lugar_robo(personagem_livre(sala))
    if dados.get("modo") != "amigos":
        comecar(sala)
    estado_global["sujo"] = True
    return sala


def novas_stats():
    return [{"pedidos": 0, "blefes": 0, "corridas": 0, "zaps": 0} for _ in range(4)]


def novo_perfil():
    """O que a mesa já viu de cada lugar: pedidos conferidos, blefes pegos, respostas e corridas."""
    return [dict(PERFIL_ZERO) for _ in range(4)]


def lugar_do(sala, dispositivo):
    return next((i for i, l in enumerate(sala["lugares"]) if dispositivo and l["dispositivo"] == dispositivo), None)


def humano(sala, lugar):
    return bool(sala["lugares"][lugar]["dispositivo"])


def humanos(sala, time=None):
    return [i for i in range(4) if humano(sala, i) and (time is None or time_de(i) == time)]


def entrar(sala, dados):
    dispositivo = validar_dispositivo(dados.get("dispositivo"))
    if lugar_do(sala, dispositivo) is not None:
        return
    nome = normalizar_nome(dados.get("nome"))
    dar_sinal_de_vida(sala["codigo"], dispositivo)
    xara = next((i for i in humanos(sala) if sala["lugares"][i]["nome"].casefold() == nome.casefold()), None)
    if xara is not None:
        if ausencia(sala, xara, time.time()) > SUMIU:
            # Voltou por outro navegador ou aparelho: retoma o próprio lugar pelo nome.
            for papel in ("dono", "dono_titular"):
                if sala.get(papel) == sala["lugares"][xara]["dispositivo"]:
                    sala[papel] = dispositivo
            sala["lugares"][xara]["dispositivo"] = dispositivo
            registrar(sala, None, f"{nome} voltou para a mesa!")
            return
        raise ErroJogo("Já tem alguém com esse nome na mesa. Use um apelido.", HTTPStatus.CONFLICT)
    # No meio da partida, quem chega assume a mão do robô daquele lugar.
    livres = [i for i in (2, 1, 3, 0) if not humano(sala, i)]
    if not livres:
        raise ErroJogo("A mesa já está com quatro pessoas.", HTTPStatus.CONFLICT)
    lugar = livres[0]
    personagem = escolher_personagem(sala, dados.get("personagem"))
    sala["lugares"][lugar] = {"nome": nome, "personagem": personagem, "dispositivo": dispositivo}
    sala["perfil"][lugar] = dict(PERFIL_ZERO)
    registrar(sala, None, f"{nome} sentou à mesa.")
    falar(sala, lugar, "oi")
    if sala["fase"] == "jogando":
        agendar(sala)


def sair(sala, dispositivo):
    lugar = lugar_do(sala, dispositivo)
    if lugar is None:
        return
    nome = sala["lugares"][lugar]["nome"]
    sala["lugares"][lugar] = lugar_robo(sala["lugares"][lugar]["personagem"])
    sala["perfil"][lugar] = dict(PERFIL_ZERO)
    restantes = humanos(sala)
    if not restantes:
        fechar_sala(sala)
        return
    if sala["dono"] == dispositivo:
        sala["dono"] = sala["lugares"][restantes[0]]["dispositivo"]
    registrar(sala, None, f"{nome} levantou da mesa. Um robô assumiu o lugar.")
    if sala["fase"] == "jogando":
        agendar(sala)


def fechar_sala(sala):
    salas.pop(sala["codigo"], None)
    for chave in [c for c in presenca if c[0] == sala["codigo"]]:
        del presenca[chave]
    encerradas[sala["codigo"]] = time.time()
    estado_global["sujo"] = True
    condicao.notify_all()


# ---------------------------------------------------------------- falas

def registrar(sala, lugar, texto, tipo="info", humor=None, so=None, audio=None, situacao=None):
    """so: dupla que pode ver o item (None = mesa toda)."""
    sala["seq"] += 1
    sala["feed"].append({"id": sala["seq"], "lugar": lugar, "texto": texto, "tipo": tipo, "humor": humor, "so": so,
                         "audio": audio, "situacao": situacao})
    del sala["feed"][:-40]


def falar(sala, lugar, situacao, tipo="fala", so=None, humor=None):
    personagem = sala["lugares"][lugar]["personagem"]
    opcoes = PERSONAGENS[personagem]["falas"][situacao]
    ditas = sala["ditas"]
    # Primeiro o que ainda não saiu nesta mesa; depois, a metade ouvida há mais tempo.
    antigas = sorted((t for t in opcoes if t in ditas), key=ditas.index)
    texto = sorte.choice([t for t in opcoes if t not in ditas] or antigas[:(len(antigas) + 1) // 2])
    sala["ditas"] = [*(t for t in ditas if t != texto), texto][-900:]
    registrar(sala, lugar, texto, tipo, humor or HUMOR[situacao], so, audio_de(personagem, texto), situacao)


def cara_de_truco(sala, lugar, blefando):
    """Pista imperfeita: alguns suam ao blefar, mas também suam à toa de vez em quando."""
    if humano(sala, lugar):
        return None
    chance = PERSONAGENS[sala["lugares"][lugar]["personagem"]]["tremor"] if blefando else .1
    return "tenso" if sorte.random() < chance else None


# ---------------------------------------------------------------- partida

def comecar(sala):
    sala.update(fase="jogando", pontos=[0, 0], vencedor=None, stats=novas_stats(), numero_mao=0)
    robos = [i for i in range(4) if not humano(sala, i)]
    if robos:
        falar(sala, sorte.choice(robos), "oi")
    dar_cartas(sala, sorte.randrange(4))


def dar_cartas(sala, pe):
    sala["mao"] = truco.nova_mao(pe, sala["pontos"])
    sala["mao"]["quem_pediu"] = []
    sala["mao"]["blefes"] = {}
    sala["numero_mao"] += 1
    sala["sinais"] = []
    if sala["mao"]["tipo"] == "ferro":
        registrar(sala, None, "Mão de ferro! 11 a 11, todo mundo joga no escuro.", "destaque")
    elif sala["mao"]["tipo"] == "onze":
        falar(sala, sala["mao"]["time_onze"] + sorte.choice((0, 2)), "onze")
    if sala["mao"]["tipo"] != "ferro":
        for i in range(4):
            if not humano(sala, i) and sorte.random() < .6:
                sinal_do_robo(sala, i)
    agendar(sala)


def sinal_do_robo(sala, lugar):
    mao = sala["mao"]
    melhor = max(truco.forca_carta(c, mao["manilha"]) for c in mao["maos"][lugar])
    if melhor >= 9:
        dar_sinal(sala, lugar, "tres" if melhor == 9 else ("ouros", "espadilha", "copas", "zap")[melhor - 10])
    elif melhor < 7 and sorte.random() < .5:
        dar_sinal(sala, lugar, "nada")


def dar_sinal(sala, lugar, sinal):
    """O parceiro sempre vê. Um robô rival pode flagrar, e aí a outra dupla também usa."""
    time = time_de(lugar)
    sala["sinais"] = [s for s in sala["sinais"] if s["lugar"] != lugar]
    item = {"lugar": lugar, "sinal": sinal, "times": [time]}
    registrar(sala, lugar, NOME_SINAL[sinal], "sinal", so=time)
    rivais = [i for i in range(4) if time_de(i) != time and not humano(sala, i)]
    if rivais and humano(sala, lugar) and sorte.random() < SINAL_PEGO:
        item["times"] = [0, 1]
        falar(sala, sorte.choice(rivais), "pego")
    sala["sinais"].append(item)


def ve_parceiro(sala, lugar):
    """Parceiros só veem as cartas um do outro na mão de onze da própria dupla."""
    mao = sala["mao"]
    return bool(mao) and mao["tipo"] == "onze" and mao["time_onze"] == time_de(lugar)


def visao_robo(sala, lugar):
    blefes = [(p["blefes"] + .5) / (p["vistos"] + 2) for p in sala["perfil"]]
    corre = [(sum(sala["perfil"][i]["corridas"] for i in (t, t + 2)) + 2) / (sum(sala["perfil"][i]["respostas"] for i in (t, t + 2)) + 5)
             for t in (0, 1)]
    return robo.ponto_de_vista(
        sala["mao"], lugar, sala["pontos"], [s for s in sala["sinais"] if time_de(lugar) in s["times"]],
        ve_parceiro(sala, lugar), blefes, NIVEIS[sala["opcoes"]["nivel"]], corre)


def jeito(sala, lugar):
    lugar = sala["lugares"][lugar]
    base, veia = PERSONAGENS[lugar["personagem"]], lugar.get("veia", 0)
    entre = lambda x: min(1.0, max(.02, x))
    return {**base, "agressao": entre(base["agressao"] + veia), "blefe": entre(base["blefe"] + veia)}


def quem_decide(sala):
    """Lugares que podem agir agora."""
    mao = sala["mao"]
    if sala["fase"] != "jogando" or not mao:
        return []
    if mao["etapa"] == "jogar":
        return [mao["vez"]]
    if mao["etapa"] == "pedido":
        return [i for i in range(4) if time_de(i) != mao["pedido"]["time"]]
    if mao["etapa"] == "onze":
        return [i for i in range(4) if time_de(i) == mao["time_onze"]]
    return []


def agendar(sala):
    """Marca o próximo passo automático (robô, pausa ou prazo) depois de cada mudança."""
    agora = time.time()
    etapa = sala["mao"]["etapa"]
    sala.update(provocacoes=0, vez_desde=agora, conselho=None, quando=None)
    if etapa == "fim_vaza":
        sala["quando"] = agora + PAUSA_VAZA
    elif etapa == "fim_mao":
        sala["quando"] = agora + PAUSA_MAO
    else:
        lugares = quem_decide(sala)
        pessoas = [i for i in lugares if humano(sala, i)]
        if not pessoas:
            curto, longo = (.9, 2.1) if etapa == "jogar" else (1.8, 3.4)
            sala["quando"] = agora + sorte.uniform(curto, longo)
        elif len(pessoas) < len(lugares):
            sala["conselho"] = agora + 1.6  # o parceiro robô dá um palpite
        if pessoas and len(humanos(sala)) > 1:
            sala["quando"] = agora + PRAZO_PESSOA


def fazer_pedido(sala, lugar):
    mao = sala["mao"]
    if mao["etapa"] == "pedido":
        sala["perfil"][lugar]["respostas"] += 1  # responder aumentando também é não correr
    valor = truco.pedir(mao, lugar)
    momento = mao["momentos"][str(lugar)]
    blefando = robo.forca_do_pedido(momento["cartas"], momento, lugar, mao["manilha"]) < robo.LIMITE_BLEFE
    mao["quem_pediu"].append(lugar)
    mao["blefes"][str(lugar)] = blefando
    sala["stats"][lugar]["pedidos"] += 1
    falar(sala, lugar, truco.PEDIDOS[valor], "pedido", humor=cara_de_truco(sala, lugar, blefando))
    agendar(sala)


def responder(sala, lugar, aceita):
    truco.responder(sala["mao"], lugar, aceita)
    falar(sala, lugar, "aceita" if aceita else "corre", "aceita" if aceita else "corre")
    sala["perfil"][lugar]["respostas"] += 1
    if not aceita:
        sala["perfil"][lugar]["corridas"] += 1
        sala["stats"][lugar]["corridas"] += 1
        fim_da_mao(sala)
    agendar(sala)


def decidir_onze(sala, lugar, joga):
    truco.decidir_onze(sala["mao"], lugar, joga)
    falar(sala, lugar, "aceita" if joga else "corre", "aceita" if joga else "corre")
    if not joga:
        fim_da_mao(sala)
    agendar(sala)


def jogar_carta(sala, lugar, indice, coberta=False):
    mao = sala["mao"]
    carta = truco.jogar(mao, lugar, indice, coberta)
    vaza = mao["vazas"][-1]
    if not coberta and truco.forca_carta(carta, mao["manilha"]) == 13:
        sala["stats"][lugar]["zaps"] += 1
        falar(sala, lugar, "zap", "zap")
    elif vaza["fechada"] and vaza["quem"] is not None and vaza["time"] is not None \
            and truco.decidir_mao(truco.resultados(mao)) is None and sorte.random() < .5:
        if sorte.random() < .25 and not humano(sala, (vaza["quem"] + 2) % 4):
            falar(sala, (vaza["quem"] + 2) % 4, "parceiro")
        else:
            falar(sala, vaza["quem"], "vaza")
    agendar(sala)


def avancar(sala):
    """Fim de uma pausa: próxima rodada, próxima mão ou fim da mão."""
    mao = sala["mao"]
    if mao["etapa"] == "fim_vaza":
        truco.seguir(mao)
        if mao["etapa"] == "fim_mao":
            fim_da_mao(sala)
        agendar(sala)
    elif mao["etapa"] == "fim_mao":
        dar_cartas(sala, (mao["pe"] + 1) % 4)


def aprender_blefe(sala, lugar, blefe):
    """Uma vez por mão: guarda na memória da mesa se o pedido deste lugar era blefe."""
    if lugar in sala["mao"].setdefault("conferidos", []):
        return
    sala["mao"]["conferidos"].append(lugar)
    sala["perfil"][lugar]["vistos"] += 1
    sala["perfil"][lugar]["blefes"] += bool(blefe)


def fim_da_mao(sala):
    mao = sala["mao"]
    ganhou = mao["vencedor"]
    correram = mao["motivo"] in ("correu", "correu_onze")
    for lugar, blefe in mao["blefes"].items():
        lugar = int(lugar)
        if blefe:
            sala["stats"][lugar]["blefes"] += 1
        # A mesa só aprende o que viu: todas as cartas que a pessoa tinha ao pedir foram abertas.
        abertas = {j["carta"] for v in mao["vazas"] for j in v["cartas"] if not j["coberta"]}
        momento = mao.get("momentos", {}).get(str(lugar))  # mão iniciada numa versão anterior não tem
        if momento and set(momento["cartas"]) <= abertas:
            aprender_blefe(sala, lugar, blefe)
    if ganhou is None:
        registrar(sala, None, "Tudo empatado! Ninguém leva ponto.", "destaque")
        return
    sala["pontos"][ganhou] = min(truco.PONTOS_PARTIDA, sala["pontos"][ganhou] + mao["ganhos"])
    if sala["pontos"][ganhou] >= truco.PONTOS_PARTIDA:
        sala.update(fase="fim", vencedor=ganhou)
        sala["vitorias"][ganhou] += 1
        falar(sala, ganhou + sorte.choice((0, 2)), "vence")
        return
    if correram:
        autor = mao["quem_pediu"][-1] if mao["quem_pediu"] else None
        # Mostra às vezes, com jogo ou sem: quem só mostra blefe ensina errado à mesa.
        if autor is not None and mao["maos"][autor] and not humano(sala, autor) and sorte.random() < .5:
            mostrar(sala, autor)
        return
    falar(sala, ganhou + sorte.choice((0, 2)), "ganha")
    if sorte.random() < .5:
        falar(sala, (1 - ganhou) + sorte.choice((0, 2)), "perde")


def mostrar(sala, lugar):
    """Depois que a outra dupla corre, mostrar as cartas é parte da graça."""
    mao = sala["mao"]
    if not mao or mao["etapa"] != "fim_mao" or not mao["maos"][lugar]:
        raise ErroJogo("Agora não dá para mostrar as cartas.", HTTPStatus.CONFLICT)
    if str(lugar) in mao["mostradas"]:
        return
    mao["mostradas"][str(lugar)] = list(mao["maos"][lugar])
    blefe = mao["blefes"].get(str(lugar))
    if blefe is not None:
        aprender_blefe(sala, lugar, blefe)
    if blefe and mao["vencedor"] == time_de(lugar):
        falar(sala, lugar, "blefe")


# ---------------------------------------------------------------- ações das pessoas

def referencia(sala):
    mao = sala["mao"]
    return "-".join(str(x) for x in (sala["numero_mao"], len(mao["vazas"]), mao["etapa"], mao["valor"],
                                     mao["pedido"]["valor"] if mao["pedido"] else 0))


def acao(sala, dados):
    dispositivo = validar_dispositivo(dados.get("dispositivo"))
    lugar = lugar_do(sala, dispositivo)
    if lugar is None:
        raise ErroJogo("Você não está sentado nesta mesa.", HTTPStatus.FORBIDDEN)
    nome = dados.get("acao")
    mao = sala["mao"]
    dono = sala["dono"] == dispositivo
    if nome == "comecar":
        if not dono or sala["fase"] == "jogando":
            raise ErroJogo("Só quem abriu a mesa começa a partida.", HTTPStatus.CONFLICT)
        return comecar(sala)
    if nome == "trocar_lugar":
        if not dono or sala["fase"] == "jogando":
            raise ErroJogo("Dá para trocar de lugar só antes da partida.", HTTPStatus.CONFLICT)
        a, b = dados.get("a"), dados.get("b")
        if type(a) is not int or type(b) is not int or not (0 <= a < 4 and 0 <= b < 4):
            raise ErroJogo("Lugar inválido.")
        for lista in (sala["lugares"], sala["perfil"], sala["stats"]):
            lista[a], lista[b] = lista[b], lista[a]
        return None
    if nome == "opcoes":
        if not dono or sala["fase"] == "jogando":
            raise ErroJogo("As opções mudam só antes da partida.", HTTPStatus.CONFLICT)
        if dados.get("nivel") in NIVEIS:
            sala["opcoes"]["nivel"] = dados["nivel"]
        return None
    if nome == "falar":
        situacao = dados.get("situacao")
        if situacao not in PROVOCACOES:
            raise ErroJogo("Fala desconhecida.")
        agora = time.time()
        if agora - sala["lugares"][lugar].get("falou", 0) < 3:
            raise ErroJogo("Calma, respira! Uma provocação por vez.", HTTPStatus.TOO_MANY_REQUESTS)
        sala["lugares"][lugar]["falou"] = agora
        falar(sala, lugar, situacao)
        return None
    if nome == "mostrar":
        return mostrar(sala, lugar)
    if sala["fase"] != "jogando":
        raise ErroJogo("A partida não está em andamento.", HTTPStatus.CONFLICT)
    # Toque atrasado (rede lenta, parceiro mais rápido): não vale para uma situação que já mudou.
    if nome in ("jogar", "pedir", "aceitar", "correr") and dados.get("ref") not in (None, referencia(sala)):
        raise ErroJogo("A mesa andou enquanto você tocava. Olhe de novo.", HTTPStatus.CONFLICT)
    if nome == "jogar":
        return jogar_carta(sala, lugar, dados.get("indice"), dados.get("coberta") is True)
    if nome == "pedir":
        return fazer_pedido(sala, lugar)
    if nome in ("aceitar", "correr"):
        if mao["etapa"] == "onze":
            return decidir_onze(sala, lugar, nome == "aceitar")
        return responder(sala, lugar, nome == "aceitar")
    if nome == "sinal":
        if dados.get("sinal") not in robo.SINAIS or mao["etapa"] in ("fim_mao", "fim_vaza") or mao["tipo"] == "ferro":
            raise ErroJogo("Agora não dá para mandar sinal.", HTTPStatus.CONFLICT)
        if any(s["lugar"] == lugar for s in sala["sinais"]):
            raise ErroJogo("Um sinal por mão, senão a mesa desconfia.", HTTPStatus.CONFLICT)
        return dar_sinal(sala, lugar, dados["sinal"])
    if nome == "seguir":
        if mao["etapa"] == "fim_mao":
            return avancar(sala)
        return None
    raise ErroJogo("Ação desconhecida.")


# ---------------------------------------------------------------- robôs

def pensar(sala):
    """Decisão do robô (ou de quem estourou o prazo), sobre uma cópia da sala. Não altera nada."""
    mao = sala["mao"]
    if mao["etapa"] == "jogar":
        lugar = mao["vez"]
        return lugar, robo.jogada(visao_robo(sala, lugar), jeito(sala, lugar))
    lugares = quem_decide(sala)
    lugar = sorte.choice(lugares)
    if mao["etapa"] == "onze":
        return lugar, robo.decidir_onze(visao_robo(sala, lugar), jeito(sala, lugar))
    notas = [robo.avaliar_pedido(visao_robo(sala, i)) for i in lugares]
    return lugar, robo.resposta(notas, jeito(sala, lugar), NIVEIS[sala["opcoes"]["nivel"]])


def executar(sala, lugar, decisao):
    etapa = sala["mao"]["etapa"]
    if etapa == "jogar":
        if decisao["pedir"]:
            return fazer_pedido(sala, lugar)
        return jogar_carta(sala, lugar, decisao["indice"], decisao["coberta"])
    if etapa == "onze":
        return decidir_onze(sala, lugar, decisao)
    if decisao == "aumentar" and truco.pode_pedir(sala["mao"], lugar):
        return fazer_pedido(sala, lugar)
    return responder(sala, lugar, decisao != "correr")


def palpite(sala):
    """O parceiro robô cochicha se aceitaria. Devolve (lugar, situação)."""
    lugar = next(i for i in quem_decide(sala) if not humano(sala, i))
    if sala["mao"]["etapa"] == "onze":
        bom = robo.decidir_onze(visao_robo(sala, lugar), jeito(sala, lugar))
    else:
        nota = robo.avaliar_pedido(visao_robo(sala, lugar))
        bom = nota["aceitar"] >= nota["correr"]
    return lugar, "vai" if bom else "foge"


def provocar(sala):
    lentos = [i for i in quem_decide(sala) if humano(sala, i)]
    robos = [i for i in range(4) if not humano(sala, i)]
    sala["provocacoes"] += 1
    if lentos and robos:
        falar(sala, sorte.choice(robos), "demora")


def tarefa_de(sala, agora):
    if sala["fase"] != "jogando":
        return None
    if sala["conselho"] and sala["conselho"] <= agora:
        return "palpite"
    aqui = presentes(sala, agora)
    if humanos(sala) and not aqui:
        return None  # todo mundo caiu: a mesa espera
    decidem = quem_decide(sala)
    if agora - sala["vez_desde"] > ESPERA_AUSENTE and any(humano(sala, i) for i in decidem) and not any(i in aqui for i in decidem):
        return "robo"
    if sala["quando"] and sala["quando"] <= agora:
        return "avancar" if sala["mao"]["etapa"] in ("fim_vaza", "fim_mao") else "robo"
    n = sala["provocacoes"]
    if n < len(DEMORA) and agora - sala["vez_desde"] > DEMORA[n] and any(i in aqui for i in decidem):
        return "provocar"
    return None


def passo(codigo, agora=None):
    """Executa o que estiver vencido numa sala. As simulações rodam fora da trava."""
    with condicao:
        sala = salas.get(codigo)
        tarefa = sala and tarefa_de(sala, agora or time.time())
        if not tarefa:
            return False
        if tarefa in ("avancar", "provocar"):
            avancar(sala) if tarefa == "avancar" else provocar(sala)
            alterar(sala)
            return True
        copia, versao = copy.deepcopy(sala), sala["versao"]
    decisao = palpite(copia) if tarefa == "palpite" else pensar(copia)
    with condicao:
        if salas.get(codigo) is not sala or sala["versao"] != versao:
            return False  # a mesa mudou enquanto o robô pensava: decide de novo no próximo ciclo
        if tarefa == "palpite":
            sala["conselho"] = None
            falar(sala, decisao[0], decisao[1], "palpite", so=time_de(decisao[0]))
        else:
            executar(sala, *decisao)
        alterar(sala)
    return True


def rotina_robos():
    while True:
        time.sleep(.12)
        with condicao:
            agora = time.time()
            for sala in salas.values():
                if conferir_presenca(sala, agora):
                    alterar(sala)
            vencidas = [c for c, s in salas.items() if tarefa_de(s, agora)]
        for codigo in vencidas:
            try:
                passo(codigo)
            except Exception:  # uma mesa com defeito não pode parar as outras
                traceback.print_exc()
                with condicao:
                    if codigo in salas:
                        salas[codigo]["quando"] = salas[codigo]["vez_desde"] = time.time() + 5
                        salas[codigo]["conselho"] = None


# ---------------------------------------------------------------- visão de cada aparelho

def buscar_sala(codigo):
    sala = salas.get(codigo)
    if not sala:
        raise ErroJogo("Esta mesa já foi encerrada." if codigo in encerradas else "Mesa não encontrada. Confira o código.",
                       HTTPStatus.NOT_FOUND)
    return sala


def visao(sala, dispositivo):
    eu = lugar_do(sala, dispositivo)
    meu_time = None if eu is None else time_de(eu)
    mao = sala["mao"]
    resposta = {
        "codigo": sala["codigo"], "versao": sala["versao"], "sessao": SESSAO, "fase": sala["fase"], "eu": eu,
        "dono": bool(dispositivo) and sala["dono"] == dispositivo, "pontos": sala["pontos"], "vitorias": sala["vitorias"],
        "opcoes": sala["opcoes"], "vencedor": sala["vencedor"], "numero_mao": sala["numero_mao"],
        "lugares": [{"nome": l["nome"], "personagem": l["personagem"], "robo": not l["dispositivo"],
                     "ausente": bool(l["dispositivo"]) and l["dispositivo"] in sala.get("ausentes", [])} for l in sala["lugares"]],
        "feed": [{k: v for k, v in f.items() if k != "so"} for f in sala["feed"] if f["so"] is None or f["so"] == meu_time][-20:],
        "stats": sala["stats"] if sala["fase"] == "fim" else None,
        "mao": None,
    }
    if not mao:
        return resposta
    escuro = mao["tipo"] == "ferro"
    minha = mao["maos"][eu] if eu is not None else []
    parceiro = None
    if eu is not None and ve_parceiro(sala, eu) and mao["etapa"] != "fim_mao":
        parceiro = mao["maos"][(eu + 2) % 4]
    resposta["mao"] = {
        "pe": mao["pe"], "vira": mao["vira"], "manilha": mao["manilha"], "vez": mao["vez"], "valor": mao["valor"],
        "etapa": mao["etapa"], "tipo": mao["tipo"], "time_onze": mao["time_onze"], "pedido": mao["pedido"],
        "vencedor": mao["vencedor"], "ganhos": mao["ganhos"], "motivo": mao["motivo"],
        "vazas": [{
            "time": v["time"], "quem": v["quem"], "fechada": v["fechada"],
            "cartas": [{"lugar": j["lugar"], "coberta": j["coberta"], "carta": None if j["coberta"] else j["carta"]} for j in v["cartas"]],
        } for v in mao["vazas"]],
        "quantas": [len(m) for m in mao["maos"]],
        "minha": [None] * len(minha) if escuro and mao["etapa"] != "fim_mao" else minha,
        # Só o dono sabe o que jogou coberto (no escuro, nem ele).
        "cobertas": [] if escuro or eu is None else [j["carta"] for v in mao["vazas"] for j in v["cartas"] if j["coberta"] and j["lugar"] == eu],
        "parceiro": parceiro, "mostradas": mao["mostradas"],
        "decidem": quem_decide(sala), "ref": referencia(sala),
        "pode_pedir": eu is not None and sala["fase"] == "jogando" and truco.pode_pedir(mao, eu),
        "sinal_enviado": any(s["lugar"] == eu for s in sala["sinais"]),
        "prazo": round(sala["quando"] - time.time(), 1) if sala["quando"] and any(humano(sala, i) for i in quem_decide(sala)) else None,
    }
    return resposta


# ---------------------------------------------------------------- persistência

def carregar():
    arquivo = DADOS / "salas.json"
    if not arquivo.exists():
        return
    try:
        conteudo = json.loads(arquivo.read_text("utf-8"))
    except (OSError, ValueError) as erro:
        print(f"Não foi possível ler {arquivo}: {erro}", flush=True)
        return
    limite = time.time() - VALIDADE_SALA
    for codigo, sala in conteudo.get("salas", {}).items():
        if sala.get("atualizada", 0) > limite:
            sala["vez_desde"] = time.time()
            salas[codigo] = sala
    print(f"{len(salas)} mesa(s) retomada(s).", flush=True)


def gravar(texto):
    DADOS.mkdir(parents=True, exist_ok=True)
    temporario = DADOS / "salas.json.tmp"
    temporario.write_text(texto, "utf-8")
    os.replace(temporario, DADOS / "salas.json")


def manutencao():
    ultima_limpeza = 0.0
    while True:
        time.sleep(2)
        texto = None
        with condicao:
            agora = time.time()
            if agora - ultima_limpeza > 60:
                ultima_limpeza = agora
                for codigo in [c for c, s in salas.items() if agora - s["atualizada"] > VALIDADE_SALA]:
                    fechar_sala(salas[codigo])
                for ip in [i for i, ts in criacoes_por_ip.items() if all(agora - t > 3600 for t in ts)]:
                    del criacoes_por_ip[ip]
                for codigo in [c for c, t in encerradas.items() if agora - t > VALIDADE_SALA]:
                    del encerradas[codigo]
            if estado_global["sujo"]:
                texto = json.dumps({"salas": salas}, ensure_ascii=False)
                estado_global["sujo"] = False
        if texto is not None:
            try:
                gravar(texto)
            except OSError as erro:
                estado_global["sujo"] = True
                print(f"Falha ao gravar as mesas: {erro}", flush=True)


# ---------------------------------------------------------------- HTTP

TIPOS = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml", ".webp": "image/webp", ".mp3": "audio/mpeg",
}
ROTA_SALA = re.compile(r"/api/salas/([A-Za-z0-9]{4})/(estado|entrar|sair|acao|tchau)")


class Manipulador(BaseHTTPRequestHandler):
    server_version = "TrucoPaulista"
    sys_version = ""
    protocol_version = "HTTP/1.1"
    timeout = 60  # conexão de celular que sumiu não fica presa

    def log_message(self, formato, *args):
        if os.environ.get("TRUCO_LOG"):
            super().log_message(formato, *args)

    def caminho(self):
        caminho = urlsplit(self.path).path
        if caminho == PREFIXO or caminho.startswith(PREFIXO + "/"):
            caminho = caminho[len(PREFIXO):] or "/"
        return caminho

    def cabecalhos_comuns(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; "
            "connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
        )

    def responder_json(self, corpo, status=HTTPStatus.OK):
        dados = json.dumps(corpo, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(dados)))
        self.send_header("Cache-Control", "no-store")
        self.cabecalhos_comuns()
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(dados)

    def erro(self, mensagem, status):
        self.responder_json({"erro": mensagem}, status)

    def ler_json(self):
        try:
            tamanho = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            tamanho = -1
        if not 0 <= tamanho <= 4096:
            self.close_connection = True  # o corpo não lido não pode virar o próximo pedido
            raise ErroJogo("Pedido inválido.", HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        try:
            dados = json.loads(self.rfile.read(tamanho) or b"{}")
        except ValueError:
            raise ErroJogo("Pedido inválido.") from None
        if not isinstance(dados, dict):
            raise ErroJogo("Pedido inválido.")
        return dados

    def ip(self):
        encaminhado = self.headers.get("X-Forwarded-For", "")
        return encaminhado.split(",")[0].strip() or self.client_address[0]

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        caminho = self.caminho()
        try:
            if caminho == "/api/versao":
                return self.responder_json({"app": "truco-paulista", "versao": VERSAO, "revisao": REVISAO})
            if caminho == "/api/personagens":
                return self.responder_json([{"id": i, "nome": p["nome"], "papel": p["papel"]} for i, p in PERSONAGENS.items()])
            rota = ROTA_SALA.fullmatch(caminho)
            if rota and rota.group(2) == "estado":
                return self.estado(rota.group(1).upper())
            if caminho.startswith("/api/"):
                return self.erro("Rota não encontrada.", HTTPStatus.NOT_FOUND)
            return self.arquivo(caminho)
        except ErroJogo as erro:
            self.erro(str(erro), erro.status)

    def do_POST(self):
        caminho = self.caminho()
        try:
            dados = self.ler_json()
            if caminho == "/api/salas":
                with condicao:
                    sala = criar_sala(dados, self.ip())
                    return self.responder_json({"codigo": sala["codigo"]}, HTTPStatus.CREATED)
            rota = ROTA_SALA.fullmatch(caminho)
            if not rota or rota.group(2) == "estado":
                return self.erro("Rota não encontrada.", HTTPStatus.NOT_FOUND)
            codigo, nome = rota.group(1).upper(), rota.group(2)
            with condicao:
                sala = buscar_sala(codigo)
                if nome == "tchau":  # a página fechou: não espera o prazo para o robô assumir
                    if lugar_do(sala, dados.get("dispositivo")) is not None:
                        presenca[codigo, dados["dispositivo"]] = time.time() - SUMIU + 3  # 3 s de folga para quem só recarregou
                    return self.responder_json({})
                dar_sinal_de_vida(codigo, dados.get("dispositivo") if lugar_do(sala, dados.get("dispositivo")) is not None else None)
                if nome == "entrar":
                    entrar(sala, dados)
                elif nome == "sair":
                    sair(sala, validar_dispositivo(dados.get("dispositivo")))
                    if codigo not in salas:
                        return self.responder_json({"encerrada": True})
                else:
                    acao(sala, dados)
                sala["atualizada"] = time.time()
                alterar(sala)
                resposta = visao(sala, dados.get("dispositivo"))
            self.responder_json(resposta)
        except ErroRegra as erro:
            self.erro(str(erro), HTTPStatus.CONFLICT)
        except ErroJogo as erro:
            self.erro(str(erro), erro.status)

    def estado(self, codigo):
        consulta = parse_qs(urlsplit(self.path).query)
        dispositivo = (consulta.get("d") or [""])[0]
        try:
            conhecida = int((consulta.get("v") or ["0"])[0])
        except ValueError:
            conhecida = 0
        with condicao:
            sala = buscar_sala(codigo)
            # Página em segundo plano continua consultando, mas não conta como presença.
            if lugar_do(sala, dispositivo) is not None and not consulta.get("oculta"):
                dar_sinal_de_vida(codigo, dispositivo)
            if (consulta.get("s") or [SESSAO])[0] != SESSAO:
                conhecida = -1
            if conhecida == sala["versao"] and estado_global["esperando"] < MAX_ESPERANDO:
                estado_global["esperando"] += 1
                try:
                    condicao.wait_for(lambda: salas.get(codigo) is not sala or sala["versao"] != conhecida, ESPERA_MAXIMA)
                finally:
                    estado_global["esperando"] -= 1
                buscar_sala(codigo)
            resposta = visao(sala, dispositivo)
        self.responder_json(resposta)

    def arquivo(self, caminho):
        if caminho in ("", "/"):
            caminho = "/index.html"
        try:
            alvo = (WEB / caminho.lstrip("/")).resolve()
            valido = alvo.is_relative_to(WEB) and alvo.is_file() and alvo.suffix in TIPOS
        except (OSError, ValueError):
            valido = False
        if not valido:
            return self.erro("Página não encontrada.", HTTPStatus.NOT_FOUND)
        conteudo = alvo.read_bytes()
        inicio, fim, status = 0, len(conteudo) - 1, HTTPStatus.OK
        # O Safari só toca áudio de servidores que aceitam pedidos parciais.
        faixa = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
        if faixa and int(faixa.group(1)) < len(conteudo):
            inicio = int(faixa.group(1))
            fim = min(fim, int(faixa.group(2))) if faixa.group(2) else fim
            if fim >= inicio:
                status = HTTPStatus.PARTIAL_CONTENT
            else:
                inicio, fim = 0, len(conteudo) - 1
        self.send_response(status)
        self.send_header("Content-Type", TIPOS[alvo.suffix])
        self.send_header("Content-Length", str(fim - inicio + 1))
        self.send_header("Accept-Ranges", "bytes")
        if status == HTTPStatus.PARTIAL_CONTENT:
            self.send_header("Content-Range", f"bytes {inicio}-{fim}/{len(conteudo)}")
        self.send_header("Cache-Control", "public, max-age=86400" if alvo.suffix in (".webp", ".mp3") else "no-cache")
        self.cabecalhos_comuns()
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(conteudo[inicio:fim + 1])


class Servidor(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        # Celular que fecha a página no meio da resposta é rotina, não erro.
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            super().handle_error(request, client_address)


def encerrar(*_):
    raise SystemExit(0)


def main():
    carregar()
    signal.signal(signal.SIGTERM, encerrar)  # o Docker para com SIGTERM: grava as mesas antes de sair
    threading.Thread(target=manutencao, daemon=True).start()
    threading.Thread(target=rotina_robos, daemon=True).start()
    servidor = Servidor((HOST, PORTA), Manipulador)
    print(f"Truco Paulista {VERSAO} em http://{HOST}:{PORTA}/", flush=True)
    try:
        servidor.serve_forever()
    finally:
        with condicao:
            gravar(json.dumps({"salas": salas}, ensure_ascii=False))


if __name__ == "__main__":
    main()
