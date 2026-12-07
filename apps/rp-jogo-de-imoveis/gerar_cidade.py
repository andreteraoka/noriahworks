"""Pede à API da OpenAI uma versão revisada da cidade do jogo (bairros, grupos e notícias).

Uso (fora do servidor do jogo, por quem cuida do conteúdo):

    export OPENAI_API_KEY=...            # a chave nunca vai para o Git
    python3 gerar_cidade.py                          # revisa descrições e cria mais notícias
    python3 gerar_cidade.py --pedido "Troque Jardim Nazaré por outro bairro da Zona Norte."
    python3 gerar_cidade.py --modelo gpt-4.1 --saida cidade/teste.json

O script envia o arquivo atual (cidade/rio-preto.json) e o esquema (cidade/esquema.json)
com saída estruturada: a resposta vem no mesmo formato. Ela é conferida por cidade.py e
gravada em cidade/rio-preto.sugerido.json para revisão humana. O jogo só usa o arquivo
novo depois que alguém o revisa e o renomeia para rio-preto.json.
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

import cidade

URL = "https://api.openai.com/v1/responses"
MODELO_PADRAO = os.environ.get("OPENAI_MODEL", "gpt-4.1")
OBRIGATORIOS = ("eco-village", "santa-regina", "vila-ideal", "jardim-tarraf")

INSTRUCOES = f"""Você mantém o conteúdo do RP Jogo de Imóveis, um jogo de tabuleiro para famílias
ambientado em São José do Rio Preto (SP). Devolva o arquivo completo da cidade no formato pedido.

Regras:
- Use só bairros que existem em São José do Rio Preto, com o nome que os moradores usam.
  Mantenha os bairros {", ".join(OBRIGATORIOS)} (mesmos ids).
- Cada grupo é uma região da cidade (Zona Norte, Zona Oeste, Centro, Zona Leste, Zona Sul e
  Sul alto padrão): só ponha num grupo bairros que ficam de fato naquela região, vizinhos entre si.
  Mantenha os ids e as cores dos grupos, porque o mapa do jogo pinta as regiões com elas.
- O tabuleiro tem exatamente 24 casas: 18 bairros em 6 grupos de 3, e as 6 casas especiais
  (Saída primeiro, 2 de notícia, 1 de Imprevisto, IPTU e Represa Municipal). O percurso segue regiões vizinhas
  (Norte, Oeste, Centro, Represa, Leste, Sul, Sul alto padrão) e os preços sobem ao longo dele.
  Preços entre 60 e 320, aluguel = preço / 10, melhoria = preço / 2.
- A descrição de cada bairro tem uma frase curta e verdadeira sobre ele (localização na cidade,
  característica marcante). Se não tiver certeza de um fato, descreva só o papel no jogo.
- Notícias são fictícias e leves, adequadas a crianças: nada de crimes graves, tragédias, política
  partidária, pessoas reais ou marcas e empresas reais. Pode citar ruas, avenidas, parques e
  lugares públicos de Rio Preto. Metade boas e metade ruins. Entre 30 e 60 notícias.
- Notícia de bairro muda só a valorização (-30 a 30); notícia de jogador muda só dinheiro.
  Use {{bairro}} no texto só quando o alvo for bairro_sorteado e {{grupo}} só com grupo_sorteado.
- Cada bairro tem uma construcao (casas, comercio, predios, escola ou hospital) que combine com ele:
  bairros residenciais com casas, centros comerciais com comercio ou predios. Use todos os tipos.
- Mantenha as cartas de Imprevisto atuais (ids, ações e valores); pode reescrever títulos e textos.
- Mantenha as regras numéricas atuais, a menos que o pedido extra diga outra coisa.
- Escreva em português do Brasil, em frases curtas.
"""


def esquema_para_api():
    esquema = json.loads((cidade.PASTA / "esquema.json").read_text("utf-8"))
    for chave in ("$schema", "title"):
        esquema.pop(chave, None)
    return esquema


def montar_pedido(atual, modelo, pedido_extra=""):
    texto = "Arquivo atual:\n" + json.dumps(atual, ensure_ascii=False)
    if pedido_extra:
        texto += "\n\nPedido extra: " + pedido_extra
    return {
        "model": modelo,
        "input": [
            {"role": "system", "content": INSTRUCOES},
            {"role": "user", "content": texto},
        ],
        "text": {"format": {"type": "json_schema", "name": "cidade_rp", "strict": True, "schema": esquema_para_api()}},
    }


def extrair_json(resposta):
    """Junta o texto de saída da resposta da API e o converte em objeto."""
    if resposta.get("output_text"):
        return json.loads(resposta["output_text"])
    partes = []
    for item in resposta.get("output", []):
        for conteudo in item.get("content", []) or []:
            if conteudo.get("type") == "refusal":
                raise ValueError("O modelo recusou o pedido: " + conteudo.get("refusal", ""))
            if conteudo.get("type") == "output_text":
                partes.append(conteudo["text"])
    if not partes:
        raise ValueError("A resposta não trouxe texto.")
    return json.loads("".join(partes))


def chamar_api(corpo, chave):
    pedido = urllib.request.Request(URL, data=json.dumps(corpo).encode(), method="POST", headers={
        "Authorization": f"Bearer {chave}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(pedido, timeout=600) as resposta:
            return json.loads(resposta.read())
    except urllib.error.HTTPError as erro:
        detalhe = erro.read().decode("utf-8", "replace")[:800]
        raise SystemExit(f"A API respondeu {erro.code}: {detalhe}") from None


def resumo(antigo, novo):
    antes, depois = {b["id"] for b in antigo["bairros"]}, {b["id"] for b in novo["bairros"]}
    linhas = [f"Bairros: {len(depois)} ({len(depois - antes)} novos, {len(antes - depois)} removidos)."]
    if depois - antes:
        linhas.append("  Novos: " + ", ".join(sorted(depois - antes)))
    if antes - depois:
        linhas.append("  Removidos: " + ", ".join(sorted(antes - depois)))
    linhas.append(f"Notícias: {len(antigo['eventos'])} -> {len(novo['eventos'])}.")
    return "\n".join(linhas)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--modelo", default=MODELO_PADRAO, help=f"modelo da OpenAI (padrão: {MODELO_PADRAO})")
    parser.add_argument("--pedido", default="", help="pedido extra em texto livre")
    parser.add_argument("--entrada", default=cidade.PASTA / "rio-preto.json", type=Path)
    parser.add_argument("--saida", default=cidade.PASTA / "rio-preto.sugerido.json", type=Path)
    args = parser.parse_args()
    chave = os.environ.get("OPENAI_API_KEY")
    if not chave:
        raise SystemExit("Defina a variável OPENAI_API_KEY (não grave a chave em arquivo do repositório).")
    atual = cidade.carregar(args.entrada)
    print(f"Pedindo a revisão a {args.modelo}…", flush=True)
    novo = extrair_json(chamar_api(montar_pedido(atual, args.modelo, args.pedido), chave))
    problemas = cidade.validar(novo)
    faltando = [b for b in OBRIGATORIOS if b not in {x.get("id") for x in novo.get("bairros", [])}]
    if faltando:
        problemas.append("Faltam os bairros obrigatórios: " + ", ".join(faltando))
    args.saida.write_text(json.dumps(novo, ensure_ascii=False, indent=1) + "\n", "utf-8")
    print(f"Gravado em {args.saida}.")
    if not problemas:
        print(resumo(atual, novo))
        print("Arquivo válido. Revise o texto e, se estiver bom, renomeie para rio-preto.json.")
        return 0
    print("O arquivo tem problemas e não deve ir para o jogo assim:")
    for problema in problemas:
        print("-", problema)
    return 1


if __name__ == "__main__":
    sys.exit(main())
