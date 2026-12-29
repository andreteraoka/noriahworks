"""Gera os sons da Treta em Família: vozes (API da OpenAI), música e efeitos (sintetizados aqui).

    export OPENAI_API_KEY=...
    python3 gerar_sons.py            # grava as vozes que faltam e apaga as de falas removidas
    python3 gerar_sons.py --refazer  # regrava todas as vozes
    python3 gerar_sons.py --musica   # refaz músicas e efeitos (sem API)

Precisa do ffmpeg; a música e os efeitos também usam o NumPy.
"""
import argparse
import json
import os
import re
import subprocess
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from falas import PERSONAGENS, audio_de, todas

SONS = Path(__file__).with_name("web") / "sons"
VOZES = SONS / "vozes"
TAXA = 32000
RITMO = 12.5  # letras por segundo de uma conversa animada
TOM = {
    "uma": "Grite triunfante, com força: falta uma carta só para ganhar.", "ataque": "Fale com maldade divertida, jogando um monte de cartas no outro.",
    "bloqueio": "Fale mandão e debochado.", "volta": "Fale surpreso e animado.", "marmita": "Fale com malandragem, levando vantagem.",
    "faxina": "Fale satisfeito e orgulhoso.", "comprou": "Fale desesperado e cômico, afogado em cartas.", "dedurou": "Grite como quem flagrou alguém no pulo.",
    "esqueceu": "Fale sem graça, inventando desculpa.", "demora": "Fale impaciente e debochado.", "provoca": "Provoque, zombando com carinho.",
    "ganha": "Comemore rindo.", "vence": "Comemore em êxtase.", "perde": "Fale frustrado e cômico.",
}


def ffmpeg(entrada, destino, taxa, filtros, *formato):
    destino.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *formato, "-i", "pipe:0", "-af", filtros, "-ac", "1", "-ar", "24000",
                    "-b:a", taxa, "-map_metadata", "-1", str(destino)], input=entrada, check=True)


def pedir_voz(item, modelo):
    pid, situacao, texto = item
    p = PERSONAGENS[pid]
    corpo = json.dumps({
        "model": modelo, "voice": p["voz"], "input": texto, "response_format": "wav", "speed": 1.25,
        "instructions": f"Português do Brasil. {p['tom']} Cena: jogo de cartas barulhento em família, todo mundo rindo. {TOM.get(situacao, 'Fale com energia e bom humor.')} "
                        "FALE RÁPIDO, como brasileiro em conversa animada: frases emendadas, sem pausas, sem esticar vogais.",
    }).encode()
    pedido = urllib.request.Request("https://api.openai.com/v1/audio/speech", corpo, {
        "Content-Type": "application/json", "Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"})
    for tentativa in range(4):
        try:
            with urllib.request.urlopen(pedido, timeout=120) as r:
                dados = r.read()
            break
        except (urllib.error.URLError, TimeoutError) as erro:
            if not isinstance(erro, urllib.error.HTTPError) and tentativa < 3:
                continue
            if tentativa == 3 or getattr(erro, "code", 0) not in (429, 500, 502, 503):
                raise SystemExit(f"A API falhou: {erro}")
            time.sleep(4 * (tentativa + 1))
    return dados


def aparar(dados):
    """Tira o silêncio das pontas e encurta as pausas do meio. Devolve WAV."""
    return subprocess.run(["ffmpeg", "-loglevel", "error", "-i", "pipe:0", "-af",
                           "silenceremove=start_periods=1:start_silence=0.07:start_threshold=-46dB:stop_periods=-1:stop_duration=0.16:stop_silence=0.11:stop_threshold=-38dB,"
                           "areverse,silenceremove=start_periods=1:start_silence=0.05:start_threshold=-46dB,areverse", "-ac", "1", "-ar", "24000", "-f", "s16le", "pipe:1"],
                          input=dados, capture_output=True, check=True).stdout


def voz(item, modelo):
    """Grava a fala. Se sair arrastada, tenta de novo e fica com a mais ágil; o que faltar vem de um leve aceleramento."""
    pid, _s, texto = item
    letras = len(re.sub(r"\W", "", texto))
    melhor = None
    for _ in range(3):
        onda = aparar(pedir_voz(item, modelo))
        dura = len(onda) / 48000
        # Fala curta demais para o texto é gravação cortada: não serve.
        if letras / max(dura, .01) < 24 and (melhor is None or len(onda) < len(melhor)):
            melhor = onda
        if melhor and (letras / (len(melhor) / 48000) >= 10 or len(melhor) / 48000 < 1.3):
            break
    if melhor is None:
        raise SystemExit(f"Gravação ruim: {texto}")
    ritmo = letras / (len(melhor) / 48000)
    acelera = 1.0 if len(melhor) / 48000 < 1.3 else min(1.18, max(1.0, RITMO / ritmo))
    altura = PERSONAGENS[pid].get("altura", 1.0)  # acima de 1, voz mais aguda (criança) no mesmo ritmo
    agudo = f"asetrate={24000 * altura:.0f},aresample=24000," if altura != 1 else ""
    ffmpeg(melhor, VOZES / f"{audio_de(pid, texto)}.mp3", "40k", f"{agudo}atempo={acelera / altura:.3f},loudnorm=I=-16:TP=-1.5", "-f", "s16le", "-ar", "24000", "-ac", "1")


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

    # Músicas originais, instrumentais. Cada frase dura dois compassos: (nota, oitavos); None é pausa.
    def moda(nome, bpm, compasso, comp, baixos, acordes, batida, escala, frases, voltas=1):
        oitavo = 60 / bpm / 2
        escala = [m for m in range(44, 92) if m % 12 in escala]
        terca = lambda m: escala[escala.index(m) - 2]
        assert len(comp) == 2 * len(frases) and all(sum(d for _, d in f) == 2 * compasso for f in frases), nome
        total = int(len(comp) * voltas * compasso * oitavo * TAXA)
        faixa = np.zeros(total)

        def por(onda, inicio):
            idx = (int(inicio * TAXA) + np.arange(len(onda))) % total  # a cauda volta ao começo: emenda sem corte
            np.add.at(faixa, idx, onda)

        for i, ac in enumerate(comp * voltas):
            base = i * compasso * oitavo
            por(corda(nota(baixos[ac][0]), 1.1, .25, .8), base)
            por(corda(nota(baixos[ac][1]), 1.0, .25, .65), base + (4 if compasso == 8 else 3) * oitavo)
            for passo, f in batida:
                for q, m in enumerate(acordes[ac]):
                    por(corda(nota(m), .55, .6, f), base + passo * oitavo + q * .012)
            for passo in range(compasso):
                por(ruido(.05, 90) * (.09 if passo % 2 else .05), base + passo * oitavo)
        for i, frase in enumerate(frases * voltas):
            quando = i * 2 * compasso * oitavo
            for m, dur in frase:
                if m:
                    balanco = g.uniform(-.008, .008)
                    for altura, f in ((m, .75), (m + 12, .22), (terca(m), .45)):  # terças de dupla caipira e cordas em oitava
                        por(corda(nota(altura), .5 + dur * oitavo, .8, f), max(0, quando + balanco))
                quando += dur * oitavo
        salvar(nome, np.tanh(faixa * .8), "56k", .7)

    # Baião de quintal, em sol
    moda("musica", 116, 8, list("GGCCGGDDGGCCDDGG"), {"G": (43, 50), "C": (48, 43), "D": (50, 45)},
         {"G": (55, 59, 62), "C": (55, 60, 64), "D": (57, 60, 66)}, ((0, .28), (3, .34), (4, .14), (6, .3), (7, .14)), (7, 9, 11, 0, 2, 4, 5), [
             [(67, 1), (71, 1), (74, 1), (77, 2), (74, 1), (77, 1), (74, 1), (71, 2), (74, 2), (67, 2), (None, 2)],
             [(72, 1), (72, 1), (76, 2), (74, 1), (72, 1), (71, 1), (69, 1), (72, 3), (67, 1), (72, 2), (None, 2)],
             [(74, 1), (74, 1), (77, 1), (76, 1), (74, 2), (71, 2), (74, 1), (71, 1), (67, 4), (None, 2)],
             [(69, 1), (72, 1), (74, 2), (72, 1), (69, 1), (72, 2), (74, 1), (76, 1), (74, 4), (None, 2)],
             [(79, 2), (77, 1), (79, 1), (77, 1), (74, 1), (71, 2), (74, 2), (77, 2), (74, 2), (None, 2)],
             [(76, 2), (76, 1), (74, 1), (72, 2), (67, 2), (72, 1), (74, 1), (76, 4), (None, 2)],
             [(74, 1), (72, 1), (69, 2), (74, 1), (72, 1), (69, 2), (72, 1), (71, 1), (69, 1), (72, 1), (74, 2), (None, 2)],
             [(71, 1), (74, 1), (71, 1), (69, 1), (67, 2), (62, 2), (67, 4), (None, 4)],
         ], voltas=2)
    # Sambinha de varanda, em dó
    moda("musica-2", 126, 8, list("CCAAFFGGCCAAFGCC"), {"C": (48, 43), "A": (45, 40), "F": (41, 48), "G": (43, 50)},
         {"C": (55, 60, 64), "A": (57, 60, 64), "F": (57, 60, 65), "G": (55, 59, 65)}, ((0, .16), (2, .3), (3, .2), (5, .32), (7, .24)), (0, 2, 4, 5, 7, 9, 11), [
             [(76, 1), (79, 2), (76, 1), (74, 2), (72, 2), (76, 3), (74, 1), (72, 2), (None, 2)],
             [(72, 1), (76, 2), (72, 1), (71, 2), (69, 2), (72, 3), (71, 1), (69, 2), (None, 2)],
             [(69, 1), (72, 1), (77, 2), (76, 1), (74, 1), (72, 2), (77, 2), (76, 1), (74, 1), (72, 2), (None, 2)],
             [(74, 2), (71, 1), (74, 1), (79, 2), (77, 2), (74, 1), (71, 1), (74, 4), (None, 2)],
             [(79, 1), (79, 1), (76, 1), (79, 2), (76, 1), (72, 2), (76, 1), (74, 1), (72, 1), (74, 1), (76, 2), (None, 2)],
             [(76, 1), (76, 1), (72, 1), (76, 2), (72, 1), (69, 2), (72, 1), (71, 1), (69, 1), (71, 1), (72, 2), (None, 2)],
             [(77, 2), (76, 1), (74, 1), (72, 2), (69, 2), (71, 1), (74, 1), (77, 1), (76, 1), (74, 2), (71, 2)],
             [(72, 1), (74, 1), (76, 2), (72, 2), (67, 2), (72, 4), (None, 4)],
         ], voltas=2)
    # Marchinha atrapalhada, em fá
    moda("musica-3", 132, 8, list("FFCCCCFFBBFFCCFF"), {"F": (41, 48), "C": (48, 43), "B": (46, 41)},
         {"F": (57, 60, 65), "C": (55, 60, 64), "B": (58, 62, 65)}, ((2, .34), (6, .34), (7, .16)), (5, 7, 9, 10, 0, 2, 4), [
             [(77, 2), (72, 1), (72, 1), (69, 2), (72, 2), (77, 1), (76, 1), (77, 1), (79, 1), (81, 2), (None, 2)],
             [(79, 2), (76, 1), (76, 1), (72, 2), (76, 2), (79, 1), (77, 1), (76, 1), (74, 1), (72, 2), (None, 2)],
             [(74, 1), (76, 1), (74, 1), (72, 1), (70, 2), (67, 2), (72, 2), (74, 2), (76, 2), (None, 2)],
             [(77, 1), (76, 1), (74, 1), (72, 1), (69, 2), (72, 2), (65, 4), (None, 4)],
             [(74, 2), (74, 1), (76, 1), (77, 2), (74, 2), (70, 1), (74, 1), (77, 4), (None, 2)],
             [(81, 2), (77, 1), (77, 1), (72, 2), (77, 2), (81, 1), (79, 1), (77, 4), (None, 2)],
             [(76, 1), (77, 1), (79, 2), (76, 2), (72, 2), (74, 1), (76, 1), (79, 2), (76, 2), (None, 2)],
             [(77, 2), (72, 2), (69, 2), (72, 2), (77, 2), (65, 2), (None, 4)],
         ], voltas=2)

    # Efeitos
    junta = lambda *partes: sum(np.pad(o, (int(a * TAXA), max(0, int(1.6 * TAXA) - int(a * TAXA) - len(o))))[:int(1.6 * TAXA)] for a, o in partes)
    corta = lambda o, s: o[:int(s * TAXA)]
    pa = lambda f: tom(150 * f, 48 * f, .3, 16) + .5 * ruido(.3, 45)
    salvar("carta", corta(junta((0, .5 * ruido(.09, 55)), (.05, .5 * tom(210, 120, .08, 40))), .18))
    salvar("dar", corta(junta(*[(i * .09, .5 * ruido(.07, 60)) for i in range(7)]), .8))
    salvar("comprar", corta(junta((0, .4 * ruido(.12, 26)), (.1, .35 * tom(320, 190, .07, 40))), .25), volume=.7)
    salvar("ataque", corta(junta((0, .5 * tom(300, 1100, .18, 5)), (.18, pa(1)), (.3, pa(1.15)), (.42, pa(.85))), .85), volume=.95)
    salvar("uma", junta((0, tom(740, 760, .16, 6)), (.16, tom(988, 1000, .16, 6)), (.32, tom(1175, 1200, .5, 5)), (.32, .5 * corda(nota(86), .8, .8))), volume=.7)
    salvar("soneca", corta(junta((0, tom(420, 170, .5, 3)), (.5, .7 * tom(300, 120, .5, 4))), 1.0), volume=.55)
    salvar("volta", corta(junta((0, tom(300, 900, .2, 4)), (.2, tom(900, 300, .25, 5))), .5), volume=.5)
    salvar("faxina", corta(junta(*[(i * .13, .6 * ruido(.13, 14) * np.hanning(int(TAXA * .13)))for i in range(5)]), .75), volume=.6)
    salvar("chinelada", corta(junta((0, .4 * tom(900, 400, .22, 3)), (.24, pa(1.5)), (.25, .8 * ruido(.12, 40))), .6), volume=.95)
    salvar("dedurou", corta(junta((0, tom(1900, 1950, .14, 3) * np.sign(tom(28, 28, .14, 0) + .2)), (.2, tom(1900, 1950, .4, 4) * np.sign(tom(28, 28, .4, 0) + .2))), .7), volume=.45)
    salvar("ganhou", junta(*[(i * .12, corda(nota(m), .9, .8)) for i, m in enumerate((60, 64, 67, 72, 76, 79))]))
    salvar("perdeu", junta(*[(i * .2, corda(nota(m), .8, .4)) for i, m in enumerate((65, 64, 62, 57))]))
    salvar("vez", corta(junta((0, corda(nota(74), .5, .7)), (.09, corda(nota(81), .6, .7))), .7), volume=.6)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--musica", action="store_true", help="refaz só a música e os efeitos")
    parser.add_argument("--refazer", action="store_true", help="regrava todas as vozes")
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
    faltam = [i for i in itens if args.refazer or not (VOZES / f"{audio_de(i[0], i[2])}.mp3").exists()]
    print(f"{len(faltam)} vozes a gerar de {len(itens)}", flush=True)
    with ThreadPoolExecutor(16) as grupo:
        list(grupo.map(lambda i: voz(i, args.modelo), faltam))


if __name__ == "__main__":
    main()
