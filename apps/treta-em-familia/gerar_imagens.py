"""Gera as imagens da Treta em Família (personagens, desenhos das cartas, verso e capa) com a API da OpenAI.

Uso (fora do servidor do jogo):

    export OPENAI_API_KEY=...               # a chave nunca vai para o Git
    python3 gerar_imagens.py                # gera o que falta
    python3 gerar_imagens.py tao verso      # refaz só estes

Cada personagem da família sai numa folha 2 x 2 com quatro expressões, cortada em
web/personagens/<id>-<humor>.webp. A folha <id>-reacoes usa os retratos prontos como referência.
Os personagens que vieram do Truco Paulista aproveitam os retratos de lá e só ganham a folha de reações.
Os desenhos das cartas saem em folhas 2 x 2, cortadas em web/cartas/<nome>.webp. Precisa do Pillow.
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
REACOES = ("uma", "comprou", "malvado", "impaciente")

BONECO = (
    "Character expression sheet: a perfectly even 2x2 grid with four equal square panels and no borders, no gaps, no text. "
    "The SAME character in every panel, head and shoulders bust, centered, facing the viewer, same size and position, whole head and hair "
    "inside the panel with margin. Glossy collectible vinyl toy look, smooth plastic textures, chunky friendly proportions, soft warm "
    "studio lighting, saturated colors. Plain solid {fundo} background, identical in all four panels. "
    "Top left: calm, slightly smug poker face with a half smile. Top right: laughing with joy, eyes closed. "
    "Bottom left: shouting loudly with mouth wide open, playful and fierce. Bottom right: nervous, sweating, biting lip, looking sideways. "
    "Family-friendly, respectful, original character, no ethnic caricature, no letters, no logos. Character: "
)
REACAO = (
    "Using the attached character, keep exactly the same identity, clothes, vinyl toy style, lighting and plain solid background color. "
    "Make a new expression sheet: a perfectly even 2x2 grid with four equal square panels, no borders, no gaps, no text, no letters, no numbers. Waist-up, "
    "centered, everything inside each panel with margin. "
    "Top left: the character triumphantly holding up exactly ONE single playing card with a plain purple back, mouth wide open shouting with excitement. "
    "Top right: the character overwhelmed, hugging a gigantic messy pile of colorful blank playing cards up to the chin, a card stuck in the hair, desperate funny face. "
    "Bottom left: the character with a mischievous villain grin, one eyebrow raised, rubbing hands together, plotting a prank. "
    "Bottom right: the character bored and impatient, chin resting on one hand, rolling eyes, tapping a wristwatch."
)
PERSONAGENS = {
    "tao": ("#7fb7a6 sage green", "a kind elderly Japanese grandfather around eighty, light skin with gentle wrinkles, short neat white hair, thin white eyebrows, small wire-rimmed glasses, navy blue samue-style cotton jacket over a cream shirt, a small white towel around the neck, serene and sly."),
    "rafa": ("#f7a8c4 candy pink", "a cheerful eight-year-old mixed Japanese and white Brazilian girl, light skin, warm brown almond eyes, long straight dark brown hair with bangs and two colorful star hair clips, bright yellow t-shirt with denim overalls, a paint smudge on one cheek, clever and bossy."),
    "hector": ("#6cc3e8 sky blue", "a curious eight-year-old white Brazilian boy, fair skin, very curly voluminous LIGHT BROWN hair (definitely light brown, not blond), round cheeks, green and white striped t-shirt, a toy explorer magnifying glass hanging from the neck, energetic."),
    "micke": ("#9a8be0 periwinkle purple", "a lanky fifteen-year-old white Brazilian teenage boy, fair skin, completely STRAIGHT flat sleek medium brown hair (no waves, no curls), smooth side-swept fringe over the forehead, big black headphones around the neck, oversized dark gray hoodie, sleepy ironic look."),
    "carol": ("#f2c14e golden yellow", "a white Brazilian woman doctor in her late thirties, fair skin, shoulder-length BLACK hair, white medical coat over a teal blouse, a red stethoscope around the neck, a pen in the coat pocket, confident and witty."),
    "tera": ("#f08a4b orange", "a jolly chubby Japanese man in his forties, clearly East Asian Japanese facial features drawn naturally and respectfully, light skin, STRAIGHT short black hair, round friendly face with a big warm smile, clean shaven, red barbecue apron over a navy polo shirt, a wooden spoon tucked in the apron, life of the party."),
    "massa": ("#d9574a brick red", "a strong athletic Japanese man in his forties, clearly East Asian Japanese facial features drawn naturally and respectfully, light skin, STRAIGHT very short spiky black hair, broad shoulders, slightly cauliflower ears, thin chin stubble, wearing a white jiu-jitsu gi with a black belt over the shoulder, confident playful grin."),
}
DO_TRUCO = ("tiao", "cida", "genaro", "keiko", "juninho", "creuza", "osvaldo", "caramelo", "dirceu", "valquiria", "duda")

DESENHO = (
    "Four funny spot illustrations for a family card game, arranged as a perfectly even 2x2 grid with four equal square panels, no gaps, no borders, "
    "no text, no letters, no numbers. Style: bold modern cartoon sticker, thick dark outline, flat vivid colors with simple shading, very readable at small size, "
    "hilarious facial expressions. Plain solid warm cream #fff6e0 background identical in all panels. One single centered subject per panel, "
    "filling about 80 percent of the panel, fully inside with margin. Top left: {0} Top right: {1} Bottom left: {2} Bottom right: {3}"
)
CARTAS = {
    "cartas-1": (("n0", "n1", "n2", "n3"), (
        "a terrified fried egg with big eyes running away from a fork.", "a self-important pigeon wearing a necktie and carrying a tiny briefcase.",
        "a pair of mismatched socks with faces, arguing with each other.", "a cactus wearing a pool float ring and sunglasses, trying to hug.")),
    "cartas-2": (("n4", "n5", "n6", "n7"), (
        "a white plastic garden chair with a smug face, one leg bent and about to break.", "a crab playing a tiny tambourine, very excited.",
        "a pineapple with heart-shaped sunglasses posing like a fashion model.", "a very fat orange cat stuck inside a tiny cardboard box, offended face.")),
    "cartas-3": (("n8", "n9", "soneca", "volta"), (
        "an octopus barista overwhelmed, juggling coffee cups in all arms.", "a calm capybara soaking in a barrel hot tub with an orange on its head.",
        "a sloth sleeping deeply in a hammock with a sleeping mask and a snot bubble.", "a small vintage beetle-like car with a panicked face driving backwards, tires smoking, a big curved U-turn arrow behind it.")),
    "cartas-4": (("boleto", "faxina", "camaleao", "familia"), (
        "an evil paper bill with a barcode, tiny legs and a wicked grin, jumping to attack, coins flying.", "a crazed broom with a face sweeping away a whirlwind of dust and colorful cards.",
        "a chameleon with a confused face whose body is split in four colors: red, yellow, green and blue.", "a front door bursting open with a crowd of loud surprise relatives squeezed in it, suitcases, a casserole dish and balloons.")),
    "cartas-5": (("chinelada", "marmita", "trofeu", "pilha"), (
        "a flying blue rubber flip-flop sandal with an angry face and motion lines, like a homing missile.", "two lunch boxes with faces swapping places, circular arrows around them, suspicious looks, noodles hanging out.",
        "a golden trophy cup made from a cooking pot wearing a paper party hat, crying with joy.", "a wobbling giant tower of colorful playing cards with a dizzy face about to fall.")),
}
AVULSAS = {
    "verso": ("1024x1536", (360, 540), "cartas/verso.webp",
              "Full-bleed playing card back design, symmetrical, bold modern cartoon style, deep purple background with cream, coral and turquoise accents: in the center "
              "a flying flip-flop sandal crossed with a wooden spoon inside a comic burst, surrounded by a neat repeating pattern of tiny stars, "
              "confetti and exclamation marks, thin cream border. Flat front view, fills the whole image, no text, no letters, no numbers."),
    "capa": ("1536x1024", (1280, 853), "capa.webp",
             "Glossy collectible vinyl toy diorama, warm evening light with string lights, a Brazilian family backyard table with a purple tablecloth. The seven attached "
             "toy characters, all with exactly the same identities and clothes, sit around the table playing a chaotic colorful card game and laughing: the grandfather calmly smiling "
             "while holding just one card, the jolly uncle in the red apron buried under a huge pile of cards, the girl shouting and pointing, the curly haired boy "
             "throwing a card, the teenager smirking, the doctor aunt laughing, the jiu-jitsu uncle in shock. Colorful cards (red, yellow, green, blue, blank with no symbols) flying "
             "everywhere, plates of snacks, lemonade. Each character appears exactly once. Playful, cinematic, no text, no letters, no numbers, no logos, no money, no alcohol."),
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


def gravar(imagem, tamanho, destino, qualidade=80):
    from PIL import Image
    destino.parent.mkdir(parents=True, exist_ok=True)
    imagem.resize(tamanho, Image.LANCZOS).save(destino, "WEBP", quality=qualidade, method=6)


def gerar(nome, args):
    from PIL import Image
    retrato = lambda p, h: WEB / "personagens" / f"{p}-{h}.webp"
    if nome in AVULSAS:
        tamanho, saida, destino, prompt = AVULSAS[nome]
        referencia = [retrato(p, "calmo") for p in PERSONAGENS] if nome == "capa" else None
        gravar(Image.open(io.BytesIO(pedir(prompt, tamanho, args, referencia))).convert("RGB"), saida, WEB / destino)
        return nome
    referencia = None
    if nome in CARTAS:
        partes, cenas = CARTAS[nome]
        prompt, destinos = DESENHO.format(*cenas), [WEB / "cartas" / f"{p}.webp" for p in partes]
    elif nome.endswith("-reacoes"):
        quem = nome.removesuffix("-reacoes")
        prompt, destinos = REACAO, [retrato(quem, h) for h in REACOES]
        referencia = [retrato(quem, h) for h in ("calmo", "feliz")]
    else:
        fundo, quem = PERSONAGENS[nome]
        prompt, destinos = BONECO.format(fundo=fundo) + quem, [retrato(nome, h) for h in HUMORES]
    folha = Image.open(io.BytesIO(pedir(prompt, "1024x1024", args, referencia))).convert("RGB")
    meio, corte = folha.width // 2, 6  # o corte tira a emenda entre os quadros
    for i, destino in enumerate(destinos):
        x, y = (i % 2) * meio, (i // 2) * meio
        gravar(folha.crop((x + corte, y + corte, x + meio - corte, y + meio - corte)), (320, 320), destino)
    return nome


def pronto(nome):
    if nome in AVULSAS:
        return (WEB / AVULSAS[nome][2]).exists()
    if nome in CARTAS:
        return (WEB / "cartas" / f"{CARTAS[nome][0][0]}.webp").exists()
    if nome.endswith("-reacoes"):
        return (WEB / "personagens" / f"{nome.removesuffix('-reacoes')}-uma.webp").exists()
    return (WEB / "personagens" / f"{nome}-calmo.webp").exists()


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    # A capa e as reações usam os retratos como referência: vêm depois deles.
    etapas = [[*PERSONAGENS, *CARTAS, "verso"], [*(f"{p}-reacoes" for p in (*PERSONAGENS, *DO_TRUCO)), "capa"]]
    todos = [n for etapa in etapas for n in etapa]
    parser.add_argument("nomes", nargs="*", metavar="NOME", help=", ".join(todos))
    parser.add_argument("--modelo", default=os.environ.get("OPENAI_IMAGE_MODEL", "gpt-image-2.6-flare"))
    parser.add_argument("--qualidade", default="medium", choices=("low", "medium", "high"))
    args = parser.parse_args()
    if not os.environ.get("OPENAI_API_KEY"):
        raise SystemExit("Defina a variável OPENAI_API_KEY (não grave a chave em arquivo do repositório).")
    if set(args.nomes) - set(todos):
        raise SystemExit("Nome desconhecido. Use: " + ", ".join(todos))
    for etapa in etapas:
        fila = [n for n in etapa if (n in args.nomes if args.nomes else not pronto(n))]
        with ThreadPoolExecutor(4) as grupo:
            for nome in grupo.map(lambda n: gerar(n, args), fila):
                print("pronto:", nome, flush=True)


if __name__ == "__main__":
    main()
