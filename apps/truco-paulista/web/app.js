"use strict";
// Truco Paulista: início, sala de espera, mesa e fim de partida.

const API = "api/";
const $app = document.getElementById("app");
const $topo = document.getElementById("topo-acoes");
const $cartaz = document.getElementById("cartaz");
const $anuncio = document.getElementById("anuncio");
const ORDEM = "4567QJKA23";
const NAIPES = "OECP";
const BARALHO = [...ORDEM].flatMap((r) => [...NAIPES].map((n) => r + n));
const NOME_NAIPE = { O: "ouros", E: "espadas", C: "copas", P: "paus" };
const NOME_CARTA = { A: "Ás", J: "Valete", Q: "Dama", K: "Rei" };
const NOME_MANILHA = { P: "ZAP", C: "COPAS", E: "ESPADILHA", O: "PICA-FUMO" };
const NOME_VALOR = { 3: "TRUCO!", 6: "SEIS!", 9: "NOVE!", 12: "DOZE!" };
const PROXIMO = { 1: 3, 3: 6, 6: 9, 9: 12 };
const SINAIS = [
  ["zap", "😉", "Piscar", "Tenho o zap"],
  ["copas", "🤨", "Levantar a sobrancelha", "Tenho a copas"],
  ["espadilha", "😗", "Encher a bochecha", "Tenho a espadilha"],
  ["ouros", "😛", "Mostrar a língua", "Tenho o pica-fumo"],
  ["tres", "🤟", "Três dedos", "Tenho um três"],
  ["nada", "😶", "Balançar a cabeça", "Não tenho nada"],
];
const FALAS = [["provoca", "😈", "Provocar"], ["demora", "⏰", "Apressar"], ["parceiro", "🤝", "Elogiar o parceiro"], ["ganha", "😂", "Contar vantagem"]];

// ------------------------------------------------------------ utilitários

function h(tag, atributos, ...filhos) {
  const el = document.createElement(tag);
  for (const [chave, valor] of Object.entries(atributos || {})) {
    if (valor == null || valor === false) continue;
    if (chave.startsWith("on")) el.addEventListener(chave.slice(2), valor);
    else if (chave === "class") el.className = valor;
    else if (chave === "value") el.value = valor;
    else if (chave === "checked") el.checked = true;
    else el.setAttribute(chave, valor === true ? "" : valor);
  }
  for (const filho of filhos.flat(Infinity)) {
    if (filho == null || filho === false) continue;
    el.append(filho instanceof Node ? filho : String(filho));
  }
  return el;
}

const guardado = {
  ler(chave) { try { return localStorage.getItem("truco:" + chave); } catch { return null; } },
  gravar(chave, valor) { try { localStorage.setItem("truco:" + chave, valor); } catch { /* modo privado */ } },
  apagar(chave) { try { localStorage.removeItem("truco:" + chave); } catch { /* modo privado */ } },
};

function idAparelho() {
  let id = guardado.ler("aparelho");
  if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");
    guardado.gravar("aparelho", id);
  }
  return id;
}

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const time = (lugar) => lugar % 2;
const figura = (personagem, humor = "calmo") => `personagens/${personagem}-${humor}.webp`;

function forca(carta, manilha) {
  return carta[0] === manilha ? 10 + NAIPES.indexOf(carta[1]) : ORDEM.indexOf(carta[0]);
}

let temporizadorAviso = 0;
function avisar(texto) {
  let caixa = document.getElementById("toast");
  if (!caixa) {
    caixa = h("div", { id: "toast", role: "status" });
    document.body.append(caixa);
  }
  caixa.textContent = texto;
  caixa.className = "toast mostrar";
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => caixa.classList.remove("mostrar"), 3600);
}

// ------------------------------------------------------------ preferências e som

const prefs = Object.fromEntries([["musica", true], ["vozes", true], ["efeitos", true], ["contador", false]]
  .map(([k, padrao]) => [k, guardado.ler("pref:" + k) == null ? padrao : guardado.ler("pref:" + k) === "1"]));

const MATERIAL = 2; // aumente ao regravar vozes ou figuras: fura o cache dos aparelhos
const MODAS = ["musica", "musica-2", "musica-3", "musica-4"];

// Tudo passa pelo Web Audio: no iPhone, só assim o som toca fora do instante do toque.
const som = {
  ctx: null, canalMusica: null, canalVoz: null, musica: null, atual: null, moda: Math.floor(Math.random() * MODAS.length),
  buffers: new Map(), fila: [], falando: false,
  liberar() {
    const Contexto = window.AudioContext || window.webkitAudioContext;
    if (!Contexto) return;
    if (!this.ctx) {
      this.ctx = new Contexto();
      this.canalMusica = this.ctx.createGain();
      this.canalMusica.gain.value = 0.2;
      this.canalMusica.connect(this.ctx.destination);
      this.canalVoz = this.ctx.createGain();
      this.canalVoz.connect(this.ctx.destination);
      this.ajustar();
    }
    if (this.ctx.state !== "running" && !document.hidden) this.ctx.resume().catch(() => {});
  },
  carregar(arquivo) {
    if (!this.buffers.has(arquivo)) {
      const pedido = fetch(`sons/${arquivo}.mp3?v=${MATERIAL}`).then((r) => { if (!r.ok) throw new Error(arquivo); return r.arrayBuffer(); })
        .then((dados) => new Promise((ok, erro) => this.ctx.decodeAudioData(dados, ok, erro)));
      pedido.catch(() => this.buffers.delete(arquivo));
      this.buffers.set(arquivo, pedido);
      if (this.buffers.size > 60) this.buffers.delete([...this.buffers.keys()].find((k) => k.startsWith("vozes/")));
    }
    return this.buffers.get(arquivo);
  },
  tocar(buffer, destino) {
    const fonte = this.ctx.createBufferSource();
    fonte.buffer = buffer;
    fonte.connect(destino);
    fonte.start();
    return fonte;
  },
  async efeito(nome, volume = 0.7) {
    if (!this.ctx || !prefs.efeitos || document.hidden) return;
    try {
      const buffer = await this.carregar(nome);
      const ganho = this.ctx.createGain();
      ganho.gain.value = volume;
      ganho.connect(this.ctx.destination);
      this.tocar(buffer, ganho);
    } catch { /* sem som, o jogo segue */ }
  },
  falar(arquivo) {
    if (!this.ctx || !prefs.vozes || !arquivo || document.hidden) return;
    if (this.fila.length >= 2) this.fila.shift(); // a mesa anda: fala velha não interessa
    this.fila.push("vozes/" + arquivo);
    this.proxima();
  },
  async proxima() {
    if (this.falando || !this.fila.length) return;
    this.falando = true;
    try {
      const buffer = await this.carregar(this.fila.shift());
      if (prefs.vozes && !document.hidden) {
        this.canalMusica.gain.setTargetAtTime(0.07, this.ctx.currentTime, 0.08);
        this.atual = this.tocar(buffer, this.canalVoz);
        await Promise.race([new Promise((ok) => { this.atual.onended = ok; }), esperar(buffer.duration * 1000 + 500)]);
      }
    } catch { /* voz indisponível */ }
    this.atual = null;
    this.falando = false;
    if (this.fila.length) this.proxima();
    else this.canalMusica.gain.setTargetAtTime(0.2, this.ctx.currentTime, 0.3);
  },
  async ajustar() {
    if (!this.ctx) return;
    if (!prefs.vozes) { this.fila = []; if (this.atual) this.atual.stop(); }
    const quer = () => prefs.musica && Boolean(app.estado);
    if (!quer()) {
      const tocando = this.musica;
      this.musica = null;
      if (tocando) tocando.stop();
    } else if (!this.musica) {
      try {
        // Cada moda toca duas vezes e dá lugar à próxima.
        const nome = MODAS[this.moda];
        const buffer = await this.carregar(nome);
        if (this.musica || !quer()) return;
        const fonte = this.musica = this.tocar(buffer, this.canalMusica);
        fonte.loop = true;
        fonte.stop(this.ctx.currentTime + buffer.duration * 2);
        fonte.onended = () => {
          if (this.musica !== fonte) return;
          this.musica = null;
          this.buffers.delete(nome); // a música decodificada ocupa memória
          this.moda = (this.moda + 1) % MODAS.length;
          this.ajustar();
        };
      } catch { /* sem música */ }
    }
  },
};
// Os navegadores só liberam som depois de um toque.
for (const evento of ["click", "keydown", "touchend"]) document.addEventListener(evento, () => som.liberar(), { capture: true });
document.addEventListener("visibilitychange", () => {
  if (som.ctx) (document.hidden ? som.ctx.suspend() : som.ctx.resume()).catch(() => {});
});

function mudarPref(nome, valor) {
  prefs[nome] = valor;
  guardado.gravar("pref:" + nome, valor ? "1" : "0");
  som.ajustar();
  if (app.estado) desenhar();
}

// ------------------------------------------------------------ estado e servidor

const aparelho = idAparelho();
const app = {
  codigo: (new URLSearchParams(location.search).get("sala") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4),
  estado: null, versao: 0, geracao: 0, ultimoFeed: null, balao: {}, coberta: false, menu: null, trocar: null,
  personagens: [], personagem: guardado.ler("personagem") || "tiao", sessao: "", guarda: 0, botoes: "", vigia: null, cartasVistas: new Set(), enviando: false,
};

// Rede de celular pode deixar um pedido pendurado para sempre: todo pedido tem prazo.
async function buscar(url, opcoes, prazo) {
  const controle = new AbortController();
  const guia = setTimeout(() => controle.abort(), prazo);
  if (opcoes.vigia) app.vigia = controle;
  try {
    const resposta = await fetch(url, { ...opcoes, signal: controle.signal });
    const dados = await resposta.json().catch(() => ({}));
    return { ok: resposta.ok, status: resposta.status, dados };
  } finally {
    clearTimeout(guia);
  }
}

async function enviar(caminho, corpo = {}) {
  let resposta;
  try {
    resposta = await buscar(API + caminho, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...corpo, dispositivo: aparelho }),
    }, 10000);
  } catch {
    throw new Error("Sem conexão. Confira a internet e tente de novo.");
  }
  const dados = resposta.dados;
  if (!resposta.ok) throw new Error(dados.erro || "Algo deu errado. Tente de novo.");
  return dados;
}

async function agir(acao, extra = {}) {
  if (app.enviando) return;
  // Os botões acabaram de trocar: um toque duplo no "Desce!" não pode virar truco.
  if (Date.now() < app.guarda && ["pedir", "aceitar", "correr", "seguir"].includes(acao)) return;
  if (app.estado.mao) extra.ref = app.estado.mao.ref;
  app.enviando = true;
  app.menu = null;
  try {
    aplicar(await enviar(`salas/${app.codigo}/acao`, { acao, ...extra }));
  } catch (erro) {
    avisar(erro.message);
    desenhar();
  } finally {
    app.enviando = false;
  }
}

async function acompanhar() {
  const minha = ++app.geracao;
  while (minha === app.geracao) {
    try {
      const anterior = app.versao;
      // Sem conexão, pede resposta imediata: o aviso some assim que a rede volta.
      const conhecida = document.body.classList.contains("offline") ? 0 : app.versao;
      const resposta = await buscar(`${API}salas/${app.codigo}/estado?v=${conhecida}&s=${app.sessao}&d=${aparelho}${document.hidden ? "&oculta=1" : ""}`, { cache: "no-store", vigia: true }, 16000);
      const { dados } = resposta;
      if (minha !== app.geracao) return;
      if (resposta.status === 404) {
        if (guardado.ler("sala") === app.codigo) guardado.apagar("sala");
        voltarAoInicio();
        avisar(dados.erro);
        return;
      }
      if (!resposta.ok) throw new Error(dados.erro);
      document.body.classList.remove("offline");
      aplicar(dados);
      if (dados.versao === anterior) await esperar(300);
    } catch {
      if (minha !== app.geracao) return;
      document.body.classList.add("offline");
      await esperar(1500);
    }
  }
}

// Voltou para a aba, a rede voltou ou o celular acordou: consulta já, sem esperar o pedido antigo vencer.
function retomar() {
  if (!app.codigo || !app.estado || document.hidden) return;
  if (app.vigia) app.vigia.abort();
  acompanhar();
  manterTelaAcesa();
}
window.addEventListener("online", retomar);
window.addEventListener("offline", () => { if (app.estado) document.body.classList.add("offline"); });
window.addEventListener("pageshow", (ev) => { if (ev.persisted) retomar(); });
document.addEventListener("visibilitychange", retomar);
window.addEventListener("pagehide", () => {
  if (app.estado && app.estado.eu != null && navigator.sendBeacon) navigator.sendBeacon(`${API}salas/${app.codigo}/tchau`, JSON.stringify({ dispositivo: aparelho }));
});

let telaAcesa = null;
async function manterTelaAcesa() {
  if (!navigator.wakeLock || document.hidden || telaAcesa || !app.estado || app.estado.fase !== "jogando") return;
  try {
    telaAcesa = await navigator.wakeLock.request("screen");
    telaAcesa.addEventListener("release", () => { telaAcesa = null; });
  } catch { /* bateria fraca ou sem permissão */ }
}

// O "voltar" do Android fecha janelas e menus; na mesa, pergunta antes de sair.
window.addEventListener("popstate", () => {
  const aberta = document.querySelector("dialog[open]");
  if (aberta) aberta.close();
  if (!app.estado || app.estado.eu == null) { if (app.codigo && !aberta) voltarAoInicio(); return; }
  history.pushState({ mesa: true }, "");
  if (app.menu) { app.menu = null; desenhar(); } else if (!aberta) confirmarSaida();
});

function abrirSala(codigo) {
  Object.assign(app, { codigo, estado: null, versao: 0, sessao: "", ultimoFeed: null, balao: {}, menu: null, trocar: null, cartasVistas: new Set() });
  history.replaceState(null, "", "?sala=" + codigo);
  acompanhar();
}

function voltarAoInicio() {
  app.geracao++;
  Object.assign(app, { codigo: "", estado: null, versao: 0 });
  history.replaceState(null, "", location.pathname);
  som.ajustar();
  telaInicio();
}

function aplicar(estado) {
  if (!estado || !estado.codigo) return;
  const antes = app.estado;
  // Depois de um reinício do servidor a versão pode ser menor: a sessão nova manda.
  if (antes && estado.sessao === app.sessao && estado.versao <= antes.versao) return;
  app.sessao = estado.sessao;
  app.estado = estado;
  app.versao = estado.versao;
  if (estado.eu != null) {
    guardado.gravar("sala", estado.codigo);
    if (!history.state || !history.state.mesa) history.pushState({ mesa: true }, "");
  }
  manterTelaAcesa();
  if (!antes) som.ajustar();
  if (!podeCobrir()) app.coberta = false;
  const m = estado.mao;
  const botoes = m ? [m.etapa, m.vez === estado.eu, m.decidem.includes(estado.eu), m.pedido && m.pedido.valor].join() : "";
  if (botoes !== app.botoes) Object.assign(app, { botoes, guarda: Date.now() + 450 });
  try {
    novidades(antes, estado);
    desenhar();
  } catch (erro) {
    console.error(erro);
    telaDefeito();
  }
}

function telaDefeito() {
  $app.replaceChildren(h("div", { class: "inicio centro" }, h("h1", null, "Ih, a mesa balançou."),
    h("p", { class: "lead" }, "Suas cartas estão guardadas. Recarregue para continuar de onde parou."),
    h("button", { class: "btn truco grande", onclick: () => location.reload() }, "↩️ Voltar ao jogo")));
}

// ------------------------------------------------------------ falas, cartazes e efeitos

function novidades(antes, agora) {
  const feed = agora.feed;
  if (app.ultimoFeed == null) {
    app.ultimoFeed = feed.length ? feed[Math.max(0, feed.length - 2)].id : 0;
  }
  // Voltou depois de um tempo fora: mostra só o fim da conversa, sem despejar tudo de uma vez.
  const novos = feed.filter((f) => f.id > app.ultimoFeed);
  if (novos.length > 5) app.ultimoFeed = novos.at(-3).id;
  for (const item of feed.filter((f) => f.id > app.ultimoFeed)) {
    app.ultimoFeed = item.id;
    const nome = item.lugar == null ? "" : agora.lugares[item.lugar].nome + ": ";
    $anuncio.textContent = nome + item.texto;
    if (item.lugar == null) { avisar(item.texto); continue; }
    const dura = item.tipo === "sinal" ? 5000 : Math.max(2600, 1400 + item.texto.length * 55);
    app.balao[item.lugar] = { texto: item.texto, humor: item.humor, tipo: item.tipo, ate: Date.now() + dura };
    setTimeout(() => { if (app.estado) desenhar(); }, dura + 60);
    if (item.audio) som.falar(item.audio);
    const personagem = agora.lugares[item.lugar].personagem;
    if (item.tipo === "pedido") {
      const valor = { truco: 3, seis: 6, nove: 9, doze: 12 }[item.situacao];
      cartaz(personagem, item.humor, NOME_VALOR[valor], "pedido v" + valor);
      som.efeito(valor === 3 ? "tapa" : "mesa", 0.9);
      if (navigator.vibrate) navigator.vibrate(valor === 3 ? 120 : [90, 50, 90, 50, 160]);
    } else if (item.tipo === "corre") {
      cartaz(personagem, "galinha", "CORREU!", "galinha");
      som.efeito("galinha");
    } else if (item.tipo === "zap") {
      cartaz(personagem, "zap", "ZAP NA TESTA!", "zap");
      som.efeito("zap", 0.9);
    } else if (item.tipo === "aceita") {
      som.efeito("tapa");
    }
  }
  if (!agora.mao || !antes) return;
  const contar = (m) => (m ? m.vazas.reduce((s, v) => s + v.cartas.length, 0) : 0);
  if (agora.numero_mao !== antes.numero_mao) som.efeito("dar");
  else if (contar(agora.mao) > contar(antes.mao)) som.efeito("carta");
  const somaPontos = (e) => e.pontos[0] + e.pontos[1];
  if (somaPontos(agora) > somaPontos(antes)) {
    som.efeito("feijao");
    const meu = agora.eu == null ? 0 : time(agora.eu);
    setTimeout(() => som.efeito(agora.mao.vencedor === meu ? "ganhou" : "perdeu", 0.45), 250);
  }
  const eraMinha = antes.mao && antes.mao.decidem.includes(agora.eu);
  if (agora.mao.decidem.includes(agora.eu) && !eraMinha) som.efeito("vez", 0.4);
}

let tempoCartaz = 0;
function cartaz(personagem, humor, texto, classe) {
  $cartaz.replaceChildren(h("div", { class: "cartaz " + classe },
    h("img", { src: figura(personagem, humor), alt: "" }), h("strong", null, texto)));
  clearTimeout(tempoCartaz);
  tempoCartaz = setTimeout(() => $cartaz.replaceChildren(), 1900);
}

// ------------------------------------------------------------ cartas

const COR = { O: "#c8161d", E: "#171412", C: "#c8161d", P: "#171412" };
const FORMA = {
  O: "M10 0 18 10 10 20 2 10Z",
  C: "M10 19C2 12 0 8 2 4 4 0 9 1 10 5 11 1 16 0 18 4 20 8 18 12 10 19Z",
  E: "M10 0C17 7 20 10 18 14 16 17 12 16 11 13L13 20H7L9 13C8 16 4 17 2 14 0 10 3 7 10 0Z",
  P: "M10 0A4.6 4.6 0 0 1 13.6 7.5 4.7 4.7 0 1 1 11.2 13.6L13 20H7L8.8 13.6A4.7 4.7 0 1 1 6.4 7.5 4.6 4.6 0 0 1 10 0Z",
};
const PINTAS = {
  2: [[50, 38], [50, 112]], 3: [[50, 34], [50, 75], [50, 116]], 4: [[33, 40], [67, 40], [33, 110], [67, 110]],
  5: [[33, 40], [67, 40], [50, 75], [33, 110], [67, 110]], 6: [[33, 38], [67, 38], [33, 75], [67, 75], [33, 112], [67, 112]],
  7: [[33, 38], [67, 38], [50, 56], [33, 75], [67, 75], [33, 112], [67, 112]],
};

function svgCarta(carta) {
  const [r, n] = carta;
  const naipe = (x, y, t, vira) =>
    `<path d="${FORMA[n]}" transform="translate(${x} ${y})${vira ? " rotate(180)" : ""} scale(${t}) translate(-10 -10)"/>`;
  const canto = `<text x="13" y="22" font-size="22" font-weight="800" text-anchor="middle" font-family="Georgia,serif">${r}</text>${naipe(13, 33, 0.75)}`;
  let meio;
  if (PINTAS[r]) meio = PINTAS[r].map(([x, y]) => naipe(x, y, 1.15, y > 80)).join("");
  else if (r === "A") meio = naipe(50, 75, 3.1);
  else {
    const f = { Q: "dama", J: "valete", K: "rei" }[r];
    meio = `<image href="baralho/${f}-${n}.webp?v=${MATERIAL}" x="7" y="38" width="86" height="86" preserveAspectRatio="xMidYMid slice"/>`;
  }
  return `<svg viewBox="0 0 100 150" aria-hidden="true"><rect x="1" y="1" width="98" height="148" rx="9" fill="#fbf4e4" stroke="#cdbf9f"/>` +
    `<g fill="${COR[n]}">${meio}${canto}<g transform="rotate(180 50 75)">${canto}</g></g></svg>`;
}

function nomeCarta(carta) {
  return `${NOME_CARTA[carta[0]] || carta[0]} de ${NOME_NAIPE[carta[1]]}`;
}

function elCarta(carta, { manilha, classe = "", tag = "div", ...extra } = {}) {
  const ehManilha = carta && carta[0] === manilha;
  const el = h(tag, { class: `carta ${classe} ${ehManilha ? "manilha" : ""}`, "aria-label": carta ? nomeCarta(carta) + (ehManilha ? ", manilha" : "") : "Carta virada", ...extra });
  if (tag === "div") el.setAttribute("role", "img");
  if (carta) el.innerHTML = svgCarta(carta); // só constantes deste arquivo e cartas do servidor
  else el.append(h("img", { class: "verso", src: "baralho/verso.webp", alt: "", draggable: "false" }));
  if (ehManilha) el.append(h("span", { class: "selo" }, NOME_MANILHA[carta[1]]));
  return el;
}

// Quantas cartas que ainda não apareceram ganham desta.
function maisFortes(carta, mao) {
  const vistas = new Set([mao.vira, ...mao.minha, ...(mao.parceiro || []), ...mao.vazas.flatMap((v) => v.cartas.map((j) => j.carta))]);
  return BARALHO.filter((c) => !vistas.has(c) && forca(c, mao.manilha) > forca(carta, mao.manilha)).length;
}

// ------------------------------------------------------------ mesa

function podeCobrir() {
  const e = app.estado;
  return Boolean(e && e.mao && e.fase === "jogando" && e.mao.etapa === "jogar" && e.mao.vez === e.eu && e.mao.vazas.length > 1);
}

function desenhar() {
  const e = app.estado;
  if (!e) return;
  document.body.classList.toggle("em-jogo", e.fase !== "espera" && e.eu != null);
  desenharTopo();
  if (e.eu == null) return telaEntrar(e);
  if (e.fase === "espera") return telaEspera(e);
  telaMesa(e);
}

function desenharTopo() {
  const e = app.estado;
  $topo.replaceChildren(
    ...(e ? [h("span", { class: "sala-tag" }, "Mesa ", h("b", null, e.codigo))] : []),
    h("button", { class: "icone", onclick: abrirRegras, "aria-label": "Regras" }, "❔"),
    h("button", { class: "icone", onclick: abrirAjustes, "aria-label": "Som e ajustes" }, "⚙️"),
    ...(e && e.eu != null ? [h("button", { class: "icone", onclick: confirmarSaida, "aria-label": "Sair da mesa" }, "🚪")] : []));
}

function feijoes(quantos) {
  return h("span", { class: "feijoes", "aria-hidden": "true" }, Array.from({ length: 12 }, (_, i) => h("i", { class: i < quantos ? "cheio" : "" })));
}

function placar(e) {
  const meu = time(e.eu);
  const m = e.mao;
  const lado = (t, nome) => h("div", { class: "lado " + (t === meu ? "nos" : "eles") },
    h("span", { class: "lado-nome" }, nome), h("strong", null, e.pontos[t]), feijoes(e.pontos[t]));
  return h("section", { class: "placar", "aria-label": `Placar: nós ${e.pontos[meu]}, eles ${e.pontos[1 - meu]}` },
    lado(meu, "Nós"),
    h("div", { class: "valendo" },
      h("small", null, "valendo"), h("b", { class: "v" + m.valor }, m.valor),
      h("span", { class: "rodadas", "aria-label": "Rodadas" }, [0, 1, 2].map((i) => {
        const v = m.vazas[i];
        const classe = !v || !v.fechada ? (v ? "atual" : "") : v.time == null ? "empate" : v.time === meu ? "nos" : "eles";
        return h("i", { class: classe, title: `${i + 1}ª rodada` }, classe === "empate" ? "=" : i + 1);
      }))),
    lado(1 - meu, "Eles"));
}

function assento(e, lugar, posicao) {
  const l = e.lugares[lugar];
  const m = e.mao;
  const b = app.balao[lugar];
  const ativo = b && b.ate > Date.now() ? b : null;
  const vez = e.fase === "jogando" && m.decidem.includes(lugar);
  const mostradas = m.mostradas[lugar];
  const parceiro = posicao === "topo" && m.parceiro;
  let humor = ativo && ativo.humor;
  if (!humor && m.etapa === "fim_mao" && m.vencedor != null) humor = m.vencedor === time(lugar) ? "feliz" : "tenso";
  const cartas = mostradas || parceiro || Array(m.quantas[lugar]).fill(null);
  return h("div", { class: `assento ${posicao} ${time(lugar) === time(e.eu) ? "nos" : "eles"} ${vez ? "vez" : ""} ${mostradas || parceiro ? "mostra" : ""} ${l.ausente ? "ausente" : ""}` },
    h("div", { class: "retrato" },
      h("img", { src: figura(l.personagem, humor || "calmo"), alt: "" }),
      m.pe === lugar && h("span", { class: "pe", title: "Deu as cartas" }, "🂠")),
    h("span", { class: "nome" }, l.ausente ? "📵 " + l.nome : l.nome),
    posicao !== "eu" && h("div", { class: "leque" + (mostradas || parceiro ? " aberto" : "") },
      cartas.map((c) => elCarta(c, { manilha: m.manilha, classe: "mini" }))),
    ativo && h("div", { class: `balao ${ativo.tipo}` }, ativo.tipo === "sinal" ? "🤫 " + ativo.texto : ativo.texto));
}

function centro(e) {
  const m = e.mao;
  const vaza = m.vazas.at(-1);
  const caixa = h("div", { class: "centro-mesa" });
  const posicoes = ["baixo", "direita", "cima", "esquerda"];
  for (const j of vaza.cartas) {
    const pos = posicoes[(j.lugar - e.eu + 4) % 4];
    const chave = `${e.numero_mao}-${m.vazas.length}-${j.lugar}`;
    const nova = !app.cartasVistas.has(chave);
    app.cartasVistas.add(chave);
    const venceu = vaza.fechada && vaza.quem === j.lugar && vaza.time != null;
    caixa.append(elCarta(j.carta, { manilha: m.manilha, classe: `media jogada ${pos} ${nova ? "nova" : ""} ${venceu ? "venceu" : ""}` }));
  }
  if (vaza.fechada && m.etapa === "fim_vaza") {
    caixa.append(h("div", { class: "faixa" }, vaza.time == null ? "Empatou!" : vaza.time === time(e.eu) ? "Essa é nossa!" : "Essa é deles!"));
  }
  return caixa;
}

function minhaMao(e) {
  const m = e.mao;
  const vez = m.etapa === "jogar" && m.vez === e.eu;
  return h("div", { class: "minha-mao" + (vez ? " vez" : "") }, m.minha.map((c, i) => {
    const el = elCarta(app.coberta ? null : c, {
      manilha: m.manilha, classe: "grande", tag: "button", disabled: !vez, type: "button",
      onclick: () => agir("jogar", { indice: i, coberta: app.coberta }),
    });
    if (c) el.setAttribute("aria-label", `Jogar ${nomeCarta(c)}${app.coberta ? " coberta" : ""}`);
    if (c && prefs.contador) {
      const n = maisFortes(c, m);
      el.append(h("span", { class: "contador " + (n === 0 ? "topo-do-baralho" : n <= 6 ? "bom" : ""), title: `${n} das 40 cartas ainda podem ganhar desta` },
        n === 0 ? "👑 0/40" : `▲ ${n}/40`));
    }
    return el;
  }));
}

function acoes(e) {
  const m = e.mao;
  const meu = time(e.eu);
  const decido = m.decidem.includes(e.eu);
  const caixa = h("div", { class: "acoes-mesa" });
  if (e.fase === "fim") return caixa;
  if (m.etapa === "pedido" && decido) {
    const p = m.pedido;
    caixa.append(h("p", { class: "pergunta" }, `${e.lugares[p.quem].nome} pediu ${NOME_VALOR[p.valor]} Vai encarar?`),
      h("div", { class: "linha" },
        h("button", { class: "btn correr", onclick: () => agir("correr") }, "🐔 Correr", h("small", null, `eles levam ${m.valor}`)),
        h("button", { class: "btn aceitar", onclick: () => agir("aceitar") }, "👊 Desce!", h("small", null, `vale ${p.valor}`)),
        m.pode_pedir && h("button", { class: "btn truco", onclick: () => agir("pedir") }, `🔥 ${NOME_VALOR[PROXIMO[p.valor]]}`, h("small", null, "aumentar"))));
  } else if (m.etapa === "onze" && decido) {
    caixa.append(h("p", { class: "pergunta" }, "Mão de onze: vocês veem as cartas um do outro. Vão jogar?"),
      h("div", { class: "linha" },
        h("button", { class: "btn correr", onclick: () => agir("correr") }, "🐔 Correr", h("small", null, "eles levam 1")),
        h("button", { class: "btn aceitar", onclick: () => agir("aceitar") }, "👊 Jogar", h("small", null, "vale 3"))));
  } else if (m.etapa === "fim_mao") {
    const texto = m.vencedor == null ? "Tudo empatado, ninguém leva." :
      `${m.vencedor === meu ? "Vocês levaram" : "Eles levaram"} ${m.ganhos} ${m.ganhos === 1 ? "feijão" : "feijões"}${m.motivo.startsWith("correu") ? " na corrida" : ""}!`;
    caixa.append(h("p", { class: "pergunta" }, texto), h("div", { class: "linha" },
      m.minha.length > 0 && !m.mostradas[e.eu] && h("button", { class: "btn", onclick: () => agir("mostrar") }, "👀 Mostrar cartas"),
      h("button", { class: "btn aceitar", onclick: () => agir("seguir") }, "Próxima mão")));
  } else {
    const minhaVez = m.etapa === "jogar" && m.vez === e.eu;
    let texto = "Vaza fechada…";
    if (minhaVez) texto = app.coberta ? "Toque na carta para jogar escondida" : "Sua vez: toque numa carta";
    else if (m.etapa === "jogar") texto = `Vez de ${e.lugares[m.vez].nome}`;
    else if (m.etapa === "pedido") texto = "Esperando a resposta deles…";
    else if (m.etapa === "onze") texto = "Mão de onze: eles estão decidindo…";
    else if (m.etapa === "fim_vaza") texto = "Recolhendo as cartas…";
    const menu = (id, rotulo) => h("button", { class: "btn menor" + (app.menu === id ? " ativo" : ""), "aria-expanded": String(app.menu === id), onclick: () => { app.menu = app.menu === id ? null : id; desenhar(); } }, rotulo);
    caixa.append(h("p", { class: "pergunta" + (minhaVez ? " minha" : "") }, texto, null),
      h("div", { class: "linha" },
        h("button", { class: "btn truco", disabled: !(minhaVez && m.pode_pedir), onclick: () => agir("pedir") }, `🔥 ${NOME_VALOR[PROXIMO[m.valor]] || "DOZE!"}`),
        podeCobrir() && h("button", { class: "btn menor" + (app.coberta ? " ativo" : ""), "aria-pressed": String(app.coberta), onclick: () => { app.coberta = !app.coberta; desenhar(); } }, "🙈 Coberta"),
        m.tipo !== "ferro" && !m.sinal_enviado && menu("sinal", "🤫 Sinal"),
        menu("falar", "💬 Falar")));
  }
  if (app.menu === "sinal" && !m.sinal_enviado) {
    caixa.append(h("div", { class: "menu" }, h("p", null, "Só o parceiro vê. Mas um rival esperto pode flagrar!"),
      SINAIS.map(([id, icone, gesto, diz]) => h("button", { class: "opcao", onclick: () => agir("sinal", { sinal: id }) }, h("span", null, icone), h("b", null, diz), h("small", null, gesto)))));
  } else if (app.menu === "falar") {
    caixa.append(h("div", { class: "menu" }, FALAS.map(([id, icone, nome]) => h("button", { class: "opcao", onclick: () => agir("falar", { situacao: id }) }, h("span", null, icone), h("b", null, nome)))));
  }
  return caixa;
}

function telaMesa(e) {
  const m = e.mao;
  const pos = (n) => (e.eu + n) % 4;
  if (!$app.querySelector(".jogo")) window.scrollTo(0, 0);
  const foco = document.activeElement && $app.contains(document.activeElement) ? document.activeElement.getAttribute("aria-label") || document.activeElement.textContent : null;
  $app.replaceChildren(h("div", { class: "jogo" + (m.tipo !== "normal" ? " " + m.tipo : "") },
    placar(e),
    h("section", { class: "mesa", "aria-label": "Mesa" },
      h("div", { class: "vira" }, elCarta(e.mao.vira, { classe: "media" }), h("small", null, "vira")),
      assento(e, pos(2), "topo"), assento(e, pos(3), "esquerda"), centro(e), assento(e, pos(1), "direita")),
    h("section", { class: "eu-area", "aria-label": "Suas cartas" },
      assento(e, e.eu, "eu"), minhaMao(e), acoes(e)),
    e.fase === "fim" && telaFim(e)));
  if (foco) [...$app.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent) === foco)?.focus({ preventScroll: true });
}

function telaFim(e) {
  const ganhamos = e.vencedor === time(e.eu);
  const dupla = [0, 1, 2, 3].filter((i) => time(i) === e.vencedor);
  return h("div", { class: "fim", role: "dialog", "aria-label": "Fim da partida" }, h("div", { class: "fim-caixa" },
    h("div", { class: "campeoes" }, dupla.map((i) => h("img", { src: figura(e.lugares[i].personagem, "feliz"), alt: e.lugares[i].nome }))),
    h("h1", null, ganhamos ? "Vitória da nossa dupla!" : "Hoje a galinha fomos nós."),
    h("p", { class: "lead" }, `${e.pontos[time(e.eu)]} a ${e.pontos[1 - time(e.eu)]} · partidas: nós ${e.vitorias[time(e.eu)]}, eles ${e.vitorias[1 - time(e.eu)]}`),
    h("table", { class: "stats" },
      h("thead", null, h("tr", null, h("th", null, "Quem"), h("th", { title: "Pedidos de truco, seis, nove e doze" }, "🔥 Pediu"), h("th", { title: "Pedidos sem carta que preste" }, "🎭 Blefou"), h("th", null, "🐔 Correu"), h("th", null, "⚡ Zaps"))),
      h("tbody", null, e.stats.map((s, i) => h("tr", { class: time(i) === time(e.eu) ? "nos" : "" }, h("th", null, e.lugares[i].nome), h("td", null, s.pedidos), h("td", null, s.blefes), h("td", null, s.corridas), h("td", null, s.zaps))))),
    h("div", { class: "linha" },
      e.dono ? h("button", { class: "btn truco", onclick: () => agir("comecar") }, "🔥 Revanche!") : h("p", null, "Esperando o dono da mesa pedir a revanche…"),
      h("button", { class: "btn", onclick: sairDaMesa }, "Sair"))));
}

// ------------------------------------------------------------ início, entrada e espera

const nomeCurto = (nome) => nome.replace(/^(Dona|Nonno|Professora|Doutor) /, "").split(" ")[0];

function escolhaPersonagem() {
  const grade = h("div", { class: "personagens", role: "radiogroup", "aria-label": "Seu personagem" });
  const legenda = h("p", { class: "legenda" });
  const pintar = () => {
    const eu = app.personagens.find((p) => p.id === app.personagem);
    legenda.replaceChildren(h("b", null, eu.nome), " · " + eu.papel);
    grade.replaceChildren(...app.personagens.map((p) => h("button", {
    type: "button", role: "radio", "aria-checked": String(p.id === app.personagem), class: "personagem" + (p.id === app.personagem ? " ativo" : ""),
    onclick: () => { app.personagem = p.id; guardado.gravar("personagem", p.id); pintar(); grade.querySelector(".ativo").focus({ preventScroll: true }); },
  }, h("img", { src: figura(p.id, p.id === app.personagem ? "feliz" : "calmo"), alt: "" }), h("b", null, nomeCurto(p.nome)))));
  };
  pintar();
  return [grade, legenda];
}

function campoNome() {
  return h("label", null, "Seu nome na mesa", h("input", { name: "nome", required: true, maxlength: 16, autocomplete: "nickname", value: guardado.ler("nome") || "" }));
}

function telaInicio() {
  window.scrollTo(0, 0);
  document.body.classList.remove("em-jogo");
  desenharTopo();
  const antiga = guardado.ler("sala");
  // Só oferece voltar se a mesa ainda existe e o lugar ainda é desta pessoa.
  const volta = h("div", { class: "volta" });
  if (antiga) {
    buscar(`${API}salas/${antiga}/estado?v=0&d=${aparelho}`, { cache: "no-store" }, 8000).then(({ ok, status, dados }) => {
      if (ok && dados.eu != null) volta.append(h("button", { class: "btn aceitar grande", onclick: () => abrirSala(antiga) }, `↩️ Voltar para a mesa ${antiga}`));
      else if (ok || status === 404) guardado.apagar("sala");
    }).catch(() => {});
  }
  const abrir = async (modo) => {
    const nome = form.elements.nome.value.trim();
    if (!form.reportValidity()) return;
    guardado.gravar("nome", nome);
    form.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    try {
      const { codigo } = await enviar("salas", { nome, modo, personagem: app.personagem, terceira: form.elements.terceira.checked, nivel: form.elements.nivel.value });
      abrirSala(codigo);
    } catch (erro) {
      avisar(erro.message);
      form.querySelectorAll("button").forEach((b) => { b.disabled = false; });
    }
  };
  const form = h("form", { class: "painel", onsubmit: (ev) => { ev.preventDefault(); abrir("robos"); } },
    campoNome(),
    h("div", null, h("h2", null, "Quem é você na mesa?"), escolhaPersonagem()),
    h("div", { class: "linha" },
      h("button", { class: "btn truco grande" }, "🔥 Jogar agora"),
      h("button", { class: "btn grande", type: "button", onclick: () => abrir("amigos") }, "👥 Com amigos")),
    h("details", null, h("summary", null, "Opções da partida"), h("div", { class: "duas" },
      h("label", null, "Os robôs jogam", h("select", { name: "nivel" }, h("option", { value: "raiz" }, "No nível raiz (blefam de verdade)"), h("option", { value: "sossegado" }, "Sossegados, para aprender"))),
      h("label", { class: "check" }, h("input", { type: "checkbox", name: "terceira", checked: true }), h("span", null, "Na 3ª rodada, parceiros veem a carta um do outro")))));
  const entrar = h("form", { class: "painel codigo", onsubmit: (ev) => { ev.preventDefault(); const c = entrar.elements.codigo.value.trim().toUpperCase(); if (/^[A-Z0-9]{4}$/.test(c)) abrirSala(c); else avisar("O código tem 4 letras ou números."); } },
    h("label", null, "Recebeu um código?", h("input", { name: "codigo", maxlength: 4, autocomplete: "off", autocapitalize: "characters", placeholder: "ABCD" })),
    h("button", { class: "btn" }, "Entrar na mesa"));
  $app.replaceChildren(h("div", { class: "inicio" },
    h("section", { class: "capa" }, h("img", { src: "capa.webp", alt: "Quatro personagens jogando truco numa mesa de bar do interior", width: 1280, height: 853 }),
      h("div", { class: "capa-texto" }, h("h1", null, "Truco Paulista"), h("p", null, "Quatro na mesa, zap na testa e muito blefe."))),
    volta,
    form, entrar));
}

function telaEntrar(e) {
  // A mesa muda a cada segundo: o formulário só é refeito se mudar o que ele oferece, para não apagar o nome digitado.
  const caidos = e.lugares.some((l) => l.ausente);
  const molde = [e.codigo, e.fase === "jogando", caidos, e.lugares.some((l) => l.robo)].join();
  const atual = $app.querySelector("[data-molde]");
  if (atual && atual.dataset.molde === molde) return;
  const digitado = atual && atual.querySelector("[name=nome]") ? atual.querySelector("[name=nome]") : null;
  const form = h("form", { class: "painel", onsubmit: async (ev) => {
    ev.preventDefault();
    const nome = form.elements.nome.value.trim();
    guardado.gravar("nome", nome);
    document.activeElement?.blur();
    try { aplicar(await enviar(`salas/${app.codigo}/entrar`, { nome, personagem: app.personagem })); } catch (erro) { avisar(erro.message); }
  } }, campoNome(), h("div", null, h("h2", null, "Quem é você na mesa?"), escolhaPersonagem()),
    h("button", { class: "btn truco grande" }, e.fase === "jogando" ? (e.lugares.some((l) => l.robo) ? "Sentar no lugar de um robô" : "Retomar meu lugar") : "Sentar à mesa"));
  const focado = digitado && document.activeElement === digitado;
  if (digitado) form.elements.nome.value = digitado.value;
  if (!atual) window.scrollTo(0, 0);
  form.classList.add("entrada");
  const pessoas = e.lugares.filter((l) => !l.robo).map((l) => l.nome).join(", ");
  $app.replaceChildren(h("div", { class: "inicio", "data-molde": molde }, h("div", { class: "centro" }, h("h1", null, `Mesa ${e.codigo}`), h("p", { class: "lead" }, `Já sentaram: ${pessoas}.`)),
    caidos && h("p", { class: "nota" }, "Você já estava nesta mesa e caiu? Entre com o mesmo nome para retomar seu lugar."),
    caidos || e.lugares.some((l) => l.robo) ? form : h("div", { class: "painel centro" }, h("p", null, "A mesa já está com quatro pessoas."), h("button", { class: "btn", onclick: voltarAoInicio }, "Abrir outra mesa"))));
  if (focado) form.elements.nome.focus();
}

function qr(texto) {
  if (typeof qrcode !== "function") return null;
  const q = qrcode(0, "M");
  q.addData(texto);
  q.make();
  const n = q.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
  const caixa = h("div", { class: "qr", role: "img", "aria-label": "QR Code para entrar na mesa" });
  caixa.innerHTML = `<svg viewBox="0 0 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 4}v${n + 4}H0z"/><path d="${d}"/></svg>`;
  return caixa;
}

function telaEspera(e) {
  const link = `${location.origin}${location.pathname}?sala=${e.codigo}`;
  const compartilhar = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "Truco Paulista", text: "Vem pro truco! Tô te esperando na mesa.", url: link });
      else { await navigator.clipboard.writeText(link); avisar("Link copiado!"); }
    } catch { /* a pessoa desistiu */ }
  };
  const lugar = (i) => {
    const l = e.lugares[i];
    return h("button", { class: `lugar d${time(i)} ${app.trocar === i ? "ativo" : ""}`, disabled: !e.dono, onclick: () => {
      if (app.trocar == null) { app.trocar = i; desenhar(); } else { const a = app.trocar; app.trocar = null; if (a === i) desenhar(); else agir("trocar_lugar", { a, b: i }); }
    } }, h("img", { src: figura(l.personagem, l.robo ? "calmo" : "feliz"), alt: "" }), h("b", null, l.nome), h("small", null, l.robo ? "🤖 robô" : i === e.eu ? "você" : l.ausente ? "📵 caiu" : "chegou"));
  };
  if (!$app.querySelector(".espera")) window.scrollTo(0, 0);
  const dono = e.dono;
  $app.replaceChildren(h("div", { class: "inicio espera" },
    h("div", { class: "centro" }, h("h1", null, `Mesa ${e.codigo}`), h("p", { class: "lead" }, dono ? "Lugar vazio fica com um robô." : "Você já está na mesa!")),
    h("section", { class: "painel convite" }, qr(link), h("div", null, h("b", null, "Chame os amigos"), h("small", null, "Eles apontam a câmera ou abrem o link."), h("button", { class: "btn aceitar", type: "button", onclick: compartilhar }, "📲 Mandar o link"))),
    h("section", { class: "painel duplas" }, [0, 1].map((t) => h("div", { class: "dupla d" + t }, h("h2", null, t ? "Dupla do Alho" : "Dupla do Feijão"), h("div", { class: "par" }, lugar(t), lugar(t + 2)))),
      e.dono && h("p", { class: "nota" }, app.trocar == null ? "Toque em dois lugares para trocar as duplas." : "Agora toque em quem vai para o lugar.")),
    h("div", { class: "rodape-fixo" }, dono ? h("button", { class: "btn truco grande", onclick: () => agir("comecar") }, "🔥 Dar as cartas") : h("p", null, "⏳ Esperando darem as cartas…"))));
}

// ------------------------------------------------------------ janelas

function janela(titulo, ...conteudo) {
  const d = h("dialog", { class: "janela", "aria-label": titulo }, h("div", { class: "janela-cab" }, h("h2", null, titulo), h("button", { class: "icone", onclick: () => d.close(), "aria-label": "Fechar" }, "✕")), ...conteudo);
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", (ev) => { if (ev.target === d) d.close(); });
  document.body.append(d);
  d.showModal();
  return d;
}

function abrirAjustes() {
  const chave = (nome, titulo, detalhe) => h("label", { class: "check" },
    h("input", { type: "checkbox", checked: prefs[nome], onchange: (ev) => mudarPref(nome, ev.target.checked) }), h("span", null, h("b", null, titulo), h("small", null, detalhe)));
  janela("Som e ajustes",
    chave("musica", "🎵 Música", "Quatro modas de viola se revezam ao fundo."),
    chave("vozes", "🗣️ Vozes", "Os personagens falam e gritam. Vozes geradas por IA."),
    chave("efeitos", "🔊 Efeitos", "Carta na mesa, tapa, galinha e zap."),
    chave("contador", "🔢 Cartas mais fortes", "Mostra em cada carta sua quantas das 40 do baralho ainda podem ganhar dela, tirando as que você já viu."));
}

function abrirRegras() {
  janela("Como se joga",
    h("div", { class: "regras" },
      h("p", null, "Duas duplas, três cartas para cada um. Quem ganha duas das três rodadas leva a mão. A partida vai até ", h("b", null, "12 feijões"), "."),
      h("h3", null, "Força das cartas"),
      h("p", { class: "ordem" }, "3 › 2 › A › K › J › Q › 7 › 6 › 5 › 4"),
      h("p", null, "A carta virada define as ", h("b", null, "manilhas"), ": são as quatro da carta seguinte (virou 7, manilha é Q; virou 3, manilha é 4). Entre elas: ", h("b", null, "paus (zap) › copas › espadas (espadilha) › ouros (pica-fumo)"), "."),
      h("h3", null, "Truco!"),
      h("p", null, "A mão vale 1. Na sua vez, peça truco (3). A outra dupla corre, aceita ou aumenta: seis, nove e doze. Quem corre entrega o valor de antes do pedido. A mesma dupla não aumenta duas vezes seguidas. Numa dupla com duas pessoas, vale a primeira resposta."),
      h("h3", null, "Empates"),
      h("p", null, "Empatou a primeira, decide a segunda. Empatou a segunda ou a terceira, leva quem fez a primeira. Empatou tudo, ninguém pontua. Quem empatou por último sai jogando."),
      h("h3", null, "Mão de onze e de ferro"),
      h("p", null, "Com 11 feijões, a dupla vê as cartas um do outro e decide: jogar valendo 3 ou correr e entregar 1. Não pode truco. Com 11 a 11, ninguém vê as próprias cartas."),
      h("h3", null, "Malandragem"),
      h("p", null, "Da segunda rodada em diante dá para jogar carta coberta, que não vale nada. O sinal vai só para o parceiro, um por mão, e um rival pode flagrar. Na terceira rodada, se a opção estiver ligada, parceiros veem a carta um do outro. E repare nas caras: quem sua nem sempre está blefando.")));
}

function confirmarSaida() {
  const d = janela("Sair da mesa?", h("p", null, "Um robô assume suas cartas. Se não sobrar ninguém, a mesa fecha. Só precisa atender o telefone? Pode trocar de aplicativo: seu lugar fica guardado."),
    h("div", { class: "linha" }, h("button", { class: "btn", onclick: () => d.close() }, "Ficar"), h("button", { class: "btn correr", onclick: () => { d.close(); sairDaMesa(); } }, "🐔 Sair")));
}

async function sairDaMesa() {
  const codigo = app.codigo;
  app.geracao++;
  guardado.apagar("sala");
  try { await enviar(`salas/${codigo}/sair`); } catch { /* a mesa expira sozinha */ }
  voltarAoInicio();
}

// ------------------------------------------------------------ começo

(async () => {
  try {
    app.personagens = (await buscar(API + "personagens", {}, 12000)).dados;
    if (!app.personagens.some((p) => p.id === app.personagem)) app.personagem = "tiao";
  } catch {
    $app.replaceChildren(h("div", { class: "carregando" }, h("p", null, "Sem conexão com a mesa."), h("button", { class: "btn", onclick: () => location.reload() }, "Tentar de novo")));
    return;
  }
  if (app.codigo.length === 4) abrirSala(app.codigo); else telaInicio();
})();
