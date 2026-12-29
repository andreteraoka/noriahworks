"""Cabeça dos robôs: escolhe carta, cor e com quem trocar de mão.

O robô só usa o que uma pessoa no lugar dele saberia: as próprias cartas, a mesa, quantas cartas cada
um tem e as cores que os outros não tinham quando compraram. ``ponto_de_vista`` é a única função que
lê a rodada completa.
"""
import random
from collections import Counter

import treta

sorte = random.SystemRandom()
# Nota de base de cada curinga: quanto custa gastá-lo agora em vez de guardar.
GUARDAR = {"*C": -7, "*V": -8, "*H": -4, "*T": -6}
EMPATE = .35  # cartas com nota tão próxima se equivalem: qualquer uma serve, e o robô fica menos previsível

# Todo robô joga para ganhar; o que muda é o caminho. Cada número entra na nota da carta:
# ataque: vontade de mandar boleto, visita e chinelada em qualquer momento; bote: reação quando o próximo está acabando;
# guarda: apego aos curingas; cor: peso de continuar na cor de que mais tem; tempo: gosto por soneca e meia-volta;
# limpa: quanto espera juntar uma cor antes da faxina; lider: atenção a quem tem menos cartas, onde quer que esteja.
NEUTRO = {"ataque": 1.2, "bote": 1.0, "guarda": 0.0, "cor": 1.1, "tempo": .5, "limpa": 0.0, "lider": 0.0}
ESTILOS = {nome: {**NEUTRO, **pesos} for nome, pesos in {
    "paciente": {"ataque": -1.8, "guarda": 2.5, "bote": 1.1},
    "cor": {"cor": 2.0, "ataque": .4},
    "acelerado": {"tempo": 4.5, "ataque": .6},
    "oportunista": {"ataque": -2.0, "tempo": -1.0, "bote": 1.7},
    "vigia": {"lider": 1.0, "ataque": .6},
    "faxina": {"limpa": 7.0, "cor": 1.4, "ataque": .8},
    "pressao": {"ataque": 4.5, "guarda": -1.5},
}.items()}


def ponto_de_vista(r, lugar, faltas=None):
    return {
        "eu": lugar, "mao": list(r["maos"][lugar]), "possiveis": treta.possiveis(r, lugar),
        "quantas": [len(m) for m in r["maos"]], "cor": r["cor"], "topo": treta.topo(r), "pena": r["pena"],
        "sentido": r["sentido"], "faltas": {int(k): v for k, v in (faltas or {}).items()},
    }


def proximo(v, passos=1):
    return (v["eu"] + v["sentido"] * passos) % len(v["quantas"])


def melhor_cor(v, mao, sossegado=False):
    """A cor de que mais tenho, de preferência uma que o próximo não tenha."""
    conta = Counter(c[0] for c in mao if not treta.curinga(c))
    falta = {} if sossegado else v["faltas"].get(proximo(v), "")
    return max(treta.CORES, key=lambda c: (conta[c] + (1.5 if c in falta and v["quantas"][proximo(v)] <= 3 else 0), c == v["cor"]))


def alvo_da_troca(v):
    return min((i for i in range(len(v["quantas"])) if i != v["eu"]), key=lambda i: v["quantas"][i])


def nota(v, carta, e=NEUTRO):
    """Quanto vale jogar esta carta agora, no estilo ``e``."""
    resto = list(v["mao"])
    resto.remove(carta)
    if not resto:
        return 1000
    n = len(v["quantas"])
    perto = v["quantas"][proximo(v)]
    menor = min(q for i, q in enumerate(v["quantas"]) if i != v["eu"])
    perigo = e["bote"] * {1: 9, 2: 5, 3: 1}.get(perto, 0)
    alarme = e["lider"] * {1: 6, 2: 4, 3: 2}.get(menor, 0)  # alguém, em qualquer lugar, está para bater
    face = carta[1]
    if treta.curinga(carta):
        cor = melhor_cor(v, resto)
        total = GUARDAR[carta] + (4 if len(resto) <= 2 else -e["guarda"])
        if carta == "*V":
            total += perigo * 1.4 + 1.2 * e["ataque"] + (alarme if perto == menor else 0)
        elif carta == "*H":
            total += (6 if menor <= 2 else 1) + 1.2 * e["ataque"] + n * .4 + alarme
        elif carta == "*T":
            if len(resto) <= menor:
                return -60  # trocar para pior é o último recurso
            total += 2.2 * (len(resto) - menor) + alarme
        else:
            total += perigo * .3
    else:
        cor = carta[0]
        iguais = sum(c[0] == cor for c in resto)
        total = 0
        if face == "F":
            total += 3 * iguais - 2.5 - (e["limpa"] if iguais < 2 and menor > 1 else 0)
        elif face == "B":
            total += 1.5 + perigo * 1.2 + e["ataque"] + (alarme if perto == menor else 0)
        elif face == "S":
            total += 1.5 + perigo + e["tempo"] + (alarme if perto == menor else 0)
        elif face == "M":
            anterior = v["quantas"][proximo(v, -1)]
            total += 1.5 + perigo + e["tempo"] - (5 if anterior == 1 and n > 2 else 0)
        else:
            total += int(face) * .05
        if e["limpa"] and cor + "F" in resto and iguais >= 2:
            total -= 3.5  # está juntando esta cor para a faxina: gasta outra, se puder
    # Continuar com carta para jogar depois vale muito; e cor que falta ao próximo, um pouco.
    total += e["cor"] * sum(c[0] == cor for c in resto) + .5 * sum(treta.curinga(c) for c in resto)
    if cor in v["faltas"].get(proximo(v), ""):
        total += .5 + perigo * .3
    if e["lider"]:
        chefe = min((i for i in range(n) if i != v["eu"]), key=lambda i: v["quantas"][i])
        if cor in v["faltas"].get(chefe, ""):
            total += e["lider"] * (3 if v["quantas"][chefe] <= 3 else 1)
    return total


def jogada(v, estilo="", veia=0.0, sossegado=False):
    """Devolve {"carta", "cor", "alvo"}; carta None quer dizer comprar (ou passar, se já comprou)."""
    opcoes = sorted(set(v["possiveis"]))
    if not opcoes:
        return {"carta": None, "cor": None, "alvo": None}
    if sossegado:
        # Para aprender: joga simples e só ataca quando não tem outra saída.
        numeros = [c for c in opcoes if c[1].isdigit()]
        carta = sorte.choice(numeros or [c for c in opcoes if not treta.curinga(c)] or opcoes)
    else:
        e = ESTILOS.get(estilo, NEUTRO)
        e = {**e, "ataque": e["ataque"] + 3 * veia}  # cada robô nasce um pouco mais ou menos atrevido
        notas = {c: nota(v, c, e) for c in opcoes}
        teto = max(notas.values())
        carta = sorte.choice([c for c in opcoes if notas[c] >= teto - EMPATE]) if estilo else max(opcoes, key=notas.get)
    resto = list(v["mao"])
    resto.remove(carta)
    if carta == "*T" and resto and len(resto) < min(q for i, q in enumerate(v["quantas"]) if i != v["eu"]) and not v["pena"]:
        return {"carta": None, "cor": None, "alvo": None}  # melhor comprar do que entregar uma mão boa
    cor = melhor_cor(v, resto, sossegado) if treta.curinga(carta) else None
    return {"carta": carta, "cor": cor, "alvo": alvo_da_troca(v) if carta == "*T" else None}
