"""Regras da Treta em Família. Sem rede, sem relógio, sem textos de tela.

Carta: cor + face. Cores: V (vermelho), A (amarelo), G (verde), Z (azul), * (qualquer cor).
Faces: 0 a 9, S (soneca: pula o próximo), M (meia-volta), B (boleto: +2) e F (faxina: leva junto as
suas cartas da mesma cor). Com *: C (camaleão), V (visita surpresa: +4), H (chinelada: os outros
compram 1) e T (troca de marmita: troca a mão com alguém).
"""
import random

sorte = random.SystemRandom()
CORES = "VAGZ"
MAX_JOGADORES, MIN_JOGADORES = 6, 2
CARTAS_INICIAIS = 7
MULTA = 2  # quem esquece de avisar que está acabando
PENA = {"B": 2, "V": 4}
BARALHO = (
    [c + f for c in CORES for f in "0123456789123456789SSMMBBF"]
    + ["*C"] * 5 + ["*V"] * 3 + ["*H"] * 3 + ["*T"]
)


class ErroRegra(Exception):
    pass


def curinga(carta):
    return carta[0] == "*"


def compra_forcada(carta):
    """Quantas cartas o boleto ou a visita fazem o próximo comprar."""
    if carta == "*V":
        return PENA["V"]
    return PENA["B"] if carta[1] == "B" and not curinga(carta) else 0


def nova_rodada(jogadores, primeiro, acumula=True, baralho=None):
    if not MIN_JOGADORES <= jogadores <= MAX_JOGADORES:
        raise ErroRegra("A mesa precisa de 2 a 6 jogadores.")
    monte = list(baralho or sorte.sample(BARALHO, len(BARALHO)))
    maos = [[monte.pop() for _ in range(CARTAS_INICIAIS)] for _ in range(jogadores)]
    # A primeira carta da mesa é sempre um número: ninguém começa apanhando.
    i = next(i for i in range(len(monte) - 1, -1, -1) if monte[i][1].isdigit())
    virada = monte.pop(i)
    return {"maos": maos, "monte": monte, "descarte": [virada], "cor": virada[0], "vez": primeiro % jogadores, "sentido": 1,
            "pena": 0, "acumula": bool(acumula), "comprada": None, "gritou": [], "devendo": [], "vencedor": None, "passos": 0}


def topo(r):
    return r["descarte"][-1]


def combina(carta, cor, no_topo):
    return curinga(carta) or carta[0] == cor or (not curinga(no_topo) and carta[1] == no_topo[1])


def possiveis(r, lugar):
    """Cartas da mão deste lugar que valeriam agora, com repetições. Fora da vez, mostra o que valeria."""
    mao = r["maos"][lugar]
    if r["pena"]:
        # Boleto se paga com boleto ou visita; visita, só com outra visita.
        return [c for c in mao if (c == "*V" or (compra_forcada(c) and topo(r) != "*V"))]
    if r["comprada"] and r["vez"] == lugar:
        return [r["comprada"]] if combina(r["comprada"], r["cor"], topo(r)) else []
    return [c for c in mao if combina(c, r["cor"], topo(r))]


def seguinte(r, lugar, passos=1):
    return (lugar + r["sentido"] * passos) % len(r["maos"])


def repor_monte(r):
    if not r["monte"] and len(r["descarte"]) > 1:
        r["monte"], r["descarte"] = r["descarte"][:-1], r["descarte"][-1:]
        sorte.shuffle(r["monte"])
        r["embaralhou"] = True  # a mesa avisa e apaga a marca


def puxar(r, lugar, quantas):
    """Compra sem mexer na vez. Devolve quantas havia para comprar."""
    puxadas = []
    for _ in range(quantas):
        repor_monte(r)
        if not r["monte"]:
            break
        puxadas.append(r["monte"].pop())
    r["maos"][lugar] += puxadas
    conferir_devedores(r)
    return puxadas


def conferir_devedores(r):
    r["devendo"] = [i for i in r["devendo"] if len(r["maos"][i]) == 1]
    r["gritou"] = [i for i in r["gritou"] if len(r["maos"][i]) <= 2]


def passar_vez(r, para):
    r.update(vez=para, comprada=None, passos=r["passos"] + 1)
    r["devendo"] = [i for i in r["devendo"] if i != para]  # chegou a vez de novo sem ninguém reparar: escapou


def exigir_vez(r, lugar):
    if r["vencedor"] is not None:
        raise ErroRegra("A rodada já acabou.")
    if r["vez"] != lugar:
        raise ErroRegra("Ainda não é a sua vez.")


def jogar(r, lugar, carta, cor=None, alvo=None):
    """Joga e aplica o efeito. Devolve o que aconteceu, para a mesa contar a história."""
    exigir_vez(r, lugar)
    mao = r["maos"][lugar]
    if carta not in mao:
        raise ErroRegra("Essa carta não está na sua mão.")
    if carta not in possiveis(r, lugar):
        raise ErroRegra("Essa carta não combina com a mesa agora.")
    if curinga(carta) and cor not in tuple(CORES):
        raise ErroRegra("Escolha uma cor.")
    n = len(r["maos"])
    if carta == "*T" and len(mao) > 1 and (type(alvo) is not int or not 0 <= alvo < n or alvo == lugar):
        raise ErroRegra("Escolha com quem trocar de mão.")
    mao.remove(carta)
    evento = {"tipo": "carta", "lugar": lugar, "carta": carta, "cor": cor if curinga(carta) else carta[0],
              "alvo": None, "quantas": 0, "pena": 0, "faxina": 0, "compraram": []}
    if carta[1] == "F" and not curinga(carta):
        junto = [c for c in mao if c[0] == carta[0]]
        for c in junto:
            mao.remove(c)
        r["descarte"] += junto
        evento["faxina"] = len(junto)
    r["descarte"].append(carta)
    r["cor"] = evento["cor"]
    r["comprada"] = None
    if not mao:
        r.update(vencedor=lugar, pena=0, devendo=[], passos=r["passos"] + 1)
        return evento
    pulos = 1
    if compra_forcada(carta):
        vitima = seguinte(r, lugar)
        evento.update(alvo=vitima, quantas=compra_forcada(carta))
        if r["acumula"]:
            r["pena"] += compra_forcada(carta)
            evento["pena"] = r["pena"]
        else:
            evento["compraram"] = [[vitima, len(puxar(r, vitima, compra_forcada(carta)))]]
            pulos = 2
    elif carta == "*H":
        for i in range(1, n):
            outro = seguinte(r, lugar, i)
            evento["compraram"].append([outro, len(puxar(r, outro, 1))])
    elif carta == "*T":
        r["maos"][lugar], r["maos"][alvo] = r["maos"][alvo], r["maos"][lugar]
        evento["alvo"] = alvo
    elif not curinga(carta) and carta[1] == "S":
        evento["alvo"] = seguinte(r, lugar)
        pulos = 2
    elif not curinga(carta) and carta[1] == "M":
        r["sentido"] *= -1
        if n == 2:  # entre dois, a meia-volta devolve a vez
            evento["alvo"] = seguinte(r, lugar)
            pulos = 2
    avisado = lugar in r["gritou"]
    r["gritou"] = [i for i in r["gritou"] if i != lugar]
    passar_vez(r, seguinte(r, lugar, pulos))
    if len(r["maos"][lugar]) == 1 and not avisado and r["vez"] != lugar:
        r["devendo"].append(lugar)
    conferir_devedores(r)
    return evento


def comprar(r, lugar):
    """Paga a conta acumulada ou compra uma. Se a comprada servir, pode ser jogada na hora."""
    exigir_vez(r, lugar)
    if r["comprada"]:
        raise ErroRegra("Você já comprou. Jogue a carta ou passe a vez.")
    pena, r["pena"] = r["pena"], 0
    puxadas = puxar(r, lugar, pena or 1)
    if not pena and puxadas and combina(puxadas[0], r["cor"], topo(r)):
        r["comprada"] = puxadas[0]
        r["passos"] += 1
    else:
        passar_vez(r, seguinte(r, lugar))
    return {"tipo": "conta" if pena else "compra", "lugar": lugar, "compraram": [[lugar, len(puxadas)]]}


def passar(r, lugar):
    exigir_vez(r, lugar)
    if not r["comprada"]:
        raise ErroRegra("Compre uma carta antes de passar.")
    passar_vez(r, seguinte(r, lugar))
    return {"tipo": "passou", "lugar": lugar, "compraram": []}


def pode_gritar(r, lugar):
    if r["vencedor"] is not None or lugar in r["gritou"]:
        return False
    if lugar in r["devendo"]:
        return True
    return r["vez"] == lugar and len(r["maos"][lugar]) == 2 and bool(possiveis(r, lugar))


def gritar(r, lugar):
    if not pode_gritar(r, lugar):
        raise ErroRegra("Ainda não está acabando para você.")
    if lugar in r["devendo"]:
        r["devendo"].remove(lugar)
    else:
        r["gritou"].append(lugar)


def dedurar(r, delator, alvo):
    if r["vencedor"] is not None or alvo not in r["devendo"] or delator == alvo:
        raise ErroRegra("Tarde demais: já avisou ou escapou.")
    r["devendo"].remove(alvo)
    return len(puxar(r, alvo, MULTA))


def sentar(r):
    """Alguém chegou no meio da rodada: entra no fim da roda com a mão cheia."""
    if len(r["maos"]) >= MAX_JOGADORES:
        raise ErroRegra("A mesa já está cheia.")
    r["maos"].append([])
    puxar(r, len(r["maos"]) - 1, CARTAS_INICIAIS)
