"""Gera web/regras.mp4, o vídeo narrado com todas as regras, a partir de video/roteiro.json.

    export OPENAI_API_KEY=...
    python3 server.py &              # as cenas usam as cartas e a tela do próprio jogo
    python3 gerar_video.py           # grava a narração que falta, fotografa as cenas e monta o vídeo
    python3 gerar_video.py --prova   # só alguns quadros, na pasta de trabalho

Precisa de ffmpeg, Node e Playwright. Mudou um texto do roteiro? Só ele é regravado.
"""
import argparse
import hashlib
import json
import os
import subprocess
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import gerar_sons
from falas import PERSONAGENS

AQUI = Path(__file__).parent
SONS = AQUI / "web" / "sons"
NARRADORA = ("Português do Brasil, sotaque brasileiro neutro. Narradora de vídeo que ensina um jogo de cartas de família: voz calorosa, "
             "sorridente, bem-humorada e muito clara. Ritmo de conversa animada, dicção nítida, sem pressa e sem pausas longas.")


def ff(*args, entrada=None):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *map(str, args)], input=entrada, check=True)


def narrar(fala, pasta):
    destino = pasta / (hashlib.sha256(f"{fala['quem']}|{fala['texto']}".encode()).hexdigest()[:16] + ".wav")
    if not destino.exists():
        altura = 1.0
        if fala["quem"] == "narrador":
            corpo = json.dumps({"model": "gpt-4o-mini-tts", "voice": "marin", "input": fala["texto"], "response_format": "wav", "instructions": NARRADORA}).encode()
            pedido = urllib.request.Request("https://api.openai.com/v1/audio/speech", corpo, {
                "Content-Type": "application/json", "Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"})
            with urllib.request.urlopen(pedido, timeout=120) as r:
                dados = r.read()
        else:
            dados = gerar_sons.pedir_voz((fala["quem"], "uma" if "CABANDO" in fala["texto"] else "faxina", fala["texto"]), "gpt-4o-mini-tts")
            altura = PERSONAGENS[fala["quem"]].get("altura", 1.0)
        agudo = f"asetrate={24000 * altura:.0f},aresample=24000,atempo={1 / altura:.3f}," if altura != 1 else ""
        ponta = "silenceremove=start_periods=1:start_silence=0.08:start_threshold=-46dB"
        ff("-i", "pipe:0", "-af", f"{agudo}{ponta}:stop_periods=-1:stop_duration=0.45:stop_silence=0.35:stop_threshold=-40dB,areverse,{ponta},areverse,"
           "loudnorm=I=-16:TP=-1.5", "-ar", "48000", "-ac", "1", destino, entrada=dados)
    dura = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(destino)], capture_output=True, text=True, check=True).stdout)
    return {**fala, "dur": round(dura, 3), "wav": str(destino)}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--jogo", default="http://127.0.0.1:8050/")
    p.add_argument("--pasta", type=Path, default=AQUI / "dados" / "video")
    p.add_argument("--prova", action="store_true")
    a = p.parse_args()
    a.pasta.mkdir(parents=True, exist_ok=True)
    roteiro = json.loads((AQUI / "video" / "roteiro.json").read_text())
    with ThreadPoolExecutor(8) as varias:
        prontas = iter(list(varias.map(lambda f: narrar(f, a.pasta), [f for c in roteiro for f in c["falas"]])))
    cenas, t = [], .4
    for c in roteiro:
        inicio = cenas[-1]["fim"] if cenas else 0
        t, falas = t + .3, []
        for _ in c["falas"]:
            f = next(prontas)
            falas.append({**f, "ini": round(t, 3)})
            t += f["dur"] + .22
        t += .25 + (1.2 if c is roteiro[-1] else 0)
        cenas.append({"id": c["id"], "ini": inicio, "fim": round(t, 3), "falas": falas})
    total = cenas[-1]["fim"]
    (a.pasta / "tempos.json").write_text(json.dumps({"cenas": cenas, "total": total}))
    falas = [f for c in cenas for f in c["falas"]]
    print(f"{total:.0f} segundos, {len(falas)} falas")
    provas = ",".join(f"{f['ini'] + f['dur'] * .9:.1f}" for f in falas)
    gravar = ["node", str(AQUI / "video" / "gravar.js"), a.jogo, str(a.pasta)]
    subprocess.run([*gravar, provas], check=True)  # também anota os efeitos sonoros
    if a.prova:
        return print(provas)
    subprocess.run(gravar, check=True)

    efeitos = [e for e in json.loads((a.pasta / "efeitos.json").read_text()) if e["t"] < total]
    entradas, filtros = [], []
    for n, (arquivo, quando, volume) in enumerate([(f["wav"], f["ini"], 1) for f in falas] + [(SONS / f"{e['nome']}.mp3", e["t"], e["volume"] * .55) for e in efeitos]):
        entradas += ["-i", arquivo]
        filtros.append(f"[{n}]aresample=48000,volume={volume:.2f},adelay={max(0, quando) * 1000:.0f}[a{n}]")
    n, k = len(filtros), len(falas)
    musicas = [SONS / f"{m}.mp3" for m in ("musica", "musica-2", "musica-3")]
    for m in musicas:
        entradas += ["-i", m]
    filtros += ["".join(f"[a{i}]" for i in range(k)) + f"amix={k}:normalize=0,apad=whole_dur={total},asplit[voz][guia]",
                "".join(f"[a{i}]" for i in range(k, n)) + f"amix={n - k}:normalize=0[efe]",
                f"[{n}][{n + 1}]acrossfade=d=2[m1];[m1][{n + 2}]acrossfade=d=2,aresample=48000,volume=.3,atrim=0:{total},afade=t=out:st={total - 2}:d=2[mus]",
                "[mus][guia]sidechaincompress=threshold=0.02:ratio=6:attack=60:release=500[baixa]",
                f"[voz][efe][baixa]amix=3:normalize=0,alimiter=limit=.9,atrim=0:{total},loudnorm=I=-16:TP=-1.5[som]"]
    som = a.pasta / "som.wav"
    ff(*entradas, "-filter_complex", ";".join(filtros), "-map", "[som]", "-ar", "48000", som)
    ff("-framerate", "25", "-i", a.pasta / "quadros" / "%05d.jpg", "-i", som, "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-pix_fmt", "yuv420p",
       "-tune", "animation", "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-shortest", "-movflags", "+faststart", AQUI / "web" / "regras.mp4")
    ff("-i", a.pasta / "quadros" / "00090.jpg", "-vf", "scale=540:-1", "-q:v", "80", AQUI / "web" / "regras.webp")


if __name__ == "__main__":
    main()
