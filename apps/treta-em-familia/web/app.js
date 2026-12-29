"use strict";
// Treta em Família: início, sala de espera, mesa e fim de partida.

const API = "api/";
const $app = document.getElementById("app");
const $topo = document.getElementById("topo-acoes");
const $cartaz = document.getElementById("cartaz");
const $anuncio = document.getElementById("anuncio");
const CORES = "VAGZ";
const NOME_COR = { V: "vermelho", A: "amarelo", G: "verde", Z: "azul" };
const NOME_FACE = { S: "Soneca", M: "Meia-volta", B: "Boleto", F: "Faxina" };
const NOME_CURINGA = { C: "Camaleão", V: "Visita surpresa", H: "Chinelada", T: "Troca de marmita" };
const DESENHO = { S: "soneca", M: "volta", B: "boleto", F: "faxina", "*C": "camaleao", "*V": "familia", "*H": "chinelada", "*T": "marmita" };
const EFEITO = {
  S: "O próximo dorme e perde a vez.", M: "O jogo muda de lado. Entre dois, você joga de novo.", B: "O próximo compra 2 e perde a vez.",
  F: "Leva embora todas as suas cartas da mesma cor.", "*C": "Serve em tudo e você escolhe a cor.", "*V": "O próximo compra 4 e você escolhe a cor.",
  "*H": "Todos os outros compram 1 e você escolhe a cor.", "*T": "Troque a sua mão com a de quem quiser e escolha a cor.",
};
const FALAS = [["provoca", "😈", "Provocar"], ["demora", "⏰", "Apressar"], ["ganha", "😂", "Contar vantagem"], ["perde", "😭", "Reclamar"]];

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
  ler(chave) { try { return localStorage.getItem("treta:" + chave); } catch { return null; } },
  gravar(chave, valor) { try { localStorage.setItem("treta:" + chave, valor); } catch { /* modo privado */ } },
  apagar(chave) { try { localStorage.removeItem("treta:" + chave); } catch { /* modo privado */ } },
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
const figura = (personagem, humor = "calmo") => `personagens/${personagem}-${humor}.webp`;

let temporizadorAviso = 0;
function avisar(texto, dura = 3600) {
  let caixa = document.getElementById("toast");
  if (!caixa) {
    caixa = h("div", { id: "toast", role: "status" });
    document.body.append(caixa);
  }
  caixa.textContent = texto;
  caixa.className = "toast mostrar";
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => caixa.classList.remove("mostrar"), dura);
}

// ------------------------------------------------------------ preferências e som

const prefs = Object.fromEntries([["musica", true], ["vozes", true], ["efeitos", true], ["dica", false]]
  .map(([k, padrao]) => [k, guardado.ler("pref:" + k) == null ? padrao : guardado.ler("pref:" + k) === "1"]));

const MATERIAL = 1; // aumente ao regravar vozes ou figuras: fura o cache dos aparelhos
const MODAS = ["musica", "musica-2", "musica-3"];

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
    if (this.ctx.state !== "running" && !document.hidden && !this.calado) this.ctx.resume().catch(() => {});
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
  calar(sim) { // o vídeo das regras tem voz própria: o jogo se cala enquanto ele toca
    this.calado = sim;
    if (this.ctx) (sim ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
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
  if (som.ctx) (document.hidden || som.calado ? som.ctx.suspend() : som.ctx.resume()).catch(() => {});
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
  estado: null, versao: 0, geracao: 0, ultimoFeed: null, balao: {}, menu: null, escolha: null, trocar: null, rolagem: {},
  personagens: [], personagem: guardado.ler("personagem") || "rafa", sessao: "", guarda: 0, botoes: "", vigia: null, ultimaVista: null, minhas: null, enviando: false, folgaAte: 0, aulas: {},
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
  if (!resposta.ok) throw Object.assign(new Error(dados.erro || "Algo deu errado. Tente de novo."), { motivo: dados.motivo });
  return dados;
}

async function agir(acao, extra = {}) {
  if (app.enviando) return;
  // Os botões acabaram de trocar: um toque duplo não pode comprar nem passar sem querer.
  if (Date.now() < app.guarda && ["comprar", "passar", "seguir"].includes(acao)) return;
  if (app.estado.rodada) extra.ref = app.estado.rodada.ref;
  app.enviando = true;
  app.menu = app.escolha = null;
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

// Some com as barras do navegador: no celular, sobra bem mais mesa. Aberto pelo ícone da tela inicial, já vem assim.
const podeTelaCheia = () => document.fullscreenEnabled && !matchMedia("(display-mode:standalone),(display-mode:fullscreen)").matches || !!document.fullscreenElement;
async function telaCheia() {
  try { await (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: "hide" })); } catch { avisar("Este navegador não abriu a tela cheia."); }
}
document.addEventListener("fullscreenchange", () => { if (app.estado) desenhar(); });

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
  if (app.menu || app.escolha) { app.menu = app.escolha = null; desenhar(); } else if (!aberta) confirmarSaida();
});

function abrirSala(codigo) {
  Object.assign(app, { codigo, estado: null, versao: 0, sessao: "", ultimoFeed: null, balao: {}, menu: null, escolha: null, trocar: null, ultimaVista: null, minhas: null });
  history.replaceState(null, "", "?sala=" + codigo);
  acompanhar();
}

function voltarAoInicio() {
  app.geracao++;
  Object.assign(app, { codigo: "", estado: null, versao: 0 });
  history.replaceState(null, "", location.pathname);
  document.title = TITULO;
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
  const r = estado.rodada;
  if (app.escolha && (!r || r.vez !== estado.eu || !r.possiveis.includes(app.escolha.carta))) app.escolha = null;
  const botoes = r ? [estado.fase, r.vez === estado.eu, r.comprada, r.vencedor].join() : "";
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
    h("button", { class: "btn forte grande", onclick: () => location.reload() }, "↩️ Voltar ao jogo")));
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
    const quem = item.lugar == null ? null : agora.lugares[item.lugar];
    $anuncio.textContent = (quem ? quem.nome + ": " : "") + item.texto;
    if (!quem) { avisar(item.texto); continue; }
    const dura = Math.max(2600, 1400 + item.texto.length * 55);
    app.balao[item.lugar] = { texto: item.texto, humor: item.humor, tipo: item.tipo, ate: Date.now() + dura };
    setTimeout(() => { if (app.estado) desenhar(); }, dura + 60);
    if (item.audio) som.falar(item.audio);
    if (item.tipo === "uma") {
      cartaz(quem.personagem, "uma", "TÁ CABANDO!", "uma");
      som.efeito("uma", 0.6);
    } else if (item.tipo === "dedurou") {
      som.efeito("dedurou", 0.6);
    }
  }
  const r = agora.rodada;
  if (!r) { app.ultimaVista = null; return; }
  if (!antes || !antes.rodada || agora.numero_rodada !== antes.numero_rodada) {
    som.efeito("dar");
    app.minhas = null;
  }
  app.folgaAte = Date.now() + (r.folga || 0) * 1000;
  const passou = antes && antes.rodada;
  if (r.devo && !(passou && antes.rodada.devo) && navigator.vibrate) navigator.vibrate([90, 60, 90]);
  if (r.devo) ensinar("esqueci", "Você ficou com 1 carta e não avisou! Aperte TÁ CABANDO! antes que alguém dedure: quem é dedurado compra 2.");
  else if (r.pode_gritar) ensinar("avisar", "Você vai ficar com 1 carta só. Antes de jogar, aperte TÁ CABANDO! Quem não avisa pode ser dedurado e compra 2.");
  else if (r.dedurar.length) ensinar("dedurar", `${agora.lugares[r.dedurar[0]].nome} ficou com 1 carta e não avisou. Aperte Dedurar: quem esqueceu compra 2!`);
  const u = r.ultima;
  if (u && u.id !== app.ultimaVista) {
    if (antes) contarJogada(agora, u);
    app.ultimaVista = u.id;
  }
  if (!antes) return;
  if (r.vencedor != null && antes.rodada && antes.rodada.vencedor == null) setTimeout(() => som.efeito(r.vencedor === agora.eu ? "ganhou" : "perdeu", 0.45), 250);
  // Também conta quando a vez volta direto para você (soneca ou meia-volta entre dois).
  const outraVez = u && u.lugar === agora.eu && u.tipo === "carta" && antes.rodada && (antes.rodada.ultima || {}).id !== u.id;
  if (agora.fase === "jogando" && r.vencedor == null && r.vez === agora.eu && (!antes.rodada || antes.rodada.vez !== agora.eu || outraVez)) {
    Object.assign(app, { vezDesde: Date.now(), vezDeNovo: Boolean(outraVez) });
    som.efeito("vez", 0.8);
    if (navigator.vibrate) navigator.vibrate([70, 60, 70]);
  }
}

// Explica cada botão nas duas primeiras vezes em que ele aparece neste aparelho.
function ensinar(chave, texto) {
  const vezes = Number(guardado.ler("aula:" + chave) || 0), agora = Date.now();
  if (vezes >= 2 || agora - (app.aulas[chave] || 0) < 20000) return;
  app.aulas[chave] = agora;
  guardado.gravar("aula:" + chave, String(vezes + 1));
  avisar(texto, 6500);
}

function contarJogada(e, u) {
  const cara = (i) => e.lugares[i].personagem;
  const face = u.carta && (u.carta[0] === "*" ? u.carta : u.carta[1]);
  const levou = u.compraram.reduce((a, b) => (b[1] > a[1] ? b : a), [null, 0]);
  $anuncio.textContent = descrever(e, u);
  if (u.tipo === "carta") {
    som.efeito({ S: "soneca", M: "volta", B: "ataque", F: "faxina", "*V": "ataque", "*H": "chinelada", "*T": "faxina" }[face] || "carta", 0.7);
    if (face === "*V") cartaz(cara(u.lugar), "malvado", "VISITA! +4", "ataque");
    else if (face === "*H") cartaz(cara(u.lugar), "malvado", "CHINELADA!", "ataque");
    else if (face === "*T" && u.alvo != null) cartaz(cara(u.lugar), "malvado", "TROCA DE MARMITA!", "troca");
    if (navigator.vibrate && (u.alvo === e.eu || levou[0] === e.eu) && u.lugar !== e.eu) navigator.vibrate([80, 50, 80]);
  } else if (levou[1]) {
    som.efeito("comprar", 0.7);
    if (u.tipo === "dedurou") cartaz(cara(u.alvo), "tenso", "DEDURADO! +2", "ataque");
    else if (levou[1] >= 4) cartaz(cara(levou[0]), "comprou", `+${levou[1]} CARTAS!`, "comprou");
  }
}

// Conta em uma linha o que acabou de acontecer.
function descrever(e, u) {
  const nome = (i) => (i === e.eu ? "você" : e.lugares[i].nome);
  const n = (q) => `${q} ${q === 1 ? "carta" : "cartas"}`;
  const inicio = (t) => t[0].toUpperCase() + t.slice(1);
  const quem = inicio(nome(u.lugar));
  if (u.tipo === "compra") return `${quem} comprou ${n(u.compraram[0][1])}.`;
  if (u.tipo === "conta") return `${quem} pagou a conta: ${n(u.compraram[0][1])}!`;
  if (u.tipo === "passou") return `${quem} passou a vez.`;
  if (u.tipo === "dedurou") return `${quem} dedurou ${nome(u.alvo)}: +${u.compraram[0][1]}!`;
  const face = u.carta[0] === "*" ? u.carta : u.carta[1];
  const cor = u.carta[0] === "*" ? ` Agora é ${NOME_COR[u.cor]}.` : "";
  const alvo = u.alvo == null ? "" : nome(u.alvo);
  if (face === "S") return `${quem} pôs ${alvo} para dormir.`;
  if (face === "M") return `${quem} deu meia-volta no jogo.`;
  if (face === "B" || face === "*V") return `${face === "B" ? "Boleto" : "Visita"} para ${alvo}: ${u.pena ? `conta em ${u.pena}` : `+${u.quantas}`}!${cor}`;
  if (face === "F") return u.faxina ? `${quem} fez faxina e largou mais ${n(u.faxina)}!` : `${quem} fez faxina.`;
  if (face === "*H") return `${quem} deu chinelada: +1 para os outros!${cor}`;
  if (face === "*T" && alvo) return `${quem} trocou de mão com ${alvo}!${cor}`;
  return `${quem} jogou ${nomeCarta(u.carta)}.${cor}`;
}

let tempoCartaz = 0;
function cartaz(personagem, humor, texto, classe) {
  $cartaz.replaceChildren(h("div", { class: "cartaz " + classe },
    h("img", { src: figura(personagem, humor), alt: "" }), h("strong", null, texto)));
  clearTimeout(tempoCartaz);
  tempoCartaz = setTimeout(() => $cartaz.replaceChildren(), 1600);
}

// ------------------------------------------------------------ cartas

const TINTA = { V: "#dc2f35", A: "#f5b301", G: "#2b9348", Z: "#2667d4" };
// Cada cor tem também uma forma, para quem confunde as cores.
const FORMA = {
  V: "M0-9 9 7H-9Z", A: "M0-8.5A8.5 8.5 0 1 1 0 8.5 8.5 8.5 0 1 1 0-8.5Z", G: "M-7.5-7.5h15v15h-15Z", Z: "M0-10 9 0 0 10-9 0Z",
};
const forma = (cor, x, y, t) => `<path d="${FORMA[cor]}" transform="translate(${x} ${y}) scale(${t})" fill="#fff6e0" stroke="#241238" stroke-width="2"/>`;
const SINAL = {
  M: '<path d="M-9 5V-1a7 7 0 0 1 7-7h6m-5-6 6 6-6 6M9 -1v3a7 7 0 0 1-7 7h-6" transform="translate(0 -1)"/>',
  F: '<path d="M0-12 3-3 12 0 3 3 0 12-3 3-12 0-3-3Z" class="cheio"/>',
  "*T": '<path d="M-11-5H9m-6-6 6 6-6 6M11 6H-9m6-6-6 6 6 6"/>',
};
const LETRA = { S: "Zz", B: "+2", "*V": "+4", "*H": "+1" };

function svgCarta(carta) {
  const livre = carta[0] === "*";
  const face = livre ? carta : carta[1];
  const numero = !livre && /\d/.test(face);
  const letra = numero ? face : LETRA[face];
  const fundo = livre
    ? `<rect width="100" height="150" rx="10" fill="#241238"/><path fill="${TINTA.V}" d="M6 6h44v69H6z"/><path fill="${TINTA.Z}" d="M50 6h44v69H50z"/><path fill="${TINTA.A}" d="M6 75h44v69H6z"/><path fill="${TINTA.G}" d="M50 75h44v69H50z"/>`
    : `<rect width="100" height="150" rx="10" fill="#fff6e0"/><rect x="4" y="4" width="92" height="142" rx="7" fill="${TINTA[carta[0]]}"/>`;
  let canto;
  if (letra) canto = `<text x="${numero ? 17 : 20}" y="${numero ? 30 : 27}" font-size="${numero ? 32 : 23}" class="letra">${letra}</text>`;
  else if (SINAL[face]) canto = `<g transform="translate(20 20)" class="sinal">${SINAL[face]}</g>`;
  else canto = [..."VZAG"].map((c, i) => `<circle cx="${14 + (i % 2) * 12}" cy="${14 + (i >> 1) * 12}" r="5" fill="${TINTA[c]}" stroke="#fff6e0" stroke-width="2"/>`).join("");
  const desenho = numero ? "n" + face : DESENHO[face];
  const nome = numero ? "" : `<rect x="6" y="103" width="88" height="17" fill="#241238"/><text x="50" y="116" font-size="${livre && face === "*T" ? 12 : 12.5}" class="faixa-nome">${{ S: "SONECA", M: "MEIA-VOLTA", B: "BOLETO", F: "FAXINA", "*C": "CAMALEÃO", "*V": "VISITA!", "*H": "CHINELADA", "*T": "MARMITA" }[face]}</text>`;
  return `<svg viewBox="0 0 100 150" aria-hidden="true">${fundo}<rect x="9" y="36" width="82" height="78" rx="12" fill="#fff6e0" stroke="#241238" stroke-width="2"/>` +
    `<image href="cartas/${desenho}.webp?v=${MATERIAL}" x="12" y="37" width="76" height="76" preserveAspectRatio="xMidYMid meet"/>${nome}` +
    `${canto}<g transform="rotate(180 50 75)">${canto}</g>${livre ? "" : forma(carta[0], 82, 20, 0.95) + forma(carta[0], 18, 131, 0.95)}</svg>`;
}

function nomeCarta(carta) {
  if (carta[0] === "*") return NOME_CURINGA[carta[1]];
  return `${NOME_FACE[carta[1]] || carta[1]} ${NOME_COR[carta[0]]}`;
}

function elCarta(carta, { classe = "", tag = "div", ...extra } = {}) {
  const el = h(tag, { class: `carta ${classe}`, "aria-label": carta ? nomeCarta(carta) : "Carta virada", ...extra });
  if (tag === "div") el.setAttribute("role", "img");
  if (carta) el.innerHTML = svgCarta(carta); // só constantes deste arquivo e cartas do servidor
  else el.append(h("img", { class: "verso", src: "cartas/verso.webp", alt: "", draggable: "false" }));
  return el;
}

const ORDEM_FACE = "FBSM9876543210";
function ordenar(cartas) {
  const peso = (c) => (c[0] === "*" ? 900 + "CHVT".indexOf(c[1]) : CORES.indexOf(c[0]) * 100 + ORDEM_FACE.indexOf(c[1]));
  return [...cartas].sort((a, b) => peso(a) - peso(b));
}

// ------------------------------------------------------------ mesa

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
    ...(e ? [h("span", { class: "sala-tag" }, h("span", null, "Mesa "), h("b", null, e.codigo))] : []),
    ...(e && e.eu != null && e.fase === "jogando" ? [h("button", { class: "icone", onclick: () => compartilhar(e), "aria-label": "Chamar mais gente" }, "📲")] : []),
    ...(e && e.eu != null && e.fase !== "espera" && podeTelaCheia() ? [h("button", { class: "icone", onclick: telaCheia, "aria-label": document.fullscreenElement ? "Sair da tela cheia" : "Tela cheia" }, "⛶")] : []),
    h("button", { class: "icone", onclick: abrirRegras, "aria-label": "Regras" }, "❔"),
    h("button", { class: "icone", onclick: abrirAjustes, "aria-label": "Som e ajustes" }, "⚙️"),
    ...(e && e.eu != null ? [h("button", { class: "icone", onclick: confirmarSaida, "aria-label": "Sair da mesa" }, "🚪")] : []));
}

const trofeus = (e, i) => h("span", { class: "trofeus", "aria-label": `${e.pontos[i]} de ${e.opcoes.meta} rodadas` },
  Array.from({ length: e.opcoes.meta }, (_, k) => h("i", { class: k < e.pontos[i] ? "cheio" : "" }, "🏆")));

function assento(e, lugar, classe) {
  const l = e.lugares[lugar];
  const r = e.rodada;
  const b = app.balao[lugar];
  const ativo = b && b.ate > Date.now() ? b : null;
  const n = r.quantas[lugar];
  const vez = e.fase === "jogando" && r.vez === lugar;
  const u = r.ultima;
  const ganho = u && !(u.tipo === "carta" && u.carta === "*T") ? u.compraram.find(([quem]) => quem === lugar) : null;
  let humor = ativo && ativo.humor;
  if (!humor && r.vencedor != null) humor = r.vencedor === lugar ? "feliz" : "tenso";
  if (!humor && n >= 12) humor = "comprou";
  if (!humor && n === 1) humor = "uma";
  return h("div", { class: `assento ${classe} ${lugar === e.eu ? "eu" : ""} ${vez ? "vez" : ""} ${l.ausente ? "ausente" : l.instavel && lugar !== e.eu ? "instavel" : ""} ${n === 1 ? "quase" : ""}` },
    h("div", { class: "retrato" },
      vez && h("span", { class: "da-vez" }, lugar === e.eu ? "sua vez" : "jogando"),
      h("img", { src: figura(l.personagem, humor || "calmo"), alt: "" }),
      h("span", { class: "quantas", "aria-label": `${n} ${n === 1 ? "carta" : "cartas"}` }, h("i"), n),
      ganho && ganho[1] > 0 && h("span", { class: "ganho" }, "+" + ganho[1])),
    h("span", { class: "nome" }, l.ausente ? "📵 " + l.nome : l.instavel && lugar !== e.eu ? "📶 " + l.nome : lugar === e.eu ? "Você" : l.robo ? nomeCurto(l.nome) : l.nome),
    trofeus(e, lugar),
    ativo && h("div", { class: `balao ${ativo.tipo}` }, ativo.texto));
}

const TITULO = document.title;

// Quem joga depois de você senta à direita; a roda segue até a esquerda.
const RODA = [[], ["topo"], ["dir", "esq"], ["dir", "topo", "esq"], ["dir", "topo", "topo", "esq"], ["dir", "topo", "topo", "topo", "esq"]];

function centro(e) {
  const r = e.rodada;
  const minha = r.vez === e.eu;
  const podeComprar = e.fase === "jogando" && minha && !r.comprada;
  const u = r.ultima;
  const nova = u && u.tipo === "carta" && u.id !== app.ultimaDesenhada;
  if (u) app.ultimaDesenhada = u.id;
  const seta = h("div", { class: "sentido" + (r.sentido < 0 ? " volta" : ""), "aria-hidden": "true" });
  seta.innerHTML = '<svg viewBox="0 0 200 200"><g fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M173 132A80 80 0 0 1 38 151"/><path d="M27 68A80 80 0 0 1 162 49"/><path d="M36 171 37 150 58 152"/><path d="M164 29 163 50 142 48"/></g></svg>';
  return h("div", { class: "centro-mesa" }, seta,
    h("div", { class: "pilhas" },
      h("button", { class: "monte" + (podeComprar && !r.possiveis.length ? " chama" : ""), type: "button", disabled: !podeComprar, onclick: () => agir("comprar"),
        "aria-label": r.pena ? `Comprar ${r.pena} cartas` : "Comprar uma carta" },
      elCarta(null, { classe: "media" }), h("small", null, r.pena && minha ? `comprar ${r.pena}` : "comprar")),
      h("div", { class: "descarte" }, elCarta(r.topo, { classe: "media" + (nova ? " nova" : "") }),
        r.pena > 0 && h("span", { class: "pena" }, "+" + r.pena))),
    corAtual(r.cor),
    h("p", { class: "ultima" }, u ? descrever(e, u) : "Valendo!"));
}

function corAtual(cor) {
  const el = h("p", { class: "cor-atual" }, h("span"), NOME_COR[cor]);
  el.firstChild.innerHTML = `<svg viewBox="-11 -11 22 22" aria-hidden="true">${forma(cor, 0, 0, 0.95)}</svg>`;
  return el;
}

function tocarCarta(carta) {
  const r = app.estado.rodada;
  if (carta[0] !== "*") return agir("jogar", { carta });
  if (r.minha.length === 1) return agir("jogar", { carta, cor: r.cor });
  app.menu = null;
  app.escolha = { carta, cor: null };
  desenhar();
}

function minhaMao(e) {
  const r = e.rodada;
  const vez = e.fase === "jogando" && r.vez === e.eu;
  const serve = new Set(r.possiveis);
  const minhas = ordenar(r.minha);
  const sobra = r.comprada ? minhas.indexOf(r.comprada) : -1; // só a carta recém-comprada pode ser jogada
  const podem = minhas.filter((c, i) => serve.has(c) && (!r.comprada || i === sobra));
  const resto = minhas.filter((c, i) => !serve.has(c) || (r.comprada && i !== sobra));
  const antes = app.minhas ? [...app.minhas] : null;
  app.minhas = r.minha;
  const chegou = (c) => { // carta que não estava na mão no desenho anterior entra com animação
    if (!antes) return false;
    const i = antes.indexOf(c);
    if (i >= 0) antes.splice(i, 1);
    return i < 0;
  };
  const dica = vez && prefs.dica && r.dica && r.dica.carta;
  let marcou = false;
  const fila = (id, cartas, desenho) => h("div", { class: "fila " + id, "data-fila": id }, cartas.map(desenho));
  return h("div", { class: "minha-mao" + (vez ? " vez" : "") },
    h("div", { class: "rotulo" }, h("p", null, h("b", null, podem.length), vez ? (podem.length === 1 ? " serve" : " servem") : (podem.length === 1 ? " combina" : " combinam")),
      resto.length > 0 && h("span", null, `${resto.length} guardada${resto.length > 1 ? "s" : ""}`),
      e.fase === "jogando" && h("button", { class: "icone falar" + (app.menu === "falar" ? " ativo" : ""), "aria-label": "Falar", "aria-expanded": String(app.menu === "falar"),
        onclick: () => { app.escolha = null; app.menu = app.menu ? null : "falar"; desenhar(); } }, "💬")),
    fila("podem", podem, (c) => {
      const el = elCarta(c, { classe: `grande ${chegou(c) ? "chegou" : ""} ${app.escolha && app.escolha.carta === c ? "escolhida" : ""}`, tag: "button", type: "button", disabled: !vez, onclick: () => tocarCarta(c) });
      el.setAttribute("aria-label", `Jogar ${nomeCarta(c)}`);
      if (c === dica && !marcou) { marcou = true; el.append(h("span", { class: "selo" }, "💡 dica")); }
      return el;
    }),
    resto.length > 0 && fila("resto", resto, (c) => elCarta(c, { classe: "mini" + (chegou(c) ? " chegou" : "") })));
}

// Aproxima as cartas até caberem na largura; se ficarem apertadas demais para o dedo, a fila rola.
function arrumarFilas() {
  for (const fila of $app.querySelectorAll(".fila")) {
    const cartas = fila.children;
    if (cartas.length < 2) continue;
    const largura = cartas[0].offsetWidth;
    const espaco = fila.clientWidth - 12;
    const minimo = fila.classList.contains("podem") ? Math.max(36, largura * 0.44) : 17;
    const passo = Math.min(largura + 6, Math.max(minimo, (espaco - largura) / (cartas.length - 1)));
    fila.style.setProperty("--sobe", `${passo - largura}px`);
    const total = passo * (cartas.length - 1) + largura;
    fila.classList.toggle("rola", total > espaco + 1);
    fila.scrollLeft = app.rolagem[fila.dataset.fila] || 0;
    fila.addEventListener("scroll", () => { app.rolagem[fila.dataset.fila] = fila.scrollLeft; }, { passive: true });
  }
}
window.addEventListener("resize", () => { if (app.estado) arrumarFilas(); });

function escolherCor(e) {
  const { carta, cor } = app.escolha;
  const r = e.rodada;
  const cancelar = h("button", { class: "btn menor", onclick: () => { app.escolha = null; desenhar(); } }, "Cancelar");
  if (cor) {
    return h("div", { class: "menu" }, h("p", null, "Trocar de mão com quem?"),
      e.lugares.map((l, i) => i !== e.eu && h("button", { class: "opcao", onclick: () => agir("jogar", { carta, cor, alvo: i }) },
        h("img", { src: figura(l.personagem), alt: "" }), h("b", null, l.nome), h("small", null, `${r.quantas[i]} ${r.quantas[i] === 1 ? "carta" : "cartas"}`))), cancelar);
  }
  const conta = (c) => r.minha.filter((x) => x[0] === c).length;
  const maior = [...CORES].reduce((a, b) => (conta(b) > conta(a) ? b : a));
  return h("div", { class: "menu cores" }, h("p", null, `${nomeCarta(carta)}: qual cor vai valer?`),
    [...CORES].map((c) => {
      const b = h("button", { class: `opcao cor-${c}` + (c === maior && conta(c) ? " sugerida" : ""), onclick: () => {
        if (carta === "*T") { app.escolha.cor = c; desenhar(); } else agir("jogar", { carta, cor: c });
      } }, h("b", null, NOME_COR[c]), h("small", null, conta(c) ? `você tem ${conta(c)}` : "você não tem"));
      return b;
    }), cancelar);
}

function acoes(e) {
  const r = e.rodada;
  const caixa = h("div", { class: "acoes-mesa" });
  if (e.fase === "fim" || r.vencedor != null) return caixa;
  const vez = r.vez === e.eu;
  const daVez = e.lugares[r.vez];
  let texto = daVez.ausente ? `📵 ${daVez.nome} caiu: um robô joga` : daVez.instavel && !vez ? `📶 Conexão de ${daVez.nome} falhando…` : `Vez de ${daVez.nome}`;
  let comprar = null;
  if (vez && r.pena) {
    texto = r.possiveis.length ? `Conta de ${r.pena}! Rebata ou compre.` : `Conta de ${r.pena} cartas. Não tem como rebater!`;
    comprar = h("button", { class: "btn compra" + (r.possiveis.length ? "" : " forte"), onclick: () => agir("comprar") }, `😱 Comprar ${r.pena}`);
  } else if (vez && r.comprada) {
    texto = "A carta que você comprou serve! Vai jogar?";
    comprar = h("button", { class: "btn compra", onclick: () => agir("passar") }, "Guardar e passar");
  } else if (vez) {
    texto = r.possiveis.length ? "Sua vez: toque numa carta" : "Nada serve. Compre uma carta!";
    comprar = h("button", { class: "btn compra" + (r.possiveis.length ? "" : " forte"), onclick: () => agir("comprar") }, "🃏 Comprar");
  }
  const folga = r.devo ? Math.max(0, app.folgaAte - Date.now()) / 1000 : 0;
  if (r.devo) texto = folga > 0 ? "Esqueceu de avisar! Aperte já 👇" : "Avise logo, ou vão dedurar você!";
  else if (r.pode_gritar) texto = "Vai ficar com 1 carta: avise antes!";
  else if (r.dedurar.length && !vez) texto = `${e.lugares[r.dedurar[0]].nome} tem 1 carta e não avisou!`;
  const grito = r.pode_gritar && h("button", { class: "btn grito", onclick: () => agir("gritar") }, "📢 TÁ CABANDO!");
  if (grito && folga > 0) { // faixa que encolhe: enquanto ela durar, ninguém pode dedurar
    const faixa = h("i", { class: "folga" });
    faixa.style.setProperty("--dura", folga + "s");
    faixa.style.setProperty("--parte", folga / 2);
    grito.append(faixa);
    clearTimeout(app.guiaFolga);
    app.guiaFolga = setTimeout(() => { if (app.estado && app.estado.rodada && app.estado.rodada.devo) desenhar(); }, folga * 1000 + 30);
  }
  caixa.append(h("p", { class: "pergunta" + (vez || r.devo ? " minha" : "") }, texto),
    h("div", { class: "linha" },
      grito,
      r.dedurar.slice(0, 1).map((i) => h("button", { class: "btn dedurar", onclick: () => agir("dedurar", { alvo: i }) }, "👉 Dedurar", h("small", null, `${nomeCurto(e.lugares[i].nome)} não avisou`))),
      comprar));
  if (app.escolha && vez) caixa.append(escolherCor(e));
  else if (app.menu === "falar") {
    caixa.append(h("div", { class: "menu" }, FALAS.map(([id, icone, nome]) => h("button", { class: "opcao", onclick: () => agir("falar", { situacao: id }) }, h("span", null, icone), h("b", null, nome)))));
  }
  return caixa;
}

function telaMesa(e) {
  const r = e.rodada;
  const n = e.lugares.length;
  if (!$app.querySelector(".jogo")) window.scrollTo(0, 0);
  const foco = document.activeElement && $app.contains(document.activeElement) ? document.activeElement.getAttribute("aria-label") || document.activeElement.textContent : null;
  // A mesa é refeita a cada novidade: o atraso negativo mantém a aura no mesmo compasso.
  document.documentElement.style.setProperty("--compasso", `-${Date.now() % 14400}ms`);
  const alguem = e.fase === "jogando" && r.vencedor == null;
  const minha = alguem && r.vez === e.eu;
  document.documentElement.style.setProperty("--vez-ha", `-${Math.min(9000, Date.now() - (app.vezDesde || 0))}ms`);
  document.title = minha ? "👇 Sua vez! · Treta em Família" : TITULO;
  const roda = RODA[n - 1].map((onde, k) => ({ onde, lugar: (e.eu + k + 1) % n }));
  const topo = roda.filter((x) => x.onde === "topo").reverse();
  const lado = (qual) => { const x = roda.find((y) => y.onde === qual); return x && assento(e, x.lugar, qual); };
  $app.replaceChildren(h("div", { class: "jogo" + (alguem ? " valendo" : "") + (minha ? " minha-vez" : "") },
    h("section", { class: `mesa cor-${r.cor} n${n}`, "aria-label": "Mesa" },
      topo.length > 0 && h("div", { class: "topo-mesa" }, topo.map((x, i) => assento(e, x.lugar, "topo t" + (topo.length === 1 ? "u" : i === 0 ? "e" : i === topo.length - 1 ? "d" : "m")))),
      lado("esq"), centro(e), lado("dir")),
    h("section", { class: "eu-area", "aria-label": "Suas cartas" }, minha && h("div", { class: "faixa-vez" }, app.vezDeNovo ? "👇 SUA VEZ DE NOVO!" : "👇 SUA VEZ!"), assento(e, e.eu, "eu"), minhaMao(e), acoes(e)),
    e.fase === "fim" ? telaFim(e) : r.vencedor != null && telaRodada(e)));
  arrumarFilas();
  if (foco) [...$app.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent) === foco)?.focus({ preventScroll: true });
}

function telaRodada(e) {
  const r = e.rodada;
  const ordem = e.lugares.map((_, i) => i).sort((a, b) => r.quantas[a] - r.quantas[b]);
  return h("div", { class: "fim", role: "dialog", "aria-label": "Fim da rodada" }, h("div", { class: "fim-caixa" },
    h("div", { class: "campeoes" }, h("img", { src: figura(e.lugares[r.vencedor].personagem, "feliz"), alt: "" })),
    h("h1", null, r.vencedor === e.eu ? "Você ganhou a rodada!" : `${e.lugares[r.vencedor].nome} ganhou a rodada!`),
    h("ul", { class: "sobras" }, ordem.map((i) => h("li", { class: i === e.eu ? "eu" : "" },
      h("b", null, i === e.eu ? "Você" : e.lugares[i].nome), trofeus(e, i),
      h("span", { class: "sobra" }, r.maos[i].length ? ordenar(r.maos[i]).slice(0, 14).map((c) => elCarta(c, { classe: "nano" })) : "bateu!", r.maos[i].length > 14 && ` +${r.maos[i].length - 14}`)))),
    h("button", { class: "btn forte grande", onclick: () => agir("seguir") }, "Próxima rodada")));
}

function telaFim(e) {
  const ganhei = e.vencedor === e.eu;
  return h("div", { class: "fim", role: "dialog", "aria-label": "Fim da partida" }, h("div", { class: "fim-caixa" },
    h("div", { class: "campeoes" }, h("img", { src: figura(e.lugares[e.vencedor].personagem, "feliz"), alt: "" }), h("img", { class: "taca", src: "cartas/trofeu.webp", alt: "" })),
    h("h1", null, ganhei ? "Você venceu a treta!" : `${e.lugares[e.vencedor].nome} venceu a treta!`),
    h("table", { class: "stats" },
      h("thead", null, h("tr", null, h("th", null, "Quem"), h("th", { title: "Rodadas ganhas" }, "🏆 Rodadas"), h("th", { title: "Cartas compradas" }, "🃏 Comprou"), h("th", { title: "Cartas que fez os outros comprarem" }, "😈 Mandou"), h("th", { title: "Vezes que dedurou" }, "👉 Dedurou"))),
      h("tbody", null, e.stats.map((s, i) => h("tr", { class: i === e.eu ? "nos" : "" }, h("th", null, e.lugares[i].nome), h("td", null, e.pontos[i]), h("td", null, s.compradas), h("td", null, s.ataques), h("td", null, s.deduradas))))),
    h("div", { class: "linha" },
      e.dono ? [h("button", { class: "btn forte", onclick: () => agir("comecar") }, "🔥 Revanche!"), h("button", { class: "btn", onclick: () => agir("mudar_mesa") }, "👥 Mudar a mesa")]
        : h("p", null, "Esperando quem abriu a mesa pedir a revanche…"),
      h("button", { class: "btn", onclick: sairDaMesa }, "Sair"))));
}

// ------------------------------------------------------------ início, entrada e espera

const nomeCurto = (nome) => nome.replace(/^(Seu|Dona|Nonno|Professora|Doutor) /, "").replace(/^(\S+) (do|da|Vilar).*/, "$1");

function escolhaPersonagem() {
  const caixa = h("div");
  const legenda = h("p", { class: "legenda" });
  const botao = (p) => h("button", {
    type: "button", role: "radio", "aria-checked": String(p.id === app.personagem), class: "personagem" + (p.id === app.personagem ? " ativo" : ""),
    onclick: () => { app.personagem = p.id; guardado.gravar("personagem", p.id); pintar(); caixa.querySelector(".ativo").focus({ preventScroll: true }); },
  }, h("img", { src: figura(p.id, p.id === app.personagem ? "feliz" : "calmo"), alt: "", loading: "lazy" }), h("b", null, nomeCurto(p.nome)));
  let aberto = app.personagens.some((p) => p.id === app.personagem && p.grupo !== "familia");
  const pintar = () => {
    const eu = app.personagens.find((p) => p.id === app.personagem);
    legenda.replaceChildren(h("b", null, eu.nome), " · " + eu.papel + ". ", h("span", null, "No jogo, " + eu.estilo + "."));
    const grade = (grupo, nome) => h("div", { class: "personagens", role: "radiogroup", "aria-label": nome }, app.personagens.filter((p) => p.grupo === grupo).map(botao));
    caixa.replaceChildren(grade("familia", "A família"), legenda,
      h("details", { open: aberto, ontoggle: (ev) => { aberto = ev.target.open; } }, h("summary", null, "Visitas: a turma do truco"), grade("truco", "A turma do truco")));
  };
  pintar();
  return caixa;
}

function campoNome() {
  return h("label", null, "Seu nome na mesa", h("input", { name: "nome", required: true, maxlength: 16, autocomplete: "nickname", value: guardado.ler("nome") || "" }));
}

const opcao = (valor, texto, atual) => h("option", { value: String(valor), selected: String(valor) === String(atual) }, texto);
function camposOpcoes(o, mudar) {
  const ev = mudar ? (nome, ler) => (x) => mudar({ [nome]: ler(x.target.value) }) : () => null;
  return h("div", { class: "duas" },
    h("label", null, "Ganha quem fizer", h("select", { name: "meta", onchange: ev("meta", Number) }, opcao(1, "1 rodada (rapidinha)", o.meta), opcao(2, "2 rodadas", o.meta), opcao(3, "3 rodadas (tretona)", o.meta))),
    h("label", null, "Boleto em cima de boleto", h("select", { name: "acumula", onchange: ev("acumula", (v) => v === "sim") }, opcao("sim", "Acumula para o próximo", o.acumula ? "sim" : "nao"), opcao("nao", "Não: compra na hora", o.acumula ? "sim" : "nao"))),
    h("label", null, "Os robôs jogam", h("select", { name: "nivel", onchange: ev("nivel", String) }, opcao("raiz", "Para ganhar", o.nivel), opcao("sossegado", "Sossegados, para aprender", o.nivel))));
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
      if (ok && (dados.eu != null || dados.guardado)) volta.append(h("button", { class: "btn aceitar grande", onclick: () => abrirSala(antiga) }, `↩️ Voltar para a mesa ${antiga}`));
      else if (ok || status === 404) guardado.apagar("sala");
    }).catch(() => {});
  }
  const abrir = async (modo) => {
    const campos = form.elements;
    if (!form.reportValidity()) return;
    const nome = campos.nome.value.trim();
    const robos = Number(form.querySelector("[name=robos]:checked").value);
    guardado.gravar("nome", nome);
    guardado.gravar("robos", String(robos));
    const pedido = { nome, modo, robos, personagem: app.personagem, nivel: campos.nivel.value, meta: Number(campos.meta.value), acumula: campos.acumula.value === "sim" };
    form.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    try {
      const { codigo } = await enviar("salas", pedido);
      abrirSala(codigo);
    } catch (erro) {
      avisar(erro.message);
      form.querySelectorAll("button").forEach((b) => { b.disabled = false; });
    }
  };
  const quantos = /^[1-5]$/.test(guardado.ler("robos")) ? guardado.ler("robos") : "3";
  const form = h("form", { class: "painel", onsubmit: (ev) => { ev.preventDefault(); abrir("robos"); } },
    campoNome(),
    h("div", null, h("h2", null, "Quem é você na família?"), escolhaPersonagem()),
    h("fieldset", { class: "robos" }, h("legend", null, "Jogar contra quantos robôs?"),
      ["1", "2", "3", "4", "5"].map((n) => h("label", null, h("input", { type: "radio", name: "robos", value: n, checked: n === quantos }), h("span", null, n)))),
    h("div", { class: "linha" },
      h("button", { class: "btn forte grande" }, "🔥 Jogar agora"),
      h("button", { class: "btn grande", type: "button", onclick: () => abrir("amigos") }, "👥 Com a família")),
    h("details", null, h("summary", null, "Opções da partida"), camposOpcoes({ meta: 2, acumula: true, nivel: "raiz" })));
  const entrar = h("form", { class: "painel codigo", onsubmit: (ev) => { ev.preventDefault(); const c = entrar.elements.codigo.value.trim().toUpperCase(); if (/^[A-Z0-9]{4}$/.test(c)) abrirSala(c); else avisar("O código tem 4 letras ou números."); } },
    h("label", null, "Recebeu um código?", h("input", { name: "codigo", maxlength: 4, autocomplete: "off", autocapitalize: "characters", placeholder: "ABCD" })),
    h("button", { class: "btn" }, "Entrar na mesa"));
  $app.replaceChildren(h("div", { class: "inicio" },
    h("section", { class: "capa" }, h("img", { src: "capa.webp", alt: "A família em volta da mesa do quintal, com cartas coloridas voando para todo lado", width: 1280, height: 853 }),
      h("div", { class: "capa-texto" }, h("h1", null, "Treta em Família"), h("p", null, "Boleto, chinelada e visita surpresa. De 2 a 6 na mesa."))),
    volta,
    h("button", { class: "btn ver-regras", type: "button", onclick: () => abrirRegras(true) }, "▶ Aprenda a jogar: vídeo de 3 min"),
    form, entrar));
}

// Mesmo nome já sentado: quase sempre é a própria pessoa, vinda de outro aparelho ou navegador.
function perguntarSeSouEu(nome) {
  const texto = h("p", null, `Já tem “${nome}” nesta mesa. É você, voltando de outro aparelho?`);
  const sim = h("button", { class: "btn forte", onclick: async () => {
    sim.disabled = true;
    texto.textContent = "Esperando a conexão antiga cair. Leva alguns segundos…";
    for (let k = 0; k < 10 && d.open; k++) {
      try { const estado = await enviar(`salas/${app.codigo}/entrar`, { nome, personagem: app.personagem }); d.close(); return aplicar(estado); }
      catch (erro) { if (erro.motivo !== "xara") { d.close(); return avisar(erro.message); } }
      await esperar(1000);
    }
    texto.textContent = "O outro aparelho ainda está jogando. Feche o jogo nele e tente de novo.";
    sim.disabled = false;
  } }, "Sou eu: retomar meu lugar");
  const d = janela("Você caiu?", texto, h("div", { class: "linha" }, sim, h("button", { class: "btn", onclick: () => d.close() }, "Usar outro apelido")));
}

function telaEntrar(e) {
  // A mesa muda a cada segundo: o formulário só é refeito se mudar o que ele oferece, para não apagar o nome digitado.
  const caidos = e.lugares.some((l) => l.ausente);
  const cheia = e.lugares.length >= e.maximo;
  const robo = e.lugares.some((l) => l.robo);
  const molde = [e.codigo, e.fase === "jogando", caidos, cheia, robo, e.guardado].join();
  const atual = $app.querySelector("[data-molde]");
  if (atual && atual.dataset.molde === molde) return;
  const digitado = atual && atual.querySelector("[name=nome]") ? atual.querySelector("[name=nome]") : null;
  const form = h("form", { class: "painel", onsubmit: async (ev) => {
    ev.preventDefault();
    const nome = form.elements.nome.value.trim();
    guardado.gravar("nome", nome);
    document.activeElement?.blur();
    try { aplicar(await enviar(`salas/${app.codigo}/entrar`, { nome, personagem: app.personagem })); } catch (erro) { if (erro.motivo === "xara") perguntarSeSouEu(nome); else avisar(erro.message); }
  } }, campoNome(), !e.guardado && h("div", null, h("h2", null, "Quem é você na família?"), escolhaPersonagem()),
    h("button", { class: "btn forte grande" }, e.guardado ? "↩️ Voltar ao meu lugar" : cheia ? (robo ? "Sentar no lugar de um robô" : "Retomar meu lugar") : e.fase === "jogando" ? "Entrar na partida" : "Sentar à mesa"));
  const focado = digitado && document.activeElement === digitado;
  if (digitado) form.elements.nome.value = digitado.value;
  if (!atual) window.scrollTo(0, 0);
  form.classList.add("entrada");
  const pessoas = e.lugares.filter((l) => !l.robo).map((l) => l.nome).join(", ");
  $app.replaceChildren(h("div", { class: "inicio", "data-molde": molde }, h("div", { class: "centro" }, h("h1", null, `Mesa ${e.codigo}`), h("p", { class: "lead" }, `Já sentaram: ${pessoas}.`)),
    e.guardado && h("p", { class: "nota" }, "Um robô está segurando seu lugar, com as suas cartas e os seus troféus."),
    !e.guardado && !cheia && e.fase === "jogando" && h("p", { class: "nota" }, "A partida já começou: você entra agora mesmo, com 7 cartas."),
    caidos && h("p", { class: "nota" }, "Você já estava nesta mesa e caiu? Entre com o mesmo nome para retomar seu lugar."),
    caidos || robo || !cheia ? form : h("div", { class: "painel centro" }, h("p", null, "A mesa já está com seis pessoas."), h("button", { class: "btn", onclick: voltarAoInicio }, "Abrir outra mesa"))));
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

async function compartilhar(e) {
  const url = `${location.origin}${location.pathname}?sala=${e.codigo}`;
  try {
    if (navigator.share) await navigator.share({ title: "Treta em Família", text: "Vem pra treta! Tô te esperando na mesa.", url });
    else { await navigator.clipboard.writeText(url); avisar("Link copiado! Mande para quem vai jogar."); }
  } catch { /* a pessoa desistiu */ }
}

function telaEspera(e) {
  const n = e.lugares.length;
  const lugar = (l, i) => h("div", { class: "vaga" },
    h("button", { class: "lugar" + (app.trocar === i ? " ativo" : ""), disabled: !e.dono, onclick: () => {
      if (app.trocar == null) { app.trocar = i; desenhar(); } else { const a = app.trocar; app.trocar = null; if (a === i) desenhar(); else agir("trocar_lugar", { a, b: i }); }
    } }, h("img", { src: figura(l.personagem, l.robo ? "calmo" : "feliz"), alt: "" }), h("b", null, l.nome), h("small", null, l.robo ? "🤖 robô" : i === e.eu ? "você" : l.ausente ? "📵 caiu" : l.instavel ? "📶 conexão falhando" : "chegou"),
    e.vitorias[i] > 0 && h("small", null, `🏆 ${e.vitorias[i]}`)),
    e.dono && l.robo && h("button", { class: "tirar", "aria-label": `Tirar ${l.nome}`, onclick: () => { app.trocar = null; agir("menos_robo", { lugar: i }); } }, "✕"));
  if (!$app.querySelector(".espera")) window.scrollTo(0, 0);
  if (document.activeElement && document.activeElement.tagName === "SELECT" && $app.contains(document.activeElement) && $app.querySelector(".espera") && app.esperaVista === n) return;
  app.esperaVista = n;
  $app.replaceChildren(h("div", { class: "inicio espera" },
    h("div", { class: "centro" }, h("h1", null, `Mesa ${e.codigo}`), h("p", { class: "lead" }, e.dono ? "De 2 a 6 na mesa. Comece quando quiser: quem atrasar entra no meio." : "Você já está na mesa!")),
    h("section", { class: "painel convite" }, qr(`${location.origin}${location.pathname}?sala=${e.codigo}`), h("div", null, h("b", null, "Chame a família"), h("small", null, "Eles apontam a câmera ou abrem o link."), h("button", { class: "btn aceitar", type: "button", onclick: () => compartilhar(e) }, "📲 Mandar o link"))),
    h("section", { class: "painel" }, h("h2", null, `Na mesa: ${n} de ${e.maximo}`),
      h("div", { class: "vagas" }, e.lugares.map(lugar),
        e.dono && n < e.maximo && h("button", { class: "lugar mais", onclick: () => agir("mais_robo") }, h("span", null, "＋"), h("b", null, "Pôr um robô"), h("small", null, "opcional"))),
      e.dono && n > 1 && h("p", { class: "nota" }, app.trocar == null ? "Toque em dois lugares para trocar a ordem da roda." : "Agora toque em quem vai trocar com esse lugar.")),
    e.dono && h("section", { class: "painel" }, camposOpcoes(e.opcoes, (mudanca) => { document.activeElement?.blur(); agir("opcoes", mudanca); })),
    h("div", { class: "rodape-fixo" }, e.dono ? h("button", { class: "btn forte grande", disabled: n < 2, onclick: () => agir("comecar") }, n < 2 ? "Falta alguém: chame ou ponha um robô" : "🔥 Dar as cartas") : h("p", null, "⏳ Esperando darem as cartas…"))));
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
    chave("musica", "🎵 Música", "Baião, sambinha e marchinha se revezam ao fundo."),
    chave("vozes", "🗣️ Vozes", "Os personagens falam e gritam. Vozes geradas por IA."),
    chave("efeitos", "🔊 Efeitos", "Carta na mesa, chinelada, apito e companhia."),
    chave("dica", "💡 Dica de jogada", "Na sua vez, marca uma boa carta entre as que servem."));
}

function abrirRegras(tocar = false) {
  const linha = (carta, chave) => h("li", null, elCarta(carta, { classe: "regra" }), h("div", null, h("b", null, carta[0] === "*" ? NOME_CURINGA[carta[1]] : NOME_FACE[carta[1]]), h("p", null, EFEITO[chave])));
  const video = h("video", { class: "video-regras", src: "regras.mp4", poster: "regras.webp", controls: true, playsinline: true, preload: "none" });
  for (const evento of ["play", "pause", "ended"]) video.addEventListener(evento, () => som.calar(evento === "play"));
  const d = janela("Como se joga",
    h("div", { class: "regras" },
      video,
      h("p", null, "Cada um começa com 7 cartas. Na sua vez, jogue uma que tenha a mesma ", h("b", null, "cor"), " ou o mesmo ", h("b", null, "número ou desenho"), " da carta da mesa. Ficou sem cartas, ganhou a rodada."),
      h("p", null, "Nos números, o desenho é só enfeite: todo 7 tem o mesmo gato. Nas cartas de treta, o desenho é o efeito e também combina: soneca vai em cima de soneca de qualquer cor."),
      h("p", null, "As cartas que servem já aparecem separadas, em cima. Nada serve? Compre uma: se ela servir, pode jogar na hora."),
      h("h3", null, "Tá cabando!"),
      h("p", null, "É o aviso obrigatório de quem vai ficar com ", h("b", null, "uma carta só"), ". Com 2 na mão, aperte ", h("b", null, "📢 TÁ CABANDO!"), " antes de jogar a penúltima. Esqueceu? O botão continua na tela: você tem 2 segundos garantidos para apertar."),
      h("h3", null, "Dedurar"),
      h("p", null, "É flagrar quem ficou com uma carta e não avisou. Passados os 2 segundos, aparece para os outros o botão ", h("b", null, "👉 Dedurar"), ". Se alguém apertar primeiro, quem esqueceu compra 2. Se ninguém reparar até a vez dele voltar, escapou."),
      h("h3", null, "Cartas de treta"),
      h("ul", { class: "lista-cartas" }, linha("ZS", "S"), linha("GM", "M"), linha("VB", "B"), linha("AF", "F"), ...["*C", "*V", "*H", "*T"].map((c) => linha(c, c))),
      h("h3", null, "Conta acumulada"),
      h("p", null, "Levou um boleto? Rebata com outro boleto ou com uma visita, e a conta passa somada para o próximo. Visita só se rebate com outra visita. Dá para desligar nas opções da partida."),
      h("h3", null, "A mesa"),
      h("p", null, "De 2 a 6 lugares, com gente e robôs. Quem chega no meio entra com 7 cartas; quem sai deixa um robô no lugar.")));
  if (tocar === true) video.play().catch(() => {}); // o toque no botão já libera o som
  d.addEventListener("close", () => { if (!video.paused) { video.pause(); som.calar(false); } });
}

function confirmarSaida() {
  const d = janela("Sair da mesa?", h("p", null, "Um robô assume suas cartas e guarda seu lugar: dá para voltar pelo início ou pelo mesmo link. Se não sobrar ninguém, a mesa fecha. Só precisa atender o telefone? Pode trocar de aplicativo: seu lugar fica guardado."),
    h("div", { class: "linha" }, h("button", { class: "btn", onclick: () => d.close() }, "Ficar"), h("button", { class: "btn correr", onclick: () => { d.close(); sairDaMesa(); } }, "🚪 Sair")));
}

async function sairDaMesa() {
  const codigo = app.codigo;
  app.geracao++;
  try { if ((await enviar(`salas/${codigo}/sair`)).encerrada) guardado.apagar("sala"); } catch { /* a mesa expira sozinha */ }
  voltarAoInicio();
}

// ------------------------------------------------------------ começo

(async () => {
  try {
    app.personagens = (await buscar(API + "personagens", {}, 12000)).dados;
    if (!app.personagens.some((p) => p.id === app.personagem)) app.personagem = "rafa";
  } catch {
    $app.replaceChildren(h("div", { class: "carregando" }, h("p", null, "Sem conexão com a mesa."), h("button", { class: "btn", onclick: () => location.reload() }, "Tentar de novo")));
    return;
  }
  if (app.codigo.length === 4) abrirSala(app.codigo); else telaInicio();
})();
