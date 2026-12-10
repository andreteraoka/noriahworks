"""RP Jogo de Imóveis: jogo de compra e venda de bairros de São José do Rio Preto.

Servidor HTTP sem dependências externas (Python 3.12). Guarda as salas em memória e
grava uma cópia em JSON no diretório de dados para retomar após reinícios. Os
aparelhos acompanham a sala por long polling em ``api/salas/<código>/estado``.

Bairros, tabuleiro, regras e notícias vêm de ``cidade/rio-preto.json`` (formato em
``cidade/esquema.json``, validado por ``cidade.py``).
"""
import json
import os
import re
import secrets
import threading
import time
import traceback
import unicodedata
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import cidade as modulo_cidade

VERSAO = "1.6.1"
HOST = os.environ.get("RPI_HOST", "127.0.0.1")
PORTA = int(os.environ.get("RPI_PORT", "8030"))
REVISAO = os.environ.get("RPI_REVISION", "")
DADOS = Path(os.environ.get("RPI_DATA_DIR", Path(__file__).with_name("dados")))
WEB = Path(__file__).with_name("web").resolve()
ARQUIVO_CIDADE = Path(os.environ.get("RPI_CIDADE", modulo_cidade.PASTA / "rio-preto.json"))
PREFIXO = "/rp-jogo-de-imoveis"

MIN_JOGADORES = 2
MAX_JOGADORES = 6  # contando o organizador, se ele jogar
MAX_PEDIDOS = 16
MAX_SALAS = 60
SALAS_POR_IP_HORA = 20
VALIDADE_SALA = 12 * 3600
ESPERA_MAXIMA = 25  # segundos de long polling
MAX_ESPERANDO = 400
RODADAS = (12, 16, 24, 30, 40)
RODADAS_PADRAO = 24
MAX_PROPOSTAS = 12
# Quem tem pelo menos 2 bairros do mesmo grupo pode, na vez dele e antes de jogar os dados,
# fazer uma melhoria num deles (uma por vez), sem precisar cair no bairro.
BAIRROS_PARA_MELHORAR = 2
# Personagens dos jogadores: cada um tem a sua cor e a sua figura em web/personagens/<id>.webp.
PERSONAGENS = {
    "salim": {"nome": "Vovô Salim", "cor": "#f4a300"},
    "arlete": {"nome": "Madame Arlete", "cor": "#8e44ad"},
    "manoel": {"nome": "Manoel Portuga", "cor": "#e63946"},
    "enzo": {"nome": "Enzo Z", "cor": "#ff7ab6"},
    "mortgage": {"nome": "Almofadinha", "cor": "#2a7de1"},
    "rafinha": {"nome": "Rafinha", "cor": "#2a9d5c"},
}
# Personagens que saíram do jogo: quem estava com eles numa sala salva passa para o substituto.
SUBSTITUTOS = {"citrico": ("rafinha", "Lavador Cítrico")}
ALFABETO_CODIGO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

CIDADE = modulo_cidade.carregar(ARQUIVO_CIDADE)
REGRAS = CIDADE["regras"]
MOEDA = CIDADE["moeda"]
GRUPOS = {g["id"]: g for g in CIDADE["grupos"]}
BAIRROS = {b["id"]: b for b in CIDADE["bairros"]}
ESPECIAIS = {e["id"]: e for e in CIDADE["especiais"]}
# Álbum de cartões-postais: lugares famosos de Rio Preto, com imagem em web/lugares/<id>.webp.
LUGARES = [
    {campo: lugar[campo] for campo in ("id", "nome", "local", "texto", "fontes")}
    for lugar in json.loads((modulo_cidade.PASTA / "lugares.json").read_text("utf-8"))
    if (WEB / "lugares" / f"{lugar['id']}.webp").is_file()
]
TABULEIRO = CIDADE["tabuleiro"]
EVENTOS = {e["id"]: e for e in CIDADE["eventos"]}
CARTAS = {c["id"]: c for c in CIDADE.get("cartas", [])}
IPTU_PERCENTUAL = 10  # opção de IPTU: 10% do patrimônio
DUPLA_JOGA_DE_NOVO = True  # dados iguais: joga de novo (uma vez por vez)
# A ficha anda na tela depois dos dados (web/app.js: ESPERA_DADOS_MS, PASSO_MS, PAUSA_CARTA_MS, PASSO_CARTA_MS,
# SEGURA_MS). Ninguém joga os dados antes de a ficha anterior chegar; assim a fila não embola.
ESPERAR_CAMINHADA = True
ROBO_PENSA = 1.6  # segundos que o robô espera antes de cada jogada, para todo mundo acompanhar
ROBO_RESPONDE = 4.0  # segundos até o robô responder uma proposta de troca
LEITURA_NOTICIA = 7.0  # segundos para todo mundo ler uma notícia antes dos próximos dados
AVISO_DUPLA = 2.5  # aviso "dados iguais: joga de novo" antes do segundo lance
# Sorteio da ordem na tela (web/app.js, mostrarSorteio): cada lance, cada aviso de empate e a ordem final.
SORTEIO_LANCE, SORTEIO_EMPATE, SORTEIO_FINAL = 0.9, 2.2, 4.5
AVISO_VENDA = 8.7  # aviso do aluguel (3,2 s) e depois "faltou dinheiro: o banco comprou o bairro" (5,5 s)
GUARDADAS = {"vale_aluguel": "🎟️ vale-aluguel", "isencao_iptu": "🎟️ isenção de IPTU"}
DO_GRUPO = {gid: [b for b in BAIRROS if BAIRROS[b]["grupo"] == gid] for gid in GRUPOS}
CASAS = len(TABULEIRO)

sorte = secrets.SystemRandom()
condicao = threading.Condition()
salas: dict[str, dict] = {}
criacoes_por_ip: dict[str, list[float]] = {}
estado_global = {"sujo": False, "esperando": 0}
encerradas: dict[str, float] = {}  # código -> quando o organizador fechou a sala
SALA_ENCERRADA = "Esta sala foi encerrada pelo organizador."


class ErroJogo(Exception):
    def __init__(self, mensagem, status=HTTPStatus.BAD_REQUEST):
        super().__init__(mensagem)
        self.status = status


def rolar():
    """Dois dados de seis faces. Separado para os testes poderem fixar o resultado."""
    return sorte.randint(1, 6), sorte.randint(1, 6)


def dinheiro(valor):
    sinal = "-" if valor < 0 else ""
    return f"{sinal}{MOEDA} {abs(valor):,}".replace(",", ".")


# ---------------------------------------------------------------- utilidades

def normalizar_nome(nome):
    nome = unicodedata.normalize("NFC", str(nome or ""))
    nome = "".join(ch for ch in nome if unicodedata.category(ch)[0] != "C")
    nome = re.sub(r"\s+", " ", nome).strip()
    if not 1 <= len(nome) <= 20:
        raise ErroJogo("Use um nome de 1 a 20 caracteres.")
    return nome


def chave_nome(nome):
    base = unicodedata.normalize("NFD", nome.casefold())
    return "".join(ch for ch in base if not unicodedata.combining(ch))


def validar_dispositivo(valor):
    valor = str(valor or "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{16,64}", valor):
        raise ErroJogo("Aparelho não identificado. Recarregue a página.")
    return valor


def token_confere(token, certo):
    """Compara o token do organizador sem quebrar com texto estranho (acentos, números, listas)."""
    if not isinstance(token, str) or not token:
        return False
    return secrets.compare_digest(token.encode("utf-8", "replace"), certo.encode("utf-8"))


def nomes(lista):
    lista = [j["nome"] for j in lista]
    if len(lista) == 1:
        return lista[0]
    return ", ".join(lista[:-1]) + " e " + lista[-1]


def em_jogo(sala):
    return [j for j in sala["jogadores"] if j["status"] == "liberado"]


def novo_id(sala):
    sala["seq"] += 1
    return sala["seq"]


def registrar(sala, texto, tipo="info"):
    sala["feed"].append({"id": novo_id(sala), "texto": texto, "tipo": tipo, "t": int(time.time())})
    del sala["feed"][:-50]


def alterar(sala):
    sala["versao"] += 1
    sala["atualizada"] = time.time()
    estado_global["sujo"] = True
    condicao.notify_all()


def por_id(sala, jid):
    return next((j for j in sala["jogadores"] if j["id"] == jid), None)


# ---------------------------------------------------------------- valores

def valor_bairro(sala, bid):
    """Preço atual do bairro: preço de tabela × valorização (em %)."""
    return max(1, round(BAIRROS[bid]["preco"] * sala["valor"][bid] / 100))


def dono_do_grupo(sala, gid):
    donos = {sala["imoveis"].get(b, {}).get("dono") for b in DO_GRUPO[gid]}
    return donos.pop() if len(donos) == 1 else None


def aluguel(sala, bid):
    imovel = sala["imoveis"][bid]
    bairro = BAIRROS[bid]
    valor = bairro["aluguel"] * sala["valor"][bid] / 100 * REGRAS["multiplicador_aluguel"][imovel["nivel"]]
    if imovel["nivel"] == 0 and dono_do_grupo(sala, bairro["grupo"]) == imovel["dono"]:
        valor *= 2
    return max(1, round(valor))


def bairros_de(sala, jogador):
    return [b for b in TABULEIRO if b in BAIRROS and sala["imoveis"].get(b, {}).get("dono") == jogador["id"]]


def patrimonio(sala, jogador):
    total = jogador["dinheiro"]
    for bid in bairros_de(sala, jogador):
        total += valor_bairro(sala, bid) + sala["imoveis"][bid]["nivel"] * BAIRROS[bid]["melhoria"]
    return total


def ranking(sala):
    lista = []
    jogadores = em_jogo(sala)
    valores = {j["id"]: patrimonio(sala, j) for j in jogadores}
    for j in sorted(jogadores, key=lambda j: (-valores[j["id"]], -j["dinheiro"], j["id"])):
        lista.append({
            "id": j["id"],
            "nome": j["nome"],
            "cor": j["cor"],
            "personagem": j.get("personagem"),
            "posicao": 1 + sum(v > valores[j["id"]] for v in valores.values()),
            "patrimonio": valores[j["id"]],
            "dinheiro": j["dinheiro"],
            "bairros": len(bairros_de(sala, j)),
            "organizador": j.get("organizador", False),
        })
    return lista


# ---------------------------------------------------------------- dinheiro e dívidas

def receber(jogador, valor):
    jogador["dinheiro"] += valor


def pagar(sala, jogador, valor, credor=None):
    """Tira ``valor`` do jogador. Sem dinheiro, ele vende bairros ao banco pela metade.

    Se nem assim alcançar, paga o que tem e recomeça do zero (ninguém sai do jogo).
    Devolve quanto foi pago de fato; o credor, se houver, recebe esse valor.
    """
    jogador["dinheiro"] -= valor
    if jogador["dinheiro"] < 0:
        vender_para_quitar(sala, jogador)
    pago = valor
    if jogador["dinheiro"] < 0:
        pago = valor + jogador["dinheiro"]
        registrar(sala, f"{jogador['nome']} ficou sem nada e recomeça do zero. Ainda dá para virar!", "ruim")
        aviso_de_venda(sala, {"tipo": "zerou", "jogador": jogador["id"], "falta": -jogador["dinheiro"], "bairros": []})
        jogador["dinheiro"] = 0
    if credor is not None:
        receber(credor, pago)
    return pago


def aviso_de_venda(sala, item):
    """Guarda o que o banco comprou de quem ficou sem dinheiro, para a tela explicar com animação."""
    sala["venda_n"] = sala.get("venda_n", 0) + 1
    item["n"] = sala["venda_n"]
    sala.setdefault("vendas", []).append(item)
    del sala["vendas"][:-8]


def vender_para_quitar(sala, jogador):
    falta = -jogador["dinheiro"]
    vendidos = []
    while jogador["dinheiro"] < 0:
        meus = bairros_de(sala, jogador)
        if not meus:
            break
        bid = min(meus, key=lambda b: (valor_bairro(sala, b), b))
        nivel = sala["imoveis"][bid]["nivel"]
        venda = (valor_bairro(sala, bid) + nivel * BAIRROS[bid]["melhoria"]) // 2
        del sala["imoveis"][bid]
        jogador["dinheiro"] += venda
        cancelar_propostas_com(sala, bid)
        vendidos.append({"bairro": bid, "nivel": nivel, "valor": venda})
        registrar(sala, f"{jogador['nome']} vendeu {BAIRROS[bid]['nome']} ao banco por {dinheiro(venda)} para pagar as contas.", "ruim")
    if vendidos:
        aviso_de_venda(sala, {"tipo": "venda", "jogador": jogador["id"], "falta": falta, "bairros": vendidos})


# ---------------------------------------------------------------- notícias

def mudar_valor(sala, bid, pontos):
    sala["valor"][bid] = max(REGRAS["valorizacao_minima"], min(REGRAS["valorizacao_maxima"], sala["valor"][bid] + pontos))


def sortear_evento(sala, so_bairros=False):
    """Tira a próxima notícia do baralho da sala, que é reembaralhado quando acaba."""
    for _ in range(2):
        for n, eid in enumerate(sala["baralho"]):
            if eid in EVENTOS and (not so_bairros or EVENTOS[eid]["efeito"]["valorizacao"] or EVENTOS[eid]["efeito"].get("dono_paga")):
                return EVENTOS[sala["baralho"].pop(n)]
        sala["baralho"] = list(EVENTOS)
        sorte.shuffle(sala["baralho"])
    raise RuntimeError("Sem notícias no arquivo da cidade.")


def figura_da(evento):
    """A figurinha da notícia, se o desenho existir em web/noticias/."""
    figura = evento.get("figura")
    return figura if figura and (WEB / "noticias" / f"{figura}.webp").is_file() else None


def aplicar_evento(sala, evento, jogador=None):
    alvo, efeito = evento["alvo"], evento["efeito"]
    tipo, texto, afetados, detalhe = alvo["tipo"], evento["texto"], [], ""
    dono_paga = efeito.get("dono_paga", 0)
    if tipo == "bairro":
        afetados = [alvo["id"]]
    elif tipo == "grupo":
        afetados = DO_GRUPO[alvo["id"]]
    elif tipo == "bairro_sorteado":
        # Quando o dono paga, a notícia cai num bairro que tem dono (se houver algum).
        com_dono = [b for b in BAIRROS if b in sala["imoveis"]] if dono_paga else []
        afetados = [sorte.choice(com_dono or list(BAIRROS))]
        texto = texto.replace("{bairro}", BAIRROS[afetados[0]]["nome"])
    elif tipo == "grupo_sorteado":
        gid = sorte.choice(list(GRUPOS))
        afetados = DO_GRUPO[gid]
        texto = texto.replace("{grupo}", GRUPOS[gid]["nome"])
    elif tipo == "todos_bairros":
        afetados = list(BAIRROS)
    pontos = efeito["valorizacao"]
    if afetados:
        for bid in afetados:
            mudar_valor(sala, bid, pontos)
        onde = BAIRROS[afetados[0]]["nome"] if len(afetados) == 1 else (
            "todos os bairros" if len(afetados) == len(BAIRROS) else ", ".join(BAIRROS[b]["nome"] for b in afetados))
        partes = []
        if pontos:
            partes.append(f"▲ {onde} {'ficou' if len(afetados) == 1 else 'ficaram'} {pontos}% mais caro{'' if len(afetados) == 1 else 's'}" if pontos > 0
                          else f"▼ {onde} {'ficou' if len(afetados) == 1 else 'ficaram'} {-pontos}% mais barato{'' if len(afetados) == 1 else 's'}")
        if dono_paga:
            # Cada dono de bairro atingido paga uma vez; o dinheiro vai para a Represa.
            donos = [por_id(sala, d) for d in dict.fromkeys(sala["imoveis"][b]["dono"] for b in afetados if b in sala["imoveis"])]
            donos = [d for d in donos if d]
            for d in donos:
                pago = para_o_pote(sala, d, dono_paga)
                partes.append(f"{d['nome']} paga {dinheiro(pago)} 🌳")
            if not donos:
                partes.append(f"{onde} ainda não tem dono: ninguém paga" if len(afetados) == 1 else "Ninguém tem bairro lá: ninguém paga")
        detalhe = " · ".join(partes)
        bom = pontos > 0 and not dono_paga
    else:
        quem = em_jogo(sala) if tipo == "todos_jogadores" else [jogador] if jogador else []
        partes = []
        for j in quem:
            valor = efeito["dinheiro"] + efeito["dinheiro_por_bairro"] * len(bairros_de(sala, j))
            if valor > 0:
                receber(j, valor)
            elif valor < 0:
                valor = -pagar(sala, j, -valor)
            partes.append((j, valor))
        bom = efeito["dinheiro"] + efeito["dinheiro_por_bairro"] > 0
        if tipo == "todos_jogadores":
            detalhe = f"Todos {'recebem' if bom else 'pagam'} {dinheiro(abs(efeito['dinheiro']))}"
        elif partes:
            j, valor = partes[0]
            detalhe = f"{j['nome']} {'recebe' if valor >= 0 else 'paga'} {dinheiro(abs(valor))}"
    sala["noticia_n"] += 1
    sala["noticia"] = {
        "n": sala["noticia_n"], "titulo": evento["titulo"], "texto": texto, "detalhe": detalhe,
        "bom": bom, "bairros": afetados, "rodada": sala["rodada"], "figura": figura_da(evento),
    }
    registrar(sala, f"📰 {evento['titulo']}: {texto} ({detalhe}).", "bom" if bom else "ruim")


# ---------------------------------------------------------------- partida

def da_vez(sala):
    if sala["fase"] != "jogando" or not sala["ordem"]:
        return None
    return por_id(sala, sala["ordem"][sala["vez"] % len(sala["ordem"])])


def preparar_jogador(jogador):
    jogador.update(dinheiro=REGRAS["dinheiro_inicial"], posicao=0, cor=PERSONAGENS[jogador["personagem"]]["cor"], cartas=[])


def personagens_ocupados(sala, exceto=None):
    return {j.get("personagem") for j in sala["jogadores"] if j is not exceto and j["status"] != "recusado"}


def personagem_livre(sala, pedido=None, exceto=None):
    """O personagem pedido, se estiver livre; senão o primeiro livre (ou None, se todos tiverem dono)."""
    ocupados = personagens_ocupados(sala, exceto)
    if isinstance(pedido, str) and pedido in PERSONAGENS and pedido not in ocupados:
        return pedido
    return next((p for p in PERSONAGENS if p not in ocupados), None)


def escolher_personagem(sala, jogador, pedido):
    if not isinstance(pedido, str) or pedido not in PERSONAGENS:
        raise ErroJogo("Personagem inválido.")
    if sala["fase"] == "jogando" and jogador["id"] in sala["ordem"]:
        raise ErroJogo("Troque de personagem entre uma partida e outra.", HTTPStatus.CONFLICT)
    if pedido != jogador.get("personagem") and pedido in personagens_ocupados(sala, jogador):
        raise ErroJogo(f"{PERSONAGENS[pedido]['nome']} já tem dono. Escolha outro.", HTTPStatus.CONFLICT)
    jogador["personagem"] = pedido


def garantir_personagens(sala):
    """Quem joga precisa de um personagem só seu (salas antigas ou pedidos que ficaram sem)."""
    usados = set()
    for jogador in em_jogo(sala):
        atual = jogador.get("personagem")
        if atual not in PERSONAGENS or atual in usados:
            atual = next(p for p in PERSONAGENS if p not in usados)
            for outro in sala["jogadores"]:  # quem ainda espera libera o personagem
                if outro is not jogador and outro.get("personagem") == atual and outro not in em_jogo(sala):
                    outro["personagem"] = None
            jogador["personagem"] = atual
        usados.add(atual)


def iniciar_partida(sala):
    jogadores = em_jogo(sala)
    if len(jogadores) < MIN_JOGADORES:
        raise ErroJogo(f"São precisos pelo menos {MIN_JOGADORES} jogadores.", HTTPStatus.CONFLICT)
    garantir_personagens(sala)
    jogadores, sorteio = sortear_ordem(jogadores)
    for jogador in jogadores:
        preparar_jogador(jogador)
    sala.update(
        fase="jogando", ordem=[j["id"] for j in jogadores], vez=0, rodada=1, etapa="rolar", pendente=None,
        imoveis={}, valor={b: 100 for b in BAIRROS}, propostas=[], lance=None, noticia=None, melhorou_na_vez=False,
        pote=0, de_novo=False, jogou_de_novo=False, vendas=[], livre_em=0, noticia_da_rodada=False,
    )
    sala["baralho"] = list(EVENTOS)
    sorte.shuffle(sala["baralho"])
    sala["cartas"] = list(CARTAS)
    sorte.shuffle(sala["cartas"])
    sala["sorteio"] = dict(sorteio, n=sala["partida"])
    registrar(sala, f"Partida {sala['partida']} começou! {sala['config']['rodadas']} rodadas.")
    for rodada in sorteio["rodadas"]:
        lances = ", ".join(f"{por_id(sala, l['id'])['nome']} {l['dados'][0]} + {l['dados'][1]}" for l in rodada["lances"])
        registrar(sala, f"🎲 {'Desempate' if rodada['desempate'] else 'Sorteio da ordem'}: {lances}.", "dados")
    registrar(sala, f"🍀 {jogadores[0]['nome']} tirou mais e começa! Ordem: {nomes(jogadores)}.", "bom")
    if ESPERAR_CAMINHADA:  # todos veem o sorteio na tela antes do primeiro lance
        lances = sum(len(r["lances"]) for r in sorteio["rodadas"])
        sala["livre_em"] = time.time() + 0.8 + lances * SORTEIO_LANCE + (len(sorteio["rodadas"]) - 1) * SORTEIO_EMPATE + SORTEIO_FINAL
    registrar(sala, f"Vez de {jogadores[0]['nome']}.", "vez")


def sortear_ordem(jogadores):
    """Cada um joga os dois dados; quem tira mais começa. Empate: só os empatados jogam de novo
    (quantas vezes for preciso), e o desempate decide a ordem entre eles."""
    rodadas = []

    def ordenar(grupo, desempate, profundidade=0):
        if profundidade > 6:  # dados viciados (só nos testes): o resto vai na ordem sorteada
            grupo = grupo[:]
            sorte.shuffle(grupo)
            return grupo
        lances = {j["id"]: rolar() for j in grupo}
        rodadas.append({"desempate": desempate, "lances": [{"id": j["id"], "dados": list(lances[j["id"]])} for j in grupo]})
        ordem = []
        for soma in sorted({sum(d) for d in lances.values()}, reverse=True):
            mesmos = [j for j in grupo if sum(lances[j["id"]]) == soma]
            ordem += mesmos if len(mesmos) == 1 else ordenar(mesmos, True, profundidade + 1)
        return ordem

    ordem = ordenar(list(jogadores), False)
    return ordem, {"rodadas": rodadas, "ordem": [j["id"] for j in ordem]}


def mover(sala, jogador, passos):
    origem = jogador["posicao"]
    destino = (origem + passos) % CASAS
    if origem + passos >= CASAS:
        receber(jogador, REGRAS["salario"])
        registrar(sala, f"{jogador['nome']} passou pela Saída e recebeu {dinheiro(REGRAS['salario'])}.", "bom")
    jogador["posicao"] = destino
    return destino


def jogar_dados(sala, jogador):
    if sala["fase"] != "jogando":
        raise ErroJogo("A partida não está em andamento.", HTTPStatus.CONFLICT)
    if da_vez(sala) is not jogador:
        raise ErroJogo("Não é a sua vez.", HTTPStatus.CONFLICT)
    if sala["etapa"] != "rolar":
        raise ErroJogo("Você já jogou os dados. Decida a compra.", HTTPStatus.CONFLICT)
    if ESPERAR_CAMINHADA and (time.time() < sala.get("livre_em", 0) - 0.4 or sala.get("noticia_da_rodada")):
        anterior = por_id(sala, (sala.get("lance") or {}).get("jogador"))
        if not sala.get("lance"):
            raise ErroJogo("Espere o sorteio da ordem terminar na tela 🎲", HTTPStatus.CONFLICT)
        raise ErroJogo(f"Espere a jogada de {anterior['nome'] if anterior else 'quem jogou'} terminar na tela "
                       "(e todo mundo ler a notícia).", HTTPStatus.CONFLICT)
    d1, d2 = rolar()
    origem = jogador["posicao"]
    destino = mover(sala, jogador, d1 + d2)
    sala["lance_n"] += 1
    # "resultado" conta o que aconteceu na chegada (aluguel, IPTU), para a tela mostrar depois da caminhada.
    # Dados iguais: joga de novo, uma vez por vez.
    dupla = DUPLA_JOGA_DE_NOVO and d1 == d2 and not sala.get("jogou_de_novo")
    sala["de_novo"] = dupla
    sala["lance"] = {"n": sala["lance_n"], "jogador": jogador["id"], "dados": [d1, d2], "de": origem, "para": destino,
                     "salario": origem + d1 + d2 >= CASAS, "resultado": None, "dupla": dupla}
    casa = TABULEIRO[destino]
    nome_casa = BAIRROS[casa]["nome"] if casa in BAIRROS else ESPECIAIS[casa]["nome"]
    registrar(sala, f"🎲 {jogador['nome']} tirou {d1} + {d2} e foi para {nome_casa}.", "dados")
    noticia_antes, venda_antes = sala["noticia_n"], sala.get("venda_n", 0)
    resolver_casa(sala, jogador, casa)
    sala["livre_em"] = time.time() + duracao_da_caminhada(sala["lance"]) + tempo_de_aviso(sala, noticia_antes, venda_antes)


def tempo_de_aviso(sala, noticia_antes, venda_antes):
    """Tempo extra para ler a notícia (não a carta, que já tem pausa) e ver as vendas ao banco."""
    extra = 0.0
    if sala["noticia_n"] != noticia_antes and sala["noticia"] and not sala["noticia"].get("carta"):
        extra += LEITURA_NOTICIA
    extra += AVISO_VENDA * len({v["jogador"] for v in sala.get("vendas", []) if v["n"] > venda_antes})
    if sala["lance"].get("dupla"):
        extra += AVISO_DUPLA
    return extra


def duracao_da_caminhada(lance):
    """Quanto tempo (s) a tela leva para mostrar o lance: dados, passos, carta e a chegada."""
    passos = (lance["para"] - lance["de"]) % CASAS
    extra = abs(lance.get("carta_passos", 0))
    return 1.1 + passos * 0.23 + (5.0 + extra * 0.2 if extra else 0) + 0.9


def resolver_casa(sala, jogador, casa, profundidade=0):
    if casa in BAIRROS:
        imovel = sala["imoveis"].get(casa)
        if not imovel:
            preco = valor_bairro(sala, casa)
            if jogador["dinheiro"] >= preco:
                sala["etapa"], sala["pendente"] = "comprar", {"bairro": casa, "valor": preco}
                return
            registrar(sala, f"{jogador['nome']} não tem {dinheiro(preco)} para comprar {BAIRROS[casa]['nome']}.")
            if sala.get("lance") and sala["lance"].get("jogador") == jogador["id"]:
                sala["lance"]["resultado"] = {"tipo": "sem_dinheiro", "valor": preco, "bairro": casa}
        elif imovel["dono"] == jogador["id"]:
            custo = BAIRROS[casa]["melhoria"]
            if imovel["nivel"] < REGRAS["max_melhorias"] and jogador["dinheiro"] >= custo:
                sala["etapa"], sala["pendente"] = "melhorar", {"bairro": casa, "valor": custo}
                return
        else:
            dono = por_id(sala, imovel["dono"])
            valor = aluguel(sala, casa)
            if usar_carta(jogador, "vale_aluguel"):
                sala["lance"]["resultado"] = {"tipo": "vale", "valor": valor, "dono": dono["id"], "bairro": casa}
                registrar(sala, f"🎟️ {jogador['nome']} usou o vale-aluguel em {BAIRROS[casa]['nome']} e não pagou {dinheiro(valor)} a {dono['nome']}.", "bom")
            else:
                pago = pagar(sala, jogador, valor, dono)
                sala["lance"]["resultado"] = {"tipo": "aluguel", "valor": pago, "dono": dono["id"], "bairro": casa}
                registrar(sala, f"{jogador['nome']} pagou {dinheiro(pago)} de aluguel a {dono['nome']} em {BAIRROS[casa]['nome']}.", "aluguel")
    else:
        tipo = ESPECIAIS[casa]["tipo"]
        if tipo == "noticia":
            aplicar_evento(sala, sortear_evento(sala), jogador)
        elif tipo == "carta":
            andou = aplicar_carta(sala, sortear_carta(sala), jogador)
            if andou and profundidade < 2:
                return resolver_casa(sala, jogador, TABULEIRO[jogador["posicao"]], profundidade + 1)
        elif tipo == "imposto":
            if oferecer_iptu(sala, jogador):
                return
        elif tipo == "descanso":
            pote = sala.get("pote", 0)
            if pote:
                receber(jogador, pote)
                sala["pote"] = 0
                sala["lance"]["resultado"] = {"tipo": "pote", "valor": pote}
                registrar(sala, f"💰 {jogador['nome']} chegou na {ESPECIAIS[casa]['nome']} e levou {dinheiro(pote)} do IPTU e das multas!", "bom")
            else:
                registrar(sala, f"{jogador['nome']} foi passear na {ESPECIAIS[casa]['nome']}.")
    encerrar_vez(sala)


# ---------------------------------------------------------------- IPTU, cartas e Represa

def usar_carta(jogador, carta):
    cartas = jogador.setdefault("cartas", [])
    if carta in cartas:
        cartas.remove(carta)
        return True
    return False


def para_o_pote(sala, jogador, valor):
    """Multas e IPTU: o dinheiro fica na Represa para quem parar lá."""
    pago = pagar(sala, jogador, valor)
    sala["pote"] = sala.get("pote", 0) + pago
    return pago


def iptu_por_imovel(sala, jogador):
    meus = bairros_de(sala, jogador)
    return len(meus) * REGRAS["imposto_por_bairro"] + sum(sala["imoveis"][b]["nivel"] for b in meus) * REGRAS["imposto_por_melhoria"]


def oferecer_iptu(sala, jogador):
    """Casa do IPTU. Devolve True se o jogador precisa escolher como pagar."""
    por_imovel = iptu_por_imovel(sala, jogador)
    if not por_imovel:
        registrar(sala, f"{jogador['nome']} não tem imóveis: nada de IPTU.")
        return False
    if usar_carta(jogador, "isencao_iptu"):
        sala["lance"]["resultado"] = {"tipo": "isencao", "valor": por_imovel}
        registrar(sala, f"🎟️ {jogador['nome']} usou a isenção e não pagou o IPTU.", "bom")
        return False
    opcoes = {"imovel": por_imovel, "percentual": max(10, round(patrimonio(sala, jogador) * IPTU_PERCENTUAL / 100)),
              "recurso": 2 * por_imovel}
    sala["etapa"], sala["pendente"] = "iptu", {"opcoes": opcoes}
    return True


def decidir_iptu(sala, jogador, opcao):
    if da_vez(sala) is not jogador or sala["etapa"] != "iptu":
        raise ErroJogo("Não há IPTU para você agora.", HTTPStatus.CONFLICT)
    opcoes = sala["pendente"]["opcoes"]
    if opcao not in opcoes:
        raise ErroJogo("Escolha uma das opções do IPTU.")
    if opcao == "recurso":
        # Recorrer na prefeitura: metade das vezes fica isento; na outra metade paga o dobro.
        if sorte.random() < 0.5:
            sala["lance"]["resultado"] = {"tipo": "recurso", "ganhou": True, "valor": 0}
            registrar(sala, f"⚖️ {jogador['nome']} arriscou no IPTU e se deu bem: não paga nada!", "bom")
        else:
            pago = para_o_pote(sala, jogador, opcoes["recurso"])
            sala["lance"]["resultado"] = {"tipo": "recurso", "ganhou": False, "valor": pago}
            registrar(sala, f"⚖️ {jogador['nome']} arriscou no IPTU e não deu: pagou {dinheiro(pago)}, o dobro.", "ruim")
    else:
        pago = para_o_pote(sala, jogador, opcoes[opcao])
        como = "pelos bairros" if opcao == "imovel" else f"{IPTU_PERCENTUAL}% de tudo que tem"
        sala["lance"]["resultado"] = {"tipo": "iptu", "valor": pago, "opcao": opcao}
        registrar(sala, f"🧾 {jogador['nome']} pagou {dinheiro(pago)} de IPTU ({como}).", "ruim")
    encerrar_vez(sala)


def sortear_carta(sala):
    if not sala.get("cartas"):
        sala["cartas"] = list(CARTAS)
        sorte.shuffle(sala["cartas"])
    return CARTAS[sala["cartas"].pop()]


def aplicar_carta(sala, carta, jogador):
    """Aplica uma carta de Imprevisto. Devolve True se o jogador mudou de casa."""
    acao, valor = carta["acao"], carta["acao"].get("valor", 0)
    tipo, detalhe, bom, andou = acao["tipo"], "", True, False
    afetados = []
    if tipo == "dinheiro":
        if valor >= 0:
            receber(jogador, valor)
        else:
            valor = -pagar(sala, jogador, -valor)
        detalhe, bom = f"{jogador['nome']} {'recebe' if valor >= 0 else 'paga'} {dinheiro(abs(valor))}", valor >= 0
    elif tipo == "multa":
        pago = para_o_pote(sala, jogador, valor)
        detalhe, bom = f"{jogador['nome']} paga {dinheiro(pago)}; o dinheiro fica na Represa", False
    elif tipo == "cada_jogador":
        outros = [j for j in em_jogo(sala) if j is not jogador]
        total = 0
        for outro in outros:
            total += pagar(sala, outro, valor, jogador) if valor > 0 else pagar(sala, jogador, -valor, outro)
        bom = valor > 0
        detalhe = (f"{jogador['nome']} recebe {dinheiro(total)} ({dinheiro(valor)} de cada)" if bom
                   else f"{jogador['nome']} paga {dinheiro(total)} ({dinheiro(-valor)} a cada um)")
    elif tipo == "reforma":
        meus = bairros_de(sala, jogador)
        conta = valor * sum(sala["imoveis"][b]["nivel"] for b in meus) + acao.get("por_bairro", 0) * len(meus)
        pago = pagar(sala, jogador, conta) if conta else 0
        detalhe, bom = (f"{jogador['nome']} paga {dinheiro(pago)}" if pago else f"{jogador['nome']} não tem imóveis: nada a pagar"), not pago
    elif tipo == "guardar":
        jogador.setdefault("cartas", []).append(acao["carta"])
        detalhe = f"{jogador['nome']} guardou um {GUARDADAS[acao['carta']]}"
    elif tipo == "obra_gratis":
        opcoes = [b for b in bairros_de(sala, jogador) if sala["imoveis"][b]["nivel"] < REGRAS["max_melhorias"]]
        if opcoes:
            def ganho(b):
                imovel = sala["imoveis"][b]
                antes = aluguel(sala, b)
                imovel["nivel"] += 1
                depois = aluguel(sala, b)
                imovel["nivel"] -= 1
                return depois - antes, b
            bid = max(opcoes, key=ganho)
            sala["imoveis"][bid]["nivel"] += 1
            detalhe = f"Melhoria grátis em {BAIRROS[bid]['nome']}: aluguel agora {dinheiro(aluguel(sala, bid))}"
        else:
            receber(jogador, valor)
            detalhe = f"{jogador['nome']} recebe {dinheiro(valor)}"
    elif tipo == "heranca":
        livres = [b for b in BAIRROS if b not in sala["imoveis"]]
        if livres:
            bid = sorte.choice(livres)
            sala["imoveis"][bid] = {"dono": jogador["id"], "nivel": 0}
            afetados = [bid]
            detalhe = f"{jogador['nome']} ganhou {BAIRROS[bid]['nome']}!"
        else:
            receber(jogador, valor)
            detalhe = f"Todos os bairros já têm dono: {jogador['nome']} recebe {dinheiro(valor)}"
    elif tipo == "desaba":
        construidos = [b for b in bairros_de(sala, jogador) if sala["imoveis"][b]["nivel"] > 0]
        bom = False
        if construidos:
            bid = sorte.choice(construidos)
            sala["imoveis"][bid]["nivel"] -= 1
            afetados = [bid]
            nivel = sala["imoveis"][bid]["nivel"]
            detalhe = (f"Em {BAIRROS[bid]['nome']} a construção caiu um nível: aluguel agora {dinheiro(aluguel(sala, bid))}"
                       if nivel else f"Em {BAIRROS[bid]['nome']} a construção caiu: sobrou o terreno")
        elif bairros_de(sala, jogador):
            pago = pagar(sala, jogador, valor)
            detalhe = f"Ainda não há construção: {jogador['nome']} paga {dinheiro(pago)} para limpar o terreno"
        else:
            bom, detalhe = True, f"{jogador['nome']} ainda não tem imóveis: nada caiu, ufa!"
    elif tipo in ("andar", "ir_para"):
        origem = jogador["posicao"]
        if tipo == "ir_para":
            passos = (TABULEIRO.index(acao["casa"]) - origem) % CASAS
            mover(sala, jogador, passos)
        else:
            passos = valor
            if passos > 0:
                mover(sala, jogador, passos)
            else:
                jogador["posicao"] = (origem + passos) % CASAS
        andou = passos != 0
        casa = TABULEIRO[jogador["posicao"]]
        nome = BAIRROS[casa]["nome"] if casa in BAIRROS else ESPECIAIS[casa]["nome"]
        detalhe = f"{jogador['nome']} vai para {nome}"
        if sala.get("lance"):
            sala["lance"]["carta_passos"] = sala["lance"].get("carta_passos", 0) + passos
            sala["lance"]["final"] = jogador["posicao"]
    sala["noticia_n"] += 1
    sala["noticia"] = {
        "n": sala["noticia_n"], "titulo": carta["titulo"], "texto": carta["texto"], "detalhe": detalhe,
        "bom": bom, "bairros": afetados, "rodada": sala["rodada"], "carta": True,
    }
    registrar(sala, f"🎴 {carta['titulo']}: {carta['texto']} ({detalhe}).", "bom" if bom else "ruim")
    return andou


def decidir(sala, jogador, aceitar):
    if da_vez(sala) is not jogador or sala["etapa"] not in ("comprar", "melhorar"):
        raise ErroJogo("Não há decisão para você agora.", HTTPStatus.CONFLICT)
    bid, valor = sala["pendente"]["bairro"], sala["pendente"]["valor"]
    nome = BAIRROS[bid]["nome"]
    if aceitar:
        if jogador["dinheiro"] < valor:
            raise ErroJogo("Dinheiro insuficiente.", HTTPStatus.CONFLICT)
        jogador["dinheiro"] -= valor
        if sala["etapa"] == "comprar":
            sala["imoveis"][bid] = {"dono": jogador["id"], "nivel": 0}
            registrar(sala, f"🏠 {jogador['nome']} comprou {nome} por {dinheiro(valor)}.", "compra")
            if dono_do_grupo(sala, BAIRROS[bid]["grupo"]) == jogador["id"]:
                registrar(sala, f"⭐ {jogador['nome']} tem todo o grupo {GRUPOS[BAIRROS[bid]['grupo']]['nome']}: aluguel em dobro!", "compra")
        else:
            sala["imoveis"][bid]["nivel"] += 1
            registrar(sala, f"🔨 {jogador['nome']} fez a melhoria {sala['imoveis'][bid]['nivel']} em {nome}. Aluguel agora: {dinheiro(aluguel(sala, bid))}.", "compra")
    elif sala["etapa"] == "comprar":
        registrar(sala, f"{jogador['nome']} não comprou {nome}.")
    encerrar_vez(sala)


def melhoraveis(sala, jogador):
    """Bairros que o jogador da vez pode melhorar antes de jogar os dados (ids, na ordem do tabuleiro)."""
    if sala["fase"] != "jogando" or da_vez(sala) is not jogador or sala["etapa"] != "rolar" or sala.get("melhorou_na_vez"):
        return []
    meus = bairros_de(sala, jogador)
    return [
        bid for bid in meus
        if sum(b in meus for b in DO_GRUPO[BAIRROS[bid]["grupo"]]) >= min(BAIRROS_PARA_MELHORAR, len(DO_GRUPO[BAIRROS[bid]["grupo"]]))
        and sala["imoveis"][bid]["nivel"] < REGRAS["max_melhorias"]
        and jogador["dinheiro"] >= BAIRROS[bid]["melhoria"]
    ]


def melhorar_na_vez(sala, jogador, bid):
    if sala["fase"] != "jogando" or da_vez(sala) is not jogador:
        raise ErroJogo("Só dá para melhorar na sua vez.", HTTPStatus.CONFLICT)
    if sala["etapa"] != "rolar":
        raise ErroJogo("Faça a melhoria antes de jogar os dados.", HTTPStatus.CONFLICT)
    if sala.get("melhorou_na_vez"):
        raise ErroJogo("Uma melhoria por vez. Jogue os dados.", HTTPStatus.CONFLICT)
    if bid not in melhoraveis(sala, jogador):
        raise ErroJogo(f"Para melhorar sem cair no bairro, tenha {BAIRROS_PARA_MELHORAR} bairros do mesmo grupo, "
                       f"dinheiro para a obra e menos de {REGRAS['max_melhorias']} melhorias nele.", HTTPStatus.CONFLICT)
    jogador["dinheiro"] -= BAIRROS[bid]["melhoria"]
    sala["imoveis"][bid]["nivel"] += 1
    sala["melhorou_na_vez"] = True
    registrar(sala, f"🔨 {jogador['nome']} fez a melhoria {sala['imoveis'][bid]['nivel']} em {BAIRROS[bid]['nome']}. "
                    f"Aluguel agora: {dinheiro(aluguel(sala, bid))}.", "compra")


def encerrar_vez(sala):
    sala["etapa"], sala["pendente"] = "rolar", None
    if not sala["ordem"]:
        return
    jogador = da_vez(sala)
    if sala.get("de_novo") and jogador and sala["fase"] == "jogando":
        sala["de_novo"], sala["jogou_de_novo"] = False, True
        registrar(sala, f"🎲🎲 Dados iguais! {jogador['nome']} joga de novo.", "vez")
        return
    sala["melhorou_na_vez"], sala["de_novo"], sala["jogou_de_novo"] = False, False, False
    sala["vez"] += 1
    if sala["vez"] >= len(sala["ordem"]):
        sala["vez"] = 0
        sala["rodada"] += 1
        if sala["rodada"] > sala["config"]["rodadas"]:
            finalizar(sala)
            return
        registrar(sala, f"Rodada {sala['rodada']} de {sala['config']['rodadas']}.", "rodada")
        if ESPERAR_CAMINHADA:
            sala["noticia_da_rodada"] = True  # sai quando a jogada anterior terminar na tela (ver passo_do_tempo)
        else:
            aplicar_evento(sala, sortear_evento(sala, so_bairros=True))
    proximo = da_vez(sala)
    if proximo:
        registrar(sala, f"Vez de {proximo['nome']}.", "vez")


def jogar_por(sala):
    """O organizador destrava a vez de quem sumiu: joga os dados e não compra nada."""
    jogador = da_vez(sala)
    if not jogador:
        raise ErroJogo("Não há vez em andamento.", HTTPStatus.CONFLICT)
    registrar(sala, f"O organizador jogou por {jogador['nome']}.")
    sala["de_novo"], sala["jogou_de_novo"] = False, True  # sem jogar de novo quando os dados saem iguais
    if sala["etapa"] == "rolar":
        jogar_dados(sala, jogador)
    if da_vez(sala) is jogador and sala["etapa"] in ("comprar", "melhorar"):
        decidir(sala, jogador, False)
    if da_vez(sala) is jogador and sala["etapa"] == "iptu":
        opcoes = sala["pendente"]["opcoes"]
        decidir_iptu(sala, jogador, min(("imovel", "percentual"), key=lambda o: opcoes[o]))


def finalizar(sala):
    sala.update(fase="final", etapa="rolar", pendente=None, propostas=[])
    lista = ranking(sala)
    if lista:
        primeiros = [r for r in lista if r["posicao"] == 1]
        valor = dinheiro(primeiros[0]["patrimonio"])
        if len(primeiros) == 1:
            registrar(sala, f"🏆 {primeiros[0]['nome']} venceu com fortuna de {valor}!", "vitoria")
        else:
            registrar(sala, f"🏆 Empate! {nomes(primeiros)} com {valor}.", "vitoria")


def retirar_do_jogo(sala, jogador):
    """Quem sai no meio da partida devolve os bairros ao banco."""
    if jogador["id"] not in sala["ordem"]:
        return
    for bid in bairros_de(sala, jogador):
        del sala["imoveis"][bid]
    sala["propostas"] = [p for p in sala["propostas"] if jogador["id"] not in (p["de"], p["para"])]
    era_vez = da_vez(sala) is jogador
    indice = sala["ordem"].index(jogador["id"])
    sala["ordem"].remove(jogador["id"])
    if indice < sala["vez"]:
        sala["vez"] -= 1
    if not sala["ordem"]:
        finalizar(sala)
        return
    if era_vez:
        sala["etapa"], sala["pendente"] = "rolar", None
        sala["vez"] -= 1  # encerrar_vez avança para o próximo da fila
        encerrar_vez(sala)
    elif sala["vez"] >= len(sala["ordem"]):
        sala["vez"] = 0


# ---------------------------------------------------------------- negociação

def lista_bairros(valor):
    if not isinstance(valor, list) or len(valor) > len(BAIRROS):
        raise ErroJogo("Lista de bairros inválida.")
    itens = []
    for bid in valor:
        if bid not in BAIRROS:
            raise ErroJogo("Bairro desconhecido.")
        if bid not in itens:
            itens.append(bid)
    return itens


def valor_inteiro(valor):
    try:
        numero = int(valor or 0)
    except (TypeError, ValueError):
        raise ErroJogo("Valor inválido.") from None
    if not 0 <= numero <= 1_000_000:
        raise ErroJogo("Valor inválido.")
    return numero


def conferir_troca(sala, de, para, proposta):
    for bid in proposta["dou_bairros"]:
        if sala["imoveis"].get(bid, {}).get("dono") != de["id"]:
            raise ErroJogo(f"{BAIRROS[bid]['nome']} não é mais de {de['nome']}.", HTTPStatus.CONFLICT)
    for bid in proposta["quero_bairros"]:
        if sala["imoveis"].get(bid, {}).get("dono") != para["id"]:
            raise ErroJogo(f"{BAIRROS[bid]['nome']} não é mais de {para['nome']}.", HTTPStatus.CONFLICT)
    if de["dinheiro"] < proposta["dou_dinheiro"]:
        raise ErroJogo(f"{de['nome']} não tem mais esse dinheiro.", HTTPStatus.CONFLICT)
    if para["dinheiro"] < proposta["quero_dinheiro"]:
        raise ErroJogo(f"{para['nome']} não tem esse dinheiro.", HTTPStatus.CONFLICT)


def descrever(lista_ids, valor):
    partes = [BAIRROS[b]["nome"] for b in lista_ids]
    if valor:
        partes.append(dinheiro(valor))
    if not partes:
        return "nada"
    return partes[0] if len(partes) == 1 else ", ".join(partes[:-1]) + " e " + partes[-1]


def propor(sala, jogador, dados):
    if sala["fase"] != "jogando" or jogador["id"] not in sala["ordem"]:
        raise ErroJogo("Só dá para negociar durante a partida.", HTTPStatus.CONFLICT)
    try:
        para = por_id(sala, int(dados.get("para")))
    except (TypeError, ValueError):
        para = None
    if not para or para is jogador or para["id"] not in sala["ordem"]:
        raise ErroJogo("Escolha outro jogador para negociar.")
    proposta = {
        "dou_bairros": lista_bairros(dados.get("dou_bairros", [])),
        "dou_dinheiro": valor_inteiro(dados.get("dou_dinheiro")),
        "quero_bairros": lista_bairros(dados.get("quero_bairros", [])),
        "quero_dinheiro": valor_inteiro(dados.get("quero_dinheiro")),
    }
    if not (proposta["dou_bairros"] or proposta["quero_bairros"]):
        raise ErroJogo("Inclua pelo menos um bairro na troca.")
    if proposta["dou_dinheiro"] and proposta["quero_dinheiro"]:
        raise ErroJogo("Ponha dinheiro só de um lado da troca.")
    conferir_troca(sala, jogador, para, proposta)
    # Uma proposta por pessoa para cada jogador: a nova substitui a anterior.
    sala["propostas"] = [p for p in sala["propostas"] if not (p["de"] == jogador["id"] and p["para"] == para["id"])]
    if len(sala["propostas"]) >= MAX_PROPOSTAS:
        raise ErroJogo("Muitas propostas abertas. Espere as respostas.", HTTPStatus.CONFLICT)
    proposta.update(id=novo_id(sala), de=jogador["id"], para=para["id"], t=time.time())
    sala["propostas"].append(proposta)
    registrar(sala, f"🤝 {jogador['nome']} oferece {descrever(proposta['dou_bairros'], proposta['dou_dinheiro'])} "
                    f"a {para['nome']} em troca de {descrever(proposta['quero_bairros'], proposta['quero_dinheiro'])}.", "negocio")


def achar_proposta(sala, dados):
    try:
        pid = int(dados.get("proposta"))
    except (TypeError, ValueError):
        pid = None
    proposta = next((p for p in sala["propostas"] if p["id"] == pid), None)
    if not proposta:
        raise ErroJogo("Essa proposta não está mais aberta.", HTTPStatus.CONFLICT)
    return proposta


def responder_proposta(sala, jogador, dados):
    proposta = achar_proposta(sala, dados)
    de, para = por_id(sala, proposta["de"]), por_id(sala, proposta["para"])
    resposta = dados.get("resposta")
    if resposta == "cancelar":
        if jogador is not de:
            raise ErroJogo("Só quem fez a proposta pode cancelar.", HTTPStatus.FORBIDDEN)
        sala["propostas"].remove(proposta)
        registrar(sala, f"{de['nome']} desistiu da proposta a {para['nome']}.")
        return
    if jogador is not para:
        raise ErroJogo("Essa proposta é para outra pessoa.", HTTPStatus.FORBIDDEN)
    if resposta == "recusar":
        sala["propostas"].remove(proposta)
        registrar(sala, f"{para['nome']} recusou a proposta de {de['nome']}.", "negocio")
        return
    if resposta != "aceitar":
        raise ErroJogo("Resposta inválida.")
    try:
        conferir_troca(sala, de, para, proposta)
    except ErroJogo:
        sala["propostas"].remove(proposta)
        raise
    sala["propostas"].remove(proposta)
    for bid in proposta["dou_bairros"]:
        sala["imoveis"][bid]["dono"] = para["id"]
    for bid in proposta["quero_bairros"]:
        sala["imoveis"][bid]["dono"] = de["id"]
    de["dinheiro"] += proposta["quero_dinheiro"] - proposta["dou_dinheiro"]
    para["dinheiro"] += proposta["dou_dinheiro"] - proposta["quero_dinheiro"]
    for bid in proposta["dou_bairros"] + proposta["quero_bairros"]:
        cancelar_propostas_com(sala, bid)
    registrar(sala, f"✅ Negócio fechado entre {de['nome']} e {para['nome']}!", "negocio")
    for gid in {BAIRROS[b]["grupo"] for b in proposta["dou_bairros"] + proposta["quero_bairros"]}:
        dono = dono_do_grupo(sala, gid)
        if dono is not None:
            registrar(sala, f"⭐ {por_id(sala, dono)['nome']} agora tem todo o grupo {GRUPOS[gid]['nome']}: aluguel em dobro!", "compra")


def cancelar_propostas_com(sala, bid):
    sala["propostas"] = [p for p in sala["propostas"] if bid not in p["dou_bairros"] + p["quero_bairros"]]


# ---------------------------------------------------------------- salas

def gerar_codigo():
    while True:
        codigo = "".join(sorte.choice(ALFABETO_CODIGO) for _ in range(4))
        if codigo not in salas and codigo not in encerradas:
            return codigo


def criar_sala(dados, ip):
    agora = time.time()
    recentes = [t for t in criacoes_por_ip.get(ip, []) if agora - t < 3600]
    if len(recentes) >= SALAS_POR_IP_HORA:
        raise ErroJogo("Muitas salas criadas por esta rede. Tente mais tarde.", HTTPStatus.TOO_MANY_REQUESTS)
    if len(salas) >= MAX_SALAS:
        raise ErroJogo("Muitas partidas acontecendo agora. Tente em alguns minutos.", HTTPStatus.SERVICE_UNAVAILABLE)
    nome = normalizar_nome(dados.get("nome"))
    dispositivo = validar_dispositivo(dados.get("dispositivo"))
    recentes.append(agora)
    criacoes_por_ip[ip] = recentes
    codigo = gerar_codigo()
    sala = {
        "codigo": codigo,
        "criada": agora,
        "atualizada": agora,
        "versao": 1,
        "seq": 0,
        "token_org": secrets.token_urlsafe(24),
        "org_nome": nome,
        "org_dispositivo": dispositivo,
        "fase": "espera",
        "partida": 1,
        "config": {"rodadas": RODADAS_PADRAO},
        "jogadores": [],
        "ordem": [],
        "vez": 0,
        "rodada": 0,
        "etapa": "rolar",
        "pendente": None,
        "imoveis": {},
        "valor": {b: 100 for b in BAIRROS},
        "propostas": [],
        "baralho": [],
        "lance": None,
        "lance_n": 0,
        "noticia": None,
        "noticia_n": 0,
        "feed": [],
    }
    registrar(sala, f"{nome} abriu a sala {codigo}.")
    if dados.get("joga"):
        adicionar_jogador(sala, nome, dispositivo, status="liberado", organizador=True,
                          personagem=dados.get("personagem"))
    salas[codigo] = sala
    estado_global["sujo"] = True
    return sala


def adicionar_jogador(sala, nome, dispositivo, status="pendente", organizador=False, personagem=None):
    chave = chave_nome(nome)
    if any(chave_nome(j["nome"]) == chave for j in sala["jogadores"] if j["status"] != "recusado"):
        raise ErroJogo("Já tem alguém com esse nome na sala. Use um apelido.", HTTPStatus.CONFLICT)
    if len([j for j in sala["jogadores"] if j["status"] != "recusado"]) >= MAX_PEDIDOS:
        raise ErroJogo("A sala está cheia.", HTTPStatus.CONFLICT)
    if status == "liberado" and len(em_jogo(sala)) >= MAX_JOGADORES:
        raise ErroJogo(f"Limite de {MAX_JOGADORES} jogadores atingido.", HTTPStatus.CONFLICT)
    jogador = {
        "id": novo_id(sala), "nome": nome, "dispositivo": dispositivo, "status": status,
        "organizador": organizador, "dinheiro": 0, "posicao": 0,
        "personagem": personagem_livre(sala, personagem),
    }
    jogador["cor"] = PERSONAGENS[jogador["personagem"]]["cor"] if jogador["personagem"] else "#888888"
    sala["jogadores"].append(jogador)
    return jogador


def jogador_do_aparelho(sala, dispositivo):
    return next((j for j in sala["jogadores"] if j["dispositivo"] == dispositivo), None) if dispositivo else None


# ---------------------------------------------------------------- robôs

def nome_de_robo(personagem):
    return f"{PERSONAGENS[personagem]['nome']} 🤖"


def adicionar_robo(sala, personagem=None):
    if len(em_jogo(sala)) >= MAX_JOGADORES:
        raise ErroJogo(f"Limite de {MAX_JOGADORES} jogadores atingido.", HTTPStatus.CONFLICT)
    escolhido = personagem_livre(sala, personagem)
    if not escolhido:
        raise ErroJogo("Todos os personagens já têm dono.", HTTPStatus.CONFLICT)
    robo = adicionar_jogador(sala, nome_de_robo(escolhido), None, "pendente", personagem=escolhido)
    robo["robo"] = True
    liberar(sala, robo)
    return robo


def valor_para_robo(sala, bairros, dinheiro_):
    return dinheiro_ + sum(valor_bairro(sala, b) + sala["imoveis"][b]["nivel"] * BAIRROS[b]["melhoria"] for b in bairros)


def robo_aceita(sala, robo, proposta):
    """O robô aceita trocas boas para ele, sem entregar um bairro de grupo que ele tem inteiro."""
    for bid in proposta["quero_bairros"]:
        if dono_do_grupo(sala, BAIRROS[bid]["grupo"]) == robo["id"]:
            return False
    recebe = valor_para_robo(sala, proposta["dou_bairros"], proposta["dou_dinheiro"])
    entrega = valor_para_robo(sala, proposta["quero_bairros"], proposta["quero_dinheiro"])
    return recebe >= entrega * 1.15 and robo["dinheiro"] >= proposta["quero_dinheiro"]


def completa_grupo(sala, jogador, bid):
    grupo = DO_GRUPO[BAIRROS[bid]["grupo"]]
    return all(b == bid or sala["imoveis"].get(b, {}).get("dono") == jogador["id"] for b in grupo)


def robo_decide(sala, robo):
    """Uma jogada do robô da vez. Joga como uma criança cuidadosa: compra se sobra dinheiro."""
    etapa = sala["etapa"]
    if etapa == "rolar":
        obras = [b for b in melhoraveis(sala, robo) if robo["dinheiro"] - BAIRROS[b]["melhoria"] >= 350]
        if obras:
            melhorar_na_vez(sala, robo, max(obras, key=lambda b: aluguel(sala, b)))
        else:
            jogar_dados(sala, robo)
    elif etapa == "comprar":
        valor = sala["pendente"]["valor"]
        reserva = 60 if completa_grupo(sala, robo, sala["pendente"]["bairro"]) else 180
        decidir(sala, robo, robo["dinheiro"] - valor >= reserva)
    elif etapa == "melhorar":
        decidir(sala, robo, robo["dinheiro"] - sala["pendente"]["valor"] >= 300)
    elif etapa == "iptu":
        opcoes = sala["pendente"]["opcoes"]
        decidir_iptu(sala, robo, min(("imovel", "percentual"), key=lambda o: opcoes[o]))


def passo_do_tempo(sala, agora):
    """Chamado a cada meio segundo. Solta a notícia da rodada quando a jogada anterior já foi vista
    e deixa os robôs jogarem. Devolve se mudou algo."""
    if sala["fase"] != "jogando":
        sala.pop("noticia_da_rodada", None)
        return False
    if sala.get("noticia_da_rodada"):
        if agora < sala.get("livre_em", 0):
            return False
        sala.pop("noticia_da_rodada")
        venda_antes = sala.get("venda_n", 0)
        aplicar_evento(sala, sortear_evento(sala, so_bairros=True))
        sala["livre_em"] = agora + LEITURA_NOTICIA + AVISO_VENDA * len(
            {v["jogador"] for v in sala.get("vendas", []) if v["n"] > venda_antes})
        return True
    return robos_jogam(sala, agora)


def robos_jogam(sala, agora):
    """O robô da vez joga e os robôs respondem às propostas e fazem as suas. Devolve se mudou algo."""
    mudou = False
    for proposta in list(sala["propostas"]):
        para = por_id(sala, proposta["para"])
        if para and para.get("robo") and agora - proposta.get("t", 0) >= ROBO_RESPONDE:
            resposta = "aceitar" if robo_aceita(sala, para, proposta) else "recusar"
            try:
                responder_proposta(sala, para, {"proposta": proposta["id"], "resposta": resposta})
            except ErroJogo:
                pass
            mudou = True
    robo = da_vez(sala)
    if not robo or not robo.get("robo"):
        sala.pop("robo_em", None)
        return mudou
    momento = [robo["id"], sala["lance_n"], sala["etapa"], sala.get("melhorou_na_vez", False)]
    if sala.get("robo_em", [None])[0] != momento:
        # Espera a ficha anterior chegar e mais um instante, para a jogada não passar despercebida.
        sala["robo_em"] = [momento, max(agora, sala.get("livre_em", 0)) + ROBO_PENSA]
        return mudou
    if agora < sala["robo_em"][1]:
        return mudou
    if sala["etapa"] == "rolar" and sala.get("robo_propos") != sala["lance_n"]:
        sala["robo_propos"] = sala["lance_n"]  # no máximo uma proposta por vez, antes dos dados
        if robo_propoe(sala, robo):
            sala["robo_em"] = [momento, agora + ROBO_PENSA]
            return True
    try:
        robo_decide(sala, robo)
    except ErroJogo:
        jogar_por(sala)  # se algo der errado, a vez não trava
    sala.pop("robo_em", None)
    return True


def arredondar(valor):
    return int(round(valor / 10.0)) * 10


def robo_propoe(sala, robo):
    """O robô oferece comprar o bairro que falta no grupo dele, ou vender a alguém o bairro que falta no
    grupo dessa pessoa. Paga ou cobra um pouco acima do valor, uma proposta a cada duas rodadas."""
    if sala["rodada"] - robo.get("propos_na_rodada", -9) < 2:
        return False
    ja = robo.setdefault("ja_propos", [])
    ideias = []
    for gid, grupo in DO_GRUPO.items():
        donos = {b: sala["imoveis"].get(b, {}).get("dono") for b in grupo}
        meus = [b for b in grupo if donos[b] == robo["id"]]
        for bid in grupo:
            outro = por_id(sala, donos[bid]) if donos[bid] not in (None, robo["id"]) else None
            if not outro or outro["id"] not in sala["ordem"] or [outro["id"], bid] in ja:
                continue
            valor = valor_bairro(sala, bid) + sala["imoveis"][bid]["nivel"] * BAIRROS[bid]["melhoria"]
            # Comprar: o robô já tem bairro no grupo e o outro não tem o grupo inteiro.
            if meus and dono_do_grupo(sala, gid) is None:
                preco = arredondar(valor * (1.5 if len(meus) == len(grupo) - 1 else 1.3))
                if robo["dinheiro"] - preco >= 200:
                    ideias.append((len(meus) * 2 + (1 if not outro.get("robo") else 0), "compra", outro, bid, preco))
        # Vender: alguém tem todos os outros bairros do grupo e o robô tem o que falta.
        if len(meus) == 1:
            bid = meus[0]
            outros = {donos[b] for b in grupo if b != bid}
            if len(outros) == 1 and None not in outros:
                outro = por_id(sala, outros.pop())
                if outro and outro["id"] in sala["ordem"] and [outro["id"], bid] not in ja:
                    valor = valor_bairro(sala, bid) + sala["imoveis"][bid]["nivel"] * BAIRROS[bid]["melhoria"]
                    preco = arredondar(valor * 1.6)
                    if outro["dinheiro"] >= preco:
                        ideias.append((3 + (1 if not outro.get("robo") else 0), "venda", outro, bid, preco))
    if not ideias:
        return False
    _, tipo, outro, bid, preco = max(ideias, key=lambda i: i[0])
    if tipo == "compra":
        dados = {"para": outro["id"], "quero_bairros": [bid], "dou_dinheiro": preco}
    else:
        dados = {"para": outro["id"], "dou_bairros": [bid], "quero_dinheiro": preco}
    try:
        propor(sala, robo, dados)
    except ErroJogo:
        return False
    ja.append([outro["id"], bid])
    robo["propos_na_rodada"] = sala["rodada"]
    return True


def entrar(sala, dados):
    dispositivo = validar_dispositivo(dados.get("dispositivo"))
    existente = jogador_do_aparelho(sala, dispositivo)
    if existente:
        if existente["status"] == "recusado":
            raise ErroJogo("O organizador não liberou este aparelho.", HTTPStatus.FORBIDDEN)
        if dados.get("personagem"):
            escolher_personagem(sala, existente, dados.get("personagem"))
        return existente
    if dispositivo == sala["org_dispositivo"]:
        raise ErroJogo("Este aparelho é o do organizador. Marque \"Eu também jogo\" no painel.", HTTPStatus.CONFLICT)
    if sala["fase"] == "final":
        raise ErroJogo("A partida terminou. Peça ao organizador para abrir a próxima.", HTTPStatus.CONFLICT)
    jogador = adicionar_jogador(sala, normalizar_nome(dados.get("nome")), dispositivo,
                                personagem=dados.get("personagem"))
    registrar(sala, f"{jogador['nome']} pediu para entrar.")
    return jogador


def achar_jogador(sala, dados):
    try:
        alvo = int(dados.get("id"))
    except (TypeError, ValueError):
        raise ErroJogo("Participante inválido.") from None
    jogador = por_id(sala, alvo)
    if not jogador:
        raise ErroJogo("Participante não encontrado.", HTTPStatus.NOT_FOUND)
    return jogador


def liberar(sala, jogador):
    if jogador["status"] == "liberado":
        return
    if len(em_jogo(sala)) >= MAX_JOGADORES:
        raise ErroJogo(f"Limite de {MAX_JOGADORES} jogadores atingido.", HTTPStatus.CONFLICT)
    jogador["status"] = "liberado"
    if sala["fase"] == "jogando":
        garantir_personagens(sala)
        preparar_jogador(jogador)
        sala["ordem"].append(jogador["id"])
        registrar(sala, f"{jogador['nome']} entrou no meio da partida com {dinheiro(jogador['dinheiro'])}.")
    else:
        registrar(sala, f"{jogador['nome']} entrou no jogo.")


def tirar(sala, jogador):
    if jogador["status"] == "liberado":
        registrar(sala, f"{jogador['nome']} saiu do jogo.")
        if sala["fase"] == "jogando":
            retirar_do_jogo(sala, jogador)


def acao_organizador(sala, dados):
    acao = dados.get("acao")
    fase = sala["fase"]
    if acao == "liberar":
        liberar(sala, achar_jogador(sala, dados))
    elif acao == "liberar_todos":
        for jogador in sala["jogadores"]:
            if jogador["status"] == "pendente" and len(em_jogo(sala)) < MAX_JOGADORES:
                liberar(sala, jogador)
    elif acao == "recusar":
        jogador = achar_jogador(sala, dados)
        if jogador.get("organizador"):
            raise ErroJogo("Use a opção \"Eu também jogo\".")
        tirar(sala, jogador)
        jogador["status"] = "recusado"
    elif acao == "robo":
        adicionar_robo(sala, dados.get("personagem"))
    elif acao == "remover":
        jogador = achar_jogador(sala, dados)
        if jogador.get("robo"):
            tirar(sala, jogador)
            sala["jogadores"].remove(jogador)
            return
        if jogador["status"] == "liberado":
            raise ErroJogo("Tire a pessoa do jogo antes.", HTTPStatus.CONFLICT)
        sala["jogadores"].remove(jogador)
    elif acao == "organizador_joga":
        if fase == "jogando":
            raise ErroJogo("Mude isso entre uma partida e outra.", HTTPStatus.CONFLICT)
        meu = jogador_do_aparelho(sala, sala["org_dispositivo"])
        if dados.get("joga") and not meu:
            adicionar_jogador(sala, sala["org_nome"], sala["org_dispositivo"], "liberado", organizador=True,
                              personagem=dados.get("personagem"))
        elif not dados.get("joga") and meu:
            sala["jogadores"].remove(meu)
    elif acao == "personagem":
        jogador = achar_jogador(sala, dados)
        escolher_personagem(sala, jogador, dados.get("personagem"))
        if jogador.get("robo"):
            jogador["nome"] = nome_de_robo(jogador["personagem"])
    elif acao == "configurar":
        if fase == "jogando":
            raise ErroJogo("Mude as regras entre uma partida e outra.", HTTPStatus.CONFLICT)
        try:
            rodadas = int(dados.get("rodadas"))
        except (TypeError, ValueError):
            rodadas = 0
        if rodadas not in RODADAS:
            raise ErroJogo("Número de rodadas inválido.")
        sala["config"]["rodadas"] = rodadas
    elif acao == "iniciar":
        if fase == "jogando":
            raise ErroJogo("A partida já começou.", HTTPStatus.CONFLICT)
        if fase == "final":
            sala["partida"] += 1
        iniciar_partida(sala)
    elif acao == "jogar_por":
        jogar_por(sala)
    elif acao == "encerrar":
        if fase == "jogando":
            registrar(sala, "O organizador encerrou a partida.")
            finalizar(sala)
    elif acao == "nova_partida":
        if fase == "jogando":
            raise ErroJogo("Encerre a partida atual primeiro.", HTTPStatus.CONFLICT)
        if fase == "final":
            sala["partida"] += 1
        sala.update(fase="espera", ordem=[], imoveis={}, valor={b: 100 for b in BAIRROS}, propostas=[],
                    lance=None, noticia=None, rodada=0)
        sala["jogadores"] = [j for j in sala["jogadores"] if j["status"] != "recusado"]
        registrar(sala, f"Partida {sala['partida']} aberta.")
    else:
        raise ErroJogo("Ação desconhecida.")


def acao_jogador(sala, jogador, dados):
    if jogador["status"] != "liberado":
        raise ErroJogo("Aguarde o organizador liberar você.", HTTPStatus.CONFLICT)
    acao = dados.get("acao")
    if acao == "rolar":
        jogar_dados(sala, jogador)
    elif acao in ("comprar", "passar"):
        decidir(sala, jogador, acao == "comprar")
    elif acao == "melhorar":
        melhorar_na_vez(sala, jogador, str(dados.get("bairro", "")))
    elif acao == "iptu":
        decidir_iptu(sala, jogador, str(dados.get("opcao", "")))
    elif acao == "propor":
        propor(sala, jogador, dados)
    elif acao == "proposta":
        responder_proposta(sala, jogador, dados)
    else:
        raise ErroJogo("Ação desconhecida.")


def fechar_sala(sala):
    """O organizador encerra a sala: todos os aparelhos saem e o código deixa de valer."""
    salas.pop(sala["codigo"], None)
    encerradas[sala["codigo"]] = time.time()
    estado_global["sujo"] = True
    condicao.notify_all()


def buscar_sala(codigo):
    sala = salas.get(codigo)
    if not sala:
        mensagem = SALA_ENCERRADA if codigo in encerradas else "Sala não encontrada. Confira o código."
        raise ErroJogo(mensagem, HTTPStatus.NOT_FOUND)
    return sala


def visao(sala, dispositivo, token):
    organizador = token_confere(token, sala["token_org"])
    eu = jogador_do_aparelho(sala, dispositivo) if dispositivo else None
    fase = sala["fase"]
    vez = da_vez(sala)
    jogando = fase in ("jogando", "final")
    visiveis = sala["jogadores"] if organizador else em_jogo(sala)
    ordem = sala["ordem"]
    resposta = {
        "codigo": sala["codigo"],
        "versao": sala["versao"],
        "fase": fase,
        "partida": sala["partida"],
        "organizador_nome": sala["org_nome"],
        "config": sala["config"],
        "opcoes_rodadas": RODADAS,
        "max_jogadores": MAX_JOGADORES,
        "min_jogadores": MIN_JOGADORES,
        "em_jogo": len(em_jogo(sala)),
        "rodada": sala["rodada"],
        "vez": vez["id"] if vez else None,
        "etapa": sala["etapa"] if vez else None,
        "pendente": sala["pendente"],
        "lance": sala["lance"],
        "noticia": sala["noticia"],
        "pote": sala.get("pote", 0),
        "vendas": sala.get("vendas", [])[-6:],
        "sorteio": sala.get("sorteio") if fase == "jogando" and sala["rodada"] == 1 else None,
        # Segundos até os próximos dados (ficha andando, notícia para ler): o celular apaga o botão até lá.
        "espera": round(max(0.0, sala.get("livre_em", 0) - time.time()), 2) + (LEITURA_NOTICIA if sala.get("noticia_da_rodada") else 0),
        "jogadores": [
            {
                "id": j["id"], "nome": j["nome"], "status": j["status"], "organizador": j.get("organizador", False),
                "robo": j.get("robo", False),
                "personagem": j.get("personagem"),
                "cor": j["cor"] if jogando and j["id"] in ordem else None,
                "dinheiro": j["dinheiro"] if jogando and j["id"] in ordem else None,
                "posicao": j["posicao"] if jogando and j["id"] in ordem else None,
                "ordem": ordem.index(j["id"]) if j["id"] in ordem else None,
                "cartas": j.get("cartas", []) if jogando and j["id"] in ordem else [],
            }
            for j in visiveis
        ],
        "imoveis": {
            b: {**i, "aluguel": aluguel(sala, b)} for b, i in sala["imoveis"].items()
        } if jogando else {},
        "valor": {b: {"pct": sala["valor"][b], "preco": valor_bairro(sala, b)} for b in BAIRROS},
        "propostas": sala["propostas"] if fase == "jogando" else [],
        "ranking": ranking(sala) if jogando else [],
        "feed": sala["feed"][-20:],
        "eu": None,
        "org": {} if organizador else None,
    }
    if eu:
        resposta["eu"] = {
            "id": eu["id"], "nome": eu["nome"], "status": eu["status"], "organizador": eu.get("organizador", False),
            "personagem": eu.get("personagem"),
            "na_partida": eu["id"] in ordem,
            "melhoraveis": melhoraveis(sala, eu),
        }
    return resposta


def cidade_publica():
    """Dados fixos do tabuleiro para os aparelhos (sem o baralho de notícias)."""
    return {
        "cidade": CIDADE["cidade"], "jogo": CIDADE["jogo"], "moeda": MOEDA, "regras": REGRAS,
        "grupos": CIDADE["grupos"], "bairros": CIDADE["bairros"], "especiais": CIDADE["especiais"],
        "tabuleiro": TABULEIRO, "noticias": len(EVENTOS),
        "personagens": [{"id": p, **dados} for p, dados in PERSONAGENS.items()],
        "lugares": LUGARES,
        "bairros_para_melhorar": BAIRROS_PARA_MELHORAR,
    }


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
        if sala.get("atualizada", 0) <= limite:
            continue
        # A cidade mudou numa atualização (bairro removido ou novo): recomeça a partida.
        if set(sala.get("valor", {})) != set(BAIRROS) or any(b not in BAIRROS for b in sala.get("imoveis", {})):
            sala.update(fase="espera", ordem=[], imoveis={}, valor={b: 100 for b in BAIRROS}, propostas=[],
                        lance=None, noticia=None, rodada=0, etapa="rolar", pendente=None)
        for jogador in sala.get("jogadores", []):
            if jogador.get("personagem") in SUBSTITUTOS:
                novo, antigo = SUBSTITUTOS[jogador["personagem"]]
                jogador["personagem"] = novo
                if jogador.get("robo"):
                    jogador["nome"] = jogador["nome"].replace(antigo, PERSONAGENS[novo]["nome"])
        salas[codigo] = sala
    print(f"{len(salas)} sala(s) retomada(s).", flush=True)


def gravar():
    DADOS.mkdir(parents=True, exist_ok=True)
    temporario = DADOS / "salas.json.tmp"
    temporario.write_text(json.dumps({"salas": salas}, ensure_ascii=False), "utf-8")
    os.replace(temporario, DADOS / "salas.json")


def manutencao():
    ultima_limpeza = ultima_gravacao = 0.0
    while True:
        time.sleep(0.5)
        with condicao:
            agora = time.time()
            for sala in list(salas.values()):
                try:
                    if passo_do_tempo(sala, agora):
                        alterar(sala)
                except Exception as erro:  # um robô com problema não derruba o servidor
                    print(f"Robô na sala {sala.get('codigo')}: {erro!r}", flush=True)
            if agora - ultima_limpeza > 60:
                ultima_limpeza = agora
                for codigo in [c for c, s in salas.items() if agora - s["atualizada"] > VALIDADE_SALA]:
                    del salas[codigo]
                    estado_global["sujo"] = True
                for ip in [i for i, ts in criacoes_por_ip.items() if all(agora - t > 3600 for t in ts)]:
                    del criacoes_por_ip[ip]
                for codigo in [c for c, t in encerradas.items() if agora - t > VALIDADE_SALA]:
                    del encerradas[codigo]
            if estado_global["sujo"] and agora - ultima_gravacao >= 2:
                ultima_gravacao = agora
                try:
                    gravar()
                    estado_global["sujo"] = False
                except OSError as erro:
                    print(f"Falha ao gravar as salas: {erro}", flush=True)


# ---------------------------------------------------------------- HTTP

TIPOS = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".webp": "image/webp",
    ".mp3": "audio/mpeg",
}
ROTA_SALA = re.compile(r"/api/salas/([A-Za-z0-9]{4})/(estado|entrar|sair|jogar|organizador)")


class Manipulador(BaseHTTPRequestHandler):
    server_version = "RPJogoDeImoveis"
    sys_version = ""
    protocol_version = "HTTP/1.1"

    def log_message(self, formato, *args):
        if os.environ.get("RPI_LOG"):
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
        if not 0 <= tamanho <= 16384:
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
                return self.responder_json({
                    "app": "rp-jogo-de-imoveis", "versao": VERSAO, "revisao": REVISAO,
                    "bairros": len(BAIRROS), "noticias": len(EVENTOS),
                })
            if caminho == "/api/cidade":
                return self.responder_json(cidade_publica())
            rota = ROTA_SALA.fullmatch(caminho)
            if rota and rota.group(2) == "estado":
                return self.estado(rota.group(1).upper())
            if caminho.startswith("/api/"):
                return self.erro("Rota não encontrada.", HTTPStatus.NOT_FOUND)
            return self.arquivo(caminho)
        except ErroJogo as erro:
            self.erro(str(erro), erro.status)
        except ConnectionError:
            pass  # o aparelho fechou a conexão antes da resposta
        except Exception:  # um pedido estranho não derruba a conexão sem resposta
            traceback.print_exc()
            self.erro("Algo deu errado. Tente de novo.", HTTPStatus.INTERNAL_SERVER_ERROR)

    def do_POST(self):
        caminho = self.caminho()
        try:
            dados = self.ler_json()
            if caminho == "/api/salas":
                with condicao:
                    sala = criar_sala(dados, self.ip())
                    condicao.notify_all()
                    return self.responder_json(
                        {"codigo": sala["codigo"], "token": sala["token_org"]}, HTTPStatus.CREATED
                    )
            rota = ROTA_SALA.fullmatch(caminho)
            if not rota or rota.group(2) == "estado":
                return self.erro("Rota não encontrada.", HTTPStatus.NOT_FOUND)
            codigo, acao = rota.group(1).upper(), rota.group(2)
            with condicao:
                sala = buscar_sala(codigo)
                if acao == "entrar":
                    entrar(sala, dados)
                elif acao == "jogar":
                    jogador = jogador_do_aparelho(sala, validar_dispositivo(dados.get("dispositivo")))
                    if not jogador:
                        raise ErroJogo("Entre na sala antes de jogar.", HTTPStatus.FORBIDDEN)
                    acao_jogador(sala, jogador, dados)
                elif acao == "sair":
                    jogador = jogador_do_aparelho(sala, validar_dispositivo(dados.get("dispositivo")))
                    if jogador and not jogador.get("organizador"):
                        tirar(sala, jogador)
                        sala["jogadores"].remove(jogador)
                else:
                    if not token_confere(dados.get("token"), sala["token_org"]):
                        raise ErroJogo("Somente o organizador pode fazer isso.", HTTPStatus.FORBIDDEN)
                    if dados.get("acao") == "fechar_sala":
                        fechar_sala(sala)
                        return self.responder_json({"encerrada": True, "codigo": codigo})
                    acao_organizador(sala, dados)
                alterar(sala)
                return self.responder_json(visao(sala, dados.get("dispositivo"), dados.get("token")))
        except ErroJogo as erro:
            self.erro(str(erro), erro.status)
        except ConnectionError:
            pass  # o aparelho fechou a conexão antes da resposta
        except Exception:  # um pedido estranho não derruba a conexão sem resposta
            traceback.print_exc()
            self.erro("Algo deu errado. Tente de novo.", HTTPStatus.INTERNAL_SERVER_ERROR)

    def estado(self, codigo):
        consulta = parse_qs(urlsplit(self.path).query)
        dispositivo = (consulta.get("d") or [""])[0]
        token = self.headers.get("X-Organizador", "")
        try:
            conhecida = int((consulta.get("v") or ["0"])[0])
        except ValueError:
            conhecida = 0
        with condicao:
            sala = buscar_sala(codigo)
            if conhecida == sala["versao"] and estado_global["esperando"] < MAX_ESPERANDO:
                estado_global["esperando"] += 1
                try:
                    condicao.wait_for(
                        lambda: salas.get(codigo) is not sala or sala["versao"] != conhecida, ESPERA_MAXIMA
                    )
                finally:
                    estado_global["esperando"] -= 1
                if salas.get(codigo) is not sala:
                    raise ErroJogo(SALA_ENCERRADA if codigo in encerradas else "A sala foi encerrada.", HTTPStatus.NOT_FOUND)
            resposta = visao(sala, dispositivo, token)
        self.responder_json(resposta)

    def arquivo(self, caminho):
        if caminho in ("", "/"):
            caminho = "/index.html"
        alvo = (WEB / caminho.lstrip("/")).resolve()
        if not alvo.is_relative_to(WEB) or not alvo.is_file() or alvo.suffix not in TIPOS:
            return self.erro("Página não encontrada.", HTTPStatus.NOT_FOUND)
        # "no-cache" com ETag: o navegador confere a cada visita e só baixa de novo o que mudou.
        info = alvo.stat()
        etag = f'"{info.st_mtime_ns:x}-{info.st_size:x}"'
        if etag in [e.strip() for e in self.headers.get("If-None-Match", "").split(",")]:
            self.send_response(HTTPStatus.NOT_MODIFIED)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", "no-cache")
            self.cabecalhos_comuns()
            self.end_headers()
            return
        conteudo = alvo.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", TIPOS[alvo.suffix])
        self.send_header("Content-Length", str(len(conteudo)))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("ETag", etag)
        self.cabecalhos_comuns()
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(conteudo)


def main():
    carregar()
    threading.Thread(target=manutencao, daemon=True).start()
    servidor = ThreadingHTTPServer((HOST, PORTA), Manipulador)
    servidor.daemon_threads = True
    print(f"RP Jogo de Imóveis {VERSAO} com {len(BAIRROS)} bairros em http://{HOST}:{PORTA}/", flush=True)
    servidor.serve_forever()


if __name__ == "__main__":
    main()
