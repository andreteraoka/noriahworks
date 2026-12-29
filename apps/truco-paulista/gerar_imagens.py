"""Gera as imagens do Truco (personagens, figuras do baralho, verso e capa) com a API da OpenAI.

Uso (fora do servidor do jogo):

    export OPENAI_API_KEY=...               # a chave nunca vai para o Git
    python3 gerar_imagens.py                # gera o que falta
    python3 gerar_imagens.py tiao verso     # refaz só estes

Cada personagem sai numa folha 2 x 2 com quatro expressões, cortada em
web/personagens/<id>-<humor>.webp. A folha <id>-reacoes usa os retratos prontos como referência e
traz galinha, zap na testa, tapa na mesa e impaciência. As figuras saem numa folha 2 x 2 com os quatro naipes,
cortada em web/baralho/<figura>-<naipe>.webp. Precisa do Pillow e do NumPy.
"""
import argparse
import base64
import io
import json
import os
import urllib.error
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

WEB = Path(__file__).with_name("web")
URL = "https://api.openai.com/v1/images/generations"
HUMORES = ("calmo", "feliz", "grito", "tenso")  # ordem dos quadrantes
REACOES = ("galinha", "zap", "mesa", "impaciente")
NAIPES = ("O", "E", "C", "P")

BONECO = (
    "Character expression sheet: a perfectly even 2x2 grid with four equal square panels and no borders, no gaps, no text. "
    "The SAME character in every panel, head and shoulders bust, centered, facing the viewer, same size and position, whole head and hat "
    "inside the panel with margin. Glossy collectible vinyl toy look, smooth plastic textures, chunky friendly proportions, soft warm "
    "studio lighting, saturated colors. Plain solid {fundo} background, identical in all four panels. "
    "Top left: calm, slightly smug poker face with a half smile. Top right: laughing with joy, eyes closed. "
    "Bottom left: shouting loudly with mouth wide open, playful and fierce. Bottom right: nervous, sweating, biting lip, looking sideways. "
    "Family-friendly, original character, no letters, no logos. Character: "
)
REACAO = (
    "Using the attached character, keep exactly the same identity, clothes, vinyl toy style, lighting and plain solid background color. "
    "Make a new expression sheet: a perfectly even 2x2 grid with four equal square panels, no borders, no gaps, no text, no letters. Waist-up, "
    "centered, everything inside each panel with margin. "
    "Top left: the character wearing a silly full chicken costume (white feathers, red comb on the head, wings instead of arms), running away scared, "
    "face still recognizable. Top right: the character proudly laughing with one playing card stuck on the forehead; the white card shows only one big black "
    "club suit symbol. Bottom left: the character slamming both fists on a wooden table, roaring with playful fury, impact lines. "
    "Bottom right: the character bored and impatient, chin resting on one hand, rolling eyes, tapping a wristwatch."
)
PERSONAGENS = {
    "tiao": ("#e0a030 golden yellow", "a Brazilian countryside man in his fifties, tanned skin, thick black mustache, worn straw hat, red plaid shirt, a wheat straw in the corner of his mouth."),
    "cida": ("#c9a7e0 lilac", "a sweet Brazilian grandmother, light brown skin, white hair in a bun, round glasses, pearl earrings, crocheted turquoise shawl."),
    "genaro": ("#6fae7a green", "an Italian-Brazilian grandfather from an old Sao Paulo neighborhood, big nose, bushy gray eyebrows, bald on top, flat cap, white shirt with suspenders and a red neckerchief."),
    "keiko": ("#f0a9a0 coral pink", "a Japanese-Brazilian math teacher in her forties, neat black bob haircut, rectangular red glasses, navy blazer, a pencil behind her ear."),
    "juninho": ("#58b4d8 sky blue", "a young Black Brazilian motorcycle courier, short curly bleached hair, orange delivery jacket, open helmet pushed up on top of his head, big charisma."),
    "creuza": ("#f28b4b orange", "a Black Brazilian street market fruit seller in her forties, colorful headscarf with fruit pattern, big hoop earrings, green apron, full of personality."),
    "osvaldo": ("#8c9bb5 gray blue", "an elderly Brazilian small-town lawyer, pale skin, thin gray combed-over hair, pointed white goatee, monocle, brown three-piece suit and bow tie."),
    "caramelo": ("#e9674f warm red", "a caramel-colored Brazilian mixed-breed street dog, floppy ears, one ear up, big expressive eyes, a blue bandana around the neck, anthropomorphic expressions."),
    "dirceu": ("#2f7f86 deep teal", "a Brazilian apartment building doorman in his sixties, brown skin, short gray hair, neat thin gray mustache, light blue uniform shirt with a navy tie, a big ring of keys hanging on his chest and a small vintage radio earphone in one ear."),
    "valquiria": ("#8e2f5c deep plum", "a glamorous veteran Brazilian soap opera actress in her sixties, olive skin, voluminous silver-streaked auburn wavy hair, dramatic eye makeup, emerald sequin gown with a cream feather boa and large vintage star-shaped earrings."),
    "duda": ("#a8d94a lime green", "a mischievous ten-year-old Brazilian girl, light brown skin with freckles, two uneven curly dark brown hair puffs with mismatched hair ties, a missing front tooth, a dinosaur bandage on one cheek, purple hoodie and a bright yellow school backpack."),
}
FIGURA = (
    "Four playing card court portraits arranged as a perfectly even 2x2 grid with four equal square panels, no gaps, no borders, no text, no letters, "
    "no suit symbols, no card frame. Style: Brazilian northeastern cordel woodcut print, bold black carved outlines, flat limited colors, "
    "slightly rough ink texture, plain warm cream #fbf4e4 background identical in all panels. Each panel shows one waist-up portrait, centered, "
    "filling the panel with small margin. All four are the same role with different people and accent colors: top left accent golden yellow, "
    "top right accent deep indigo blue, bottom left accent crimson red, bottom right accent dark green. Role: "
)
FIGURAS = {
    "valete": "the Jack, a young accordion-playing countryside musician with a leather hat, cheerful.",
    "dama": "the Queen, a proud elegant Brazilian woman with flowers in her hair and lace dress, holding a flower.",
    "rei": "the King, a bearded cattle-drive boss with a crown over a wide leather hat and embroidered coat, majestic and funny.",
}
AVULSAS = {
    "verso": ("1024x1536", (360, 540), "baralho/verso.webp",
              "Full-bleed playing card back design, symmetrical, Brazilian cordel woodcut style, deep green and cream with small golden accents: "
              "a central lightning bolt inside a sun, surrounded by coffee branches, guitars and birds in ornamental pattern, thin cream border. "
              "Flat front view, fills the whole image, no text, no letters, no suit symbols, no numbers."),
    "capa": ("1536x1024", (1280, 853), "capa.webp",
             "Glossy collectible vinyl toy diorama, warm evening light, a wooden bar table in a cozy Brazilian countryside bar with green felt cloth, "
             "four toy characters playing cards around it and laughing: a mustached countryside man in straw hat and red plaid shirt slamming a card "
             "on the table and shouting, a sweet white-haired grandmother with round glasses and turquoise shawl smiling slyly behind her cards, a caramel "
             "street dog with a blue bandana holding cards, and an italian grandfather with flat cap and red neckerchief in shock. Beans used as score "
             "counters, coffee cups, small lights. Playful, cinematic, no text, no letters, no logos, no money, no alcohol bottles."),
}


def pedir(prompt, tamanho, args, referencia=None):
    if referencia:
        corpo, tipo = multipart({"model": args.modelo, "prompt": prompt, "size": tamanho, "quality": args.qualidade, "n": "1"}, referencia)
        url = URL.replace("generations", "edits")
    else:
        corpo, tipo, url = json.dumps({"model": args.modelo, "prompt": prompt, "size": tamanho, "quality": args.qualidade, "n": 1}).encode(), "application/json", URL
    pedido = urllib.request.Request(url, corpo, {"Content-Type": tipo, "Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"})
    try:
        with urllib.request.urlopen(pedido, timeout=600) as r:
            return base64.b64decode(json.load(r)["data"][0]["b64_json"])
    except urllib.error.HTTPError as erro:
        raise SystemExit(f"A API respondeu {erro.code}: {erro.read().decode('utf-8', 'replace')[:500]}")


def multipart(campos, arquivos):
    borda = uuid.uuid4().hex
    partes = [f'--{borda}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in campos.items()]
    for a in arquivos:
        partes.append(f'--{borda}\r\nContent-Disposition: form-data; name="image[]"; filename="{a.name}"\r\nContent-Type: image/webp\r\n\r\n'.encode()
                      + a.read_bytes() + b"\r\n")
    return b"".join(partes) + f"--{borda}--\r\n".encode(), f"multipart/form-data; boundary={borda}"


def cores_tradicionais(imagem, naipe):
    """Ouros e copas em vermelho; espadas e paus em preto. Só mexe na cor de destaque, não na pele nem no papel."""
    import numpy as np
    from PIL import Image
    h, s, v = [x.astype(float) for x in np.moveaxis(np.asarray(imagem.convert("HSV")), 2, 0)]
    if naipe == "O":
        alvo = np.clip((s - 135) / 35, 0, 1) * ((h > 18) & (h < 45))
        cor = np.stack([v * .86, v * .13, v * .12], 2)
    elif naipe == "C":
        return imagem
    else:
        frio = (h > 45) & (h < 190)
        alvo = np.clip((s - 40) / 40, 0, 1) * frio
        cinza = 26 + v * .22
        cor = np.stack([cinza, cinza * .97, cinza * .95], 2)
    base = np.asarray(imagem.convert("RGB")).astype(float)
    if naipe in "EP":  # rendas e brilhos claros perdem o tom azul ou verde
        base = np.where(frio[..., None], base.mean(2, keepdims=True), base)
    return Image.fromarray((base * (1 - alvo[..., None]) + cor * alvo[..., None]).clip(0, 255).astype("uint8"))


def gravar(imagem, tamanho, destino, qualidade=80):
    from PIL import Image
    destino.parent.mkdir(parents=True, exist_ok=True)
    imagem.resize(tamanho, Image.LANCZOS).save(destino, "WEBP", quality=qualidade, method=6)


def gerar(nome, args):
    from PIL import Image
    if nome in AVULSAS:
        tamanho, saida, destino, prompt = AVULSAS[nome]
        gravar(Image.open(io.BytesIO(pedir(prompt, tamanho, args))).convert("RGB"), saida, WEB / destino)
        return nome
    referencia = None
    if nome.endswith("-reacoes"):
        nome = nome.removesuffix("-reacoes")
        prompt, pasta, partes = REACAO, "personagens", REACOES
        referencia = [WEB / pasta / f"{nome}-{h}.webp" for h in ("calmo", "feliz")]
    elif nome in PERSONAGENS:
        fundo, quem = PERSONAGENS[nome]
        prompt, pasta, partes = BONECO.format(fundo=fundo) + quem, "personagens", HUMORES
    else:
        prompt, pasta, partes = FIGURA + FIGURAS[nome], "baralho", NAIPES
    folha = Image.open(io.BytesIO(pedir(prompt, "1024x1024", args, referencia))).convert("RGB")
    meio, corte = folha.width // 2, 6  # o corte tira a emenda entre os quadros
    for i, parte in enumerate(partes):
        x, y = (i % 2) * meio, (i // 2) * meio
        quadro = folha.crop((x + corte, y + corte, x + meio - corte, y + meio - corte))
        if pasta == "baralho":
            quadro = cores_tradicionais(quadro, parte)
        gravar(quadro, (320, 320), WEB / pasta / f"{nome}-{parte}.webp")
    return nome


def pronto(nome):
    if nome in AVULSAS:
        return (WEB / AVULSAS[nome][2]).exists()
    if nome.endswith("-reacoes"):
        return (WEB / "personagens" / f"{nome.removesuffix('-reacoes')}-galinha.webp").exists()
    return any(True for p in ("personagens", "baralho") for _ in (WEB / p).glob(f"{nome}-*.webp"))


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    todos = [*PERSONAGENS, *FIGURAS, *AVULSAS, *(f"{p}-reacoes" for p in PERSONAGENS)]
    parser.add_argument("nomes", nargs="*", metavar="NOME", help=", ".join(todos))
    parser.add_argument("--modelo", default=os.environ.get("OPENAI_IMAGE_MODEL", "gpt-image-2.6-flare"))
    parser.add_argument("--qualidade", default="medium", choices=("low", "medium", "high"))
    args = parser.parse_args()
    if not os.environ.get("OPENAI_API_KEY"):
        raise SystemExit("Defina a variável OPENAI_API_KEY (não grave a chave em arquivo do repositório).")
    if set(args.nomes) - set(todos):
        raise SystemExit("Nome desconhecido. Use: " + ", ".join(todos))
    fila = args.nomes or [n for n in todos if not pronto(n)]
    with ThreadPoolExecutor(4) as grupo:
        for nome in grupo.map(lambda n: gerar(n, args), fila):
            print("pronto:", nome, flush=True)


if __name__ == "__main__":
    main()
