"""Treta em Família: jogo de cartas para 2 a 6 lugares, com amigos e robôs.

Servidor HTTP sem dependências externas (Python 3.12). As regras ficam em treta.py, os robôs
em robo.py e as falas em falas.py. O servidor nunca envia a um aparelho as cartas dos outros.
Os aparelhos acompanham a mesa por long polling em ``api/salas/<código>/estado``.
"""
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
import treta
from falas import HUMOR, NOME_ESTILO, PERSONAGENS, audio_de
from treta import ErroRegra

VERSAO = "1.2.1"
HOST = os.environ.get("TRETA_HOST", "127.0.0.1")
PORTA = int(os.environ.get("TRETA_PORT", "8050"))
REVISAO = os.environ.get("TRETA_REVISION", "")
DADOS = Path(os.environ.get("TRETA_DATA_DIR", Path(__file__).with_name("dados")))
WEB = Path(__file__).with_name("web").resolve()
PREFIXO = "/treta-em-familia"

MAX_SALAS = 120
SALAS_POR_IP_HORA = 40
VALIDADE_SALA = 12 * 3600
OCIOSA = 1800  # com a casa cheia, a mesa parada há mais tempo que isto dá lugar a outra
ESPERA_MAXIMA = 4  # curta de propósito: é também o sinal de vida de cada aparelho
INSTAVEL = 6.5  # segundos sem notícia para avisar a mesa de que a conexão da pessoa falhou
SUMIU = 17  # segundos sem notícia para considerar que a pessoa caiu
ESPERA_AUSENTE = 3.5  # o robô joga por quem caiu depois disto
PASSA_MESA = 90  # dono sumido fora da partida: outra pessoa assume
MAX_ESPERANDO = 400
PAUSA_RODADA, PRAZO_PESSOA = 11.0, 75.0
DEMORA = (14, 32, 58)  # segundos parados que rendem provocação
AVISO = 2.0  # quem esqueceu de avisar tem estes segundos, na tela, só para si
FOLGA_AVISO = AVISO + .3  # antes disso ninguém pode dedurar; a sobra cobre a demora da rede
MEMORIA_ROBO = {"sossegado": .7, "raiz": .88}  # chance de o robô lembrar de gritar que está acabando
OLHO_VIVO = {"sossegado": .35, "raiz": .8}  # chance de um robô reparar em quem esqueceu
ALFABETO_CODIGO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
NIVEIS = tuple(MEMORIA_ROBO)
METAS = (1, 2, 3)
PROVOCACOES = {"provoca", "demora", "ganha", "perde"}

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
    def __init__(self, mensagem, status=HTTPStatus.BAD_REQUEST, motivo=None):
        super().__init__(mensagem)
        self.status = status
        self.motivo = motivo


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
            registrar(sala, None, f"{lugar['nome']} caiu. Um robô segura as cartas até voltar.")
    oscila = [sala["lugares"][i]["dispositivo"] for i in aqui if ausencia(sala, i, agora) > INSTAVEL]
    mudou = mudou or oscila != sala.get("instaveis", [])
    sala["ausentes"], sala["instaveis"] = fora, oscila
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


def personagem_livre(sala, menos=None):
    """Um personagem fora da mesa; quase sempre alguém da família."""
    usados = {l["personagem"] for l in sala["lugares"] if l} | {menos}
    livres = [p for p in PERSONAGENS if p not in usados]
    familia = [p for p in livres if PERSONAGENS[p]["grupo"] == "familia"]
    return sorte.choice(familia if familia and sorte.random() < .8 else livres)


def escolher_personagem(sala, pedido):
    if pedido not in PERSONAGENS:
        return personagem_livre(sala)
    for i, l in enumerate(sala["lugares"]):
        if l["personagem"] == pedido:
            if l["dispositivo"]:
                return personagem_livre(sala)
            novo = lugar_robo(personagem_livre(sala, pedido))  # robô cede o personagem a quem chegou
            sala["lugares"][i] = {**novo, "saiu": l["saiu"]} if l.get("saiu") else novo
    return pedido


def stat_zero():
    return {"compradas": 0, "ataques": 0, "deduradas": 0, "esquecidas": 0}


def por_lugar(sala, lugar):
    """Acrescenta um lugar à mesa, em qualquer fase. Devolve o índice."""
    sala["lugares"].append(lugar)
    sala["pontos"].append(0)
    sala["vitorias"].append(0)
    sala["stats"].append(stat_zero())
    if sala["rodada"]:
        treta.sentar(sala["rodada"])
    return len(sala["lugares"]) - 1


def tirar_lugar(sala, i):
    """Só na sala de espera, quando não há rodada em andamento."""
    for lista in (sala["lugares"], sala["pontos"], sala["vitorias"], sala["stats"]):
        del lista[i]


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
        "dono": dispositivo, "fase": "espera", "lugares": [], "pontos": [], "vitorias": [], "stats": [],
        "opcoes": {"nivel": "raiz", "meta": 2, "acumula": True},
        "rodada": None, "numero_rodada": 0, "vencedor": None, "feed": [], "ditas": [], "ultima": None,
        "quando": None, "provocacoes": 0, "vez_desde": agora, "faltas": {}, "devendo_desde": {}, "lembretes": [], "atacante": None,
    }
    mudar_opcoes(sala, dados)
    salas[codigo] = sala
    por_lugar(sala, {"nome": nome, "personagem": escolher_personagem(sala, dados.get("personagem")), "dispositivo": dispositivo})
    dar_sinal_de_vida(codigo, dispositivo)
    if dados.get("modo") != "amigos":
        robos = dados.get("robos")
        for _ in range(robos if type(robos) is int and 1 <= robos < treta.MAX_JOGADORES else 3):
            por_lugar(sala, lugar_robo(personagem_livre(sala)))
        comecar(sala)
    estado_global["sujo"] = True
    return sala


def mudar_opcoes(sala, dados):
    if dados.get("nivel") in NIVEIS:
        sala["opcoes"]["nivel"] = dados["nivel"]
    if type(dados.get("meta")) is int and dados["meta"] in METAS:
        sala["opcoes"]["meta"] = dados["meta"]
    if type(dados.get("acumula")) is bool:
        sala["opcoes"]["acumula"] = dados["acumula"]


def lugar_do(sala, dispositivo):
    return next((i for i, l in enumerate(sala["lugares"]) if dispositivo and l["dispositivo"] == dispositivo), None)


def humano(sala, lugar):
    return bool(sala["lugares"][lugar]["dispositivo"])


def humanos(sala):
    return [i for i in range(len(sala["lugares"])) if humano(sala, i)]


def robos_da(sala, menos=()):
    return [i for i in range(len(sala["lugares"])) if not humano(sala, i) and i not in menos]


def lugar_guardado(sala, dispositivo, nome=None):
    """O lugar que um robô segura para quem saiu: reconhece o aparelho ou, vindo de outro, o nome."""
    saidas = [(i, l["saiu"]) for i, l in enumerate(sala["lugares"]) if not l["dispositivo"] and l.get("saiu")]
    do_aparelho = next((i for i, s in saidas if dispositivo and s["dispositivo"] == dispositivo), None)
    if do_aparelho is not None or not nome:
        return do_aparelho
    return next((i for i, s in saidas if s["nome"].casefold() == nome.casefold()), None)


def entrar(sala, dados):
    dispositivo = validar_dispositivo(dados.get("dispositivo"))
    if lugar_do(sala, dispositivo) is not None:
        return
    nome = normalizar_nome(dados.get("nome"))
    dar_sinal_de_vida(sala["codigo"], dispositivo)
    xara = next((i for i in humanos(sala) if sala["lugares"][i]["nome"].casefold() == nome.casefold()), None)
    if xara is not None:
        if ausencia(sala, xara, time.time()) > INSTAVEL:
            # Voltou por outro navegador ou aparelho: retoma o próprio lugar pelo nome.
            for papel in ("dono", "dono_titular"):
                if sala.get(papel) == sala["lugares"][xara]["dispositivo"]:
                    sala[papel] = dispositivo
            sala["lugares"][xara]["dispositivo"] = dispositivo
            registrar(sala, None, f"{nome} voltou para a mesa!")
            return
        raise ErroJogo("Já tem alguém com esse nome na mesa. Use um apelido.", HTTPStatus.CONFLICT, motivo="xara")
    guardado = lugar_guardado(sala, dispositivo, nome)
    if guardado is not None:  # saiu e voltou: mesmo lugar, mesmas cartas e mesmos troféus
        sala["lugares"][guardado] = {"nome": nome, "personagem": sala["lugares"][guardado]["personagem"], "dispositivo": dispositivo}
        registrar(sala, None, f"{nome} voltou para a mesa!")
        if sala["fase"] == "jogando":
            agendar(sala)
        return
    cheia = len(sala["lugares"]) >= treta.MAX_JOGADORES
    if cheia and not robos_da(sala):
        raise ErroJogo("A mesa já está com seis pessoas.", HTTPStatus.CONFLICT)
    pessoa = {"nome": nome, "personagem": escolher_personagem(sala, dados.get("personagem")), "dispositivo": dispositivo}
    if cheia:  # mesa completa: quem chega assume o lugar (e as cartas) de um robô
        lugar = min(robos_da(sala), key=lambda i: bool(sala["lugares"][i].get("saiu")))  # por último, os guardados
        sala["lugares"][lugar] = pessoa
    else:
        lugar = por_lugar(sala, pessoa)
    registrar(sala, None, f"{nome} sentou à mesa.")
    falar(sala, lugar, "oi")
    if sala["fase"] == "jogando":
        agendar(sala)


def sair(sala, dispositivo):
    lugar = lugar_do(sala, dispositivo)
    if lugar is None:
        return
    nome = sala["lugares"][lugar]["nome"]
    if sala["fase"] == "espera":
        tirar_lugar(sala, lugar)
    else:
        sala["lugares"][lugar] = {**lugar_robo(sala["lugares"][lugar]["personagem"]), "saiu": {"dispositivo": dispositivo, "nome": nome}}
    restantes = humanos(sala)
    if not restantes:
        fechar_sala(sala)
        return
    if sala["dono"] == dispositivo:
        sala["dono"] = sala["lugares"][restantes[0]]["dispositivo"]
    registrar(sala, None, f"{nome} levantou da mesa." + ("" if sala["fase"] == "espera" else " Um robô assumiu o lugar."))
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

def registrar(sala, lugar, texto, tipo="info", humor=None, audio=None, situacao=None):
    sala["seq"] += 1
    sala["feed"].append({"id": sala["seq"], "lugar": lugar, "texto": texto, "tipo": tipo, "humor": humor, "audio": audio, "situacao": situacao})
    del sala["feed"][:-40]


def falar(sala, lugar, situacao, tipo="fala"):
    personagem = sala["lugares"][lugar]["personagem"]
    opcoes = PERSONAGENS[personagem]["falas"][situacao]
    ditas = sala["ditas"]
    # Primeiro o que ainda não saiu nesta mesa; depois, a metade ouvida há mais tempo.
    antigas = sorted((t for t in opcoes if t in ditas), key=ditas.index)
    texto = sorte.choice([t for t in opcoes if t not in ditas] or antigas[:(len(antigas) + 1) // 2])
    sala["ditas"] = [*(t for t in ditas if t != texto), texto][-900:]
    registrar(sala, lugar, texto, tipo, HUMOR[situacao], audio_de(personagem, texto), situacao)


# ---------------------------------------------------------------- partida

def comecar(sala):
    n = len(sala["lugares"])
    if n < treta.MIN_JOGADORES:
        raise ErroJogo("Falta gente! Chame alguém ou coloque um robô.", HTTPStatus.CONFLICT)
    sala.update(fase="jogando", pontos=[0] * n, stats=[stat_zero() for _ in range(n)], vencedor=None, numero_rodada=0)
    if robos_da(sala):
        falar(sala, sorte.choice(robos_da(sala)), "oi")
    dar_cartas(sala, sorte.randrange(n))


def dar_cartas(sala, primeiro):
    sala["rodada"] = treta.nova_rodada(len(sala["lugares"]), primeiro, sala["opcoes"]["acumula"])
    sala["numero_rodada"] += 1
    sala.update(faltas={}, devendo_desde={}, lembretes=[], atacante=None, ultima=None)
    agendar(sala)


def quem_decide(sala):
    r = sala["rodada"]
    return [r["vez"]] if sala["fase"] == "jogando" and r and r["vencedor"] is None else []


def agendar(sala):
    """Marca o próximo passo automático (robô, pausa ou prazo) depois de cada mudança."""
    agora = time.time()
    r = sala["rodada"]
    sala.update(provocacoes=0, vez_desde=agora, quando=None)
    if r["vencedor"] is not None:
        sala["quando"] = agora + PAUSA_RODADA
        return
    if not humano(sala, r["vez"]):
        curto, longo = (1.2, 1.7) if r["comprada"] else (2.3, 3.3) if r["pena"] else (1.7, 2.7)
        if r["devendo"]:  # dá tempo de alguém reparar em quem esqueceu de avisar
            curto, longo = 4.5, 5.7
        sala["quando"] = agora + sorte.uniform(curto, longo)
    elif len(humanos(sala)) > 1:
        sala["quando"] = agora + PRAZO_PESSOA


def vigiar_avisos(sala):
    """Quem ficou com uma carta sem avisar: os robôs podem reparar, e o robô esquecido pode lembrar."""
    agora = time.time()
    devendo = sala["rodada"]["devendo"]
    sala["devendo_desde"] = {k: v for k, v in sala["devendo_desde"].items() if int(k) in devendo}
    sala["lembretes"] = [l for l in sala["lembretes"] if l["alvo"] in devendo]
    for i in devendo:
        if str(i) in sala["devendo_desde"]:
            continue
        sala["devendo_desde"][str(i)] = agora
        sala["lembretes"].append({"quando": agora + FOLGA_AVISO, "tipo": "abrir", "alvo": i})
        if not humano(sala, i):
            sala["lembretes"].append({"quando": agora + sorte.uniform(3.6, 6), "tipo": "gritar", "alvo": i})
        fofoqueiros = robos_da(sala, menos=(i,))
        if fofoqueiros and sorte.random() < OLHO_VIVO[sala["opcoes"]["nivel"]]:
            sala["lembretes"].append({"quando": agora + sorte.uniform(FOLGA_AVISO + .8, FOLGA_AVISO + 2.4), "tipo": "dedurar", "alvo": i, "lugar": sorte.choice(fofoqueiros)})


def avisar_embaralho(sala):
    if sala["rodada"].pop("embaralhou", None):
        registrar(sala, None, "O monte acabou! As cartas jogadas foram embaralhadas.")


def contar(sala, evento):
    """Depois de cada jogada: memória dos robôs, estatísticas e quem abre a boca."""
    r, lugar, stats, faltas = sala["rodada"], evento["lugar"], sala["stats"], sala["faltas"]
    sala["ultima"] = {**evento, "id": f"{sala['numero_rodada']}-{r['passos']}"}
    avisar_embaralho(sala)
    carta = evento.get("carta")
    for quem, quantas in evento["compraram"]:
        stats[quem]["compradas"] += quantas
    if evento["tipo"] == "compra":
        faltas[str(lugar)] = "".join({*faltas.get(str(lugar), ""), r["cor"]})
    elif evento["tipo"] == "conta":
        faltas.pop(str(lugar), None)
        if sala["atacante"] is not None:
            stats[sala["atacante"]]["ataques"] += evento["compraram"][0][1]
    elif carta:
        if carta == "*T" and evento["alvo"] is not None:
            faltas.pop(str(lugar), None)
            faltas.pop(str(evento["alvo"]), None)
        elif not treta.curinga(carta):
            faltas[str(lugar)] = faltas.get(str(lugar), "").replace(carta[0], "")
        for quem, quantas in evento["compraram"]:
            faltas.pop(str(quem), None)
            stats[lugar]["ataques"] += quantas
        if evento["quantas"]:
            sala["atacante"] = lugar
    if r["vencedor"] is not None:
        return fim_da_rodada(sala)
    acaso = sorte.random()
    levou = max(evento["compraram"], key=lambda c: c[1], default=[None, 0])
    if evento["tipo"] == "conta" or (carta and levou[1] >= 2):
        if carta and acaso < .4:
            falar(sala, lugar, "ataque")
        elif acaso < (1 if levou[1] >= 4 else .65):
            falar(sala, levou[0], "comprou")
    elif carta and (evento["quantas"] or carta == "*H"):
        if acaso < .8:
            falar(sala, lugar, "ataque")
    elif carta == "*T":
        falar(sala, lugar, "marmita")
    elif evento.get("faxina", 0) >= 1:
        falar(sala, lugar, "faxina")
    elif carta and not treta.curinga(carta) and carta[1] in "SM" and acaso < .5:
        falar(sala, lugar, "bloqueio" if carta[1] == "S" else "volta")
    elif evento["tipo"] == "compra" and len(r["maos"][lugar]) >= 9 and acaso < .25:
        falar(sala, lugar, "comprou")
    vigiar_avisos(sala)
    agendar(sala)


def fim_da_rodada(sala):
    ganhou = sala["rodada"]["vencedor"]
    sala["pontos"][ganhou] += 1
    sala.update(lembretes=[], devendo_desde={})
    if sala["pontos"][ganhou] >= sala["opcoes"]["meta"]:
        sala.update(fase="fim", vencedor=ganhou, quando=None)
        sala["vitorias"][ganhou] += 1
        return falar(sala, ganhou, "vence")
    falar(sala, ganhou, "ganha")
    if sorte.random() < .6:
        falar(sala, max((i for i in range(len(sala["lugares"])) if i != ganhou), key=lambda i: len(sala["rodada"]["maos"][i])), "perde")
    agendar(sala)


def gritar(sala, lugar):
    treta.gritar(sala["rodada"], lugar)
    falar(sala, lugar, "uma", "uma")
    vigiar_avisos(sala)


def dedurar(sala, delator, alvo):
    quantas = treta.dedurar(sala["rodada"], delator, alvo)
    sala["stats"][delator]["deduradas"] += 1
    sala["stats"][alvo]["esquecidas"] += 1
    sala["stats"][alvo]["compradas"] += quantas
    sala["ultima"] = {"tipo": "dedurou", "lugar": delator, "alvo": alvo, "compraram": [[alvo, quantas]],
                      "id": f"{sala['numero_rodada']}-{sala['rodada']['passos']}-d{alvo}"}
    avisar_embaralho(sala)
    falar(sala, delator, "dedurou", "dedurou")
    falar(sala, alvo, "esqueceu")
    vigiar_avisos(sala)


# ---------------------------------------------------------------- ações das pessoas

def referencia(sala):
    return f"{sala['numero_rodada']}-{sala['rodada']['passos']}"


def acao(sala, dados):
    dispositivo = validar_dispositivo(dados.get("dispositivo"))
    lugar = lugar_do(sala, dispositivo)
    if lugar is None:
        raise ErroJogo("Você não está sentado nesta mesa.", HTTPStatus.FORBIDDEN)
    nome = dados.get("acao")
    if nome in ("comecar", "mudar_mesa", "trocar_lugar", "opcoes", "mais_robo", "menos_robo"):
        return arrumar_mesa(sala, dados, sala["dono"] == dispositivo)
    if nome == "falar":
        situacao = dados.get("situacao")
        if situacao not in PROVOCACOES:
            raise ErroJogo("Fala desconhecida.")
        agora = time.time()
        if agora - sala["lugares"][lugar].get("falou", 0) < 3:
            raise ErroJogo("Calma, respira! Uma provocação por vez.", HTTPStatus.TOO_MANY_REQUESTS)
        sala["lugares"][lugar]["falou"] = agora
        return falar(sala, lugar, situacao)
    r = sala["rodada"]
    if sala["fase"] != "jogando":
        raise ErroJogo("A partida não está em andamento.", HTTPStatus.CONFLICT)
    # Toque atrasado (rede lenta, prazo vencido): não vale para uma situação que já mudou.
    if nome in ("jogar", "comprar", "passar") and dados.get("ref") not in (None, referencia(sala)):
        raise ErroJogo("A mesa andou enquanto você tocava. Olhe de novo.", HTTPStatus.CONFLICT)
    if nome == "jogar":
        return contar(sala, treta.jogar(r, lugar, dados.get("carta"), dados.get("cor"), dados.get("alvo")))
    if nome == "comprar":
        return contar(sala, treta.comprar(r, lugar))
    if nome == "passar":
        return contar(sala, treta.passar(r, lugar))
    if nome == "gritar":
        return gritar(sala, lugar)
    if nome == "dedurar":
        alvo = dados.get("alvo")
        if type(alvo) is not int:
            raise ErroJogo("Dedurar quem?")
        if time.time() - sala["devendo_desde"].get(str(alvo), 0) < FOLGA_AVISO:
            raise ErroJogo("Calma, dá um segundinho para a pessoa avisar.", HTTPStatus.CONFLICT)
        return dedurar(sala, lugar, alvo)
    if nome == "seguir":
        if r["vencedor"] is not None:
            dar_cartas(sala, r["vencedor"])
        return None
    raise ErroJogo("Ação desconhecida.")


def arrumar_mesa(sala, dados, dono):
    nome, n = dados["acao"], len(sala["lugares"])
    if not dono:
        raise ErroJogo("Só quem abriu a mesa faz isso.", HTTPStatus.CONFLICT)
    if sala["fase"] == "jogando":
        raise ErroJogo("Isso só dá para fazer entre as partidas.", HTTPStatus.CONFLICT)
    if nome == "comecar":
        return comecar(sala)
    if nome == "mudar_mesa":
        sala.update(fase="espera", rodada=None, quando=None, ultima=None)
        return None
    if sala["fase"] != "espera":
        raise ErroJogo("Volte à sala de espera para mudar a mesa.", HTTPStatus.CONFLICT)
    if nome == "opcoes":
        return mudar_opcoes(sala, dados)
    if nome == "mais_robo":
        if n >= treta.MAX_JOGADORES:
            raise ErroJogo("A mesa já está com seis lugares.", HTTPStatus.CONFLICT)
        por_lugar(sala, lugar_robo(personagem_livre(sala)))
        return None
    if nome == "menos_robo":
        i = dados.get("lugar")
        if type(i) is not int or not 0 <= i < n or humano(sala, i):
            raise ErroJogo("Aí não tem robô.")
        return tirar_lugar(sala, i)
    a, b = dados.get("a"), dados.get("b")
    if type(a) is not int or type(b) is not int or not (0 <= a < n and 0 <= b < n):
        raise ErroJogo("Lugar inválido.")
    for lista in (sala["lugares"], sala["pontos"], sala["vitorias"], sala["stats"]):
        lista[a], lista[b] = lista[b], lista[a]
    return None


# ---------------------------------------------------------------- robôs

def pensar(sala, lugar):
    """Decisão do robô (ou de quem caiu ou estourou o prazo). Não altera nada."""
    dados = sala["lugares"][lugar]
    base = PERSONAGENS[dados["personagem"]]
    return robo.jogada(robo.ponto_de_vista(sala["rodada"], lugar, sala["faltas"]), base["estilo"], dados.get("veia", 0),
                       sala["opcoes"]["nivel"] == "sossegado")


def executar(sala, lugar, decisao):
    r = sala["rodada"]
    if decisao["carta"]:
        lembra = humano(sala, lugar) or sorte.random() < MEMORIA_ROBO[sala["opcoes"]["nivel"]]
        if lembra and treta.pode_gritar(r, lugar):
            gritar(sala, lugar)
        return contar(sala, treta.jogar(r, lugar, decisao["carta"], decisao["cor"], decisao["alvo"]))
    return contar(sala, treta.passar(r, lugar) if r["comprada"] else treta.comprar(r, lugar))


def lembrar(sala, agora):
    """Executa os lembretes vencidos: liberar a dedurada, robô que lembra e robô que dedura."""
    vencidos = [l for l in sala["lembretes"] if l["quando"] <= agora]
    sala["lembretes"] = [l for l in sala["lembretes"] if l["quando"] > agora]
    for l in vencidos:
        if l["alvo"] not in sala["rodada"]["devendo"]:
            continue
        if l["tipo"] == "gritar" and not humano(sala, l["alvo"]):
            gritar(sala, l["alvo"])
        elif l["tipo"] == "dedurar" and not humano(sala, l["lugar"]):
            dedurar(sala, l["lugar"], l["alvo"])


def provocar(sala):
    robos = robos_da(sala)
    sala["provocacoes"] += 1
    if robos and humano(sala, sala["rodada"]["vez"]):
        falar(sala, sorte.choice(robos), "demora")


def tarefa_de(sala, agora):
    if sala["fase"] != "jogando":
        return None
    aqui = presentes(sala, agora)
    if not aqui:
        return None  # todo mundo caiu: a mesa espera
    if any(l["quando"] <= agora for l in sala["lembretes"]):
        return "lembrar"
    decidem = quem_decide(sala)
    if agora - sala["vez_desde"] > ESPERA_AUSENTE and any(humano(sala, i) and i not in aqui for i in decidem):
        return "robo"
    if sala["quando"] and sala["quando"] <= agora:
        return "robo" if decidem else "avancar"
    n = sala["provocacoes"]
    if n < len(DEMORA) and agora - sala["vez_desde"] > DEMORA[n] and any(i in aqui for i in decidem):
        return "provocar"
    return None


def passo(codigo, agora=None):
    """Executa o que estiver vencido numa sala."""
    with condicao:
        sala = salas.get(codigo)
        agora = agora or time.time()
        tarefa = sala and tarefa_de(sala, agora)
        if not tarefa:
            return False
        if tarefa == "avancar":
            dar_cartas(sala, sala["rodada"]["vencedor"])
        elif tarefa == "provocar":
            provocar(sala)
        elif tarefa == "lembrar":
            lembrar(sala, agora)
        else:
            lugar = sala["rodada"]["vez"]
            executar(sala, lugar, pensar(sala, lugar))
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
                        salas[codigo]["lembretes"] = []


# ---------------------------------------------------------------- visão de cada aparelho

def buscar_sala(codigo):
    sala = salas.get(codigo)
    if not sala:
        raise ErroJogo("Esta mesa já foi encerrada." if codigo in encerradas else "Mesa não encontrada. Confira o código.",
                       HTTPStatus.NOT_FOUND)
    return sala


def visao(sala, dispositivo):
    eu = lugar_do(sala, dispositivo)
    r = sala["rodada"]
    resposta = {
        "codigo": sala["codigo"], "versao": sala["versao"], "sessao": SESSAO, "fase": sala["fase"], "eu": eu,
        "dono": bool(dispositivo) and sala["dono"] == dispositivo, "pontos": sala["pontos"], "vitorias": sala["vitorias"],
        "opcoes": sala["opcoes"], "vencedor": sala["vencedor"], "numero_rodada": sala["numero_rodada"], "maximo": treta.MAX_JOGADORES,
        "guardado": eu is None and lugar_guardado(sala, dispositivo) is not None,
        "lugares": [{"nome": l["nome"], "personagem": l["personagem"], "robo": not l["dispositivo"],
                     "ausente": bool(l["dispositivo"]) and l["dispositivo"] in sala.get("ausentes", []),
                     "instavel": bool(l["dispositivo"]) and l["dispositivo"] in sala.get("instaveis", [])} for l in sala["lugares"]],
        "feed": sala["feed"][-20:],
        "stats": sala["stats"] if sala["fase"] == "fim" else None,
        "rodada": None,
    }
    if not r:
        return resposta
    agora = time.time()
    acabou = r["vencedor"] is not None
    minha_vez = eu is not None and quem_decide(sala) == [eu]
    resposta["rodada"] = {
        "topo": treta.topo(r), "cor": r["cor"], "vez": None if acabou else r["vez"], "sentido": r["sentido"], "pena": r["pena"],
        "quantas": [len(m) for m in r["maos"]], "monte": len(r["monte"]), "vencedor": r["vencedor"], "ultima": sala["ultima"],
        "minha": r["maos"][eu] if eu is not None else [],
        "possiveis": sorted(set(treta.possiveis(r, eu))) if eu is not None and not acabou else [],
        "comprada": r["comprada"] if minha_vez else None,  # os outros não sabem se a carta comprada serviu
        "gritaram": r["gritou"],
        "pode_gritar": eu is not None and sala["fase"] == "jogando" and treta.pode_gritar(r, eu),
        "devo": eu in r["devendo"],
        "folga": round(max(0, AVISO - agora + sala["devendo_desde"].get(str(eu), agora)), 2) if eu in r["devendo"] else 0,
        "dedurar": [i for i in r["devendo"] if eu is not None and i != eu and agora - sala["devendo_desde"].get(str(i), agora) >= FOLGA_AVISO],
        "dica": robo.jogada(robo.ponto_de_vista(r, eu, sala["faltas"])) if minha_vez else None,
        "maos": r["maos"] if acabou else None,  # fim da rodada: cartas na mesa
        "ref": referencia(sala),
        "prazo": round(sala["quando"] - agora, 1) if sala["quando"] and not acabou and humano(sala, r["vez"]) else None,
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
    ".mp4": "video/mp4", ".png": "image/png", ".webmanifest": "application/manifest+json",
}
ROTA_SALA = re.compile(r"/api/salas/([A-Za-z0-9]{4})/(estado|entrar|sair|acao|tchau)")


class Manipulador(BaseHTTPRequestHandler):
    server_version = "TretaEmFamilia"
    sys_version = ""
    protocol_version = "HTTP/1.1"
    timeout = 60  # conexão de celular que sumiu não fica presa

    def log_message(self, formato, *args):
        if os.environ.get("TRETA_LOG"):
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

    def erro(self, mensagem, status, motivo=None):
        self.responder_json({"erro": mensagem, "motivo": motivo} if motivo else {"erro": mensagem}, status)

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
                return self.responder_json({"app": "treta-em-familia", "versao": VERSAO, "revisao": REVISAO})
            if caminho == "/api/personagens":
                return self.responder_json([{"id": i, "nome": p["nome"], "papel": p["papel"], "grupo": p["grupo"],
                                             "estilo": NOME_ESTILO[p["estilo"]]} for i, p in PERSONAGENS.items()])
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
            self.erro(str(erro), erro.status, erro.motivo)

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
        self.send_header("Cache-Control", "public, max-age=86400" if alvo.suffix in (".webp", ".mp3", ".mp4", ".png") else "no-cache")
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
    print(f"Treta em Família {VERSAO} em http://{HOST}:{PORTA}/", flush=True)
    try:
        servidor.serve_forever()
    finally:
        with condicao:
            gravar(json.dumps({"salas": salas}, ensure_ascii=False))


if __name__ == "__main__":
    main()
