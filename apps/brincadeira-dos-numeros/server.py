"""Brincadeira dos Números: jogo de cartelas para famílias, sem apostas.

Servidor HTTP sem dependências externas (Python 3.12). Guarda as salas em memória e
grava uma cópia em JSON no diretório de dados para retomar após reinícios. Os
aparelhos acompanham a sala por long polling em ``api/salas/<código>/estado``.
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

VERSAO = "1.0.0"
HOST = os.environ.get("BRINCADEIRA_HOST", "127.0.0.1")
PORTA = int(os.environ.get("BRINCADEIRA_PORT", "8010"))
REVISAO = os.environ.get("BRINCADEIRA_REVISION", "")
DADOS = Path(os.environ.get("BRINCADEIRA_DATA_DIR", Path(__file__).with_name("dados")))
WEB = Path(__file__).with_name("web").resolve()
PREFIXO = "/brincadeira-dos-numeros"

MAX_CARTELAS = 11  # limite de propósito: brincadeira de família, não evento.
MAX_PEDIDOS = 20  # cartelas + pedidos pendentes numa sala
MAX_SALAS = 60
SALAS_POR_IP_HORA = 20
VALIDADE_SALA = 12 * 3600
ESPERA_MAXIMA = 25  # segundos de long polling
MAX_ESPERANDO = 400
LETRAS = "BINGO"
PREMIOS = {
    "horizontal": "Linha horizontal",
    "vertical": "Linha vertical",
    "cheia": "Cartela cheia",
    "azarao": "Azarão",
}
PREMIO_FRASE = {
    "horizontal": "a linha horizontal",
    "vertical": "a linha vertical",
    "cheia": "a cartela cheia",
}
ALFABETO_CODIGO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

FRASES_BOLA = {
    1: "Começou a brincadeira!",
    7: "Sete, o número da sorte.",
    10: "Camisa 10 em campo!",
    11: "Um atrás do outro.",
    13: "Treze, sem superstição.",
    15: "Debutante na roda!",
    18: "Maior de idade.",
    22: "Dois patinhos na lagoa.",
    25: "Dia de Natal!",
    30: "Trintou!",
    33: "Idade de Cristo.",
    40: "Quarentão, mas com tudo em cima.",
    45: "Fim do primeiro tempo.",
    50: "Meio século.",
    51: "Uma boa ideia.",
    55: "Dois cinquinhos.",
    60: "Sessentão.",
    70: "Setentão, firme e forte.",
    75: "A última da lista!",
}
FRASES_NA_BOA = [
    "{nome} tá na boa! Falta um para {premio}.",
    "Olha {nome}: só falta um para {premio}!",
    "{nome} tá por um fio para {premio}.",
    "Segura a emoção, {nome}! Falta um para {premio}.",
]
FRASES_NA_TRAVE = [
    "Na trave, {nome}!",
    "Quase, {nome}! Não foi dessa vez.",
    "Passou raspando, {nome}.",
    "{nome} continua por um. Segura aí!",
]
FRASES_BOLA_PERDIDA = [
    "Ninguém tinha o {bola}. Bola perdida!",
    "O {bola} passou batido por todo mundo.",
]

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


# ---------------------------------------------------------------- regras do jogo

def nova_cartela(existentes):
    """Cartela tradicional de 75 números: colunas B-I-N-G-O, centro livre (0)."""
    while True:
        colunas = []
        for c in range(5):
            faixa = range(c * 15 + 1, c * 15 + 16)
            numeros = sorted(sorte.sample(faixa, 4 if c == 2 else 5))
            if c == 2:
                numeros.insert(2, 0)
            colunas.append(numeros)
        grade = [[colunas[c][l] for c in range(5)] for l in range(5)]
        if grade not in existentes:
            return grade


def faltas(grade, marcados):
    linhas = [sum(n not in marcados for n in linha) for linha in grade]
    colunas = [sum(grade[l][c] not in marcados for l in range(5)) for c in range(5)]
    return {"horizontal": min(linhas), "vertical": min(colunas), "cheia": sum(linhas)}


def letra(numero):
    return LETRAS[(numero - 1) // 15]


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


def com_cartela(sala):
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


def dar_cartela(sala, jogador):
    existentes = [j["cartela"] for j in sala["jogadores"] if j.get("cartela")]
    jogador["cartela"] = nova_cartela(existentes)
    jogador["faltas"] = faltas(jogador["cartela"], {0})
    jogador["completou"] = None
    jogador["ganhou"] = []


def nomes(lista):
    lista = [j["nome"] for j in lista]
    if len(lista) == 1:
        return lista[0]
    return ", ".join(lista[:-1]) + " e " + lista[-1]


def avaliar(sala, bola):
    jogadores = com_cartela(sala)
    marcados = set(sala["sorteados"]) | {0}
    antes = {}
    for j in jogadores:
        antes[j["id"]] = j["faltas"]
        j["faltas"] = faltas(j["cartela"], marcados)
        if j["faltas"]["cheia"] == 0 and j["completou"] is None:
            j["completou"] = len(sala["sorteados"])

    novos = []
    for premio in sala["premios"]:
        if premio in sala["vencedores"]:
            continue
        if premio == "azarao":
            if not jogadores or any(j["completou"] is None for j in jogadores):
                continue
            ultimo = max(j["completou"] for j in jogadores)
            ganhadores = [j for j in jogadores if j["completou"] == ultimo]
        else:
            ganhadores = [j for j in jogadores if j["faltas"][premio] == 0]
        if not ganhadores:
            continue
        for j in ganhadores:
            j["ganhou"].append(premio)
        sala["vencedores"][premio] = {
            "bola": bola,
            "ordem": len(sala["sorteados"]),
            "jogadores": [j["id"] for j in ganhadores],
        }
        novos.append(premio)
        aviso = {
            "id": novo_id(sala),
            "premio": premio,
            "titulo": PREMIOS[premio],
            "bola": bola,
            "ganhadores": [{"nome": j["nome"], "cartela": j["cartela"]} for j in ganhadores],
            "lido": False,
        }
        sala["avisos"].append(aviso)
        if premio == "azarao":
            texto = f"Azarão da rodada: {nomes(ganhadores)}! Chegou por último, mas chegou."
        elif len(ganhadores) == 1:
            texto = f"{ganhadores[0]['nome']} completou {PREMIO_FRASE[premio]}!"
        else:
            texto = f"Empate! {nomes(ganhadores)} completaram {PREMIO_FRASE[premio]}."
        registrar(sala, texto, "vitoria")

    # Frases de clima: quem ficou a um número de um prêmio ainda aberto.
    abertos = [p for p in sala["premios"] if p in PREMIO_FRASE and p not in sala["vencedores"]]
    frases = []
    for j in jogadores:
        for premio in abertos:
            agora, anterior = j["faltas"][premio], antes[j["id"]][premio]
            if agora == 1 and anterior > 1:
                frases.append(sorte.choice(FRASES_NA_BOA).format(nome=j["nome"], premio=PREMIO_FRASE[premio]))
                break
            if agora == 1 and anterior == 1 and sorte.random() < 0.35:
                frases.append(sorte.choice(FRASES_NA_TRAVE).format(nome=j["nome"]))
                break
    sorte.shuffle(frases)
    for frase in frases[:3]:
        registrar(sala, frase, "clima")
    alguem_tinha = any(bola in sum(j["cartela"], []) for j in jogadores)
    if not novos and not frases and not alguem_tinha and sorte.random() < 0.3:
        registrar(sala, sorte.choice(FRASES_BOLA_PERDIDA).format(bola=bola), "clima")

    if all(p in sala["vencedores"] for p in sala["premios"]) or len(sala["sorteados"]) == 75:
        sala["fase"] = "encerrada"
        registrar(sala, "Fim da rodada. Obrigado por brincar!", "info")
    return novos


def sortear(sala):
    if sala["fase"] != "jogando":
        raise ErroJogo("A rodada não está em andamento.", HTTPStatus.CONFLICT)
    restantes = [n for n in range(1, 76) if n not in set(sala["sorteados"])]
    bola = sorte.choice(restantes)
    sala["sorteados"].append(bola)
    frase = FRASES_BOLA.get(bola)
    registrar(sala, f"{letra(bola)} {bola}" + (f" · {frase}" if frase else ""), "bola")
    return avaliar(sala, bola)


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
        raise ErroJogo("Muitas brincadeiras acontecendo agora. Tente em alguns minutos.", HTTPStatus.SERVICE_UNAVAILABLE)
    if dados.get("aceite") is not True:
        raise ErroJogo("É preciso confirmar que a brincadeira é sem apostas nem prêmios em dinheiro.")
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
        "rodada": 1,
        "premios": list(PREMIOS),
        "jogadores": [],
        "sorteados": [],
        "vencedores": {},
        "avisos": [],
        "feed": [],
    }
    registrar(sala, f"{nome} abriu a sala {codigo}.")
    if dados.get("joga"):
        jogador = adicionar_jogador(sala, nome, dispositivo, status="liberado")
        jogador["organizador"] = True
    salas[codigo] = sala
    estado_global["sujo"] = True
    return sala


def adicionar_jogador(sala, nome, dispositivo, status="pendente"):
    chave = chave_nome(nome)
    if any(chave_nome(j["nome"]) == chave for j in sala["jogadores"] if j["status"] != "recusado"):
        raise ErroJogo("Já tem alguém com esse nome na sala. Use um apelido.", HTTPStatus.CONFLICT)
    if len([j for j in sala["jogadores"] if j["status"] != "recusado"]) >= MAX_PEDIDOS:
        raise ErroJogo("A sala está cheia.", HTTPStatus.CONFLICT)
    if status == "liberado" and len(com_cartela(sala)) >= MAX_CARTELAS:
        raise ErroJogo(f"Limite de {MAX_CARTELAS} cartelas atingido.", HTTPStatus.CONFLICT)
    jogador = {
        "id": novo_id(sala),
        "nome": nome,
        "dispositivo": dispositivo,
        "status": status,
        "cartela": None,
        "faltas": None,
        "completou": None,
        "ganhou": [],
        "organizador": False,
    }
    if status == "liberado":
        dar_cartela(sala, jogador)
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
        raise ErroJogo("Este aparelho é o do organizador. Use a opção de cartela do organizador.", HTTPStatus.CONFLICT)
    if sala["fase"] != "espera":
        raise ErroJogo("A rodada já começou. Peça ao organizador para abrir a próxima.", HTTPStatus.CONFLICT)
    jogador = adicionar_jogador(sala, normalizar_nome(dados.get("nome")), dispositivo)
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


def acao_organizador(sala, dados):
    acao = dados.get("acao")
    fase = sala["fase"]
    if acao == "liberar":
        jogador = achar_jogador(sala, dados)
        if fase != "espera":
            raise ErroJogo("Libere participantes antes de começar a rodada.", HTTPStatus.CONFLICT)
        if jogador["status"] != "liberado":
            if len(com_cartela(sala)) >= MAX_CARTELAS:
                raise ErroJogo(f"Limite de {MAX_CARTELAS} cartelas atingido.", HTTPStatus.CONFLICT)
            jogador["status"] = "liberado"
            dar_cartela(sala, jogador)
            registrar(sala, f"{jogador['nome']} entrou na brincadeira.")
    elif acao == "liberar_todos":
        if fase != "espera":
            raise ErroJogo("Libere participantes antes de começar a rodada.", HTTPStatus.CONFLICT)
        for jogador in sala["jogadores"]:
            if jogador["status"] == "pendente" and len(com_cartela(sala)) < MAX_CARTELAS:
                jogador["status"] = "liberado"
                dar_cartela(sala, jogador)
                registrar(sala, f"{jogador['nome']} entrou na brincadeira.")
    elif acao == "recusar":
        jogador = achar_jogador(sala, dados)
        if jogador.get("organizador"):
            raise ErroJogo("Use a opção de cartela do organizador.")
        if fase == "jogando" and jogador["status"] == "liberado":
            raise ErroJogo("Não dá para tirar uma cartela no meio da rodada.", HTTPStatus.CONFLICT)
        jogador.update(status="recusado", cartela=None, faltas=None, completou=None, ganhou=[])
    elif acao == "remover":
        # Remove o registro: o aparelho pode pedir para entrar de novo.
        jogador = achar_jogador(sala, dados)
        if fase == "jogando" and jogador["status"] == "liberado":
            raise ErroJogo("Não dá para tirar uma cartela no meio da rodada.", HTTPStatus.CONFLICT)
        sala["jogadores"].remove(jogador)
    elif acao == "cartela_organizador":
        if fase != "espera":
            raise ErroJogo("Mude isso antes de começar a rodada.", HTTPStatus.CONFLICT)
        meu = jogador_do_aparelho(sala, sala["org_dispositivo"])
        if dados.get("joga") and not meu:
            adicionar_jogador(sala, sala["org_nome"], sala["org_dispositivo"], "liberado")["organizador"] = True
        elif not dados.get("joga") and meu:
            sala["jogadores"].remove(meu)
    elif acao == "premios":
        if fase != "espera":
            raise ErroJogo("Escolha os prêmios antes de começar.", HTTPStatus.CONFLICT)
        escolhidos = [p for p in PREMIOS if p in (dados.get("premios") or [])]
        if not escolhidos:
            raise ErroJogo("Escolha pelo menos um jeito de ganhar.")
        sala["premios"] = escolhidos
    elif acao == "iniciar":
        if fase != "espera":
            raise ErroJogo("A rodada já começou.", HTTPStatus.CONFLICT)
        if not com_cartela(sala):
            raise ErroJogo("Libere pelo menos uma cartela antes de começar.", HTTPStatus.CONFLICT)
        sala["fase"] = "jogando"
        valendo = ", ".join(PREMIOS[p].lower() for p in sala["premios"])
        registrar(sala, f"Rodada {sala['rodada']} começou! Valendo: {valendo}.")
    elif acao == "sortear":
        sortear(sala)
    elif acao == "lido":
        alvo = dados.get("aviso")
        for aviso in sala["avisos"]:
            if alvo is None or aviso["id"] == alvo:
                aviso["lido"] = True
    elif acao == "encerrar":
        if fase == "jogando":
            sala["fase"] = "encerrada"
            registrar(sala, "O organizador encerrou a rodada.")
    elif acao == "nova_rodada":
        if fase == "jogando":
            raise ErroJogo("Encerre a rodada atual primeiro.", HTTPStatus.CONFLICT)
        sala.update(fase="espera", sorteados=[], vencedores={}, avisos=[])
        sala["rodada"] += 1
        sala["jogadores"] = [j for j in sala["jogadores"] if j["status"] != "recusado"]
        for jogador in com_cartela(sala):
            jogador["cartela"] = None
        for jogador in com_cartela(sala):
            dar_cartela(sala, jogador)
        registrar(sala, f"Rodada {sala['rodada']} aberta. Cartelas novas para todo mundo!")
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
    vencedores = {}
    for premio, info in sala["vencedores"].items():
        ids = set(info["jogadores"])
        vencedores[premio] = {
            "bola": info["bola"],
            "ordem": info["ordem"],
            "nomes": [j["nome"] for j in sala["jogadores"] if j["id"] in ids],
        }
    visiveis = sala["jogadores"] if organizador else com_cartela(sala)
    resposta = {
        "codigo": sala["codigo"],
        "versao": sala["versao"],
        "fase": sala["fase"],
        "rodada": sala["rodada"],
        "organizador_nome": sala["org_nome"],
        "premios": [{"id": p, "nome": PREMIOS[p]} for p in sala["premios"]],
        "vencedores": vencedores,
        "sorteados": sala["sorteados"],
        "max_cartelas": MAX_CARTELAS,
        "cartelas": len(com_cartela(sala)),
        "jogadores": [
            {
                "id": j["id"],
                "nome": j["nome"],
                "status": j["status"],
                "organizador": j.get("organizador", False),
                "faltas": j["faltas"] if sala["fase"] != "espera" else None,
                "ganhou": j["ganhou"],
            }
            for j in visiveis
        ],
        "feed": sala["feed"][-15:],
        "eu": None,
        "org": None,
    }
    if eu:
        resposta["eu"] = {
            "id": eu["id"],
            "nome": eu["nome"],
            "status": eu["status"],
            "cartela": eu["cartela"],
            "faltas": eu["faltas"],
            "ganhou": eu["ganhou"],
        }
    if organizador:
        resposta["org"] = {"avisos": [a for a in sala["avisos"] if not a["lido"]]}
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
            salas[codigo] = sala
    print(f"{len(salas)} sala(s) retomada(s).", flush=True)


def gravar():
    DADOS.mkdir(parents=True, exist_ok=True)
    temporario = DADOS / "salas.json.tmp"
    temporario.write_text(json.dumps({"salas": salas}, ensure_ascii=False), "utf-8")
    os.replace(temporario, DADOS / "salas.json")


def manutencao():
    ultima_limpeza = 0.0
    while True:
        time.sleep(2)
        with condicao:
            agora = time.time()
            if agora - ultima_limpeza > 60:
                ultima_limpeza = agora
                for codigo in [c for c, s in salas.items() if agora - s["atualizada"] > VALIDADE_SALA]:
                    del salas[codigo]
                    estado_global["sujo"] = True
                for ip in [i for i, ts in criacoes_por_ip.items() if all(agora - t > 3600 for t in ts)]:
                    del criacoes_por_ip[ip]
                for codigo in [c for c, t in encerradas.items() if agora - t > VALIDADE_SALA]:
                    del encerradas[codigo]
            if estado_global["sujo"]:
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
ROTA_SALA = re.compile(r"/api/salas/([A-Za-z0-9]{4})/(estado|entrar|sair|organizador)")


class Manipulador(BaseHTTPRequestHandler):
    server_version = "BrincadeiraDosNumeros"
    sys_version = ""
    protocol_version = "HTTP/1.1"

    def log_message(self, formato, *args):
        if os.environ.get("BRINCADEIRA_LOG"):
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
                return self.responder_json({"app": "brincadeira-dos-numeros", "versao": VERSAO, "revisao": REVISAO})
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
                if acao == "entrar":
                    entrar(sala, dados)
                elif acao == "sair":
                    jogador = jogador_do_aparelho(sala, validar_dispositivo(dados.get("dispositivo")))
                    if jogador and not jogador.get("organizador"):
                        if sala["fase"] == "jogando" and jogador["status"] == "liberado":
                            raise ErroJogo("A rodada está em andamento. Saia ao final.", HTTPStatus.CONFLICT)
                        sala["jogadores"].remove(jogador)
                        if jogador["status"] == "liberado":
                            registrar(sala, f"{jogador['nome']} saiu da sala.")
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
    print(f"Brincadeira dos Números {VERSAO} em http://{HOST}:{PORTA}/", flush=True)
    servidor.serve_forever()


if __name__ == "__main__":
    main()
