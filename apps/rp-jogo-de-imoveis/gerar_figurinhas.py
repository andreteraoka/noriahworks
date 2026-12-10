"""Gera as figurinhas das notícias engraçadas com a API de imagens da OpenAI.

Uso (fora do servidor do jogo, por quem cuida do conteúdo):

    export OPENAI_API_KEY=...                 # a chave nunca vai para o Git
    python3 gerar_figurinhas.py               # gera as figurinhas que ainda não existem
    python3 gerar_figurinhas.py capivara      # refaz só esta

Cada notícia de cidade/rio-preto.json com "figura": "<id>" mostra web/noticias/<id>.webp no cartão
da notícia (fundo transparente, 512 px). As cenas ficam abaixo; os personagens do jogo entram como
referência, para a figurinha combinar com as fichas. Precisa do Pillow.
"""
import argparse
import base64
import io
import json
import os
import sys
import urllib.error
import urllib.request

from gerar_imagens import PASTA, URL, multipart

ESTILO = (
    "Use the attached figurines as the style reference and as the characters: the same glossy collectible vinyl "
    "toy look, smooth plastic textures, chunky friendly proportions, soft warm studio lighting and saturated "
    "colors. Make one funny die-cut sticker: a small, compact, slightly isometric miniature scene with a thick "
    "white sticker outline around the whole scene, on a fully transparent background. Cartoon comedy, "
    "exaggerated expressions, family-friendly, readable at a small size. No text, no letters, no numbers, no "
    "logos, no signs with writing."
)

FIGURAS = {
    "capivara": (["salim"], "A big chubby capybara lying on a beach towel with tiny sunglasses on a small empty grassy "
                 "lot between two houses, totally relaxed, refusing to leave. The attached grandpa figurine stands "
                 "next to it scratching his head, puzzled, holding a little rescue net."),
    "sorveteria": (["arlete"], "A row of four tiny identical Italian gelato shops glued side by side, each with a green, "
                   "white and red striped awning and a giant gelato cone on the roof. The attached lady figurine in "
                   "front holds three huge dripping gelato cones, looking overwhelmed and fed up."),
    "churrascaria": (["rafinha"], "A Brazilian barbecue grill with skewers of picanha sending a huge cartoon cloud of "
                     "smoke over a small house with laundry hanging on a clothesline. The attached little gymnast "
                     "girl figurine pinches her nose while the smoke wraps around the clean clothes."),
    "sertaneja": (["enzo", "manoel"], "The two attached figurines as a Brazilian country music duo (sertanejo) with "
                  "matching cowboy hats and fringed shirts, one playing an acoustic guitar and one an accordion, "
                  "singing with eyes closed on a tiny stage inside a house garage, with musical notes flying out. "
                  "A neighbor at the window next door covers his ears with a pillow."),
    "pamonha": (["mortgage"], "A small old white pickup car with a big loudspeaker horn on the roof, loaded with "
                "steaming corn pamonhas wrapped in green corn husks and fresh corn cobs, at sunrise on a little "
                "street. The attached figurine in a suit runs after it happily, waving."),
}


def gerar(fid, modelo, qualidade, chave):
    personagens, cena = FIGURAS[fid]
    corpo, conteudo = multipart(
        {"model": modelo, "prompt": f"{ESTILO}\n\nScene: {cena}", "size": "1024x1024", "quality": qualidade,
         "background": "transparent", "output_format": "png", "n": "1"},
        [("image[]", PASTA / "personagens" / f"{p}.webp") for p in personagens],
    )
    pedido = urllib.request.Request(URL, data=corpo, method="POST",
                                    headers={"Authorization": f"Bearer {chave}", "Content-Type": conteudo})
    try:
        with urllib.request.urlopen(pedido, timeout=600) as resposta:
            dados = json.loads(resposta.read())
    except urllib.error.HTTPError as erro:
        raise SystemExit(f"{fid}: a API respondeu {erro.code}: {erro.read().decode('utf-8', 'replace')[:600]}")
    return base64.b64decode(dados["data"][0]["b64_json"])


def main():
    from PIL import Image  # só quem gera as imagens precisa do Pillow

    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("ids", nargs="*", help=f"figurinhas a gerar: {', '.join(FIGURAS)} (padrão: as que faltam)")
    parser.add_argument("--modelo", default=os.environ.get("OPENAI_IMAGE_MODEL", "gpt-image-2.6-flare"))
    parser.add_argument("--qualidade", default="medium", choices=("low", "medium", "high"))
    args = parser.parse_args()
    chave = os.environ.get("OPENAI_API_KEY")
    if not chave:
        raise SystemExit("Defina a variável OPENAI_API_KEY (não grave a chave em arquivo do repositório).")
    destino = PASTA / "noticias"
    destino.mkdir(exist_ok=True)
    for fid in FIGURAS:
        saida = destino / f"{fid}.webp"
        if args.ids and fid not in args.ids or not args.ids and saida.exists():
            continue
        print(f"Gerando {fid}…", flush=True)
        imagem = Image.open(io.BytesIO(gerar(fid, args.modelo, args.qualidade, chave))).convert("RGBA")
        caixa = imagem.getchannel("A").point(lambda a: 255 if a > 24 else 0).getbbox()
        if caixa:  # apara a borda transparente e centraliza num quadrado
            imagem = imagem.crop(caixa)
            lado = max(imagem.size)
            quadro = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
            quadro.paste(imagem, ((lado - imagem.width) // 2, (lado - imagem.height) // 2))
            imagem = quadro
        imagem.thumbnail((512, 512), Image.LANCZOS)
        imagem.save(saida, "WEBP", quality=82, method=6)
        print(f"  {saida} ({saida.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
