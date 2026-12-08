"""Gera os desenhos das construções (melhorias) com a API de imagens da OpenAI.

Uso (fora do servidor do jogo, por quem cuida do conteúdo):

    export OPENAI_API_KEY=...                 # a chave nunca vai para o Git
    python3 gerar_construcoes.py              # gera os tipos que ainda não têm desenho
    python3 gerar_construcoes.py escola       # refaz só este tipo

Cada tipo (casas, comércio, prédios comerciais, escola, hospital) tem 3 estágios, um por melhoria.
Os três saem numa imagem só, lado a lado, para combinarem entre si; o script corta em três e grava
web/construcoes/<tipo>-<nível>.webp (fundo transparente, 320 px). Usa a figura do Vovô Salim como
referência de estilo, como o álbum. Precisa do Pillow.
"""
import argparse
import io
import os
import sys
from pathlib import Path

from gerar_imagens import PASTA, URL, multipart  # noqa: F401  (mesmo pedido do álbum)

ESTILO = (
    "Use the attached figurine only as the style reference: the same glossy collectible vinyl toy look, smooth "
    "plastic textures, chunky friendly proportions, soft warm studio lighting and saturated colors. "
    "Draw exactly three separate miniature toy buildings in a row, side by side, evenly spaced, each one centered "
    "in its own third of the image and not touching the others, all seen from the same slightly isometric "
    "three-quarter view, each standing on a small square patch of grass. They are three growth stages of the "
    "same kind of building: the left one is the smallest and simplest, the middle one is bigger, the right one "
    "is the biggest and most impressive. Fully transparent background, no shadows on the background, no sky, "
    "no ground between the buildings. No text, no letters, no numbers, no logos, no signs with writing."
)

TIPOS = {
    "casas": "Homes in a sunny Brazilian city. Left: a small single-story house with a terracotta tile roof and a "
             "little garden. Middle: a two-story townhouse (sobrado) with a balcony and a garage. Right: a cheerful "
             "five-story residential apartment building with balconies and plants.",
    "comercio": "Shops. Left: a tiny fruit and vegetable stand with a striped awning and crates of fruit. Middle: a "
                "corner bakery store with a big shop window, an awning and bread in the window. Right: a "
                "neighborhood supermarket with a wide glass front, shopping carts and a parking spot.",
    "predios": "Office buildings. Left: a small three-story office building with big windows. Middle: a modern "
               "seven-story office building with blue glass facade. Right: a tall shiny glass skyscraper with a "
               "rooftop garden.",
    "escola": "Schools. Left: a small one-room schoolhouse painted yellow with a bell on the roof. Middle: a "
              "two-story school with a covered sports court and a playground. Right: a large university building "
              "with columns, wide stairs and a clock tower (clock without numbers).",
    "hospital": "Health care, using a green cross symbol only (never a red cross). Left: a small neighborhood health "
                "clinic, white and green. Middle: a three-story hospital with an ambulance parked at the entrance. "
                "Right: a large modern hospital complex with a helipad on the roof.",
}


def gerar(tipo, modelo, qualidade, chave):
    import base64
    import json
    import urllib.error
    import urllib.request

    corpo, conteudo = multipart(
        {"model": modelo, "prompt": f"{ESTILO}\n\n{TIPOS[tipo]}", "size": "1536x1024", "quality": qualidade,
         "background": "transparent", "output_format": "png", "n": "1"},
        [("image[]", PASTA / "personagens" / "salim.webp")],
    )
    pedido = urllib.request.Request(URL, data=corpo, method="POST",
                                    headers={"Authorization": f"Bearer {chave}", "Content-Type": conteudo})
    try:
        with urllib.request.urlopen(pedido, timeout=600) as resposta:
            dados = json.loads(resposta.read())
    except urllib.error.HTTPError as erro:
        raise SystemExit(f"{tipo}: a API respondeu {erro.code}: {erro.read().decode('utf-8', 'replace')[:600]}")
    return base64.b64decode(dados["data"][0]["b64_json"])


def colunas_de_corte(imagem):
    """Os dois cortes verticais entre as três construções: o meio das duas maiores faixas vazias."""
    largura, altura = imagem.size
    alfa = imagem.getchannel("A").point(lambda a: 255 if a > 160 else 0)  # ignora sombras e brilhos
    amostras = range(0, altura, 4)
    cheias = [sum(1 for y in amostras if alfa.getpixel((x, y))) > len(amostras) * 0.03 for x in range(largura)]
    faixas, inicio = [], None
    for x, cheia in enumerate(cheias + [True]):
        if not cheia and inicio is None:
            inicio = x
        elif cheia and inicio is not None:
            if inicio > 0 and x < largura:  # só as faixas entre construções, não as bordas
                faixas.append((x - inicio, (inicio + x) // 2))
            inicio = None
    if len(faixas) < 2:
        return [largura // 3, 2 * largura // 3]
    return sorted(meio for _, meio in sorted(faixas, reverse=True)[:2])


def cortar(imagem):
    """Corta a imagem nas três construções e apara as bordas transparentes de cada uma."""
    from PIL import Image

    largura, altura = imagem.size
    cortes = [0, *colunas_de_corte(imagem), largura]
    partes = []
    for i in range(3):
        coluna = imagem.crop((cortes[i], 0, cortes[i + 1], altura))
        caixa = coluna.getchannel("A").point(lambda a: 255 if a > 24 else 0).getbbox() or (0, 0, *coluna.size)
        recorte = coluna.crop(caixa)
        lado = max(recorte.size)
        quadro = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
        quadro.paste(recorte, ((lado - recorte.width) // 2, lado - recorte.height))  # apoiada embaixo
        quadro.thumbnail((320, 320), Image.LANCZOS)
        partes.append(quadro)
    return partes


def recortar(pasta):
    """Refaz os recortes a partir das imagens inteiras guardadas com --original (sem chamar a API)."""
    from PIL import Image

    for tipo in TIPOS:
        original = Path(pasta) / f"{tipo}.png"
        if original.exists():
            for nivel, parte in enumerate(cortar(Image.open(original).convert("RGBA")), 1):
                parte.save(PASTA / "construcoes" / f"{tipo}-{nivel}.webp", "WEBP", quality=82, method=6)
            print(f"{tipo}: recortado")


def main():
    from PIL import Image

    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("tipos", nargs="*", help=f"tipos a gerar: {', '.join(TIPOS)} (padrão: os que faltam)")
    parser.add_argument("--modelo", default=os.environ.get("OPENAI_IMAGE_MODEL", "gpt-image-2.6-flare"))
    parser.add_argument("--qualidade", default="medium", choices=("low", "medium", "high"))
    parser.add_argument("--original", help="pasta para guardar também a imagem inteira (para conferir)")
    parser.add_argument("--recortar", help="só refaz os recortes das imagens inteiras desta pasta")
    args = parser.parse_args()
    if args.recortar:
        recortar(args.recortar)
        return 0
    chave = os.environ.get("OPENAI_API_KEY")
    if not chave:
        raise SystemExit("Defina a variável OPENAI_API_KEY (não grave a chave em arquivo do repositório).")
    destino = PASTA / "construcoes"
    destino.mkdir(exist_ok=True)
    for tipo in TIPOS:
        if args.tipos and tipo not in args.tipos or not args.tipos and (destino / f"{tipo}-3.webp").exists():
            continue
        print(f"Gerando {tipo}…", flush=True)
        imagem = Image.open(io.BytesIO(gerar(tipo, args.modelo, args.qualidade, chave))).convert("RGBA")
        if args.original:
            imagem.save(Path(args.original) / f"{tipo}.png")
        for nivel, parte in enumerate(cortar(imagem), 1):
            saida = destino / f"{tipo}-{nivel}.webp"
            parte.save(saida, "WEBP", quality=82, method=6)
            print(f"  {saida} ({saida.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
