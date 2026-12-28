"""Regras do Truco Paulista para quatro lugares em duas duplas (0 e 2 contra 1 e 3).

Só regras: nada de rede, relógio ou robôs. O estado de uma mão é um dicionário simples,
que pode ser gravado em JSON.
"""
import secrets

sorte = secrets.SystemRandom()
ORDEM = "4567QJKA23"  # da mais fraca para a mais forte
NAIPES = "OECP"  # força das manilhas: ouros < espadas < copas < paus
BARALHO = [r + n for r in ORDEM for n in NAIPES]
VALORES = [1, 3, 6, 9, 12]
PEDIDOS = {3: "truco", 6: "seis", 9: "nove", 12: "doze"}
PONTOS_PARTIDA = 12
EMPATE = "empate"


class ErroRegra(Exception):
    pass


def manilha_de(vira):
    return ORDEM[(ORDEM.index(vira[0]) + 1) % len(ORDEM)]


def forca_carta(carta, manilha):
    """0 a 9 para cartas comuns e 10 a 13 para as manilhas (13 é o zap)."""
    if carta[0] == manilha:
        return 10 + NAIPES.index(carta[1])
    return ORDEM.index(carta[0])


def time_de(lugar):
    return lugar % 2


def proximo_valor(valor):
    i = VALORES.index(valor)
    return VALORES[i + 1] if i + 1 < len(VALORES) else None


def decidir_mao(resultados):
    """Recebe a dupla que levou cada vaza (None = empatou). Devolve 0, 1, EMPATE ou None."""
    if len(resultados) < 2:
        return None
    a, b = resultados[0], resultados[1]
    if len(resultados) == 2:
        if a is None:
            return b  # empatou a primeira: a segunda decide (None se empatou de novo)
        if b is None or a == b:
            return a
        return None
    c = resultados[2]
    if c is not None:
        return c
    return a if a is not None else EMPATE


def avaliar_vaza(jogadas):
    """jogadas: [(lugar, força)]. Devolve (dupla ou None, quem sai na próxima)."""
    maior = max(f for _, f in jogadas)
    donos = [lugar for lugar, f in jogadas if f == maior]
    if len({time_de(d) for d in donos}) > 1:
        return None, donos[-1]  # quem amarrou sai jogando
    return time_de(donos[0]), donos[0]


def nova_mao(pe, pontos, baralho=None):
    """pe é quem deu as cartas: sai jogando quem está à direita dele (pe + 1)."""
    cartas = list(baralho) if baralho else sorte.sample(BARALHO, 13)
    onze = [t for t in (0, 1) if pontos[t] == PONTOS_PARTIDA - 1]
    tipo = "ferro" if len(onze) == 2 else "onze" if onze else "normal"
    return {
        "pe": pe,
        "vira": cartas[12],
        "manilha": manilha_de(cartas[12]),
        "maos": [cartas[i * 3:i * 3 + 3] for i in range(4)],
        "vez": (pe + 1) % 4,
        "valor": 1,
        "ultimo_time": None,  # dupla que fez o último aumento aceito
        "pedido": None,  # {"quem", "time", "valor"}
        "vazas": [{"cartas": [], "time": None, "quem": None, "fechada": False}],
        "tipo": tipo,
        "time_onze": onze[0] if tipo == "onze" else None,
        "etapa": "onze" if tipo == "onze" else "jogar",
        "vencedor": None,
        "ganhos": 0,
        "motivo": None,
        "mostradas": {},
    }


def resultados(mao):
    return [v["time"] for v in mao["vazas"] if v["fechada"]]


def pode_pedir(mao, lugar):
    if mao["tipo"] != "normal" or mao["valor"] == 12:
        return False
    if mao["etapa"] == "jogar":
        return mao["vez"] == lugar and mao["ultimo_time"] != time_de(lugar)
    if mao["etapa"] == "pedido":
        return mao["pedido"]["time"] != time_de(lugar) and mao["pedido"]["valor"] < 12
    return False


def pedir(mao, lugar):
    """Pede truco, seis, nove ou doze. Responder com aumento aceita o valor anterior."""
    if not pode_pedir(mao, lugar):
        raise ErroRegra("Agora não dá para aumentar a aposta da mão.")
    if mao["etapa"] == "pedido":
        mao["valor"] = mao["pedido"]["valor"]
    mao["pedido"] = {"quem": lugar, "time": time_de(lugar), "valor": proximo_valor(mao["valor"])}
    mao["etapa"] = "pedido"
    # O que quem pediu tinha na hora: a mesa confere depois, com as cartas que forem abertas.
    mesa = mao["vazas"][-1]["cartas"]
    mao.setdefault("momentos", {})[str(lugar)] = {
        "res": resultados(mao), "mesa": [dict(j) for j in mesa],
        "cartas": mao["maos"][lugar] + [j["carta"] for j in mesa if j["lugar"] == lugar and not j["coberta"]],
    }
    return mao["pedido"]["valor"]


def responder(mao, lugar, aceita):
    if mao["etapa"] != "pedido" or mao["pedido"]["time"] == time_de(lugar):
        raise ErroRegra("Não há pedido para você responder.")
    pedido = mao["pedido"]
    if aceita:
        mao.update(valor=pedido["valor"], ultimo_time=pedido["time"], pedido=None, etapa="jogar")
    else:
        mao["pedido"] = None
        encerrar(mao, pedido["time"], mao["valor"], "correu")


def decidir_onze(mao, lugar, joga):
    if mao["etapa"] != "onze" or mao["time_onze"] != time_de(lugar):
        raise ErroRegra("A decisão da mão de onze não é sua.")
    if joga:
        mao.update(valor=3, etapa="jogar")
    else:
        encerrar(mao, 1 - time_de(lugar), 1, "correu_onze")


def jogar(mao, lugar, indice, coberta=False):
    if mao["etapa"] != "jogar" or mao["vez"] != lugar:
        raise ErroRegra("Espere a sua vez.")
    if type(indice) is not int or not 0 <= indice < len(mao["maos"][lugar]):
        raise ErroRegra("Essa carta não está na sua mão.")
    if coberta and len(mao["vazas"]) == 1:
        raise ErroRegra("Na primeira rodada a carta tem que ser aberta.")
    carta = mao["maos"][lugar].pop(indice)
    vaza = mao["vazas"][-1]
    vaza["cartas"].append({"lugar": lugar, "carta": carta, "coberta": bool(coberta)})
    if len(vaza["cartas"]) < 4:
        mao["vez"] = (lugar + 1) % 4
        return carta
    vaza["time"], vaza["quem"] = avaliar_vaza([
        (j["lugar"], -1 if j["coberta"] else forca_carta(j["carta"], mao["manilha"])) for j in vaza["cartas"]
    ])
    vaza["fechada"] = True
    mao["etapa"] = "fim_vaza"
    return carta


def seguir(mao):
    """Depois da pausa do fim da vaza: abre a próxima ou encerra a mão."""
    if mao["etapa"] != "fim_vaza":
        return
    fim = decidir_mao(resultados(mao))
    if fim is None:
        mao["vez"] = mao["vazas"][-1]["quem"]
        mao["vazas"].append({"cartas": [], "time": None, "quem": None, "fechada": False})
        mao["etapa"] = "jogar"
    elif fim == EMPATE:
        encerrar(mao, None, 0, "empate")
    else:
        encerrar(mao, fim, mao["valor"], "cartas")


def encerrar(mao, time, ganhos, motivo):
    mao.update(etapa="fim_mao", vencedor=time, ganhos=ganhos, motivo=motivo)
