"use strict";
// Cenas do vídeo das regras. Roda dentro da página do jogo (usa elCarta, figura e forma de web/app.js).
// Cada cena recebe os instantes das próprias falas; tudo é animação com hora marcada, e gravar.js fotografa quadro a quadro.

const sons = [];
let palco, cena;

function no(classe, texto = "", tag = "div") { const e = document.createElement(tag); e.className = classe; e.textContent = texto; return e; }
const css = (s) => `translate(${s.x}px,${s.y}px) translate(-50%,-50%) rotate(${s.r}deg) scale(${s.s})`;
function por(e, x, y, mais = {}) {
  e.st = { x, y, s: 1, r: 0, o: 0, ...mais };
  e.style.transform = css(e.st); e.style.opacity = e.st.o;
  (mais.em || cena).append(e);
  return e;
}
function anima(e, quadros, t, d, easing = "ease-out") { e.animate(quadros, { delay: t * 1000, duration: d * 1000, easing, fill: "forwards" }).persist(); }
function ir(e, t, novo, d = 0.4, easing = "cubic-bezier(.3,.9,.3,1)") {
  const de = e.st, para = e.st = { ...e.st, ...novo };
  anima(e, [{ transform: css(de), opacity: de.o }, { transform: css(para), opacity: para.o }], t, d, easing);
  return e;
}
const surge = (e, t, d = 0.35) => { const s = e.st.s; e.st.s = s * 0.3; e.style.transform = css(e.st); return ir(e, t, { s, o: 1 }, d, "cubic-bezier(.3,1.5,.5,1)"); };
const some = (e, t, d = 0.25) => ir(e, t, { o: 0 }, d);
function pulsa(e, t, vezes = 2) { for (let k = 0; k < vezes; k++) { ir(e, t + k * 0.5, { s: e.st.s * 1.12 }, 0.25); ir(e, t + k * 0.5 + 0.25, { s: e.st.s / 1.12 }, 0.25); } return e; }
const som_ = (t, nome, volume = 0.5) => sons.push({ t, nome, volume });
function carta(c, x, y, l = 92, mais = {}) { const e = elCarta(c); e.style.setProperty("--l", l + "px"); return por(e, x, y, mais); }
const etiq = (texto, x, y, tipo = "") => por(no("etiq " + tipo, texto), x, y);
const marca = (certo, x, y) => por(no("marca-v " + (certo ? "sim" : "nao"), certo ? "✓" : "✕"), x, y);
function quem(p, x, y, w = 78, humor = "calmo", nome = true) {
  const e = no("quem"); e.style.setProperty("--w", w + "px"); e.p = p;
  const i = document.createElement("img"); i.src = figura(p, humor); e.append(i);
  if (nome) e.append(no("", app.personagens.find((q) => q.id === p).nome, "b"));
  return por(e, x, y);
}
function humor(e, t, h) { const i = document.createElement("img"); i.src = figura(e.p, h); i.style.opacity = 0; e.insertBefore(i, e.querySelector("b")); anima(i, [{ opacity: 0 }, { opacity: 1 }], t, 0.08); }
function contador(texto, x, y, fogo) { return por(no("contador" + (fogo ? " fogo" : ""), texto), x, y); }
function vez(x, y, w = 78) { const e = no("vezv"); e.style.width = e.style.height = w + "px"; return por(e, x, y); }
function titulo(texto) { const e = no("titulo", texto); cena.append(e); return e; }
function tela(nome, x, y, w, alt, topo = 0) { const e = no("tela-v"); e.style.width = w + "px"; e.style.height = alt + "px"; const i = document.createElement("img"); i.src = "video-tmp/" + nome + ".png"; i.style.marginTop = -topo + "px"; e.append(i); return por(e, x, y); }
function cores(t, y, escolhida, tEscolhe) {
  [...CORES].forEach((c, i) => {
    const e = no("cores-v"); e.style.background = `var(--${c})`; e.innerHTML = `<svg viewBox="-13 -13 26 26">${forma(c, 0, 0, 1)}</svg>`;
    por(e, 66 + i * 76, y); surge(e, t + i * 0.08);
    if (c === escolhida) pulsa(ir(e, tEscolhe, { s: 1.2 }, 0.2), tEscolhe + 0.25, 1); else ir(e, tEscolhe, { o: 0.28, s: 0.85 }, 0.2);
  });
}
const jogar = (e, t, x, y, r = 5, s = 1) => { ir(e, t, { x, y, r, s, o: 1 }, 0.4); som_(t + 0.25, "carta"); return e; };
// Mostra a carta grande com o nome e a leva para o lado: abertura comum das cenas de efeito.
function vitrine(c, t, y = 190, l = 128) { const e = carta(c, 180, y, l, { r: -4 }); surge(e, t); som_(t, "carta"); return e; }

const CENAS = {
  abertura(f, fim) {
    const c = no("capa-v", "", "img"); c.src = "capa.webp"; por(c, 180, 345, { o: 1 }); ir(c, f[0].ini, { s: 1.1 }, fim - f[0].ini, "linear");
    por(no("veu"), 180, 320, { o: 1 });
    const n = por(no("titulo livre", "Treta em Família"), 180, 66); n.style.fontSize = "42px"; surge(n, 0.1, 0.5); som_(0.1, "ganhou", 0.35);
    const t = f[0].ini + f[0].dur * 0.3, leque = ["V7", "A2", "GS", "Z9", "*V"].map((x, i) => { const e = carta(x, 60 + i * 60, 420, 74, { r: (i - 2) * 9 }); surge(e, t + i * 0.07); return e; });
    leque.forEach((e, i) => { ir(e, t + 1 + i * 0.32, { y: -90, r: 60 - i * 30, o: 1 }, 0.5, "ease-in"); som_(t + 1 + i * 0.32, "carta", 0.4); });
    const z = etiq("sem cartas = ganhou!", 180, 420, "ouro"); surge(z, t + 2.8);
  },
  mesa(f) {
    const t = f[0].ini, D = f[0].dur; titulo("A mesa");
    const m = no("mesa-v"); m.style.width = m.style.height = "170px"; por(m, 180, 280); surge(m, t);
    const gente = ["rafa", "tao", "hector", "micke", "carol", "tera"], ps = gente.map((p, i) => { const a = Math.PI / 2 + i * Math.PI / 3; return [180 + Math.cos(a) * 128, 272 + Math.sin(a) * 146]; });
    const q = gente.map((p, i) => { const e = quem(p, ...ps[i], 72, "calmo"); surge(e, i < 2 ? t + 0.2 + i * 0.2 : t + 1 + i * 0.22); return e; });
    gente.forEach((p, i) => { if (i % 2) { const r = etiq("🤖", ps[i][0] + 34, ps[i][1] - 30); r.style.padding = "3px 6px"; surge(r, t + D * 0.26 + i * 0.08); } });
    const dar = t + D * 0.52; som_(dar, "dar", 0.6);
    q.slice(0, 5).forEach((_, i) => { const v = carta(null, 180, 272, 40, { o: 1 }); v.style.opacity = 0; v.st.o = 0; ir(v, dar - 0.05, { o: 1 }, 0.05); ir(v, dar + i * 0.12, { x: ps[i][0], y: ps[i][1], s: 0.4, o: 0 }, 0.4); surge(contador("7", ps[i][0] - 34, ps[i][1] - 26), dar + 0.3 + i * 0.12); });
    const n = t + D * 0.73; ir(q[5], t + D * 0.5, { o: 0 }, 0.2); // chega de novo, no meio do jogo
    q[5].st = { ...q[5].st, x: 330 }; ir(q[5], n, { x: ps[5][0], o: 1 }, 0.5); humor(q[5], n, "feliz"); som_(n, "vez"); surge(contador("7", ps[5][0] - 34, ps[5][1] - 26), n + 0.9); surge(etiq("chegou!", 292, 424, "ouro"), n + 0.3);
  },
  jogada(f) {
    titulo("O que combina?");
    const g = (t0, t1, monta) => { const antes = [...cena.children]; monta(t0); for (const e of [...cena.children]) if (!antes.includes(e)) some(e, t1 - 0.18, 0.18); };
    g(f[0].ini, f[1].ini, (t) => { // mesma cor
      const D = f[0].dur; surge(carta("Z5", 180, 250, 120), t); const c = carta("Z2", 180, 560, 120); jogar(c, t + D * 0.55, 192, 262); surge(marca(true, 258, 180), t + D * 0.55 + 0.4); surge(etiq("mesma cor", 180, 392, "sim"), t + D * 0.55 + 0.4); });
    g(f[1].ini, f[2].ini, (t) => { // mesmo número
      const D = f[1].dur, a = carta("Z7", 180, 250, 120), b = carta("A7", 180, 560, 120); surge(a, t); jogar(b, t + 0.7, 196, 262); const s = etiq("mesmo número", 180, 392, "sim"), m = marca(true, 262, 180); surge(s, t + 1.1); surge(m, t + 1.1);
      const u = t + D * 0.34; some(s, u); some(m, u); ir(a, u, { x: 66, y: 250, s: 0.78, r: 0 }); ir(b, u, { x: 142, y: 250, s: 0.78, r: 0 });
      surge(carta("G7", 218, 250, 94), u + 0.2); surge(carta("V7", 294, 250, 94), u + 0.35); surge(etiq("o gato é só enfeite 😺", 180, 372, "ouro"), t + D * 0.45); });
    g(f[2].ini, f[3].ini, (t) => { // desenho das especiais
      const D = f[2].dur, a = carta("ZS", 180, 238, 116), b = carta("VS", 180, 560, 116); surge(a, t + 0.2); surge(etiq("desenho = efeito", 180, 372, "ouro"), t + D * 0.13); const u = t + D * 0.42; jogar(b, u, 196, 250); const m = marca(true, 262, 168); surge(m, u + 0.4);
      const s = etiq("mesmo desenho, outra cor", 180, 416, "sim"); surge(s, u + 0.5);
      const w = t + D * 0.7; for (const e of [a, b, m]) some(e, w); [["M", "volta"], ["B", ""], ["F", ""]].forEach(([k], i) => { const x = 66 + i * 114; surge(carta(["V", "G", "A"][i] + k, x - 10, 236, 82), w + 0.15 + i * 0.28); surge(carta(["G", "Z", "V"][i] + k, x + 10, 256, 82, { r: 7 }), w + 0.35 + i * 0.28); som_(w + 0.35 + i * 0.28, "carta", 0.4); }); });
    g(f[3].ini, f[4].ini, (t) => { // quatro cores
      const D = f[3].dur; const a = carta("G4", 180, 200, 104), b = carta("*C", 180, 560, 104); surge(a, t); jogar(b, t + 0.6, 190, 210); surge(marca(true, 252, 140), t + 1);
      cores(t + D * 0.33, 326, "Z", t + D * 0.48); const u = t + D * 0.62;
      [["Z3", true], ["A3", false], ["*V", true]].forEach(([c, ok], i) => { const k = u + i * 0.55 + (i > 1 ? D * 0.06 : 0), x = 76 + i * 104; surge(carta(c, x, 426, 66), k); surge(marca(ok, x + 32, 384), k + 0.25); }); });
    const t = f[4].ini; const v = tela("mao", 180, 278, 330, 380); surge(v, t); const an = no("anel"); an.style.width = "322px"; an.style.height = "128px"; por(an, 180, ANEL_MAO); pulsa(surge(an, t + f[4].dur * 0.5), t + f[4].dur * 0.5 + 0.4, 3);
  },
  comprar(f) {
    const t = f[0].ini, D = f[0].dur; titulo("Nada serve?"); surge(carta("Z7", 236, 170, 96), t); const m = carta(null, 124, 170, 96); surge(m, t);
    ["V1", "A4", "GS"].forEach((c, i) => { const e = carta(c, 92 + i * 88, 350, 76); surge(e, t + 0.15 + i * 0.1); surge(marca(false, 92 + i * 88, 350), t + 0.7 + i * 0.12); ir(e, t + D * 0.42, { o: 0.25 }, 0.2); });
    const u = t + D * 0.24; pulsa(m, u, 1); const n = carta(null, 124, 170, 96), v = carta("A7", 180, 330, 120); ir(n, u, { o: 1 }, 0.02); ir(n, u + 0.05, { x: 180, y: 330, s: 1.25 }, 0.45); som_(u, "comprar", 0.7); some(n, u + 0.5, 0.1); ir(v, u + 0.45, { o: 1 }, 0.15); pulsa(v, u + 0.7, 1); surge(marca(true, 236, 262), u + 0.9);
    surge(etiq("jogar na hora", 88, 454, "sim"), t + D * 0.6); surge(etiq("guardar e passar", 264, 454), t + D * 0.76);
  },
  soneca(f) { const t = f[0].ini, D = f[0].dur; titulo("Soneca"); vitrine("ZS", t + 0.1); const a = quem("tao", 64, 390, 84, "calmo"), b = quem("hector", 180, 390, 84), d = quem("rafa", 296, 390, 84); [a, b, d].forEach((e, i) => surge(e, t + 0.2 + i * 0.1));
    const v = vez(64, 390, 84); ir(v, t + 0.6, { o: 1 }, 0.2); const u = t + D * 0.6; som_(u, "soneca", 0.6); humor(b, u, "tenso"); ir(b, u, { o: 0.45, r: -16 }); surge(por(no("emoji", "💤"), 214, 322), u); ir(v, u + 0.5, { x: 296 }, 0.6); surge(etiq("perdeu a vez", 180, 474, "nao"), u + 0.2); humor(a, f[1].ini - 0.05, "malvado"); pulsa(a, f[1].ini, 2); },
  volta(f) { const t = f[0].ini, D = f[0].dur; titulo("Meia-volta"); const c = carta("GM", 180, 286, 92); surge(c, t); const ps = [[180, 142], [316, 286], [180, 430], [44, 286]], g = ["carol", "massa", "rafa", "tera"], qs = g.map((p, i) => quem(p, ...ps[i], 70, "calmo", false)); qs.forEach((e, i) => surge(e, t + i * 0.08));
    const seta = no("seta-v"); seta.innerHTML = '<svg viewBox="0 0 200 200"><g fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><path d="M173 132A80 80 0 0 1 38 151"/><path d="M27 68A80 80 0 0 1 162 49"/><path d="M36 171 37 150 58 152"/><path d="M164 29 163 50 142 48"/></g></svg>'; por(seta, 180, 286, { o: 1 }); ir(seta, t, { r: 110 }, D * 0.2, "linear"); const u = t + D * 0.24; som_(u, "volta", 0.7); pulsa(c, u, 1); seta.firstChild.style.transformOrigin = "50% 50%"; anima(seta.firstChild, [{ transform: "scaleX(1)" }, { transform: "scaleX(-1)" }], u, 0.35); ir(seta, u + 0.35, { r: -150 }, D * 0.27, "linear");
    const w = t + D * 0.56; [qs[1], qs[3], seta].forEach((e) => some(e, w)); const v = vez(180, 430, 70); ir(v, w + 0.3, { o: 1 }, 0.2); const x = t + D * 0.78; ir(v, x, { y: 400 }, 0.2); ir(v, x + 0.2, { y: 430 }, 0.2); pulsa(qs[2], x, 2); humor(qs[2], x, "feliz"); surge(etiq("você de novo!", 180, 352, "ouro"), x); },
  boleto(f) { const t = f[0].ini, D = f[0].dur; titulo("Boleto"); vitrine("VB", t + 0.1, 180, 124); ataque("micke", t + D * 0.2, 2, 390); surge(etiq("perde a vez", 270, 440, "nao"), t + D * 0.48); },
  faxina(f) { const t = f[0].ini, D = f[0].dur; titulo("Faxina"); surge(carta("G1", 180, 180, 100), t); const mao = ["GF", "G2", "G5", "G9", "V3"].map((c, i) => { const e = carta(c, 60 + i * 60, 400, 76, { r: (i - 2) * 5 }); surge(e, t + i * 0.07); return e; });
    jogar(mao[0], t + D * 0.24, 190, 186, 6, 1.32); som_(t + D * 0.5, "faxina", 0.6); mao.slice(1, 4).forEach((e, i) => ir(e, t + D * 0.5 + i * 0.22, { x: 160 + i * 34, y: 176 + i * 8, r: -14 + i * 14, s: 1.2 }, 0.4)); ir(mao[4], t + D * 0.75, { x: 180, r: 0, s: 1.15 }); surge(etiq("sobrou só uma!", 180, 484, "ouro"), t + D * 0.8);
    const te = quem("tera", 72, 352, 92, "feliz"); surge(te, f[1].ini - 0.1); },
  camaleao(f) { const t = f[0].ini, D = f[0].dur; titulo("Camaleão"); surge(carta("V6", 180, 176, 104), t); const c = carta("*C", 180, 560, 104); jogar(c, t + 0.5, 190, 186); surge(marca(true, 254, 116), t + 0.95); cores(t + D * 0.22, 318, "G", t + D * 0.4); const u = t + D * 0.52; surge(contador("conta: +4", 116, 424, true), u); surge(carta("*C", 226, 424, 58), u + 0.15); surge(marca(false, 258, 390), u + 0.5); som_(u + 0.5, "dedurou", 0.3); },
  visita(f) { const t = f[0].ini, D = f[0].dur; titulo("Visita surpresa"); vitrine("*V", t + 0.1, 180, 124); ataque("massa", t + D * 0.3, 4, 338); surge(etiq("perde a vez", 270, 376, "nao"), t + D * 0.55); cores(t + D * 0.68, 462, "A", t + D * 0.85); },
  chinelada(f) { const t = f[0].ini, D = f[0].dur; titulo("Chinelada"); const c = vitrine("*H", t + 0.1, 180, 124); const u = t + D * 0.28; som_(u, "chinelada", 0.8); ir(c, u - 0.15, { r: 14, s: 1.15 }, 0.12); ir(c, u, { r: -4, s: 1 }, 0.2);
    ["tao", "hector", "carol", "tera"].forEach((p, i) => { const x = 50 + i * 87, e = quem(p, x, 356, 70); surge(e, t + 0.3 + i * 0.07); humor(e, u, "comprou"); const v = carta(null, 180, 200, 44); ir(v, u, { o: 1 }, 0.02); ir(v, u + 0.05 + i * 0.08, { x, y: 350, s: 0.6 }, 0.4); some(v, u + 0.5 + i * 0.08, 0.1); surge(contador("+1", x + 24, 326, true), u + 0.45 + i * 0.08); }); cores(t + D * 0.52, 448, "Z", t + D * 0.68); },
  marmita(f) { const t = f[0].ini, D = f[0].dur; titulo("Troca de marmita"); vitrine("*T", t + 0.1, 160, 104); const a = quem("rafa", 72, 276, 80), b = quem("micke", 288, 276, 80); surge(a, t + 0.2); surge(b, t + 0.3);
    const m1 = ["V1", "A5", "G8", "Z4", "V9", "GM"].map((c, i) => surge(carta(c, 34 + i * 16, 386, 46), t + 0.3 + i * 0.04)), m2 = ["Z7", "*V"].map((c, i) => surge(carta(c, 276 + i * 24, 386, 46), t + 0.4 + i * 0.05)); const u = t + D * 0.35; som_(u, "volta", 0.7); m1.forEach((e, i) => ir(e, u, { x: 246 + i * 16 }, 0.8, "ease-in-out")); m2.forEach((e, i) => ir(e, u, { x: 60 + i * 24 }, 0.8, "ease-in-out")); humor(a, u + 0.8, "feliz"); humor(b, u + 0.8, "comprou"); cores(t + D * 0.74, 462, "V", t + D * 0.86); },
  conta(f) { const t = f[0].ini, D = f[0].dur; titulo("A conta"); const ps = [["hector", "VB", "+2"], ["carol", "GB", "+4"], ["tera", "*V", "+8"]], q = [0.02, 0.17, 0.27];
    ps.forEach(([p, c, n], i) => { const x = 62 + i * 118, k = t + D * q[i], e = quem(p, x, 150, 74); surge(e, t + i * 0.1); humor(e, k, "malvado"); surge(carta(c, x, 284, 80, { r: i * 3 - 3 }), k + 0.1); som_(k + 0.1, "carta", 0.6); surge(contador(n, x + 32, 234, true), k + 0.35); });
    const s = etiq("visita só se rebate com visita", 180, 396, "ouro"); surge(s, t + D * 0.39); some(s, t + D * 0.52);
    const u = t + D * 0.54, v = quem("massa", 90, 428, 74); surge(v, u); const n = contador("conta: +8", 180, 366, true); surge(n, u + 0.2); const w = t + D * 0.68; ir(n, w, { x: 236, y: 380 }); humor(v, w, "comprou"); som_(w, "ataque", 0.6);
    for (let i = 0; i < 8; i++) { const e = carta(null, 330, 300, 44); ir(e, w + i * 0.07, { o: 1 }, 0.02); ir(e, w + 0.05 + i * 0.07, { x: 164 + i * 20, y: 436, r: (i - 4) * 3 }, 0.35); }
    const y = t + D * 0.86; surge(etiq("⚙️ Conta acumulada: desligada", 180, 482), y); },
  cabando(f) {
    const t = f[0].ini, D = f[0].dur; titulo("Tá cabando!");
    const c = [carta("A2", 130, 200, 104, { r: -5 }), carta("A9", 230, 200, 104, { r: 5 })]; c.forEach((e, i) => surge(e, t + 0.6 + i * 0.12));
    const duas = etiq("2 cartas na mão", 180, 304), so = etiq("vai ficar só com 1!", 180, 304, "nao"); surge(duas, t + 1); some(duas, t + D * 0.3, 0.1); surge(so, t + D * 0.32); ir(c[0], t + D * 0.32, { o: 0.35 }, 0.2);
    const b = etiq("📢 TÁ CABANDO!", 180, 372, "ouro botao"); b.style.fontSize = "24px"; surge(b, t + D * 0.7); pulsa(b, t + D * 0.8, 2);
    const g = f[1].ini - 0.12, r = quem("rafa", 180, 260, 210, "uma", false); surge(r, g); [...c, so].forEach((e) => some(e, g - 0.08, 0.1)); ir(b, g, { y: 384, s: 1.3, r: -5 }, 0.2); som_(g, "uma", 0.45); cena.append(b);
    const q = etiq("= estou quase ganhando!", 180, 460); surge(q, f[2].ini + 0.2);
    // esqueceu: dois segundos para se salvar
    const k = f[2].ini + f[2].dur * 0.36, E = f[2].dur * 0.64; [r, b, q].forEach((e) => some(e, k - 0.1, 0.1));
    const he = quem("hector", 180, 176, 116, "tenso"); surge(he, k); const um = contador("1", 230, 214); surge(um, k + 0.1); const esq = etiq("jogou e não avisou", 180, 276); surge(esq, k + 0.2);
    const b2 = etiq("📢 TÁ CABANDO!", 180, 354, "ouro botao"); b2.style.fontSize = "24px"; surge(b2, k + E * 0.3);
    const fx = no("faixa-v"); por(fx, 180, 402, { o: 0 }); fx.style.transformOrigin = "50% 50%"; const w = k + E * 0.52; ir(fx, w, { o: 1 }, 0.05); anima(fx, [{ width: "230px" }, { width: "0px" }], w, 2, "linear");
    const s2 = etiq("2 segundos só seus", 180, 440, "sim"); surge(s2, w);
    // dedurar
    const z = f[3].ini, F = f[3].dur; [b2, fx, s2].forEach((e) => some(e, z - 0.1, 0.1)); ir(he, z, { x: 100 }); ir(um, z, { x: 150 }); some(esq, z - 0.1, 0.1);
    const d = quem("carol", 260, 176, 116, "calmo"); surge(d, z + 0.1); const s1 = etiq("1 carta e", 100, 274), s3 = etiq("não avisou", 100, 308); surge(s1, z + F * 0.25); surge(s3, z + F * 0.25);
    const bd = etiq("👉 Dedurar", 250, 292, "nao botao"); bd.style.fontSize = "22px"; surge(bd, z + F * 0.52); pulsa(bd, z + F * 0.6, 2); const a = z + F * 0.74; humor(d, a, "grito"); som_(a, "dedurou", 0.6); ir(bd, a, { s: 0.92 }, 0.1); ir(bd, a + 0.1, { s: 1 }, 0.15);
    const p = z + F * 0.84; [0, 1].forEach((i) => { const e = carta(null, 330, 410, 62); ir(e, p, { o: 1 }, 0.02); ir(e, p + i * 0.12, { x: 82 + i * 42, y: 408, r: i * 8 - 4 }, 0.4); }); humor(he, p, "comprou"); surge(contador("+2", 102, 408, true), p + 0.4); surge(etiq("compra 2", 220, 408, "ouro"), p + 0.4);
  },
  vitoria(f) { const t = f[0].ini, D = f[0].dur; titulo("Vitória!"); const r = quem("tao", 180, 214, 190, "feliz", false); surge(r, t); som_(t + 0.2, "ganhou", 0.4); surge(etiq("ficou sem cartas!", 180, 330, "sim"), t + 0.3); [1, 2, 3].forEach((n, i) => { const x = 72 + i * 108, k = t + D * (0.5 + i * 0.07), e = no("etiq", "🏆".repeat(n)); por(e, x, 404); surge(e, k); const l = no("nome-carta", n + (n > 1 ? " rodadas" : " rodada")); por(l, x, 440); surge(l, k); if (n === 2) { e.classList.add("ouro"); pulsa(e, t + D * 0.84, 2); surge(etiq("padrão", x, 474, "ouro"), t + D * 0.84); } }); },
  fim(f, fim) { const c = no("capa-v", "", "img"); c.src = "capa.webp"; por(c, 180, 345, { o: 1, s: 1.1 }); ir(c, f[0].ini, { s: 1 }, fim - f[0].ini, "linear"); por(no("veu"), 180, 320, { o: 1 }); const n = por(no("titulo livre", "Treta em Família"), 180, 66); n.style.fontSize = "42px"; surge(n, f[0].ini); const u = etiq("noriahworks.tech", 180, 430, "ouro"); u.style.fontSize = "28px"; surge(u, f[0].ini + f[0].dur * 0.4); pulsa(u, f[0].ini + f[0].dur * 0.55, 2); som_(f[0].ini + f[0].dur * 0.8, "ganhou", 0.35); },
};
function ataque(p, t, n, y) { const e = quem(p, 96, y, 96); surge(e, t - 0.5); humor(e, t + 0.3, "comprou"); som_(t, "ataque", 0.55); for (let i = 0; i < n; i++) { const v = carta(null, 180, 200, 58); ir(v, t, { o: 1 }, 0.02); ir(v, t + 0.05 + i * 0.12, { x: 200 + i * 30, y: y - 20, r: (i - n / 2) * 7 }, 0.4); } surge(contador("+" + n, 146, y - 40, true), t + 0.4); return e; }

function montar(cenas, total) {
  palco = no(""); palco.id = "palco"; document.body.replaceChildren(palco);
  cenas.forEach((c, i) => {
    cena = no("cena"); palco.append(cena);
    CENAS[c.id](c.falas, c.fim);
    if (i) anima(cena, [{ opacity: 0 }, { opacity: 1 }], c.ini, 0.15); else cena.style.opacity = 1;
    if (i < cenas.length - 1) anima(cena, [{ opacity: 1 }, { opacity: 0 }], c.fim - 0.02, 0.15);
  });
  const leg = no("legenda-v"); palco.append(leg);
  for (const c of cenas) for (const f of c.falas) {
    // Quebra a fala em pedaços que cabem na legenda; cada um fica no ar em proporção ao tamanho.
    const partes = []; for (const p of f.texto.replace("noriah works ponto tech", "noriahworks.tech").match(/[^.!?:]+[.!?:]+(?:\S*tech\.)?|[^.!?:]+$/g).map((x) => x.trim())) { const u = partes.at(-1); if (u && (u + " " + p).length <= 62) partes[partes.length - 1] = u + " " + p; else partes.push(p); }
    const soma = partes.reduce((a, p) => a + p.length + 5, 0); let t = f.ini;
    partes.forEach((p, i) => { const d = f.dur * (p.length + 5) / soma, e = no(f.quem === "narrador" ? "" : "fala", p, "span"), ate = i === partes.length - 1 ? t + d + 0.25 : t + d; leg.append(e); e.animate([{ opacity: 1 }, { opacity: 1 }], { delay: t * 1000, duration: (ate - t) * 1000 }).persist(); t += d; });
  }
  const b = no("barra"); palco.append(b); anima(b, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], 0, total, "linear");
  window.animacoes = document.getAnimations(); animacoes.forEach((a) => a.pause());
  return sons;
}
function quadro(t) { for (const a of animacoes) a.currentTime = t * 1000; }
