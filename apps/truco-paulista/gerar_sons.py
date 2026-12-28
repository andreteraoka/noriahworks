"""Gera os sons do Truco: vozes (API da OpenAI), música e efeitos (sintetizados aqui).

    export OPENAI_API_KEY=...
    python3 gerar_sons.py            # grava as vozes que faltam e apaga as de falas removidas
    python3 gerar_sons.py --musica   # refaz música e efeitos (sem API)

Precisa do ffmpeg; a música e os efeitos também usam o NumPy.
"""
import argparse
import json
import os
import subprocess
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from falas import PERSONAGENS, audio_de, todas

SONS = Path(__file__).with_name("web") / "sons"
VOZES = SONS / "vozes"
TAXA = 32000
TOM = {
    "truco": "Grite com força, desafiando a mesa inteira.", "seis": "Grite ainda mais alto, batendo na mesa.",
    "nove": "Grite no auge da euforia.", "doze": "Grite no limite, tudo ou nada.", "zap": "Grite triunfante, esticando a palavra ZAP.",
    "corre": "Fale fugindo, sem graça; se houver có có, imite uma galinha de verdade.", "demora": "Fale impaciente e debochado.",
    "perde": "Fale frustrado e cômico.", "blefe": "Conte gargalhando.", "ganha": "Comemore rindo.", "vence": "Comemore em êxtase.",
    "vai": "Fale baixinho, cochichando para o parceiro.", "foge": "Cochiche preocupado para o parceiro.", "provoca": "Provoque, zombando.",
}


def ffmpeg(entrada, destino, taxa, filtros, *formato):
    destino.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *formato, "-i", "pipe:0", "-af", filtros, "-ac", "1", "-ar", "24000",
                    "-b:a", taxa, "-map_metadata", "-1", str(destino)], input=entrada, check=True)


def voz(item, modelo):
    pid, situacao, texto = item
    p = PERSONAGENS[pid]
    corpo = json.dumps({
        "model": modelo, "voice": p["voz"], "input": texto, "response_format": "wav",
        "instructions": f"Português do Brasil. {p['tom']} Cena: jogo de truco entre amigos. {TOM.get(situacao, 'Fale com energia e bom humor.')} Ritmo ágil.",
    }).encode()
    pedido = urllib.request.Request("https://api.openai.com/v1/audio/speech", corpo, {
        "Content-Type": "application/json", "Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"})
    for tentativa in range(4):
        try:
            with urllib.request.urlopen(pedido, timeout=120) as r:
                dados = r.read()
            break
        except urllib.error.HTTPError as erro:
            if tentativa == 3 or erro.code not in (429, 500, 502, 503):
                raise SystemExit(f"A API respondeu {erro.code}: {erro.read().decode('utf-8', 'replace')[:400]}")
            import time
            time.sleep(4 * (tentativa + 1))
    ffmpeg(dados, VOZES / f"{audio_de(pid, texto)}.mp3", "40k",
           "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-16:TP=-1.5")


def musica_e_efeitos():
    import numpy as np
    g = np.random.default_rng(7)

    def corda(freq, dur, brilho=.5, forca=1.0):
        """Corda dedilhada (Karplus-Strong)."""
        n, total = int(TAXA / freq), int(TAXA * dur)
        buf = g.uniform(-1, 1, n)
        buf = brilho * buf + (1 - brilho) * np.roll(buf, 1)
        saida = np.empty(total)
        for i in range(0, total, n):
            trecho = buf[:min(n, total - i)]
            saida[i:i + len(trecho)] = trecho
            buf = .9965 * (.5 * buf + .5 * np.roll(buf, 1))
        fim = min(400, total)
        saida[-fim:] *= np.linspace(1, 0, fim)
        return saida * forca

    def nota(m):
        return 440 * 2 ** ((m - 69) / 12)

    def ruido(dur, queda):
        t = np.arange(int(TAXA * dur)) / TAXA
        return g.uniform(-1, 1, len(t)) * np.exp(-t * queda)

    def tom(f0, f1, dur, queda):
        t = np.arange(int(TAXA * dur)) / TAXA
        f = f0 + (f1 - f0) * t / dur
        return np.sin(2 * np.pi * np.cumsum(f) / TAXA) * np.exp(-t * queda)

    def salvar(nome, onda, taxa="48k", volume=.8):
        onda = onda / max(1e-9, np.abs(onda).max()) * volume
        ffmpeg((onda * 32767).astype("<i2").tobytes(), SONS / f"{nome}.mp3", taxa, "anull", "-f", "s16le", "-ar", str(TAXA), "-ac", "1")

    # Música: viola caipira em ré maior, com baixo e um chocalho leve. 24 compassos em loop.
    bpm = 104
    oitavo = 60 / bpm / 2
    comp = [("D", 0), ("D", 0), ("A", 1), ("A", 1), ("A", 1), ("A", 1), ("D", 0), ("D", 0),
            ("D", 0), ("D", 0), ("G", 2), ("G", 2), ("A", 1), ("A", 1), ("D", 0), ("D", 0),
            ("G", 2), ("G", 2), ("D", 0), ("D", 0), ("A", 1), ("A", 1), ("D", 0), ("D", 0)]
    baixos = {"D": (38, 45), "A": (45, 40), "G": (43, 38)}
    acordes = {"D": (57, 62, 66), "A": (57, 61, 64), "G": (55, 59, 62)}
    # Melodia em terças (jeito de dupla caipira): (nota, oitavos) por par de compassos; None é pausa.
    frases = [
        [(69, 1), (69, 1), (71, 1), (69, 1), (66, 2), (62, 2), (64, 1), (66, 1), (69, 2), (66, 2), (None, 2)],
        [(67, 1), (67, 1), (69, 1), (67, 1), (64, 2), (61, 2), (62, 1), (64, 1), (67, 2), (64, 2), (None, 2)],
        [(64, 1), (66, 1), (67, 1), (69, 1), (71, 2), (69, 2), (67, 1), (66, 1), (64, 2), (61, 2), (None, 2)],
        [(62, 1), (64, 1), (66, 2), (69, 2), (66, 2), (62, 4), (None, 4)],
        [(66, 1), (69, 1), (74, 2), (73, 1), (71, 1), (69, 2), (66, 2), (69, 4), (None, 2)],
        [(71, 1), (71, 1), (74, 2), (71, 2), (67, 2), (69, 1), (71, 1), (67, 4), (None, 2)],
        [(69, 1), (67, 1), (64, 2), (67, 1), (66, 1), (64, 2), (61, 2), (64, 2), (None, 4)],
        [(62, 1), (66, 1), (69, 2), (66, 1), (64, 1), (62, 6), (None, 4)],
        [(74, 2), (71, 1), (74, 1), (76, 2), (74, 2), (71, 2), (67, 2), (71, 2), (None, 2)],
        [(69, 2), (66, 1), (69, 1), (74, 2), (69, 2), (66, 4), (None, 4)],
        [(67, 1), (69, 1), (71, 1), (73, 1), (76, 2), (73, 2), (71, 1), (69, 1), (67, 2), (64, 2), (None, 2)],
        [(66, 1), (64, 1), (62, 2), (57, 2), (62, 6), (None, 4)],
    ]
    escala = [m for m in range(48, 90) if m % 12 in (2, 4, 6, 7, 9, 11, 1)]
    terca = lambda m: escala[escala.index(m) - 2]
    total = int(len(comp) * 8 * oitavo * TAXA)
    faixa = np.zeros(total)

    def por(onda, inicio):
        idx = (int(inicio * TAXA) + np.arange(len(onda))) % total  # a cauda volta ao começo: emenda sem corte
        np.add.at(faixa, idx, onda)

    for i, (ac, _) in enumerate(comp):
        base = i * 8 * oitavo
        por(corda(nota(baixos[ac][0]), 1.1, .25, .8), base)
        por(corda(nota(baixos[ac][1]), 1.0, .25, .65), base + 4 * oitavo)
        for passo, f in ((2, .3), (3, .2), (5, .22), (6, .32), (7, .2)):
            for k, m in enumerate(acordes[ac]):
                por(corda(nota(m), .55, .6, f), base + passo * oitavo + k * .012)
        for passo in range(8):
            por(ruido(.05, 90) * (.09 if passo % 2 else .05), base + passo * oitavo)
    for i, frase in enumerate(frases):
        quando = i * 16 * oitavo
        for m, dur in frase:
            if m:
                balanco = g.uniform(-.008, .008)
                for altura, f in ((m, .75), (m + 12, .22), (terca(m), .45)):  # cordas em oitava, como na viola
                    por(corda(nota(altura), .5 + dur * oitavo, .8, f), max(0, quando + balanco))
            quando += dur * oitavo
    salvar("musica", np.tanh(faixa * .8), "56k", .7)

    # Efeitos
    junta = lambda *partes: sum(np.pad(o, (int(a * TAXA), max(0, int(1.6 * TAXA) - int(a * TAXA) - len(o))))[:int(1.6 * TAXA)] for a, o in partes)
    corta = lambda o, s: o[:int(s * TAXA)]
    pa = lambda f: tom(150 * f, 48 * f, .3, 16) + .5 * ruido(.3, 45)
    salvar("carta", corta(junta((0, .5 * ruido(.09, 55)), (.05, .5 * tom(210, 120, .08, 40))), .18))
    salvar("dar", corta(junta(*[(i * .11, .5 * ruido(.07, 60)) for i in range(6)]), .8))
    salvar("tapa", corta(junta((0, pa(1.0)), (.03, .4 * ruido(.2, 22))), .45), volume=.95)
    salvar("mesa", corta(junta((0, pa(1)), (.17, pa(1.1)), (.34, pa(.9)), (.4, .3 * ruido(.3, 14))), .9), volume=.95)
    salvar("zap", corta(junta((0, .6 * tom(1800, 90, .45, 6) * np.sign(tom(95, 60, .45, 0))), (0, .5 * ruido(.4, 9)), (.42, pa(.8) * 1.3)), 1.1), volume=.9)
    salvar("feijao", corta(junta(*[(i * .07 + g.uniform(0, .02), tom(g.uniform(900, 1500), 700, .05, 80)) for i in range(5)]), .5))
    salvar("ganhou", junta(*[(i * .12, corda(nota(m), .9, .8)) for i, m in enumerate((62, 66, 69, 74, 78, 81))]))
    salvar("perdeu", junta(*[(i * .2, corda(nota(m), .8, .4)) for i, m in enumerate((65, 64, 62, 57))]))
    salvar("galinha", corta(junta(*[(a, tom(f, f * k, d, 9) * np.sign(tom(f / 6, f / 6, d, 0) + .3)) for a, f, k, d in
                                    ((0, 620, .8, .09), (.17, 640, .8, .09), (.34, 660, .8, .09), (.52, 700, 1.7, .33))]), .95), volume=.55)
    salvar("vez", corta(junta((0, corda(nota(74), .5, .7)), (.09, corda(nota(81), .6, .7))), .7), volume=.6)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--musica", action="store_true", help="refaz só a música e os efeitos")
    parser.add_argument("--modelo", default="gpt-4o-mini-tts")
    args = parser.parse_args()
    if args.musica:
        return musica_e_efeitos()
    if not os.environ.get("OPENAI_API_KEY"):
        raise SystemExit("Defina a variável OPENAI_API_KEY (não grave a chave em arquivo do repositório).")
    itens = list(todas())
    nomes = {f"{audio_de(p, t)}.mp3" for p, _s, t in itens}
    for velho in VOZES.glob("*.mp3"):
        if velho.name not in nomes:
            velho.unlink()
    faltam = [i for i in itens if not (VOZES / f"{audio_de(i[0], i[2])}.mp3").exists()]
    print(f"{len(faltam)} vozes a gerar de {len(itens)}", flush=True)
    with ThreadPoolExecutor(8) as grupo:
        list(grupo.map(lambda i: voz(i, args.modelo), faltam))


if __name__ == "__main__":
    main()
