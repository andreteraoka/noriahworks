"""Cabeça dos robôs: escolhe carta, cor e com quem trocar de mão.

O robô só usa o que uma pessoa no lugar dele saberia: as próprias cartas, a mesa, quantas cartas cada
um tem e as cores que os outros não tinham quando compraram. ``ponto_de_vista`` é a única função que
lê a rodada completa.
"""
import random
from collections import Counter

import treta

sorte = random.SystemRandom()
# Nota de base de cada carta especial: quanto vale gastá-la agora (número alto) ou guardar (baixo).
GUARDAR = {"*C": -7, "*V": -8, "*H": -4, "*T": -6}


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


def nota(v, carta, ousadia):
    """Quanto vale jogar esta carta agora."""
    resto = list(v["mao"])
    resto.remove(carta)
    if not resto:
        return 1000
    n = len(v["quantas"])
    perto = v["quantas"][proximo(v)]
    menor = min(q for i, q in enumerate(v["quantas"]) if i != v["eu"])
    perigo = 9 if perto == 1 else 5 if perto == 2 else 1 if perto == 3 else 0
    face = carta[1]
    if treta.curinga(carta):
        cor = melhor_cor(v, resto)
        total = GUARDAR[carta] + (4 if len(resto) <= 2 else 0)
        if carta == "*V":
            total += perigo * 1.4 + 3 * ousadia
        elif carta == "*H":
            total += (6 if menor <= 2 else 1) + 3 * ousadia + n * .4
        elif carta == "*T":
            total += 2.2 * (len(resto) - menor)  # só compensa se a outra mão for bem menor
            if len(resto) <= menor:
                return -60  # trocar para pior é o último recurso
        else:
            total += perigo * .3
    else:
        cor = carta[0]
        total = 0
        if face == "F":
            total += 3 * sum(c[0] == cor for c in resto) - 2.5
        elif face == "B":
            total += 1.5 + perigo * 1.2 + 2.5 * ousadia
        elif face == "S":
            total += 1.5 + perigo + ousadia
        elif face == "M":
            anterior = v["quantas"][proximo(v, -1)]
            total += 1.5 + perigo - (5 if anterior == 1 and n > 2 else 0) + ousadia
        else:
            total += int(face) * .05
    # Continuar com carta para jogar depois vale muito; e cor que falta ao próximo, um pouco.
    total += 1.1 * sum(c[0] == cor for c in resto) + .5 * sum(treta.curinga(c) for c in resto)
    if cor in v["faltas"].get(proximo(v), ""):
        total += .5 + perigo * .3
    return total


def jogada(v, ousadia=.5, caos=0.0, sossegado=False):
    """Devolve {"carta", "cor", "alvo"}; carta None quer dizer comprar (ou passar, se já comprou)."""
    opcoes = sorted(set(v["possiveis"]))
    if not opcoes:
        return {"carta": None, "cor": None, "alvo": None}
    if sossegado:
        # Para aprender: joga simples e só ataca quando não tem outra saída.
        numeros = [c for c in opcoes if c[1].isdigit()]
        carta = sorte.choice(numeros or [c for c in opcoes if not treta.curinga(c)] or opcoes)
    elif len(v["mao"]) > 2 and sorte.random() < caos * .3:
        carta = sorte.choice([c for c in opcoes if nota(v, c, ousadia) > -20] or opcoes)
    else:
        carta = max(opcoes, key=lambda c: nota(v, c, ousadia))
    resto = list(v["mao"])
    resto.remove(carta)
    if carta == "*T" and resto and len(resto) < min(q for i, q in enumerate(v["quantas"]) if i != v["eu"]) and not v["pena"]:
        return {"carta": None, "cor": None, "alvo": None}  # melhor comprar do que entregar uma mão boa
    cor = melhor_cor(v, resto, sossegado) if treta.curinga(carta) else None
    return {"carta": carta, "cor": cor, "alvo": alvo_da_troca(v) if carta == "*T" else None}
