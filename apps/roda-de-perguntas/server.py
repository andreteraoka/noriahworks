"""Roda de Perguntas: jogo de perguntas e respostas para a família.

Servidor HTTP sem dependências externas (Python 3.12). Guarda as salas em memória e
grava uma cópia em JSON no diretório de dados para retomar após reinícios. Os
aparelhos acompanham a sala por long polling em ``api/salas/<código>/estado``.

As perguntas ficam em ``perguntas/*.json`` (um arquivo por tema). Em cada pergunta,
``certa`` é a resposta correta e ``erradas`` são as outras alternativas; o servidor
embaralha a ordem a cada partida e só revela a correta depois que o tempo acaba.
"""
import json
import os
import re
import secrets
import threading
import time
import unicodedata
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

VERSAO = "1.3.0"
HOST = os.environ.get("RODA_HOST", "127.0.0.1")
PORTA = int(os.environ.get("RODA_PORT", "8020"))
REVISAO = os.environ.get("RODA_REVISION", "")
DADOS = Path(os.environ.get("RODA_DATA_DIR", Path(__file__).with_name("dados")))
WEB = Path(__file__).with_name("web").resolve()
PERGUNTAS = Path(__file__).with_name("perguntas")
PREFIXO = "/roda-de-perguntas"

PERGUNTAS_POR_PARTIDA = 15
MIN_PERGUNTAS = 5
MAX_JOGADORES = 16  # contando o organizador, se ele jogar
MAX_PEDIDOS = 24
MAX_SALAS = 60
SALAS_POR_IP_HORA = 20
VALIDADE_SALA = 12 * 3600
ESPERA_MAXIMA = 25  # segundos de long polling
MAX_ESPERANDO = 400
MAX_VISTAS = 600
TEMPOS = (0, 15, 20, 30, 45, 60)  # 0 = sem limite de tempo
TEMPO_PADRAO = 30
TOLERANCIA = 1.5  # segundos aceitos depois do prazo (atraso da rede)
PONTOS_ACERTO = 100
BONUS_RAPIDEZ = 50
FAIXAS = {
    "todas": "Todas as idades",
    "adulto": "Só adultos",
    "infantil": "Até 12 anos",
    "junior": "9 a 10 anos · mais fácil",
}
NIVEIS_POR_FAIXA = {
    "todas": {"geral", "adulto", "infantil"},
    "adulto": {"adulto"},
    "infantil": {"infantil"},
    "junior": {"junior"},
}
ALFABETO_CODIGO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

FRASES_TODOS = ["Todo mundo acertou! Essa estava fácil.", "Gabaritaram essa! Ninguém errou."]
FRASES_NINGUEM = ["Ninguém acertou essa! Pegadinha da rodada.", "Zero acertos. Essa derrubou geral!"]
FRASES_SEQUENCIA = {
    3: "{nome} acertou 3 seguidas!",
    5: "{nome} está on fire: 5 seguidas!",
    7: "{nome} não erra! 7 seguidas.",
    10: "{nome} é enciclopédia: 10 seguidas!",
}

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


# ---------------------------------------------------------------- banco de perguntas

def carregar_banco(pasta=PERGUNTAS):
    """Lê os arquivos de perguntas. Devolve (temas em ordem, perguntas por id)."""
    temas, banco = [], {}
    for arquivo in sorted(pasta.glob("*.json")):
        conteudo = json.loads(arquivo.read_text("utf-8"))
        tema = {"id": conteudo["tema"], "nome": conteudo["nome"], "ordem": conteudo.get("ordem", 99)}
        tema["padrao"] = conteudo.get("padrao", True)
        temas.append(tema)
        for p in conteudo["perguntas"]:
            if p["id"] in banco:
                raise ValueError(f"Pergunta repetida: {p['id']}")
            banco[p["id"]] = {**p, "tema": tema["id"]}
    temas.sort(key=lambda t: (t["ordem"], t["nome"]))
    for tema in temas:
        do_tema = [p for p in banco.values() if p["tema"] == tema["id"]]
        for faixa, niveis in NIVEIS_POR_FAIXA.items():
            campo = "total" if faixa == "todas" else faixa
            tema[campo] = sum(p["nivel"] in niveis for p in do_tema)
        del tema["ordem"]
    return temas, banco


TEMAS, BANCO = carregar_banco()
TEMAS_PADRAO = tuple(t["id"] for t in TEMAS if t["padrao"])
NOME_TEMA = {t["id"]: t["nome"] for t in TEMAS}

# As salas existentes guardam ids e a ordem das alternativas.
# O banco legado só é consultado para retomar perguntas já sorteadas.
BANCO_LEGADO = {}
for arquivo in sorted((PERGUNTAS / "legado").glob("*.json")):
    BANCO_LEGADO.update(json.loads(arquivo.read_text("utf-8")))


def candidatas(temas, faixa):
    niveis = NIVEIS_POR_FAIXA[faixa]
    return [p for p in BANCO.values() if p["tema"] in temas and p["nivel"] in niveis]


def escolher_perguntas(temas, faixa, vistas, usadas, quantidade=PERGUNTAS_POR_PARTIDA):
    """Escolhe as perguntas da partida evitando repetição.

    O peso de cada pergunta é quantas pessoas da sala já a viram (pelo histórico de
    cada aparelho); perguntas já usadas nesta sala pesam muito mais. A cada passo,
    escolhe a pergunta de menor peso e, entre as empatadas, a do tema que apareceu
    menos vezes, para misturar os temas. Só repete quando o banco filtrado acaba.
    """
    usadas = set(usadas)
    por_tema = {}
    for p in candidatas(temas, faixa):
        peso = sum(p["id"] in v for v in vistas) + (1000 if p["id"] in usadas else 0)
        por_tema.setdefault(p["tema"], []).append((peso, sorte.random(), p["id"]))
    for lista in por_tema.values():
        lista.sort()
    escolhidas, contagem, ultimo = [], {t: 0 for t in por_tema}, None
    while len(escolhidas) < quantidade and any(por_tema.values()):
        opcoes = [t for t, lista in por_tema.items() if lista]
        menor = min(por_tema[t][0][0] for t in opcoes)
        opcoes = [t for t in opcoes if por_tema[t][0][0] == menor]
        sorte.shuffle(opcoes)
        # Prefere o tema menos usado e evita dois seguidos do mesmo tema.
        opcoes.sort(key=lambda t: (contagem[t], t == ultimo))
        tema = opcoes[0]
        escolhidas.append(por_tema[tema].pop(0)[2])
        contagem[tema] += 1
        ultimo = tema
    return escolhidas


def alternativas(pergunta):
    """Alternativas na ordem original: a correta é a de índice 0."""
    return [pergunta["certa"], *pergunta["erradas"]]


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


def validar_vistas(valor):
    """Histórico de perguntas já vistas pelo aparelho (só ids conhecidos)."""
    if not isinstance(valor, list):
        return []
    return [v for v in valor[-MAX_VISTAS:] if isinstance(v, str) and v in BANCO]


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
    del sala["feed"][:-40]


def alterar(sala):
    sala["versao"] += 1
    sala["atualizada"] = time.time()
    estado_global["sujo"] = True
    condicao.notify_all()


def zerar_placar(jogador):
    jogador.update(pontos=0, acertos=0, tempo=0.0, sequencia=0, melhor_sequencia=0, historico=[])


def pergunta_atual(sala):
    if not 0 <= sala["indice"] < len(sala["perguntas"]):
        return None, None
    item = sala["perguntas"][sala["indice"]]
    return item, BANCO.get(item["id"]) or BANCO_LEGADO.get(item["id"])


def ranking(sala):
    jogadores = sorted(em_jogo(sala), key=lambda j: (-j["pontos"], -j["acertos"], j["tempo"], j["id"]))
    lista = []
    for j in jogadores:
        posicao = 1 + sum(o["pontos"] > j["pontos"] for o in jogadores)
        lista.append({
            "id": j["id"],
            "nome": j["nome"],
            "posicao": posicao,
            "pontos": j["pontos"],
            "acertos": j["acertos"],
            "melhor_sequencia": j["melhor_sequencia"],
            "organizador": j.get("organizador", False),
        })
    return lista


# ---------------------------------------------------------------- partida

def iniciar_partida(sala, vistas_org):
    config = sala["config"]
    if not em_jogo(sala):
        raise ErroJogo("Libere pelo menos uma pessoa antes de começar.", HTTPStatus.CONFLICT)
    if vistas_org:
        sala["vistas_org"] = vistas_org
    vistas = [set(sala["vistas_org"])] + [set(j["vistas"]) for j in em_jogo(sala) if not j.get("organizador")]
    ids = escolher_perguntas(config["temas"], config["faixa"], vistas, sala["usadas"])
    if len(ids) < MIN_PERGUNTAS:
        raise ErroJogo("Poucas perguntas com esses filtros. Escolha mais temas.", HTTPStatus.CONFLICT)
    sala["perguntas"] = []
    for pid in ids:
        ordem = list(range(len(alternativas(BANCO[pid]))))
        sorte.shuffle(ordem)
        sala["perguntas"].append({"id": pid, "ordem": ordem})
    sala["usadas"] = (sala["usadas"] + ids)[-MAX_VISTAS:]
    for jogador in sala["jogadores"]:
        zerar_placar(jogador)
    sala["indice"] = -1
    temas = (
        "todos os temas padrão" if tuple(config["temas"]) == TEMAS_PADRAO
        else ", ".join(NOME_TEMA[t] for t in config["temas"])
    )
    registrar(sala, f"Partida {sala['partida']} começou! {len(ids)} perguntas de {temas}.")
    proxima_pergunta(sala)


def proxima_pergunta(sala):
    sala["indice"] += 1
    sala["fase"] = "pergunta"
    sala["respostas"] = {}
    sala["resultado"] = None
    sala["inicio"] = time.time()
    tempo = sala["config"]["tempo"]
    sala["prazo"] = sala["inicio"] + tempo if tempo else None


def responder(sala, jogador, dados):
    if sala["fase"] != "pergunta":
        raise ErroJogo("Agora não é hora de responder.", HTTPStatus.CONFLICT)
    if jogador["status"] != "liberado":
        raise ErroJogo("Aguarde o organizador liberar você.", HTTPStatus.CONFLICT)
    try:
        indice, escolha = int(dados.get("pergunta")), int(dados.get("alternativa"))
    except (TypeError, ValueError):
        raise ErroJogo("Resposta inválida.") from None
    if indice != sala["indice"]:
        raise ErroJogo("Essa pergunta já passou.", HTTPStatus.CONFLICT)
    item, _ = pergunta_atual(sala)
    if not 0 <= escolha < len(item["ordem"]):
        raise ErroJogo("Resposta inválida.")
    chave = str(jogador["id"])
    if chave in sala["respostas"]:
        raise ErroJogo("Você já respondeu esta pergunta.", HTTPStatus.CONFLICT)
    agora = time.time()
    if sala["prazo"] and agora > sala["prazo"] + TOLERANCIA:
        raise ErroJogo("O tempo acabou.", HTTPStatus.CONFLICT)
    sala["respostas"][chave] = {"a": escolha, "t": round(min(agora - sala["inicio"], sala["config"]["tempo"] or 1e9), 2)}
    if all(str(j["id"]) in sala["respostas"] for j in em_jogo(sala)):
        revelar(sala)


def revelar(sala):
    if sala["fase"] != "pergunta":
        return
    item, _ = pergunta_atual(sala)
    certa = item["ordem"].index(0)
    tempo = sala["config"]["tempo"]
    contagem = [0] * len(item["ordem"])
    ganhos, acertaram = {}, []
    for jogador in em_jogo(sala):
        resposta = sala["respostas"].get(str(jogador["id"]))
        acertou = bool(resposta) and resposta["a"] == certa
        if resposta:
            contagem[resposta["a"]] += 1
        pontos = 0
        if acertou:
            pontos = PONTOS_ACERTO
            if tempo:
                pontos += round(BONUS_RAPIDEZ * max(0.0, 1 - resposta["t"] / tempo))
            jogador["acertos"] += 1
            jogador["tempo"] = round(jogador["tempo"] + resposta["t"], 2)
            jogador["sequencia"] += 1
            jogador["melhor_sequencia"] = max(jogador["melhor_sequencia"], jogador["sequencia"])
            acertaram.append((resposta["t"], jogador))
        else:
            jogador["sequencia"] = 0
        jogador["pontos"] += pontos
        jogador["historico"].append(acertou)
        ganhos[str(jogador["id"])] = pontos
    acertaram.sort(key=lambda par: par[0])
    sala["resultado"] = {"certa": certa, "contagem": contagem, "ganhos": ganhos}
    sala["fase"] = "revelacao"
    sala["prazo"] = None

    participantes = em_jogo(sala)
    if participantes and len(acertaram) == len(participantes) and len(participantes) > 1:
        registrar(sala, sorte.choice(FRASES_TODOS), "clima")
    elif participantes and not acertaram:
        registrar(sala, sorte.choice(FRASES_NINGUEM), "clima")
    elif acertaram:
        quem = [j for _, j in acertaram]
        if len(quem) == 1:
            registrar(sala, f"Só {quem[0]['nome']} acertou!", "vitoria")
        else:
            registrar(sala, f"{quem[0]['nome']} acertou mais rápido. Acertaram: {nomes(quem)}.", "vitoria")
    for _, jogador in acertaram:
        frase = FRASES_SEQUENCIA.get(jogador["sequencia"])
        if frase:
            registrar(sala, frase.format(nome=jogador["nome"]), "clima")


def finalizar(sala):
    sala["fase"] = "final"
    sala["prazo"] = None
    lista = ranking(sala)
    if lista:
        primeiros = [r for r in lista if r["posicao"] == 1]
        if len(primeiros) == 1:
            registrar(sala, f"{primeiros[0]['nome']} venceu a partida com {primeiros[0]['pontos']} pontos!", "vitoria")
        else:
            registrar(sala, f"Empate no topo! {nomes(primeiros)} com {primeiros[0]['pontos']} pontos.", "vitoria")
    # Quem jogou viu estas perguntas: entra no histórico do aparelho no servidor também.
    ids = [p["id"] for p in sala["perguntas"][: sala["indice"] + 1]]
    for jogador in em_jogo(sala):
        jogador["vistas"] = (jogador["vistas"] + ids)[-MAX_VISTAS:]


def verificar_prazo(sala, agora=None):
    """Revela a pergunta quando o tempo acaba. Devolve True se mudou a sala."""
    if sala["fase"] == "pergunta" and sala["prazo"] and (agora or time.time()) >= sala["prazo"]:
        revelar(sala)
        return True
    return False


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
        raise ErroJogo("Muitas rodas acontecendo agora. Tente em alguns minutos.", HTTPStatus.SERVICE_UNAVAILABLE)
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
        "config": {
            "temas": list(TEMAS_PADRAO),
            "faixa": dados["faixa"] if dados.get("faixa") in tuple(FAIXAS) else "todas",
            "tempo": TEMPO_PADRAO,
        },
        "jogadores": [],
        "perguntas": [],
        "indice": -1,
        "inicio": None,
        "prazo": None,
        "respostas": {},
        "resultado": None,
        "usadas": [],
        "vistas_org": validar_vistas(dados.get("vistas")),
        "feed": [],
    }
    registrar(sala, f"{nome} abriu a sala {codigo}.")
    if dados.get("joga"):
        adicionar_jogador(sala, nome, dispositivo, status="liberado", organizador=True)
    salas[codigo] = sala
    estado_global["sujo"] = True
    return sala


def adicionar_jogador(sala, nome, dispositivo, status="pendente", organizador=False, vistas=None):
    chave = chave_nome(nome)
    if any(chave_nome(j["nome"]) == chave for j in sala["jogadores"] if j["status"] != "recusado"):
        raise ErroJogo("Já tem alguém com esse nome na sala. Use um apelido.", HTTPStatus.CONFLICT)
    if len([j for j in sala["jogadores"] if j["status"] != "recusado"]) >= MAX_PEDIDOS:
        raise ErroJogo("A sala está cheia.", HTTPStatus.CONFLICT)
    if status == "liberado" and len(em_jogo(sala)) >= MAX_JOGADORES:
        raise ErroJogo(f"Limite de {MAX_JOGADORES} participantes atingido.", HTTPStatus.CONFLICT)
    jogador = {
        "id": novo_id(sala),
        "nome": nome,
        "dispositivo": dispositivo,
        "status": status,
        "organizador": organizador,
        "vistas": vistas or [],
    }
    zerar_placar(jogador)
    sala["jogadores"].append(jogador)
    return jogador


def jogador_do_aparelho(sala, dispositivo):
    return next((j for j in sala["jogadores"] if j["dispositivo"] == dispositivo), None)


def entrar(sala, dados):
    dispositivo = validar_dispositivo(dados.get("dispositivo"))
    existente = jogador_do_aparelho(sala, dispositivo)
    if existente:
        if existente["status"] == "recusado":
            raise ErroJogo("O organizador não liberou este aparelho.", HTTPStatus.FORBIDDEN)
        return existente
    if dispositivo == sala["org_dispositivo"]:
        raise ErroJogo("Este aparelho é o do organizador. Marque \"Eu também jogo\" no painel.", HTTPStatus.CONFLICT)
    if sala["fase"] == "final":
        raise ErroJogo("A partida terminou. Peça ao organizador para abrir a próxima.", HTTPStatus.CONFLICT)
    jogador = adicionar_jogador(
        sala, normalizar_nome(dados.get("nome")), dispositivo, vistas=validar_vistas(dados.get("vistas"))
    )
    registrar(sala, f"{jogador['nome']} pediu para entrar.")
    return jogador


def achar_jogador(sala, dados):
    try:
        alvo = int(dados.get("id"))
    except (TypeError, ValueError):
        raise ErroJogo("Participante inválido.") from None
    jogador = next((j for j in sala["jogadores"] if j["id"] == alvo), None)
    if not jogador:
        raise ErroJogo("Participante não encontrado.", HTTPStatus.NOT_FOUND)
    return jogador


def liberar(sala, jogador):
    if jogador["status"] == "liberado":
        return
    if len(em_jogo(sala)) >= MAX_JOGADORES:
        raise ErroJogo(f"Limite de {MAX_JOGADORES} participantes atingido.", HTTPStatus.CONFLICT)
    jogador["status"] = "liberado"
    zerar_placar(jogador)
    if sala["fase"] in ("pergunta", "revelacao"):
        # Entra no meio da partida com zero ponto; as perguntas anteriores contam como erro.
        jogador["historico"] = [False] * (sala["indice"] + (sala["fase"] == "revelacao"))
        registrar(sala, f"{jogador['nome']} entrou na roda no meio da partida.")
    else:
        registrar(sala, f"{jogador['nome']} entrou na roda.")


def configurar(sala, dados):
    if sala["fase"] not in ("espera", "final"):
        raise ErroJogo("Mude as regras entre uma partida e outra.", HTTPStatus.CONFLICT)
    config = sala["config"]
    if "temas" in dados:
        temas = [t["id"] for t in TEMAS if t["id"] in (dados.get("temas") or [])]
        if not temas:
            raise ErroJogo("Escolha pelo menos um tema.")
        config["temas"] = temas
    if "faixa" in dados:
        if dados["faixa"] not in FAIXAS:
            raise ErroJogo("Faixa de idade inválida.")
        config["faixa"] = dados["faixa"]
    if "tempo" in dados:
        try:
            tempo = int(dados["tempo"])
        except (TypeError, ValueError):
            tempo = -1
        if tempo not in TEMPOS:
            raise ErroJogo("Tempo inválido.")
        config["tempo"] = tempo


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
        if jogador["status"] == "liberado":
            registrar(sala, f"{jogador['nome']} saiu da roda.")
        jogador["status"] = "recusado"
        sala["respostas"].pop(str(jogador["id"]), None)
        if fase == "pergunta" and em_jogo(sala) and all(str(j["id"]) in sala["respostas"] for j in em_jogo(sala)):
            revelar(sala)
    elif acao == "remover":
        # Remove o registro: o aparelho pode pedir para entrar de novo.
        jogador = achar_jogador(sala, dados)
        if jogador["status"] == "liberado":
            raise ErroJogo("Tire a pessoa da roda antes.", HTTPStatus.CONFLICT)
        sala["jogadores"].remove(jogador)
    elif acao == "organizador_joga":
        if fase not in ("espera", "final"):
            raise ErroJogo("Mude isso entre uma partida e outra.", HTTPStatus.CONFLICT)
        meu = jogador_do_aparelho(sala, sala["org_dispositivo"])
        if dados.get("joga") and not meu:
            adicionar_jogador(sala, sala["org_nome"], sala["org_dispositivo"], "liberado", organizador=True)
        elif not dados.get("joga") and meu:
            sala["jogadores"].remove(meu)
    elif acao == "configurar":
        configurar(sala, dados)
    elif acao == "iniciar":
        if fase not in ("espera", "final"):
            raise ErroJogo("A partida já começou.", HTTPStatus.CONFLICT)
        if fase == "final":
            sala["partida"] += 1
        iniciar_partida(sala, validar_vistas(dados.get("vistas")))
    elif acao == "revelar":
        if fase != "pergunta":
            raise ErroJogo("Não há pergunta aberta.", HTTPStatus.CONFLICT)
        revelar(sala)
    elif acao == "proxima":
        if fase != "revelacao":
            raise ErroJogo("Revele a resposta antes.", HTTPStatus.CONFLICT)
        if sala["indice"] + 1 >= len(sala["perguntas"]):
            finalizar(sala)
        else:
            proxima_pergunta(sala)
    elif acao == "encerrar":
        if fase in ("pergunta", "revelacao"):
            if fase == "pergunta":
                sala["indice"] -= 1  # a pergunta aberta não conta
            finalizar(sala)
            registrar(sala, "O organizador encerrou a partida.")
    elif acao == "nova_partida":
        if fase in ("pergunta", "revelacao"):
            raise ErroJogo("Encerre a partida atual primeiro.", HTTPStatus.CONFLICT)
        if fase == "final":
            sala["partida"] += 1
        sala.update(fase="espera", perguntas=[], indice=-1, respostas={}, resultado=None, prazo=None)
        sala["jogadores"] = [j for j in sala["jogadores"] if j["status"] != "recusado"]
        for jogador in sala["jogadores"]:
            zerar_placar(jogador)
        registrar(sala, f"Partida {sala['partida']} aberta. Placar zerado!")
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
    organizador = bool(token) and secrets.compare_digest(str(token), sala["token_org"])
    eu = jogador_do_aparelho(sala, dispositivo) if dispositivo else None
    fase = sala["fase"]
    agora = time.time()
    lista = ranking(sala)
    posicoes = {r["id"]: r["posicao"] for r in lista}
    respondeu = set(sala["respostas"]) if fase == "pergunta" else set()
    visiveis = sala["jogadores"] if organizador else em_jogo(sala)
    resposta = {
        "codigo": sala["codigo"],
        "versao": sala["versao"],
        "fase": fase,
        "partida": sala["partida"],
        "organizador_nome": sala["org_nome"],
        "config": {
            **sala["config"],
            "temas_nomes": [NOME_TEMA[t] for t in sala["config"]["temas"]],
            "faixa_nome": FAIXAS[sala["config"]["faixa"]],
        },
        "temas": TEMAS,
        "faixas": FAIXAS,
        "tempos": TEMPOS,
        "max_jogadores": MAX_JOGADORES,
        "em_jogo": len(em_jogo(sala)),
        "total": len(sala["perguntas"]),
        "numero": sala["indice"] + 1,
        "jogadores": [
            {
                "id": j["id"],
                "nome": j["nome"],
                "status": j["status"],
                "organizador": j.get("organizador", False),
                "pontos": j["pontos"],
                "respondeu": str(j["id"]) in respondeu,
            }
            for j in visiveis
        ],
        "ranking": lista,
        "pergunta": None,
        "feed": sala["feed"][-15:],
        "eu": None,
        "org": None,
    }
    item, pergunta = pergunta_atual(sala)
    if fase in ("pergunta", "revelacao") and pergunta:
        textos = alternativas(pergunta)
        dados = {
            "id": pergunta["id"],
            "numero": sala["indice"] + 1,
            "tema": pergunta["tema"],
            "tema_nome": NOME_TEMA[pergunta["tema"]],
            "texto": pergunta["pergunta"],
            "alternativas": [textos[i] for i in item["ordem"]],
            "tempo": sala["config"]["tempo"],
            "restante": round(max(0.0, sala["prazo"] - agora), 2) if sala["prazo"] else None,
            "respondidas": len(sala["respostas"]),
        }
        if fase == "revelacao":
            dados.update(
                certa=sala["resultado"]["certa"],
                contagem=sala["resultado"]["contagem"],
                explicacao=pergunta["explicacao"],
            )
            if "motivos" in pergunta:
                dados["motivos"] = [
                    {"alternativa": posicao, "texto": pergunta["motivos"][indice - 1]}
                    for posicao, indice in enumerate(item["ordem"]) if indice != 0
                ]
            if "fonte" in pergunta:
                dados["fonte"] = pergunta["fonte"]
        resposta["pergunta"] = dados
    if eu:
        minha = sala["respostas"].get(str(eu["id"])) if fase in ("pergunta", "revelacao") else None
        resposta["eu"] = {
            "id": eu["id"],
            "nome": eu["nome"],
            "status": eu["status"],
            "organizador": eu.get("organizador", False),
            "pontos": eu["pontos"],
            "acertos": eu["acertos"],
            "posicao": posicoes.get(eu["id"]),
            "historico": eu["historico"],
            "resposta": minha["a"] if minha else None,
            "ganho": (sala["resultado"] or {}).get("ganhos", {}).get(str(eu["id"])) if fase == "revelacao" else None,
        }
    if organizador:
        org = {"respostas": None}
        if fase == "revelacao":
            # Quem marcou o quê, para o organizador comentar a resposta.
            org["respostas"] = {
                j["nome"]: sala["respostas"].get(str(j["id"]), {}).get("a") for j in em_jogo(sala)
            }
            org["ganhos"] = {
                j["nome"]: sala["resultado"]["ganhos"].get(str(j["id"]), 0) for j in em_jogo(sala)
            }
        resposta["org"] = org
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
        if sala.get("atualizada", 0) <= limite:
            continue
        # Pergunta removida do banco depois de uma atualização: encerra a partida.
        if any(p["id"] not in BANCO and p["id"] not in BANCO_LEGADO for p in sala.get("perguntas", [])):
            sala.update(fase="espera", perguntas=[], indice=-1, respostas={}, resultado=None, prazo=None)
        if sala["fase"] == "pergunta" and sala.get("prazo"):
            # O tempo parou enquanto o servidor reiniciava: devolve o que faltava.
            restante = max(5.0, sala["prazo"] - sala["atualizada"])
            sala["prazo"] = time.time() + restante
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
                if verificar_prazo(sala, agora):
                    alterar(sala)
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
    ".webmanifest": "application/manifest+json",
}
ROTA_SALA = re.compile(r"/api/salas/([A-Za-z0-9]{4})/(estado|entrar|sair|responder|organizador)")


class Manipulador(BaseHTTPRequestHandler):
    server_version = "RodaDePerguntas"
    sys_version = ""
    protocol_version = "HTTP/1.1"

    def log_message(self, formato, *args):
        if os.environ.get("RODA_LOG"):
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
                    "app": "roda-de-perguntas", "versao": VERSAO, "revisao": REVISAO, "perguntas": len(BANCO),
                })
            if caminho == "/api/temas":
                return self.responder_json({"temas": TEMAS, "faixas": FAIXAS, "tempos": TEMPOS})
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
                verificar_prazo(sala)
                if acao == "entrar":
                    entrar(sala, dados)
                elif acao == "responder":
                    jogador = jogador_do_aparelho(sala, validar_dispositivo(dados.get("dispositivo")))
                    if not jogador:
                        raise ErroJogo("Entre na sala antes de responder.", HTTPStatus.FORBIDDEN)
                    responder(sala, jogador, dados)
                elif acao == "sair":
                    jogador = jogador_do_aparelho(sala, validar_dispositivo(dados.get("dispositivo")))
                    if jogador and not jogador.get("organizador"):
                        sala["jogadores"].remove(jogador)
                        sala["respostas"].pop(str(jogador["id"]), None)
                        if jogador["status"] == "liberado":
                            registrar(sala, f"{jogador['nome']} saiu da roda.")
                            if sala["fase"] == "pergunta" and em_jogo(sala) and all(
                                str(j["id"]) in sala["respostas"] for j in em_jogo(sala)
                            ):
                                revelar(sala)
                else:
                    token = str(dados.get("token") or "")
                    if not secrets.compare_digest(token, sala["token_org"]):
                        raise ErroJogo("Somente o organizador pode fazer isso.", HTTPStatus.FORBIDDEN)
                    if dados.get("acao") == "fechar_sala":
                        fechar_sala(sala)
                        return self.responder_json({"encerrada": True, "codigo": codigo})
                    acao_organizador(sala, dados)
                alterar(sala)
                return self.responder_json(visao(sala, dados.get("dispositivo"), dados.get("token")))
        except ErroJogo as erro:
            self.erro(str(erro), erro.status)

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
            if verificar_prazo(sala):
                alterar(sala)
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
        conteudo = alvo.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", TIPOS[alvo.suffix])
        self.send_header("Content-Length", str(len(conteudo)))
        self.send_header("Cache-Control", "no-cache")
        self.cabecalhos_comuns()
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(conteudo)


def main():
    carregar()
    threading.Thread(target=manutencao, daemon=True).start()
    servidor = ThreadingHTTPServer((HOST, PORTA), Manipulador)
    servidor.daemon_threads = True
    print(f"Roda de Perguntas {VERSAO} com {len(BANCO)} perguntas em http://{HOST}:{PORTA}/", flush=True)
    servidor.serve_forever()


if __name__ == "__main__":
    main()
