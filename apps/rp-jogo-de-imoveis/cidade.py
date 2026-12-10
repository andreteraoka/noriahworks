"""Leitura e validação do arquivo da cidade (bairros, tabuleiro e notícias).

O formato está descrito em ``cidade/esquema.json``. Este módulo confere o que o esquema
não consegue: ids repetidos, referências entre grupos, bairros e notícias, e os limites
que mantêm o jogo equilibrado. Use ``python3 cidade.py arquivo.json`` para validar.
"""
import json
import re
import sys
from pathlib import Path

PASTA = Path(__file__).with_name("cidade")
CASAS = 24  # contorno de uma grade 7 × 7
TIPOS_ALVO = {"bairro", "grupo", "bairro_sorteado", "grupo_sorteado", "todos_bairros", "jogador", "todos_jogadores"}
TIPOS_ESPECIAIS = {"inicio", "noticia", "imposto", "descanso", "carta"}
# Desenho das melhorias de cada bairro (web/construcoes/<tipo>-<nível>.webp). Opcional; o padrão é "casas".
CONSTRUCOES = {"casas", "comercio", "predios", "escola", "hospital"}
# Cartas de Imprevisto: o que cada uma faz (campo "acao" de cada carta).
ACOES_CARTA = {
    "dinheiro": "recebe (valor > 0) ou paga (valor < 0) ao banco",
    "multa": "paga o valor; o dinheiro fica na Represa para quem parar lá",
    "cada_jogador": "recebe de cada jogador (valor > 0) ou paga a cada um (valor < 0)",
    "andar": "anda o número de casas (negativo volta) e resolve a casa de chegada",
    "ir_para": "vai até a casa indicada, para a frente (ganha o salário se passar pela Saída)",
    "reforma": "paga valor por melhoria e por_bairro por bairro que tem",
    "guardar": "guarda a carta para usar depois: vale_aluguel, isencao_iptu",
    "obra_gratis": "faz de graça a melhoria que mais aumenta o aluguel (sem bairro: recebe valor)",
    "heranca": "ganha um bairro à venda, sorteado (sem bairro à venda: recebe valor)",
    "desaba": "uma construção de um dos seus bairros, sorteada, cai um nível (sem construção: paga valor)",
}
GUARDAVEIS = {"vale_aluguel", "isencao_iptu"}
ID = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
COR = re.compile(r"#[0-9a-fA-F]{6}")


def _inteiro(valor, minimo, maximo):
    return isinstance(valor, int) and not isinstance(valor, bool) and minimo <= valor <= maximo


def _texto(valor, maximo):
    return isinstance(valor, str) and 0 < len(valor.strip()) <= maximo


def validar(dados):
    """Devolve a lista de problemas encontrados (vazia quando o arquivo está bom)."""
    erros = []
    if not isinstance(dados, dict):
        return ["O arquivo deve conter um objeto JSON."]
    for chave in ("versao", "cidade", "jogo", "moeda", "regras", "grupos", "bairros", "especiais", "tabuleiro", "eventos"):
        if chave not in dados:
            erros.append(f"Falta o campo {chave}.")
    if erros:
        return erros
    if dados["versao"] != 1:
        erros.append("versao deve ser 1.")
    regras = dados["regras"]
    limites = {
        "dinheiro_inicial": (300, 10000), "salario": (0, 1000), "imposto_por_bairro": (0, 200),
        "imposto_por_melhoria": (0, 200), "max_melhorias": (0, 5),
        "valorizacao_minima": (10, 100), "valorizacao_maxima": (100, 400),
    }
    for chave, (minimo, maximo) in limites.items():
        if not _inteiro(regras.get(chave), minimo, maximo):
            erros.append(f"regras.{chave} deve ser um inteiro entre {minimo} e {maximo}.")
    mult = regras.get("multiplicador_aluguel")
    if not (isinstance(mult, list) and len(mult) == (regras.get("max_melhorias") or 0) + 1
            and all(_inteiro(m, 1, 50) for m in mult) and mult == sorted(mult)):
        erros.append("regras.multiplicador_aluguel precisa de um valor crescente por nível de melhoria.")

    ids = set()

    def registrar_id(item, onde):
        valor = item.get("id") if isinstance(item, dict) else None
        if not isinstance(valor, str) or not ID.fullmatch(valor):
            erros.append(f"{onde}: id inválido ({valor!r}).")
        elif valor in ids:
            erros.append(f"{onde}: id repetido ({valor}).")
        else:
            ids.add(valor)
        return valor

    grupos = {}
    for n, grupo in enumerate(dados["grupos"]):
        gid = registrar_id(grupo, f"grupos[{n}]")
        if not _texto(grupo.get("nome"), 30) or not _texto(grupo.get("descricao"), 200):
            erros.append(f"grupo {gid}: nome ou descrição faltando.")
        if not isinstance(grupo.get("cor"), str) or not COR.fullmatch(grupo["cor"]):
            erros.append(f"grupo {gid}: cor deve ser #rrggbb.")
        grupos[gid] = 0
    bairros = {}
    for n, bairro in enumerate(dados["bairros"]):
        bid = registrar_id(bairro, f"bairros[{n}]")
        if not _texto(bairro.get("nome"), 40) or not _texto(bairro.get("curto"), 12):
            erros.append(f"bairro {bid}: nome até 40 letras e curto até 12.")
        if not _texto(bairro.get("descricao"), 200):
            erros.append(f"bairro {bid}: descrição faltando ou longa demais.")
        if bairro.get("grupo") not in grupos:
            erros.append(f"bairro {bid}: grupo {bairro.get('grupo')!r} não existe.")
        else:
            grupos[bairro["grupo"]] += 1
        if "construcao" in bairro and bairro["construcao"] not in CONSTRUCOES:
            erros.append(f"bairro {bid}: construcao deve ser uma de {sorted(CONSTRUCOES)}.")
        if not _inteiro(bairro.get("preco"), 20, 2000):
            erros.append(f"bairro {bid}: preço entre 20 e 2000.")
        elif not (_inteiro(bairro.get("aluguel"), 1, bairro["preco"] // 2)
                  and _inteiro(bairro.get("melhoria"), 10, bairro["preco"] * 2)):
            erros.append(f"bairro {bid}: aluguel ou custo de melhoria fora do razoável.")
        bairros[bid] = bairro
    for gid, quantidade in grupos.items():
        if not 2 <= quantidade <= 4:
            erros.append(f"grupo {gid}: precisa de 2 a 4 bairros (tem {quantidade}).")
    especiais = {}
    for n, casa in enumerate(dados["especiais"]):
        cid = registrar_id(casa, f"especiais[{n}]")
        if casa.get("tipo") not in TIPOS_ESPECIAIS:
            erros.append(f"especial {cid}: tipo inválido.")
        if not _texto(casa.get("nome"), 40) or not _texto(casa.get("curto"), 12) or not _texto(casa.get("descricao"), 200):
            erros.append(f"especial {cid}: nome, curto ou descrição faltando.")
        especiais[cid] = casa

    tabuleiro = dados["tabuleiro"]
    if not isinstance(tabuleiro, list) or len(tabuleiro) != CASAS:
        erros.append(f"tabuleiro deve ter {CASAS} casas.")
    else:
        if len(set(tabuleiro)) != CASAS:
            erros.append("tabuleiro tem casas repetidas.")
        for casa in tabuleiro:
            if casa not in bairros and casa not in especiais:
                erros.append(f"tabuleiro: casa {casa!r} não existe.")
        if tabuleiro[0] not in especiais or especiais[tabuleiro[0]]["tipo"] != "inicio":
            erros.append("tabuleiro deve começar pela casa de tipo inicio.")
        faltando = (set(bairros) | set(especiais)) - set(tabuleiro)
        if faltando:
            erros.append(f"tabuleiro: faltam {sorted(faltando)}.")

    if not 10 <= len(dados["eventos"]) <= 200:
        erros.append("eventos: use de 10 a 200 notícias.")
    for n, evento in enumerate(dados["eventos"]):
        eid = registrar_id(evento, f"eventos[{n}]")
        if not _texto(evento.get("titulo"), 40) or not _texto(evento.get("texto"), 160):
            erros.append(f"evento {eid}: título até 40 letras e texto até 160.")
            continue
        alvo, efeito = evento.get("alvo") or {}, evento.get("efeito") or {}
        tipo = alvo.get("tipo")
        if tipo not in TIPOS_ALVO:
            erros.append(f"evento {eid}: alvo.tipo inválido.")
            continue
        if tipo == "bairro" and alvo.get("id") not in bairros:
            erros.append(f"evento {eid}: bairro {alvo.get('id')!r} não existe.")
        if tipo == "grupo" and alvo.get("id") not in grupos:
            erros.append(f"evento {eid}: grupo {alvo.get('id')!r} não existe.")
        v, d, pb = efeito.get("valorizacao"), efeito.get("dinheiro"), efeito.get("dinheiro_por_bairro")
        dp = efeito.get("dono_paga", 0)
        if not (_inteiro(v, -30, 30) and _inteiro(d, -300, 300) and _inteiro(pb, -50, 50) and _inteiro(dp, 0, 200)):
            erros.append(f"evento {eid}: efeito fora dos limites.")
            continue
        figura = evento.get("figura", "")
        if figura and not (isinstance(figura, str) and ID.fullmatch(figura)):
            erros.append(f"evento {eid}: figura deve ser um id (web/noticias/<figura>.webp) ou vazia.")
        sobre_bairro = tipo in ("bairro", "grupo", "bairro_sorteado", "grupo_sorteado", "todos_bairros")
        if sobre_bairro and (not (v or dp) or d or pb):
            erros.append(f"evento {eid}: notícia de bairro muda a valorização ou cobra do dono (dono_paga).")
        if sobre_bairro and dp and tipo == "todos_bairros":
            erros.append(f"evento {eid}: dono_paga não vale para todos os bairros.")
        if not sobre_bairro and (v or dp or not (d or pb)):
            erros.append(f"evento {eid}: notícia de jogador muda só dinheiro.")
        if tipo == "todos_jogadores" and pb:
            erros.append(f"evento {eid}: dinheiro_por_bairro só vale para o alvo jogador.")
        texto = evento["texto"]
        if ("{bairro}" in texto) != (tipo == "bairro_sorteado") or ("{grupo}" in texto) != (tipo == "grupo_sorteado"):
            erros.append(f"evento {eid}: use {{bairro}} só com bairro_sorteado e {{grupo}} só com grupo_sorteado.")
    cartas = dados.get("cartas", [])
    if any(c.get("tipo") == "carta" for c in especiais.values()) and not cartas:
        erros.append("cartas: a casa de Imprevisto precisa de cartas.")
    for n, carta in enumerate(cartas):
        cid = registrar_id(carta, f"cartas[{n}]")
        if not _texto(carta.get("titulo"), 40) or not _texto(carta.get("texto"), 160):
            erros.append(f"carta {cid}: título até 40 letras e texto até 160.")
        acao = carta.get("acao") or {}
        tipo = acao.get("tipo")
        if tipo not in ACOES_CARTA:
            erros.append(f"carta {cid}: acao.tipo deve ser um de {sorted(ACOES_CARTA)}.")
        elif tipo in ("dinheiro", "cada_jogador", "multa", "reforma", "obra_gratis", "heranca", "desaba") and not _inteiro(acao.get("valor"), -300, 300):
            erros.append(f"carta {cid}: valor entre -300 e 300.")
        elif tipo == "andar" and not (_inteiro(acao.get("valor"), -6, 6) and acao["valor"]):
            erros.append(f"carta {cid}: andar de -6 a 6 casas.")
        elif tipo == "ir_para" and acao.get("casa") not in set(bairros) | set(especiais):
            erros.append(f"carta {cid}: casa {acao.get('casa')!r} não existe.")
        elif tipo == "guardar" and acao.get("carta") not in GUARDAVEIS:
            erros.append(f"carta {cid}: guardar aceita {sorted(GUARDAVEIS)}.")
        elif tipo == "reforma" and not _inteiro(acao.get("por_bairro", 0), 0, 100):
            erros.append(f"carta {cid}: por_bairro entre 0 e 100.")
    sobre_bairros = [e for e in dados["eventos"] if (e.get("efeito") or {}).get("valorizacao")]
    if sobre_bairros and not (any(e["efeito"]["valorizacao"] > 0 for e in sobre_bairros)
                              and any(e["efeito"]["valorizacao"] < 0 for e in sobre_bairros)):
        erros.append("eventos: inclua notícias boas e ruins para os bairros.")
    return erros


def carregar(caminho=PASTA / "rio-preto.json"):
    dados = json.loads(Path(caminho).read_text("utf-8"))
    erros = validar(dados)
    if erros:
        raise ValueError(f"{caminho}: " + "; ".join(erros))
    return dados


if __name__ == "__main__":
    alvo = sys.argv[1] if len(sys.argv) > 1 else PASTA / "rio-preto.json"
    problemas = validar(json.loads(Path(alvo).read_text("utf-8")))
    for problema in problemas:
        print("-", problema)
    print("Arquivo válido." if not problemas else f"{len(problemas)} problema(s).")
    sys.exit(1 if problemas else 0)
