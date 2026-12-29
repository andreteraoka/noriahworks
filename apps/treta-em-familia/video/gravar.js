// Fotografa as cenas quadro a quadro. Uso: node gravar.js <endereço do jogo> <pasta de trabalho> [instantes de prova]
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const [, , url, pasta, prova] = process.argv;
const QPS = 25, ABAS = 4;
const { cenas, total } = JSON.parse(fs.readFileSync(path.join(pasta, "tempos.json")));

(async () => {
  const nav = await chromium.launch();
  const abrir = async (escala = 3) => {
    const c = await nav.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: escala, bypassCSP: true });
    const p = await c.newPage();
    p.on("pageerror", (e) => { console.error("erro na página:", e.message); process.exitCode = 1; });
    await p.route("**/video-tmp/*", (r) => r.fulfill({ path: path.join(pasta, path.basename(r.request().url())) }));
    await p.goto(url);
    await p.waitForSelector(".personagem");
    return p;
  };
  // Tela real do jogo com a mão separada.
  const j = await abrir();
  await j.fill("[name=nome]", "Você"); await j.click(".robos label:nth-of-type(3)"); await j.click("text=Jogar agora"); await j.waitForSelector(".jogo");
  const anel = await j.evaluate(() => {
    app.geracao++; const e = structuredClone(app.estado), r = e.rodada; e.feed = []; e.fase = "jogando"; e.versao = 9999; app.balao = {};
    r.vez = e.eu; r.topo = "Z7"; r.cor = "Z"; r.pena = 0; r.minha = ["Z2", "Z9", "A7", "*C", "V1", "V4", "A3", "G8", "G5"]; r.possiveis = ["Z2", "Z9", "A7", "*C"]; r.quantas = r.quantas.map((_, i) => i === e.eu ? 9 : 5 + i); r.ultima = null; r.dedurar = []; r.dica = null; r.comprada = null; r.pode_gritar = false;
    aplicar(e); return document.querySelector(".podem").getBoundingClientRect().top;
  });
  await j.waitForTimeout(700); await j.screenshot({ path: path.join(pasta, "tela.png") });
  const topo = 640 - 380 * 360 / 322; // mostra a parte de baixo da tela, na largura da moldura
  await j.screenshot({ path: path.join(pasta, "mao.png"), clip: { x: 0, y: topo, width: 360, height: 640 - topo } });
  const anelY = 278 - 190 + (anel - topo + 58) * 322 / 360;

  const palco = async () => {
    const p = await abrir();
    await p.addStyleTag({ path: path.join(__dirname, "cenas.css") });
    await p.addScriptTag({ content: `const ANEL_MAO=${anelY};\n` + fs.readFileSync(path.join(__dirname, "cenas.js"), "utf8") });
    const sons = await p.evaluate(([c, t]) => montar(c, t), [cenas, total]);
    await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => { throw new Error("imagem " + i.src); }))));
    await p.evaluate(() => document.fonts.ready);
    return [p, sons];
  };
  const foto = async (p, t, arquivo) => { await p.evaluate((x) => { quadro(x); return new Promise((ok) => requestAnimationFrame(() => ok())); }, t); await p.screenshot({ path: arquivo, type: "jpeg", quality: 93, animations: "allow" }); };
  if (prova) {
    const [p, sons] = await palco(); fs.writeFileSync(path.join(pasta, "efeitos.json"), JSON.stringify(sons));
    for (const t of prova.split(",")) await foto(p, Number(t), path.join(pasta, `prova-${t}.jpg`));
  } else {
    fs.mkdirSync(path.join(pasta, "quadros"), { recursive: true });
    let n = 0; const quantos = Math.ceil(total * QPS);
    await Promise.all(Array.from({ length: ABAS }, async () => { const [p] = await palco(); while (n < quantos) { const i = n++; await foto(p, i / QPS, path.join(pasta, "quadros", String(i).padStart(5, "0") + ".jpg")); } }));
  }
  await nav.close();
})();
