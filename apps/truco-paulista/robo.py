"""Cabeça dos robôs: decide carta, truco, resposta e mão de onze.

O robô só usa o que uma pessoa sentada no lugar dele saberia: as próprias cartas, a vira, as
cartas abertas na mesa, os sinais que viu e a carta do parceiro quando a regra permite. A
função ``ponto_de_vista`` é a única que lê o estado completo da mão.

Como decide:
1. Sorteia dezenas de distribuições possíveis para as cartas que não vê. Mãos fortes pesam
   mais para quem pediu truco, menos se essa pessoa já foi pega blefando.
2. Joga cada distribuição até o fim com uma política rápida e mede a chance de vitória.
3. Compara as opções pela chance de ganhar a PARTIDA (não a mão), o que muda a coragem
   conforme o placar. No truco, estima também a chance de a outra dupla correr: é daí que
   saem os blefes, somados ao temperamento de cada personagem.
"""
import math
import random
from functools import lru_cache

from truco import (BARALHO, PONTOS_PARTIDA, decidir_mao, forca_carta, pode_pedir, proximo_valor, resultados, time_de)

rng = random.SystemRandom()
MUNDOS = 260
MARGEM = .05  # regula a frequência do truco (.03: 77% das mãos; .045: 55%; .06: 36%); quanto o pedido precisa render a mais para compensar o risco de aumento
AUMENTO = .05
CARA_DE_PAU = .05  # blefe sem justificativa nas contas, por vez de jogar
PESO = [.02, .02, .03, .04, .05, .08, .14, .24, .38, .55, .80, .86, .93, 1.0]
LIMITE_BLEFE = .36
AP_PEDIR, AP_PAGAR, AP_AUMENTAR = .04, .075, .04  # quanto o apetite de risco pesa em cada decisão
CUIDADO = .02  # ganho mínimo (em chance de vencer a mão) para passar por cima do parceiro
APEGO = .10  # e quanto esse mínimo cresce com o valor da carta que seria gasta
SINAIS = {"zap": "P", "copas": "C", "espadilha": "E", "ouros": "O", "tres": None, "nada": None}


@lru_cache(maxsize=None)
def chance_partida(a, b):
    """Chance de a dupla com `a` pontos ganhar de quem tem `b`, com duplas equilibradas."""
    if a >= PONTOS_PARTIDA:
        return 1.0
    if b >= PONTOS_PARTIDA:
        return 0.0
    if a == b:
        return .5
    return sum(peso * .5 * (chance_partida(a + v, b) + chance_partida(a, b + v))
               for v, peso in ((1, .52), (3, .36), (6, .09), (9, .02), (12, .01)))


def forca_mao(forcas, situacao=0):
    """Estimativa rápida (0 a 1) de uma mão. situacao: 1 fez a primeira, -1 perdeu,
    2 empatou a primeira, 0 ainda na primeira rodada."""
    c = sorted((PESO[f] for f in forcas), reverse=True) + [0, 0, 0]
    if situacao == 1:
        nota = .3 + .65 * c[0] + .15 * c[1]
    elif situacao == -1:
        nota = .35 * c[0] + .6 * c[1] if len(forcas) > 1 else .9 * c[0]
    elif situacao == 2:
        nota = c[0]
    else:
        nota = .62 * c[0] + .38 * c[1] + .1 * c[2]
    return min(1.0, nota)


def situacao_de(res, time):
    if not res:
        return 0
    if res[0] is None:
        return 2
    return 1 if res[0] == time else -1


def forca_do_pedido(cartas, momento, lugar, manilha):
    """Força de quem pediu, na hora em que pediu: as cartas dele e a que a dupla já tinha ganhando na mesa."""
    time = time_de(lugar)
    situacao = situacao_de(momento["res"], time)
    f = lambda c: forca_carta(c, manilha)
    nota = forca_mao([f(c) for c in cartas] or [0], situacao)
    mesa = [(j["lugar"], -1 if j["coberta"] else f(j["carta"])) for j in momento["mesa"]]
    maior = max((x for _, x in mesa), default=-1)
    if maior >= 0 and {time_de(l) for l, x in mesa if x == maior} == {time}:
        nota = max(nota, forca_mao([maior], situacao))
    return nota


def ponto_de_vista(mao, lugar, pontos, sinais=(), ve_parceiro=False, blefes=None, nivel=1.0, corre=None):
    """Recorta do estado só o que este lugar pode saber."""
    m = mao["manilha"]
    f = lambda c: forca_carta(c, m)
    abertas, na_mesa = [], []
    for vaza in mao["vazas"]:
        for j in vaza["cartas"]:
            if not j["coberta"] or j["lugar"] == lugar:
                abertas.append(j["carta"])
    for j in mao["vazas"][-1]["cartas"]:
        na_mesa.append((j["lugar"], -1 if j["coberta"] else f(j["carta"])))
    parceiro = (lugar + 2) % 4
    fixas = {parceiro: [f(c) for c in mao["maos"][parceiro]]} if ve_parceiro else {}
    vistas = {mao["vira"], *mao["maos"][lugar], *abertas}
    if ve_parceiro:
        vistas.update(mao["maos"][parceiro])
    fora = [c for c in BARALHO if c not in vistas]
    tres_abertos = {j["lugar"] for v in mao["vazas"] for j in v["cartas"] if not j["coberta"] and f(j["carta"]) == 9}
    dicas = []
    for s in sinais:
        if s["lugar"] == lugar or s["lugar"] in fixas:
            continue
        if SINAIS.get(s["sinal"]):
            if m + SINAIS[s["sinal"]] in fora:
                dicas.append((s["lugar"], "carta", f(m + SINAIS[s["sinal"]])))
        elif s["sinal"] == "tres":
            if s["lugar"] not in tres_abertos:
                dicas.append((s["lugar"], "carta", 9))
        else:
            dicas.append((s["lugar"], "nada", 0))
    # De quem pediu, só entram as cartas que ele já abriu na mesa: contam a favor da palavra dele.
    pediram = []
    for q in dict.fromkeys(mao.get("quem_pediu", [])):
        momento = mao.get("momentos", {}).get(str(q))
        if q != lugar and momento:
            abriu = [c for c in momento["cartas"] if c in abertas]
            pediram.append({"lugar": q, "abriu": [f(c) for c in abriu], "situacao": situacao_de(momento["res"], time_de(q)),
                            "piso": forca_do_pedido([], momento, q, m)})
    return {
        "lugar": lugar, "time": time_de(lugar), "pontos": list(pontos),
        "minhas": [f(c) for c in mao["maos"][lugar]],
        "fora": [f(c) for c in fora],
        "quantas": [len(x) for x in mao["maos"]],
        "fixas": fixas, "dicas": dicas,
        "mesa": na_mesa, "res": resultados(mao), "vez": mao["vez"],
        "valor": mao["valor"], "pedido": mao["pedido"], "tipo": mao["tipo"],
        "pode_pedir": pode_pedir(mao, lugar),
        "pediram": pediram,
        "blefes": blefes or [.25] * 4, "nivel": nivel,
        "corre": corre or [.4, .4],
    }


# ------------------------------------------------------------------ simulação

def _escolher(cartas, time, mesa, n_vaza, res):
    """Política rápida das simulações: devolve a carta (força) a jogar."""
    if len(cartas) == 1:
        return cartas[0]
    cartas = sorted(cartas)
    if not mesa:
        if n_vaza == 0:
            comuns = [c for c in cartas if c < 12]
            return comuns[-1] if comuns else cartas[0]
        return cartas[-1]
    maior = max(f for _, f in mesa)
    donos = {time_de(l) for l, f in mesa if f == maior}
    if donos == {time} and (len(mesa) == 3 or maior >= 8):
        return cartas[0]
    ganham = [c for c in cartas if c > maior]
    decide = bool(res) and res[0] in (time, None)
    if donos == {time} and ganham and not decide and (ganham[0] >= 9 or ganham[0] - maior < 2):
        return cartas[0]  # o parceiro já ganha: não gasta carta que faz falta depois
    if ganham:
        return ganham[0]
    if maior in cartas and time not in donos and res and res[0] == time:
        return maior  # fez a primeira: empatar já resolve
    return cartas[0]


def _jogar_ate_o_fim(maos, mesa, res, vez):
    maos = [list(m) for m in maos]
    mesa = list(mesa)
    res = list(res)
    while True:
        while len(mesa) < 4:
            time = vez % 2
            carta = _escolher(maos[vez], time, mesa, len(res), res)
            maos[vez].remove(carta)
            mesa.append((vez, carta))
            vez = (vez + 1) % 4
        maior = max(f for _, f in mesa)
        donos = [l for l, f in mesa if f == maior]
        if len({d % 2 for d in donos}) > 1:
            res.append(None)
            vez = donos[-1]
        else:
            res.append(donos[0] % 2)
            vez = donos[0]
        mesa = []
        fim = decidir_mao(res)
        if fim is not None:
            return fim


def _mundos(pv, quantos):
    """Distribuições plausíveis das cartas escondidas, com peso."""
    eu, saida = pv["lugar"], []
    for _ in range(int(quantos or MUNDOS)):
        fora = pv["fora"][:]
        rng.shuffle(fora)
        maos = [None] * 4
        maos[eu] = pv["minhas"]
        reservas = {}
        for lugar, tipo, forca in pv["dicas"]:
            if tipo == "carta" and forca in fora and pv["quantas"][lugar] > len(reservas.get(lugar, [])) and rng.random() < .85:
                fora.remove(forca)
                reservas.setdefault(lugar, []).append(forca)
        peso = 1.0
        for l in range(4):
            if l == eu:
                continue
            if l in pv["fixas"]:
                maos[l] = pv["fixas"][l]
                continue
            maos[l] = reservas.get(l, [])[:]
            while len(maos[l]) < pv["quantas"][l]:
                maos[l].append(fora.pop())
        for lugar, tipo, _f in pv["dicas"]:
            if tipo == "nada" and max(maos[lugar], default=0) >= 9:
                peso *= .2
        for q in pv["pediram"]:
            # Bayes: b é a chance de blefe dado que pediu; .45 e .55 são as fatias de mãos fortes e fracas.
            nota = max(q["piso"], forca_mao(maos[q["lugar"]] + q["abriu"] or [0], q["situacao"]))
            forte, b = _curva(nota, LIMITE_BLEFE, .05), pv["blefes"][q["lugar"]]
            peso *= (1 - forte) * b / .55 + forte * (1 - b) / .45
        saida.append((maos, peso))
    return saida


def _curva(x, centro, largura):
    return 1 / (1 + math.exp(-(x - centro) / largura))


def _certeza(pv, maos, time):
    """A dupla `time` já sabe, sem adivinhar, que ganha a mão? Usa as cartas que saíram:
    a maior carta viva na mesa ou na mão de alguém da dupla decide quando basta uma rodada."""
    res, mesa = pv["res"], pv["mesa"]
    vivas = pv["fora"] + pv["minhas"] + [c for l in pv["fixas"] for c in pv["fixas"][l]] + [f for _, f in mesa]
    if not vivas:
        return False
    vivas.sort(reverse=True)
    topo, unica = vivas[0], len(vivas) == 1 or vivas[1] < vivas[0]
    fez_a_primeira = bool(res) and res[0] == time
    basta_uma = bool(res) and (fez_a_primeira or res[0] is None or len(res) == 2)
    vence = lambda f: f == topo and (unica or fez_a_primeira)  # empate serve a quem fez a primeira
    if basta_uma and any(l % 2 == time and vence(f) for l, f in mesa):
        return True
    ja_jogou = {l for l, _ in mesa}
    for l in (time, time + 2):
        mao = maos[l]
        if not mao:
            continue
        if basta_uma and vence(max(mao)) and (l not in ja_jogou or (fez_a_primeira and len(res) == 1)):
            return True
        # Precisa de duas rodadas e tem as duas maiores (zap e copas, por exemplo).
        if not basta_uma and len(mao) >= 2 and l not in ja_jogou and sorted(mao, reverse=True)[:2] == vivas[:2] and vivas[1] >= 10:
            return True
    return False


def _aceita(pv, maos, time, valor):
    """Chance de a dupla topar um pedido naquele mundo, sabendo o que já saiu na mesa."""
    if _certeza(pv, maos, time):
        return 1.0
    # Se a carta que decide já está aberta do nosso lado, ninguém paga para ver.
    if _certeza(pv, [[]] * 4, 1 - time):
        return 0.0
    res, corre = pv["res"], pv["corre"][time]
    situacao = situacao_de(res, time)
    notas = sorted((forca_mao(maos[l], situacao) for l in range(4) if l % 2 == time and maos[l]), reverse=True)
    # A carta que a dupla já pôs na mesa também conta: quem jogou a maior não corre fácil.
    maior = max((f for _, f in pv["mesa"]), default=-1)
    if maior >= 0 and any(l % 2 == time and f == maior for l, f in pv["mesa"]):
        notas = sorted(notas + [forca_mao([maior], situacao)], reverse=True)
    if not notas:
        return .5
    nota = notas[0] + .22 * (notas[1] if len(notas) > 1 else 0)
    # O que o placar exige para valer a pena pagar: c se correr, p se perder, g se ganhar.
    eles, nos = pv["pontos"][time], pv["pontos"][1 - time]
    c = chance_partida(eles, min(12, nos + {3: 1, 6: 3, 9: 6, 12: 9}[valor]))
    p = chance_partida(eles, min(12, nos + valor))
    g = chance_partida(min(12, eles + valor), nos)
    if c <= p:
        return .999  # correr não salva nada (não é 1.0, que quer dizer certeza de ganhar)
    return min(.98, max(.03, _curva(nota, -.21 + 1.56 * (c - p) / (g - p) + .6 * (corre - .4), .15)))


def _equidade(pv, venceu, valor):
    """Chance de ganhar a partida depois de uma mão que valeu `valor`."""
    nos, eles = pv["pontos"][pv["time"]], pv["pontos"][1 - pv["time"]]
    if venceu is None or venceu == "empate":
        return chance_partida(nos, eles)
    if venceu == pv["time"]:
        return chance_partida(min(12, nos + valor), eles)
    return chance_partida(nos, min(12, eles + valor))


# ------------------------------------------------------------------ decisões

def analisar(pv, quantos=None):
    """Resultado de cada carta em cada mundo. Só vale quando é a vez deste lugar."""
    mundos = _mundos(pv, quantos)
    total = sum(p for _, p in mundos) or 1e-9
    opcoes = {}
    for carta in sorted(set(pv["minhas"])):
        fins = []
        for maos, _p in mundos:
            resto = list(maos)
            resto[pv["lugar"]] = pv["minhas"][:]
            resto[pv["lugar"]].remove(carta)
            mesa = pv["mesa"] + [(pv["lugar"], carta)]
            fins.append(_jogar_ate_o_fim(resto, mesa, pv["res"], (pv["lugar"] + 1) % 4))
        ganho = sum(p * _equidade(pv, f, pv["valor"]) for f, (_m, p) in zip(fins, mundos)) / total
        opcoes[carta] = (ganho, fins)
    return mundos, total, opcoes


def _chance(pv, fins, mundos, total):
    return sum(p for f, (_m, p) in zip(fins, mundos) if f == pv["time"]) / total


def _poupar(pv, opcoes, carta, mundos, total):
    """Se o parceiro já está ganhando a rodada, só passa por cima quando isso rende mais do
    que a falta que a carta fará nas próximas. Por último na mesa, nunca vale a pena."""
    maior = max((f for _, f in pv["mesa"]), default=99)
    if carta <= maior or {l % 2 for l, f in pv["mesa"] if f == maior} != {pv["time"]}:
        return carta
    guardam = [c for c in opcoes if c <= maior]
    if not guardam:
        return min(opcoes)  # todas passam: vai a menor
    outra = max(guardam, key=lambda c: (opcoes[c][0], -c))
    if len(pv["mesa"]) == 3:
        return outra
    # Se levar esta rodada encerra a mão, não há próxima para a qual guardar.
    encerra = bool(pv["res"]) and pv["res"][0] in (None, pv["time"])
    # Entre as que passam, a mais barata que rende quase o mesmo.
    vence = lambda c: _chance(pv, opcoes[c][1], mundos, total)
    melhor = max(vence(c) for c in opcoes if c > maior)
    carta = min(c for c in opcoes if c > maior and vence(c) >= melhor - (0 if encerra else .02))
    return carta if vence(carta) - vence(outra) > (0 if encerra else CUIDADO + APEGO * PESO[carta]) else outra


def jogada(pv, jeito, quantos=None):
    """Decide a vez: {"pedir": True} ou {"indice", "coberta"}. Inclui a chance estimada."""
    if pv["tipo"] == "ferro":  # ninguém vê as próprias cartas
        return {"pedir": False, "indice": rng.randrange(len(pv["minhas"])), "coberta": False, "chance": .5}
    mundos, total, opcoes = analisar(pv, quantos)
    ruido = .05 * (1 - pv["nivel"])
    carta = max(opcoes, key=lambda c: opcoes[c][0] - c * .0004 + rng.gauss(0, ruido) if ruido else opcoes[c][0] - c * .0004)
    carta = _poupar(pv, opcoes, carta, mundos, total)
    ganho, fins = opcoes[carta]
    chance = _chance(pv, fins, mundos, total)
    if pv["pode_pedir"] and _vale_pedir(pv, jeito, mundos, total, fins, ganho, chance):
        return {"pedir": True, "chance": chance}
    coberta = False
    if pv["res"] and pv["mesa"]:
        maior = max(f for _, f in pv["mesa"])
        # Não ganha a rodada e é a carta mais fraca, sem uso depois: às vezes esconde a informação.
        coberta = carta < min(maior, 8) and carta == min(pv["minhas"]) and rng.random() < .35
    return {"pedir": False, "indice": pv["minhas"].index(carta), "coberta": coberta, "chance": chance}


def _de_graca(pv, valor):
    """Perder a mão por `valor` já perde a partida, e ganhar ainda não basta: aumentar não custa nada."""
    nos, eles = pv["pontos"][pv["time"]], pv["pontos"][1 - pv["time"]]
    return eles + valor >= PONTOS_PARTIDA > nos + valor


def _vale_pedir(pv, jeito, mundos, total, fins, ganho, chance):
    novo = proximo_valor(pv["valor"])
    eles = 1 - pv["time"]
    if chance < .42 and _certeza(pv, [[]] * 4, eles):
        return False  # a carta que ganha está aberta na mesa: não há quem acredite
    if chance > .004 and _de_graca(pv, pv["valor"]):
        return True
    com_pedido = sabem = 0.0
    for f, (maos, p) in zip(fins, mundos):
        a = _aceita(pv, maos, eles, novo)
        sabem += p * (a == 1.0)
        com_pedido += p * ((1 - a) * _equidade(pv, pv["time"], pv["valor"]) + a * _equidade(pv, f, novo))
    com_pedido /= total
    if chance < .42 and sabem / total > .3:
        return False  # pelas cartas que saíram, é provável que eles já saibam que ganharam
    # Aceito, a outra dupla ainda pode aumentar: isso custa um pouco a quem está fraco.
    margem = MARGEM + .025 * (1 - chance) - AP_PEDIR * (jeito["agressao"] - .575)
    if chance < .42:
        # Blefe: só parte das vezes, senão a mesa aprende. O temperamento manda.
        if rng.random() < jeito["blefe"] * CARA_DE_PAU and ganho - com_pedido < .09:
            return True  # blefe de teimosia: raro, mas é ele que faz os trucos sérios serem pagos
        if rng.random() > jeito["blefe"] * pv["nivel"] * (.4 + 1.5 * pv["corre"][eles]):  # quem corre muito leva mais blefe
            return False
        margem -= .015 * jeito["blefe"] + .11 * max(0, pv["corre"][eles] - .4)
    elif chance > .82 and not pv["res"] and rng.random() < .4:
        return False  # mão boa demais: deixa a outra dupla se animar
    return com_pedido - ganho > margem


def avaliar_pedido(pv, quantos=None):
    """Ganhos (chance de partida) de correr, aceitar e aumentar, na visão de um lugar."""
    pedido = pv["pedido"]
    mundos = _mundos(pv, quantos)
    total = sum(p for _, p in mundos) or 1e-9
    correr = _equidade(pv, 1 - pv["time"], pv["valor"])
    novo = proximo_valor(pedido["valor"])
    aceitar = aumentar = vitorias = sabem = 0.0
    for maos, p in mundos:
        fim = _jogar_ate_o_fim(maos, pv["mesa"], pv["res"], pv["vez"])
        vitorias += p * (fim == pv["time"])
        sabem += p * _certeza(pv, maos, pedido["time"])
        aceitar += p * _equidade(pv, fim, pedido["valor"])
        if novo:
            a = _aceita(pv, maos, pedido["time"], novo)
            aumentar += p * ((1 - a) * _equidade(pv, pv["time"], pedido["valor"]) + a * _equidade(pv, fim, novo))
    return {"correr": correr, "aceitar": aceitar / total, "aumentar": aumentar / total if novo else 0.0,
            "chance": vitorias / total, "sabem": sabem / total,
            "de_graca": bool(novo) and _de_graca(pv, pedido["valor"])}


def blefe_vivo(notas):
    """Aumentar sem chance de ganhar só faz sentido se a outra dupla ainda pode ter dúvida."""
    return min(n["sabem"] for n in notas) < .3


def resposta(notas, jeito, nivel=1.0):
    """Junta a leitura dos dois parceiros e decide: "correr", "aceitar" ou "aumentar"."""
    # Quem tem certeza (as cartas que saíram não deixam dúvida) decide pela dupla.
    certas = [n for n in notas if n["chance"] > .995]
    if not certas and notas[0]["correr"] > 0 and min(n["chance"] for n in notas) < .004 and not blefe_vivo(notas):
        return "correr"
    notas = certas or notas
    media = {k: sum(n[k] for n in notas) / len(notas) for k in notas[0]}
    ruido = rng.gauss(0, .012 + .03 * (1 - nivel))
    corre, aceita = media["correr"], media["aceitar"] + ruido + AP_PAGAR * (jeito["agressao"] - .575)
    aumenta = media["aumentar"] - AUMENTO - .03 * (1 - media["chance"]) + AP_AUMENTAR * (jeito["agressao"] - .575)
    if media["chance"] < .42 and max(n["sabem"] for n in notas) > .3:
        aumenta = 0
    if media["chance"] < .42 and rng.random() > jeito["blefe"] * .6 * nivel:
        aumenta = 0
    if media["chance"] > .004 and notas[0]["de_graca"]:
        return "aumentar"
    if corre <= 0:
        return "aumentar" if aumenta > aceita else "aceitar"  # correr entregaria a partida
    if aumenta > max(corre, aceita):
        return "aumentar"
    if media["chance"] < .004:
        return "correr"
    return "aceitar" if aceita >= corre else "correr"


def decidir_onze(pv, jeito=None, quantos=None):
    """Mão de onze: joga valendo 3 ou entrega 1 ponto. A dupla vê as cartas um do outro."""
    mundos = _mundos(pv, quantos)
    total = sum(p for _, p in mundos)
    joga = sum(p * _equidade(pv, _jogar_ate_o_fim(m, [], [], pv["vez"]), 3) for m, p in mundos) / total
    coragem = AP_PAGAR * (jeito["agressao"] - .575) if jeito else 0
    return joga + coragem >= _equidade(pv, 1 - pv["time"], 1)
