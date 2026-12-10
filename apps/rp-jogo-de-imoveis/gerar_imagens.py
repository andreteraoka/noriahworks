"""Gera as imagens do álbum de lugares de Rio Preto com a API de imagens da OpenAI.

Uso (fora do servidor do jogo, por quem cuida do conteúdo):

    export OPENAI_API_KEY=...                 # a chave nunca vai para o Git
    python3 gerar_imagens.py                  # gera os lugares que ainda não têm imagem
    python3 gerar_imagens.py catedral ponte   # refaz só estes
    python3 gerar_imagens.py --modelo gpt-image-2.6-sunburst --qualidade high teixeirao
    python3 gerar_imagens.py --foto biblioteca=fachada.jpg biblioteca   # foto real como referência do prédio

Cada imagem usa as figuras dos personagens (web/personagens/) como referência de estilo, para
o álbum combinar com as fichas do jogo. Os textos, os personagens e os prompts ficam em
cidade/lugares.json; o script grava web/lugares/<id>.webp (1280 × 853) e precisa do Pillow.
"""
import argparse
import base64
import io
import json
import mimetypes
import os
import sys
import urllib.error
import urllib.request
import uuid
from pathlib import Path

PASTA = Path(__file__).with_name("web")
URL = "https://api.openai.com/v1/images/edits"
ESTILO = (
    "Use the attached figurines only as the style reference: the same glossy collectible vinyl toy look, "
    "smooth plastic textures, chunky friendly proportions, soft warm studio lighting and saturated colors. "
    "Create a charming miniature tabletop diorama, slightly isometric, on a round grassy base, in front of a "
    "soft pastel sky backdrop. Family-friendly, cheerful, detailed. No text, no letters, no logos, no watermark."
)


def multipart(campos, arquivos):
    fronteira = uuid.uuid4().hex
    corpo = io.BytesIO()
    for nome, valor in campos.items():
        corpo.write(f"--{fronteira}\r\nContent-Disposition: form-data; name=\"{nome}\"\r\n\r\n{valor}\r\n".encode())
    for nome, caminho in arquivos:
        corpo.write(f"--{fronteira}\r\nContent-Disposition: form-data; name=\"{nome}\"; filename=\"{caminho.name}\"\r\n"
                    f"Content-Type: {mimetypes.guess_type(caminho.name)[0] or 'image/webp'}\r\n\r\n".encode())
        corpo.write(caminho.read_bytes())
        corpo.write(b"\r\n")
    corpo.write(f"--{fronteira}--\r\n".encode())
    return corpo.getvalue(), f"multipart/form-data; boundary={fronteira}"


def gerar(lugar, modelo, qualidade, chave, foto=None):
    referencias = [PASTA / "personagens" / f"{p}.webp" for p in lugar["personagens"]] or [PASTA / "personagens" / "salim.webp"]
    prompt = f"{ESTILO}\n\nScene: {lugar['cena']}"
    if foto:  # a foto vem primeiro: o prédio deve ser reconhecível, só o estilo muda
        referencias = [foto, *referencias]
        prompt += ("\nThe FIRST attached image is a real photo of the place: keep the building's real architecture, shape, "
                   "proportions and colors recognizable, only turn it into the toy diorama style. The other images are the figurines.")
    if lugar["personagens"]:
        prompt += "\nInclude the attached character(s) as small figurines in the scene, exactly as they look in the references."
    corpo, tipo = multipart(
        {"model": modelo, "prompt": prompt, "size": "1536x1024", "quality": qualidade, "n": "1"},
        [("image[]", r) for r in referencias],
    )
    pedido = urllib.request.Request(URL, data=corpo, method="POST",
                                    headers={"Authorization": f"Bearer {chave}", "Content-Type": tipo})
    try:
        with urllib.request.urlopen(pedido, timeout=600) as resposta:
            dados = json.loads(resposta.read())
    except urllib.error.HTTPError as erro:
        raise SystemExit(f"{lugar['id']}: a API respondeu {erro.code}: {erro.read().decode('utf-8', 'replace')[:600]}")
    return base64.b64decode(dados["data"][0]["b64_json"])


def main():
    from PIL import Image  # só quem gera as imagens precisa do Pillow

    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("ids", nargs="*", help="lugares a gerar (padrão: os que ainda não têm imagem)")
    parser.add_argument("--modelo", default=os.environ.get("OPENAI_IMAGE_MODEL", "gpt-image-2.6-flare"))
    parser.add_argument("--qualidade", default="medium", choices=("low", "medium", "high"))
    parser.add_argument("--foto", action="append", default=[], metavar="LUGAR=ARQUIVO",
                        help="foto real do lugar usada como referência (fica fora do repositório)")
    args = parser.parse_args()
    fotos = {lid: Path(arq) for lid, arq in (f.split("=", 1) for f in args.foto)}
    chave = os.environ.get("OPENAI_API_KEY")
    if not chave:
        raise SystemExit("Defina a variável OPENAI_API_KEY (não grave a chave em arquivo do repositório).")
    lugares = json.loads((PASTA.parent / "cidade" / "lugares.json").read_text("utf-8"))
    destino = PASTA / "lugares"
    destino.mkdir(exist_ok=True)
    for lugar in lugares:
        saida = destino / f"{lugar['id']}.webp"
        if args.ids and lugar["id"] not in args.ids or not args.ids and saida.exists():
            continue
        print(f"Gerando {lugar['nome']}…", flush=True)
        imagem = Image.open(io.BytesIO(gerar(lugar, args.modelo, args.qualidade, chave, fotos.get(lugar["id"])))).convert("RGB")
        imagem.thumbnail((1280, 1280), Image.LANCZOS)
        imagem.save(saida, "WEBP", quality=80, method=6)
        print(f"  {saida} ({saida.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
