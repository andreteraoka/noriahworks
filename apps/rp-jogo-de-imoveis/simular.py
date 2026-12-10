"""Simula partidas com robôs para conferir o equilíbrio dos preços e das regras.

Uso (no computador de quem cuida do conteúdo; não vai para a VPS):

    python3 simular.py                                  # cidade/rio-preto.json, 1000 partidas por cenário
    python3 simular.py --cidade cidade/teste.json --partidas 300 --cenarios 4x24 6x40

Os robôs usam as funções do server.py: compram sempre que sobra uma reserva, fazem a melhoria
oferecida ao cair no próprio bairro e, antes de jogar os dados, a melhoria que mais aumenta o
aluguel por real gasto. Não negociam entre si (na mesa, as trocas concentram ainda mais os grupos).

O que olhar:
- aluguel típico e raro: se for pequeno perto do dinheiro de cada um, o jogo fica parado;
- dinheiro parado no fim: muito dinheiro sobrando quer dizer que comprar nunca foi uma decisão;
- peso do aluguel e das notícias no resultado: o jogo é de imóveis quando o aluguel pesa mais;
- diferença do 1º ao último e trocas de líder: partida decidida cedo demais é chata;
- retorno por região (aluguel recebido por R$ 100 gastos em compra e melhorias): regiões muito
  abaixo das outras não valem a compra.
"""
import argparse
import collections
import os
import statistics
import sys
import tempfile
from pathlib import Path


def carregar_servidor(cidade):
    os.environ["RPI_CIDADE"] = str(Path(cidade).resolve())
    os.environ.setdefault("RPI_DATA_DIR", tempfile.mkdtemp(prefix="rpi-sim-"))
    sys.path.insert(0, str(Path(__file__).parent))
    import server
    return server


def nova_sala(S, jogadores, rodadas):
    sala = {"seq": 0, "versao": 1, "fase": "espera", "partida": 1, "config": {"rodadas": rodadas}, "jogadores": [],
            "ordem": [], "vez": 0, "rodada": 0, "etapa": "rolar", "pendente": None, "imoveis": {},
            "valor": {b: 100 for b in S.BAIRROS}, "propostas": [], "baralho": [], "lance": None, "lance_n": 0,
            "noticia": None, "noticia_n": 0, "feed": [], "pote": 0, "cartas": []}
    for i in range(jogadores):
        S.adicionar_jogador(sala, f"Robô {i + 1}", f"robo{i:012d}", status="liberado")
    S.iniciar_partida(sala)
    return sala


def partida(S, jogadores, rodadas, custo, recebido):
    S.ESPERAR_CAMINHADA = False  # a simulação não tem tela: não espera a ficha andar
    sala = nova_sala(S, jogadores, rodadas)
    inicial = S.REGRAS["dinheiro_inicial"]
    reserva_compra, reserva_obra = inicial * 0.1, inicial * 0.3
    fonte = {k: collections.Counter() for k in ("salário", "aluguel", "notícias", "IPTU")}  # IPTU inclui a Represa
    alugueis, lideres, turnos, obras, vendas = [], [], 0, 0, 0
    while sala["fase"] == "jogando":
        j = S.da_vez(sala)
        opcoes = [b for b in S.melhoraveis(sala, j) if j["dinheiro"] - S.BAIRROS[b]["melhoria"] >= reserva_obra]
        if opcoes:
            def ganho(b):
                imovel = sala["imoveis"][b]
                antes = S.aluguel(sala, b)
                imovel["nivel"] += 1
                depois = S.aluguel(sala, b)
                imovel["nivel"] -= 1
                return (depois - antes) / S.BAIRROS[b]["melhoria"]
            b = max(opcoes, key=ganho)
            custo[S.BAIRROS[b]["grupo"]] += S.BAIRROS[b]["melhoria"]
            S.melhorar_na_vez(sala, j, b)
            obras += 1
        antes = {x["id"]: x["dinheiro"] for x in S.em_jogo(sala)}
        origem, rodada, visto = j["posicao"], sala["rodada"], sala["seq"]
        S.jogar_dados(sala, j)
        turnos += 1
        delta = {x["id"]: x["dinheiro"] - antes[x["id"]] for x in S.em_jogo(sala)}
        if sala["lance"]["para"] < origem:
            delta[j["id"]] -= S.REGRAS["salario"]
            fonte["salário"][j["id"]] += S.REGRAS["salario"]
        if sala["etapa"] == "iptu":  # paga a opção mais barata (o robô não recorre)
            opcoes = sala["pendente"]["opcoes"]
            S.decidir_iptu(sala, j, min(("imovel", "percentual"), key=lambda o: opcoes[o]))
            delta = {x["id"]: x["dinheiro"] - antes[x["id"]] for x in S.em_jogo(sala)}
            if sala["lance"]["para"] < origem:
                delta[j["id"]] -= S.REGRAS["salario"]
        casa = S.TABULEIRO[j["posicao"]]
        if sala["etapa"] in ("comprar", "melhorar"):
            preco = sala["pendente"]["valor"]
            reserva = reserva_compra if sala["etapa"] == "comprar" else reserva_obra
            aceita = j["dinheiro"] - preco >= reserva
            if aceita:
                custo[S.BAIRROS[casa]["grupo"]] += preco
            S.decidir(sala, j, aceita)
        elif casa in S.BAIRROS and sala["imoveis"].get(casa, {}).get("dono") not in (None, j["id"]):
            alugueis.append(-delta[j["id"]])
            recebido[S.BAIRROS[casa]["grupo"]] += -delta[j["id"]]
            for k, v in delta.items():
                fonte["aluguel"][k] += v
        elif casa not in S.BAIRROS:
            tipo = "notícias" if S.ESPECIAIS[casa]["tipo"] in ("noticia", "carta") else "IPTU"
            for k, v in delta.items():
                fonte[tipo][k] += v
        vendas += sum(f["id"] > visto and "ao banco" in f["texto"] for f in sala["feed"])
        if sala["fase"] != "jogando" or sala["rodada"] != rodada:
            lideres.append(S.ranking(sala)[0]["id"])
    ranking = S.ranking(sala)
    pats = [r["patrimonio"] for r in ranking]
    pesos = {}
    for k in (*fonte, "valorização"):
        if k == "valorização":
            valores = [r["patrimonio"] - inicial - sum(fonte[f][r["id"]] for f in fonte) for r in ranking]
        else:
            valores = [fonte[k][r["id"]] for r in ranking]
        media = sum(valores) / len(valores)
        pesos[k] = sum(abs(v - media) for v in valores) / len(valores)
    return {
        "alugueis": alugueis, "turnos": turnos, "obras": obras, "pesos": pesos,
        "melhorias": sum(i["nivel"] for i in sala["imoveis"].values()),
        "parado": sum(r["dinheiro"] for r in ranking) / max(1, sum(pats)),
        "trocas": sum(a != b for a, b in zip(lideres, lideres[1:])),
        "diferenca": (pats[0] - pats[-1]) / pats[0],
        "vendas": vendas,
    }


def relatorio(S, jogadores, rodadas, partidas):
    custo, recebido = collections.Counter(), collections.Counter()
    rs = [partida(S, jogadores, rodadas, custo, recebido) for _ in range(partidas)]
    alugueis = sorted(a for r in rs for a in r["alugueis"])
    media = lambda chave: statistics.mean(r[chave] for r in rs)
    pesos = {k: statistics.mean(r["pesos"][k] for r in rs) for k in rs[0]["pesos"]}
    total = sum(pesos.values()) or 1
    print(f"\n{jogadores} jogadores, {rodadas} rodadas ({partidas} partidas)")
    if alugueis:
        print(f"  aluguel: típico {S.dinheiro(alugueis[len(alugueis) // 2])}, 1 em 10 acima de "
              f"{S.dinheiro(alugueis[len(alugueis) * 9 // 10])}, maior {S.dinheiro(alugueis[-1])}; "
              f"{S.dinheiro(round(sum(alugueis) / partidas))} por partida")
    print(f"  melhorias no fim: {media('melhorias'):.1f} (antes dos dados: {100 * sum(r['obras'] for r in rs) / sum(r['turnos'] for r in rs):.0f}% dos turnos)"
          f" | dinheiro parado: {100 * media('parado'):.0f}% do patrimônio | vendas ao banco: {media('vendas'):.2f} por partida")
    print("  o que separa os jogadores: " + ", ".join(f"{k} {100 * v / total:.0f}%" for k, v in pesos.items()))
    print(f"  trocas de líder: {media('trocas'):.1f} | do 1º ao último: {100 * statistics.median(r['diferenca'] for r in rs):.0f}%")
    print("  retorno por R$ 100 gastos: " + ", ".join(
        f"{S.GRUPOS[g]['nome']} {100 * recebido[g] / max(1, custo[g]):.0f}" for g in S.GRUPOS))


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--cidade", default=Path(__file__).with_name("cidade") / "rio-preto.json")
    parser.add_argument("--partidas", type=int, default=1000)
    parser.add_argument("--cenarios", nargs="*", default=["2x24", "4x24", "6x24", "4x12", "4x40"],
                        help="jogadores x rodadas")
    args = parser.parse_args()
    S = carregar_servidor(args.cidade)
    for cenario in args.cenarios:
        jogadores, rodadas = map(int, cenario.lower().split("x"))
        relatorio(S, jogadores, rodadas, args.partidas)
    return 0


if __name__ == "__main__":
    sys.exit(main())
