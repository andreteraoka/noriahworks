"use strict";
// RP Jogo de Imóveis: telas de início, entrada, jogador (celular) e organizador (tabuleiro na TV).

const API = "api/";
const $app = document.getElementById("app");
const $topo = document.getElementById("topo-acoes");
const ICONES = { inicio: "🏁", noticia: "📰", imposto: "🧾", descanso: "🌳", carta: "🎴" };
// O que se constrói em cada tipo de bairro, uma etapa por melhoria (desenhos em web/construcoes/).
const CONSTRUCOES = {
  casas: ["Casa térrea", "Sobrado", "Prédio residencial"],
  comercio: ["Quitanda", "Padaria", "Supermercado"],
  predios: ["Escritório", "Edifício comercial", "Arranha-céu"],
  escola: ["Escolinha", "Colégio", "Universidade"],
  hospital: ["Posto de saúde", "Hospital", "Complexo hospitalar"],
};
const GUARDADAS = { vale_aluguel: "🎟️ Vale-aluguel", isencao_iptu: "🎟️ Isenção de IPTU" };
const tipoDe = (bairro) => (CONSTRUCOES[bairro.construcao] ? bairro.construcao : "casas");
const nomeDaObra = (bairro, nivel) => CONSTRUCOES[tipoDe(bairro)][nivel - 1];
function desenhoObra(bairro, nivel, classe = "obra-img") {
  if (!nivel) return null;
  return h("img", { class: classe, src: `construcoes/${tipoDe(bairro)}-${Math.min(nivel, 3)}.webp`, alt: nomeDaObra(bairro, nivel) || "",
    width: 160, height: 160, decoding: "async", draggable: "false" });
}

// ------------------------------------------------------------ utilitários

function h(tag, atributos, ...filhos) {
  const el = document.createElement(tag);
  for (const [chave, valor] of Object.entries(atributos || {})) {
    if (valor == null || valor === false) continue;
    if (chave.startsWith("on")) el.addEventListener(chave.slice(2), valor);
    else if (chave === "class") el.className = valor;
    else if (chave === "value") el.value = valor;
    else if (chave === "checked") el.checked = true;
    else if (chave === "style") el.style.cssText = valor;
    else if (chave === "vars") for (const [nome, v] of Object.entries(valor)) el.style.setProperty(nome, v);
    else el.setAttribute(chave, valor === true ? "" : valor);
  }
  for (const filho of filhos.flat(Infinity)) {
    if (filho == null || filho === false) continue;
    el.append(filho instanceof Node ? filho : String(filho));
  }
  return el;
}

const guardado = {
  ler(chave) { try { return localStorage.getItem(chave); } catch { return null; } },
  gravar(chave, valor) { try { localStorage.setItem(chave, valor); } catch { /* modo privado */ } },
  apagar(chave) { try { localStorage.removeItem(chave); } catch { /* modo privado */ } },
};

function idAparelho() {
  let id = guardado.ler("rpi:aparelho");
  if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    guardado.gravar("rpi:aparelho", id);
  }
  return id;
}

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

function listaNomes(nomes) {
  if (nomes.length <= 1) return nomes.join("");
  return nomes.slice(0, -1).join(", ") + " e " + nomes[nomes.length - 1];
}

function grana(valor) {
  const moeda = app.cidade ? app.cidade.moeda : "R$";
  return `${valor < 0 ? "-" : ""}${moeda} ${Math.abs(valor).toLocaleString("pt-BR")}`;
}

let temporizadorAviso = 0;
function avisar(texto, tipo = "info") {
  let caixa = document.getElementById("toast");
  if (!caixa) {
    caixa = h("div", { id: "toast", role: "status" });
    document.body.append(caixa);
  }
  caixa.textContent = texto;
  caixa.className = "toast mostrar " + tipo;
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => caixa.classList.remove("mostrar"), 4200);
}

function vibrar(padrao) {
  if (navigator.vibrate) navigator.vibrate(padrao);
}

// ------------------------------------------------------------ estado e servidor

const aparelho = idAparelho();
const parametros = new URLSearchParams(location.search);
const app = {
  menuTopo: false, // menu ⚙️ do topo aberto no celular
  codigo: (parametros.get("sala") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4),
  token: null,
  cidade: null,
  postal: null,
  estado: null,
  versao: 0,
  tela: null,
  geracao: 0,
  voz: guardado.ler("rpi:voz") === "1",
  telao: false,
  qr: null,
  vistos: { lance: 0, noticia: 0, feed: 0, sorteio: null },
  avisos: [], // fila de avisos grandes no centro do tabuleiro: notícia, "faltou dinheiro"
  aviso: null,
  livreEm: 0, // quando o servidor libera os próximos dados (ficha chegou, notícia lida)
};
if (app.codigo) {
  // Link do painel para outra tela (TV, notebook): ?sala=XXXX#org=<token>.
  const tokenNoLink = new URLSearchParams(location.hash.slice(1)).get("org");
  if (tokenNoLink) {
    guardado.gravar("rpi:org:" + app.codigo, tokenNoLink);
    history.replaceState(null, "", location.pathname + location.search);
  }
  app.token = guardado.ler("rpi:org:" + app.codigo);
}

async function enviar(caminho, corpo = {}) {
  let resposta;
  try {
    resposta = await fetch(API + caminho, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...corpo, dispositivo: aparelho, token: app.token || undefined }),
    });
  } catch {
    throw new Error("Sem conexão. Confira a internet e tente de novo.");
  }
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(dados.erro || "Algo deu errado. Tente de novo.");
  return dados;
}

// As ações vão em fila: um toque durante o envio anterior não se perde, e toque duplo
// em "Jogar os dados" ou "Comprar" não repete a ação.
let filaAcoes = Promise.resolve();
const acoesNaFila = new Set();
const ACOES_UNICAS = new Set(["iniciar", "encerrar", "nova_partida", "jogar_por", "rolar", "comprar", "passar", "melhorar", "iptu"]);
function fila(rota, nome, extra = {}) {
  if (ACOES_UNICAS.has(nome)) {
    if (acoesNaFila.has(nome)) return filaAcoes;
    acoesNaFila.add(nome);
  }
  filaAcoes = filaAcoes.then(async () => {
    try {
      aplicar(await enviar(`salas/${app.codigo}/${rota}`, { acao: nome, ...extra }));
    } catch (erro) {
      avisar(erro.message, "erro");
    } finally {
      acoesNaFila.delete(nome);
    }
  });
  return filaAcoes;
}
const acao = (nome, extra) => fila("organizador", nome, extra);
const jogar = (nome, extra) => fila("jogar", nome, extra);

async function carregarCidade() {
  for (;;) {
    try {
      const resposta = await fetch(API + "cidade", { cache: "no-cache" });
      if (resposta.ok) {
        app.cidade = await resposta.json();
        app.cidade.casas = app.cidade.tabuleiro.map((id) =>
          app.cidade.bairros.find((b) => b.id === id) || { ...app.cidade.especiais.find((e) => e.id === id), especial: true });
        app.cidade.bairro = Object.fromEntries(app.cidade.bairros.map((b) => [b.id, b]));
        app.cidade.grupo = Object.fromEntries(app.cidade.grupos.map((g) => [g.id, g]));
        app.cidade.personagem = Object.fromEntries(app.cidade.personagens.map((p) => [p.id, p]));
        return;
      }
    } catch { /* tenta de novo */ }
    await esperar(2500);
  }
}

async function acompanhar() {
  const minha = ++app.geracao;
  while (minha === app.geracao) {
    try {
      const anterior = app.versao;
      const resposta = await fetch(`${API}salas/${app.codigo}/estado?v=${app.versao}&d=${aparelho}`, {
        cache: "no-store",
        headers: app.token ? { "X-Organizador": app.token } : {},
      });
      const dados = await resposta.json().catch(() => ({}));
      if (resposta.status === 404) {
        telaSalaInexistente(dados.erro);
        return;
      }
      if (!resposta.ok) throw new Error(dados.erro);
      if (minha !== app.geracao) return;
      aplicar(dados);
      if (dados.versao === anterior) await esperar(800);
      document.body.classList.remove("offline");
    } catch {
      document.body.classList.add("offline");
      await esperar(2500);
    }
  }
}

function aplicar(estado) {
  if (!estado || estado.versao < app.versao) return;
  const anterior = app.estado;
  app.estado = estado;
  app.versao = estado.versao;
  if (app.token && !estado.org) {
    // Token antigo de outra sala com o mesmo código.
    guardado.apagar("rpi:org:" + app.codigo);
    app.token = null;
  }
  if (!anterior && minhaVez(estado) && !esperaDaVez(estado)) setTimeout(mostrarOQueFazer, 400);
  const chegada = iniciarPasseio(anterior, estado);
  const minhaFichaAnda = Boolean(app.passeio && app.passeio.vibra && app.passeio.n !== (anterior && anterior.lance && anterior.lance.n));
  // Última jogada da partida: primeiro a ficha anda e o aviso aparece; o pódio vem depois.
  if (chegada && estado.fase === "final") {
    app.adiarFinal = Date.now() + chegada + DESTAQUE_MS;
    setTimeout(() => desenhar(), chegada + DESTAQUE_MS + 30);
  }
  detectarObras(anterior, estado, chegada);
  if (estado.espera != null) {
    app.livreEm = Date.now() + estado.espera * 1000;
    clearTimeout(app.livreTimer);
    if (estado.espera > 0) app.livreTimer = setTimeout(desenhar, estado.espera * 1000 + 60);
  }
  enfileirarAvisos(anterior, estado, chegada);
  mostrarSorteio(anterior, estado);
  desenhar();
  // Quando alguém joga, o celular volta para o tabuleiro (se ninguém estiver escrevendo ou numa janela).
  const fichaAnda = Boolean(app.passeio && app.passeio.n !== (anterior && anterior.lance && anterior.lance.n));
  if (minhaFichaAnda || (fichaAnda && !document.getElementById("modal") && !document.activeElement?.matches("input, select, textarea"))) mostrarTabuleiro();
  efeitos(anterior, estado, chegada);
  mostrarDinheiro(anterior, estado, chegada);
  if (estado.lance) app.vistos.lance = estado.lance.n;
  if (estado.noticia) app.vistos.noticia = estado.noticia.n;
  app.vistos.feed = Math.max(app.vistos.feed, ...estado.feed.map((f) => f.id));
  musica.atualizar();
}

const jogadorPorId = (estado, id) => estado.jogadores.find((j) => j.id === id);
const minhaVez = (estado) => Boolean(estado.eu && estado.vez === estado.eu.id && estado.fase === "jogando");

// Som de cada tipo de registro do jogo, na tela principal (TV).
function somDoRegistro(item) {
  const texto = item.texto;
  switch (item.tipo) {
    case "dados": return "dados";
    case "compra": return texto.includes("melhoria") ? "melhoria" : texto.startsWith("⭐") ? "grupo" : "compra";
    case "aluguel": return "aluguel";
    case "bom": return texto.startsWith("💰") ? "grupo" : /^(📰|🎴|⚖️)/u.test(texto) ? "noticiaBoa" : "moeda";
    case "ruim": return /^(📰|🎴|⚖️)/u.test(texto) ? "noticiaRuim" : "pagar";
    case "negocio": return texto.startsWith("✅") ? "negocio" : null;
    case "vitoria": return "vitoria";
    case "rodada": return "rodada";
    case "vez": return texto.startsWith("🎲🎲") ? "grupo" : "vez";
    default: return null;
  }
}

// "chegada": em quantos ms a ficha termina de andar. Os sons do que aconteceu esperam por ela.
function efeitos(antes, agora, chegada = 0) {
  if (!antes) return;
  const eu = agora.eu;
  const agoraSons = [];
  const depois = [];
  const lance = agora.lance;
  const lanceNovo = Boolean(lance && lance.n !== app.vistos.lance);
  if (app.token) {
    // Tela do organizador: toca o que aconteceu na mesa, um som de cada tipo, em sequência.
    for (const item of agora.feed.filter((f) => f.id > app.vistos.feed)) {
      const nome = somDoRegistro(item);
      if (!nome || agoraSons.includes(nome) || depois.includes(nome)) continue;
      (nome === "dados" || nome === "proposta" ? agoraSons : depois).push(nome);
    }
    if (depois.includes("vitoria")) depois.splice(0, depois.length, "vitoria");
    else depois.splice(4);
  } else if (eu && eu.na_partida) {
    // Celular: só o que é da própria pessoa, para não fazer coro com a TV.
    if (lanceNovo && lance.jogador === eu.id) agoraSons.push("dados");
    const antesEu = jogadorPorId(antes, eu.id);
    const agoraEu = jogadorPorId(agora, eu.id);
    if (antesEu && agoraEu && antesEu.dinheiro != null && agoraEu.dinheiro !== antesEu.dinheiro) {
      const pagouAluguel = lanceNovo && lance.jogador === eu.id && lance.resultado && lance.resultado.tipo === "aluguel";
      depois.push(agoraEu.dinheiro > antesEu.dinheiro ? "moeda" : pagouAluguel ? "aluguel" : "pagar");
      if (pagouAluguel) setTimeout(() => vibrar([80, 50, 80]), chegada);
    }
  }
  const novas = agora.propostas.filter((p) => agora.eu && p.para === agora.eu.id && !antes.propostas.some((q) => q.id === p.id));
  if (novas.length) {
    avisar("Você recebeu uma proposta de troca!", "vitoria");
    vibrar(200);
    agoraSons.push("proposta");
  }
  const virouMinhaVez = minhaVez(agora) && !minhaVez(antes);
  const duplaMinha = lanceNovo && lance.dupla && eu && lance.jogador === eu.id && minhaVez(agora);
  const terminou = agora.fase === "final" && antes.fase !== "final";
  agoraSons.forEach((nome, i) => setTimeout(() => tocar(nome), i * 650));
  setTimeout(() => {
    if (duplaMinha) {
      // Primeiro o aviso grande no tabuleiro; o botão acende e o celular chama quando todos viram.
      vibrar([120, 60, 120]);
      const deNovo = () => {
        if (!minhaVez(app.estado) || app.estado.etapa !== "rolar") return;
        if (esperaDaVez(app.estado)) return void setTimeout(deNovo, 400);
        avisar("🎲🎲 Dados iguais! Jogue de novo.", "vitoria");
        tocar("vez");
        desenhar();
      };
      deNovo();
    }
    if (virouMinhaVez && app.estado && app.estado.fase === "jogando") {
      // Só chama quando o botão acende: antes, todo mundo ainda lê a notícia ou vê a ficha chegar.
      const chamar = () => {
        if (!minhaVez(app.estado) || app.estado.etapa !== "rolar") return;
        if (esperaDaVez(app.estado)) return void setTimeout(chamar, 400);
        avisar("Sua vez! Jogue os dados.", "vitoria");
        vibrar([120, 60, 120]);
        tocar("vez");
        desenhar();
        mostrarOQueFazer();
      };
      chamar();
    }
    if (terminou) {
      document.getElementById("toast")?.classList.remove("mostrar");
      setTimeout(() => {
        tocar("vitoria");
        confete();
        vibrar([200, 80, 200, 80, 400]);
      }, chegada ? DESTAQUE_MS : 0);
      const i = depois.indexOf("vitoria");
      if (i >= 0) depois.splice(i, 1);
    }
    depois.forEach((nome, i) => setTimeout(() => tocar(nome), i * 650));
    if ((virouMinhaVez || duplaMinha || (lanceNovo && eu && lance.jogador === eu.id && minhaVez(agora))) && !esperaDaVez(agora)) setTimeout(mostrarOQueFazer, 120);
    if (app.token && app.voz) {
      const noticia = agora.noticia;
      if (terminou) {
        const primeiros = agora.ranking.filter((r) => r.posicao === 1);
        if (primeiros.length) falar(`${listaNomes(primeiros.map((r) => r.nome))} venceu!`);
      } else if (noticia && noticia.n !== (antes.noticia && antes.noticia.n)) falar(`${noticia.titulo}. ${noticia.texto}`);
      else if (agora.vez && agora.vez !== antes.vez && !sorteioAtivo()) {
        const quem = jogadorPorId(agora, agora.vez);
        if (quem) falar(`Vez de ${quem.nome}`);
      }
    }
  }, chegada ? Math.max(chegada, agoraSons.length * 650) : 0);
  if (antes.eu && antes.eu.status === "pendente" && agora.eu && agora.eu.status === "liberado") {
    avisar("Você entrou no jogo!", "vitoria");
    vibrar(120);
  }
}

function falar(texto) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const fala = new SpeechSynthesisUtterance(texto);
  fala.lang = "pt-BR";
  musica.abaixar(true);
  fala.onend = fala.onerror = () => musica.abaixar(false);
  speechSynthesis.speak(fala);
}

let travaTela = null;
async function manterTelaAcesa() {
  if (!("wakeLock" in navigator) || document.visibilityState !== "visible" || travaTela) return;
  try {
    travaTela = await navigator.wakeLock.request("screen");
    travaTela.addEventListener("release", () => { travaTela = null; });
  } catch { /* sem permissão */ }
}
document.addEventListener("visibilitychange", () => {
  if (app.estado) manterTelaAcesa();
});

// ------------------------------------------------------------ sons e música

// Efeitos sintetizados na hora (Web Audio): nada para baixar e nenhum arquivo de terceiros.
const som = {
  ctx: null,
  ligado: guardado.ler("rpi:sons") !== "0",
};

function contextoDeAudio() {
  if (!som.ctx) {
    const Contexto = window.AudioContext || window.webkitAudioContext;
    if (!Contexto) return null;
    som.ctx = new Contexto();
    carregarAmostras(som.ctx);
  }
  if (som.ctx.state === "suspended") som.ctx.resume().catch(() => {});
  return som.ctx;
}

function tom(ctx, freq, inicio, duracao, { tipo = "sine", volume = 0.18, ate = null } = {}) {
  const t = ctx.currentTime + inicio;
  const osc = ctx.createOscillator();
  const ganho = ctx.createGain();
  osc.type = tipo;
  osc.frequency.setValueAtTime(freq, t);
  if (ate) osc.frequency.exponentialRampToValueAtTime(ate, t + duracao);
  ganho.gain.setValueAtTime(0.0001, t);
  ganho.gain.exponentialRampToValueAtTime(volume, t + 0.012);
  ganho.gain.exponentialRampToValueAtTime(0.0001, t + duracao);
  osc.connect(ganho).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duracao + 0.05);
}

function ruido(ctx, inicio, duracao, { volume = 0.25, freq = 2500, q = 1.2 } = {}) {
  const t = ctx.currentTime + inicio;
  const quadros = Math.max(1, Math.floor(ctx.sampleRate * duracao));
  const buffer = ctx.createBuffer(1, quadros, ctx.sampleRate);
  const dados = buffer.getChannelData(0);
  for (let i = 0; i < quadros; i++) dados[i] = (Math.random() * 2 - 1) * (1 - i / quadros);
  const fonte = ctx.createBufferSource();
  const filtro = ctx.createBiquadFilter();
  const ganho = ctx.createGain();
  fonte.buffer = buffer;
  filtro.type = "bandpass";
  filtro.frequency.value = freq;
  filtro.Q.value = q;
  ganho.gain.value = volume;
  fonte.connect(filtro).connect(ganho).connect(ctx.destination);
  fonte.start(t);
}

const NOTA = { C4: 262, E4: 330, G4: 392, A4: 440, C5: 523, D5: 587, E5: 659, G5: 784, A5: 880, C6: 1047, E6: 1319, Eb4: 311, B4: 494, Gb4: 370 };
const SONS = {
  // Dados chacoalhando no copo e batendo na mesa.
  dados: (ctx) => {
    for (let i = 0; i < 7; i++) ruido(ctx, i * 0.055, 0.045, { volume: 0.35, freq: 1800 + Math.random() * 2200, q: 3 });
    ruido(ctx, 0.46, 0.07, { volume: 0.5, freq: 900, q: 2 });
    ruido(ctx, 0.56, 0.05, { volume: 0.35, freq: 1100, q: 2 });
  },
  moeda: (ctx) => {
    tom(ctx, NOTA.B4 * 2, 0, 0.09, { tipo: "square", volume: 0.07 });
    tom(ctx, NOTA.E6, 0.08, 0.35, { tipo: "square", volume: 0.07 });
  },
  compra: (ctx) => {
    ruido(ctx, 0, 0.05, { volume: 0.3, freq: 4000, q: 1 });
    tom(ctx, NOTA.G5 * 2, 0.04, 0.5, { tipo: "triangle", volume: 0.2 });
    tom(ctx, NOTA.C6 * 2, 0.12, 0.6, { tipo: "triangle", volume: 0.12 });
  },
  melhoria: (ctx) => {
    for (const t of [0, 0.16, 0.32]) {
      ruido(ctx, t, 0.06, { volume: 0.5, freq: 700, q: 4 });
      tom(ctx, 180, t, 0.07, { tipo: "square", volume: 0.06 });
    }
    tom(ctx, NOTA.A5, 0.48, 0.4, { tipo: "triangle", volume: 0.16 });
  },
  grupo: (ctx) => [NOTA.C5, NOTA.E5, NOTA.G5, NOTA.C6, NOTA.E6].forEach((f, i) => tom(ctx, f, i * 0.07, 0.4, { tipo: "triangle", volume: 0.12 })),
  pagar: (ctx) => {
    tom(ctx, NOTA.E5, 0, 0.13, { tipo: "triangle", volume: 0.16 });
    tom(ctx, NOTA.C5, 0.12, 0.13, { tipo: "triangle", volume: 0.16 });
    tom(ctx, NOTA.Gb4, 0.24, 0.35, { tipo: "triangle", volume: 0.16, ate: 330 });
  },
  noticiaBoa: (ctx) => [NOTA.C5, NOTA.E5, NOTA.G5, NOTA.C6].forEach((f, i) => tom(ctx, f, i * 0.11, 0.32, { tipo: "triangle", volume: 0.16 })),
  noticiaRuim: (ctx) => [NOTA.G4, NOTA.Eb4, NOTA.C4].forEach((f, i) => tom(ctx, f, i * 0.16, 0.42, { tipo: "sawtooth", volume: 0.06 })),
  vez: (ctx) => {
    tom(ctx, NOTA.G5, 0, 0.18, { volume: 0.16 });
    tom(ctx, NOTA.D5 * 2, 0.13, 0.5, { volume: 0.14 });
  },
  proposta: (ctx) => [NOTA.E5, NOTA.A5, NOTA.E5, NOTA.A5].forEach((f, i) => tom(ctx, f, i * 0.09, 0.14, { tipo: "square", volume: 0.05 })),
  negocio: (ctx) => [NOTA.C5, NOTA.E5, NOTA.G5].forEach((f, i) => tom(ctx, f, i * 0.1, 0.35, { tipo: "triangle", volume: 0.16 })),
  // Um passo da ficha: estalo seco de máquina de escrever, com um bipe curto por baixo.
  passo: (ctx) => {
    ruido(ctx, 0, 0.022, { volume: 0.32, freq: 3200, q: 5 });
    tom(ctx, 1180, 0, 0.035, { tipo: "square", volume: 0.035 });
  },
  // Aluguel: moedas caindo e o sino da caixa registradora.
  aluguel: (ctx) => {
    [NOTA.E6, NOTA.C6, NOTA.A5, NOTA.E5].forEach((f, i) => tom(ctx, f, i * 0.07, 0.12, { tipo: "square", volume: 0.05 }));
    ruido(ctx, 0.3, 0.08, { volume: 0.4, freq: 1400, q: 3 });
    tom(ctx, 2093, 0.36, 0.9, { volume: 0.12 });
    tom(ctx, 2637, 0.36, 0.7, { volume: 0.06 });
    tom(ctx, NOTA.G4, 0.36, 0.35, { tipo: "triangle", volume: 0.1, ate: 260 });
  },
  rodada: (ctx) => {
    tom(ctx, NOTA.C6, 0, 1.1, { volume: 0.1 });
    tom(ctx, NOTA.G5 * 2, 0, 0.8, { volume: 0.04 });
  },
  vitoria: (ctx) => {
    const fanfarra = [[NOTA.C5, 0, 0.14], [NOTA.C5, 0.15, 0.14], [NOTA.C5, 0.3, 0.14], [NOTA.E5, 0.45, 0.3], [NOTA.D5, 0.75, 0.14], [NOTA.E5, 0.9, 0.14], [NOTA.G5, 1.05, 0.9]];
    for (const [f, t, d] of fanfarra) tom(ctx, f, t, d, { tipo: "square", volume: 0.07 });
    for (const f of [NOTA.C4, NOTA.E4, NOTA.G4]) tom(ctx, f, 1.05, 1.1, { tipo: "triangle", volume: 0.1 });
  },
};

// Sons gravados (Kenney, domínio público CC0): três jeitos de rolar os dados e quatro passos.
// Enquanto não carregam, ou se falharem, toca o som sintetizado de mesmo nome.
const AMOSTRAS = {
  dados: { arquivos: ["dados-1", "dados-2", "dados-3"], volume: 0.9, sorteia: true },
  passo: { arquivos: ["passo-0", "passo-1", "passo-2", "passo-3"], volume: 0.55 },
};
const amostras = {};
function carregarAmostras(ctx) {
  for (const [nome, { arquivos }] of Object.entries(AMOSTRAS)) {
    amostras[nome] = { buffers: [], proximo: 0 };
    for (const arquivo of arquivos) {
      fetch(`sons/${arquivo}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
        .then((dados) => new Promise((ok, erro) => ctx.decodeAudioData(dados, ok, erro)))
        .then((buffer) => amostras[nome].buffers.push(buffer))
        .catch(() => { /* fica o sintetizado */ });
    }
  }
}

function tocarAmostra(ctx, nome) {
  const config = AMOSTRAS[nome];
  const banco = amostras[nome];
  if (!config || !banco || !banco.buffers.length) return false;
  const lista = banco.buffers;
  const buffer = config.sorteia ? lista[Math.floor(Math.random() * lista.length)] : lista[banco.proximo++ % lista.length];
  const fonte = ctx.createBufferSource();
  const ganho = ctx.createGain();
  fonte.buffer = buffer;
  fonte.playbackRate.value = config.sorteia ? 1 : 0.94 + Math.random() * 0.12;
  ganho.gain.value = config.volume;
  fonte.connect(ganho).connect(ctx.destination);
  fonte.start();
  return true;
}

function tocar(nome) {
  if (!som.ligado || document.visibilityState !== "visible") return;
  const ctx = contextoDeAudio();
  if (!ctx || !SONS[nome]) return;
  try {
    if (!tocarAmostra(ctx, nome)) SONS[nome](ctx);
  } catch { /* áudio indisponível */ }
}

// Música ambiente: liga por padrão na tela do organizador (TV) e fica desligada nos celulares.
const musica = {
  audio: null,
  ligada() {
    const salvo = guardado.ler("rpi:musica");
    return salvo == null ? Boolean(app.token) : salvo === "1";
  },
  tocando() { return Boolean(this.audio && !this.audio.paused); },
  atualizar() {
    const deve = this.ligada() && Boolean(app.estado) && document.visibilityState === "visible";
    if (deve) {
      if (!this.audio) {
        this.audio = new Audio("sons/tema.mp3");
        this.audio.loop = true;
        this.audio.volume = 0.22;
      }
      if (this.audio.paused) this.audio.play().catch(() => { /* espera um toque na tela */ });
    } else if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
  },
  abaixar(sim) { if (this.audio) this.audio.volume = sim ? 0.06 : 0.22; },
};
// Navegadores só liberam áudio depois de um toque: o primeiro toque destrava sons e música.
document.addEventListener("pointerdown", () => {
  if (som.ligado) contextoDeAudio();
  musica.atualizar();
}, { passive: true });
document.addEventListener("visibilitychange", () => musica.atualizar());

// ------------------------------------------------------------ barra do topo que se esconde

// Durante a partida, a barra de cima (sala, música, efeitos e, para o organizador, voz, telão e
// Encerrar) sobe sozinha depois de BARRA_MS e libera a tela para o tabuleiro. A alça no alto da
// tela traz a barra de volta; tocar nela mantém a barra aberta; rolar para baixo esconde de novo.
const BARRA_MS = 3500;
const $cabecalho = document.querySelector(".topo");
const barra = { ligada: false, timer: 0, y: 0 };
const $alca = h("button", { class: "alca-topo", type: "button", "aria-label": "Mostrar os controles do jogo", title: "Controles do jogo",
  onclick: () => mostrarBarra() }, "▾ controles");
document.body.append($alca);

function mostrarBarra() {
  if (!barra.ligada) return;
  document.body.classList.remove("barra-escondida");
  clearTimeout(barra.timer);
  barra.timer = setTimeout(esconderBarra, BARRA_MS);
}

function esconderBarra() {
  if (!barra.ligada) return;
  clearTimeout(barra.timer);
  // Com o menu ⚙️ aberto ou o foco num botão da barra (teclado), ela espera a pessoa sair dali.
  if (app.menuTopo || ($cabecalho.matches(":focus-within") && document.activeElement !== document.body)) {
    barra.timer = setTimeout(esconderBarra, BARRA_MS);
    return;
  }
  document.body.classList.add("barra-escondida");
}

function barraAuto(ligar) {
  if (ligar === barra.ligada) return;
  barra.ligada = ligar;
  document.body.classList.toggle("barra-auto", ligar);
  if (ligar) mostrarBarra();
  else {
    clearTimeout(barra.timer);
    document.body.classList.remove("barra-escondida");
  }
}

$cabecalho.addEventListener("pointerdown", () => mostrarBarra());
$cabecalho.addEventListener("focusin", () => mostrarBarra());
addEventListener("scroll", () => {
  const y = scrollY;
  if (barra.ligada && y > barra.y + 8 && !document.body.classList.contains("barra-escondida")) esconderBarra();
  barra.y = y;
}, { passive: true });

// Controles de som do topo. Cada controle vira botão na tela larga e linha do menu ⚙️ no celular.
function controlesSom() {
  const musicaLigada = musica.ligada();
  return [
    { icone: "🎵", rotulo: "Música", estado: musicaLigada ? "ligada" : "desligada", ligado: musicaLigada,
      botao: h("button", { class: "btn pequeno icone" + (musicaLigada ? " ativo" : " desligado"), "aria-pressed": String(musicaLigada),
        title: musicaLigada ? "Desligar a música" : "Ligar a música", "aria-label": "Música ambiente" }, "🎵"),
      acao: () => {
        guardado.gravar("rpi:musica", musicaLigada ? "0" : "1");
        musica.atualizar();
        desenhar();
      } },
    { icone: som.ligado ? "🔊" : "🔇", rotulo: "Efeitos sonoros", estado: som.ligado ? "ligados" : "desligados", ligado: som.ligado,
      botao: h("button", { class: "btn pequeno icone" + (som.ligado ? " ativo" : ""), "aria-pressed": String(som.ligado),
        title: som.ligado ? "Desligar os efeitos sonoros" : "Ligar os efeitos sonoros", "aria-label": "Efeitos sonoros" }, som.ligado ? "🔊" : "🔇"),
      acao: () => {
        som.ligado = !som.ligado;
        guardado.gravar("rpi:sons", som.ligado ? "1" : "0");
        if (som.ligado) tocar("moeda");
        desenhar();
      } },
  ];
}

// Monta o topo: na tela larga, os botões de sempre; no celular (até 560 px), a sala e um botão ⚙️ que abre o menu.
function montarTopo(controles, sala = null) {
  const largo = h("span", { class: "topo-largo" }, sala && sala.completa,
    controles.map((c) => { c.botao.addEventListener("click", c.acao); return c.botao; }));
  const aberto = app.menuTopo === true;
  const menu = aberto ? h("div", { class: "menu-topo", id: "menu-topo", role: "menu" },
    controles.map((c) => h("button", { class: "item-menu" + (c.perigo ? " perigo" : ""), role: c.ligado == null ? "menuitem" : "menuitemcheckbox",
      "aria-checked": c.ligado == null ? null : String(c.ligado), onclick: () => {
        if (c.fecha) {
          app.menuTopo = false;
          document.getElementById("menu-topo")?.remove();
        }
        c.acao();
      } }, h("span", { class: "icone-menu", "aria-hidden": "true" }, c.icone), c.rotulo, c.estado ? h("small", {}, c.estado) : null))) : null;
  const compacto = h("span", { class: "topo-compacto" }, sala && sala.curta,
    h("button", { class: "btn pequeno icone" + (aberto ? " ativo" : ""), "aria-label": "Ajustes", "aria-haspopup": "menu",
      "aria-expanded": String(aberto), "aria-controls": aberto ? "menu-topo" : null, onclick: (ev) => {
        ev.stopPropagation();
        app.menuTopo = !aberto;
        desenhar();
      } }, "⚙️"),
    menu);
  $topo.replaceChildren(largo, compacto);
}

function fecharMenuTopo() {
  if (!app.menuTopo) return;
  app.menuTopo = false;
  desenhar();
}
document.addEventListener("click", (ev) => {
  if (app.menuTopo && !ev.target.closest?.(".topo-compacto")) fecharMenuTopo();
});
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") fecharMenuTopo(); });

// ------------------------------------------------------------ personagens

function avatar(id, classe = "") {
  const p = id && app.cidade.personagem[id];
  if (!p) return h("span", { class: `avatar vazio ${classe}`, "aria-hidden": "true" });
  return h("img", { class: `avatar ${classe}`, src: `personagens/${p.id}-rosto.webp`, alt: "", width: 120, height: 120,
    decoding: "async", draggable: "false", vars: { "--cor": p.cor } });
}

// Seis personagens, um por pessoa. Quem já foi escolhido aparece apagado.
function seletorPersonagem(escolhido, ocupados, aoEscolher) {
  const grade = h("div", { class: "personagens", role: "radiogroup", "aria-label": "Escolha seu personagem" });
  for (const p of app.cidade.personagens) {
    const tomado = ocupados.has(p.id) && p.id !== escolhido;
    grade.append(h("button", {
      type: "button", class: "personagem" + (p.id === escolhido ? " escolhido" : ""), role: "radio",
      "aria-checked": String(p.id === escolhido), "aria-label": p.nome + (tomado ? " (já escolhido)" : ""),
      disabled: tomado, vars: { "--cor": p.cor },
      onclick: (ev) => {
        for (const outro of grade.children) {
          outro.classList.toggle("escolhido", outro === ev.currentTarget);
          outro.setAttribute("aria-checked", String(outro === ev.currentTarget));
        }
        tocar("moeda");
        aoEscolher(p.id);
      },
    },
    h("img", { src: `personagens/${p.id}.webp`, alt: "", width: 240, height: 240, loading: "lazy", decoding: "async" }),
    h("span", { class: "nome-personagem" }, p.nome),
    tomado ? h("span", { class: "tomado" }, "já escolhido") : null));
  }
  return grade;
}

const ocupadosNa = (estado, excetoId) => new Set(estado.jogadores.filter((j) => j.id !== excetoId && j.status !== "recusado").map((j) => j.personagem).filter(Boolean));

function confete() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cores = app.cidade.personagens.map((p) => p.cor).concat(["#ffd23f", "#ffffff"]);
  const caixa = h("div", { class: "confete", "aria-hidden": "true" });
  for (let i = 0; i < 110; i++) {
    caixa.append(h("i", { vars: {
      "--x": `${Math.random() * 100}vw`, "--cor": cores[i % cores.length], "--atraso": `${Math.random() * 0.9}s`,
      "--dur": `${2.4 + Math.random() * 1.8}s`, "--giro": `${(Math.random() * 4 - 2) * 360}deg`, "--deriva": `${Math.random() * 30 - 15}vw`,
    } }));
  }
  document.body.append(caixa);
  setTimeout(() => caixa.remove(), 5200);
}

// ------------------------------------------------------------ tabuleiro

// Casa i do contorno de uma grade 7 × 7, no sentido horário a partir do canto de cima.
function lugar(i) {
  if (i <= 6) return [1, i + 1];
  if (i <= 11) return [i - 5, 7];
  if (i <= 18) return [7, 7 - (i - 12)];
  return [7 - (i - 18), 1];
}

// ------------------------------------------------------------ caminhada da ficha

// Depois dos dados, a ficha anda casa por casa, com um "toc" a cada passo. Só na chegada
// aparecem o aluguel, a notícia e os sons do que aconteceu. Os redesenhos no meio do caminho
// (outra pessoa negociando, por exemplo) desenham a ficha na casa em que ela está agora.
const PASSO_MS = 230; // um passo a cada ~0,2 s: dá para "sentir" a ficha andando
const SEGURA_MS = 900; // a câmera fica um instante na casa de chegada antes de abrir o tabuleiro
const ESPERA_DADOS_MS = 1100; // o som dos dados chacoalha e cai em ~1,3 s
const DESTAQUE_MS = 3200;
const PAUSA_CARTA_MS = 5000; // tempo para ler a carta de Imprevisto (com o tabuleiro inteiro à vista)
const PASSO_CARTA_MS = 200; // a carta manda andar: a ficha vai mais depressa

// Devolve em quantos milissegundos a ficha chega (0 se não houver caminhada).
function iniciarPasseio(antes, estado) {
  const lance = estado.lance;
  if (app.passeio && (!lance || app.passeio.n !== lance.n)) terminarPasseio(false);
  const ultimaJogada = estado.fase === "final" && antes && antes.fase === "jogando";
  if (!antes || !lance || lance.n === app.vistos.lance || (estado.fase !== "jogando" && !ultimaJogada) || document.visibilityState !== "visible") return 0;
  const total = app.cidade.casas.length;
  const passos = (lance.para - lance.de + total) % total;
  if (!passos) return 0;
  const extra = lance.carta_passos || 0; // carta de Imprevisto que manda andar: segundo trecho
  const p = {
    n: lance.n, jogador: lance.jogador, de: lance.de, passos, extra, k: 0, timer: 0,
    noticia: estado.noticia && estado.noticia.n !== app.vistos.noticia ? estado.noticia.n : null,
    som: Boolean(app.token) || Boolean(estado.eu && estado.eu.id === lance.jogador),
    vibra: Boolean(estado.eu && estado.eu.id === lance.jogador),
  };
  app.passeio = p;
  // k conta os passos: primeiro os dos dados, depois, após uma pausa para ler a carta, os da carta.
  const fim = passos + Math.abs(extra);
  const andar = () => {
    if (app.passeio !== p) return;
    p.k++;
    p.lendoCarta = Boolean(extra) && p.k === passos;
    moverFicha(p);
    if (p.som) tocar("passo");
    if (p.vibra) vibrar(p.k >= fim ? [40, 60, 90] : 22);
    const pausa = p.k === passos && extra ? PAUSA_CARTA_MS : p.k > passos ? PASSO_CARTA_MS : PASSO_MS;
    if (p.k === passos && extra) desenhar(); // mostra a carta antes do segundo trecho
    p.timer = setTimeout(p.k >= fim ? () => terminarPasseio(true) : andar, p.k >= fim ? SEGURA_MS : pausa);
  };
  p.timer = setTimeout(andar, ESPERA_DADOS_MS);
  p.chegaEm = Date.now() + ESPERA_DADOS_MS + passos * PASSO_MS + Math.abs(extra) * PASSO_CARTA_MS + (extra ? PAUSA_CARTA_MS : 0) + SEGURA_MS;
  return ESPERA_DADOS_MS + passos * PASSO_MS + Math.abs(extra) * PASSO_CARTA_MS + (extra ? PAUSA_CARTA_MS : 0) + SEGURA_MS;
}

function terminarPasseio(chegou) {
  const p = app.passeio;
  if (!p) return;
  clearTimeout(p.timer);
  app.passeio = null;
  if (chegou) {
    app.destaque = { n: p.n, noticia: p.noticia, desde: Date.now() };
    desenhar();
    proximoAviso();
    // Aluguel: as notas saem de quem pagou e vão para o dono, no aviso do centro do tabuleiro.
    const r = app.estado && app.estado.lance && app.estado.lance.resultado;
    if (r && r.tipo === "aluguel") setTimeout(() => voarNotas(), 450);
  }
}

// ------------------------------------------------------------ avisos grandes

// Notícia e "faltou dinheiro" aparecem grandes no centro do tabuleiro, uma de cada vez, depois que a
// ficha chega, pelo tempo que o servidor espera antes dos próximos dados (todo mundo consegue ler).
const LEITURA_MS = 7000;
const VENDA_MS = 5500;
const DUPLA_MS = 2500;

function enfileirarAvisos(antes, agora, atraso) {
  if (!antes || !["jogando", "final"].includes(agora.fase) || antes.fase !== "jogando") return;
  const n = agora.noticia;
  if (n && !n.carta && n.n !== (antes.noticia && antes.noticia.n)) app.avisos.push({ tipo: "noticia", noticia: n, ms: LEITURA_MS });
  const ultima = Math.max(0, ...(antes.vendas || []).map((v) => v.n));
  for (const v of (agora.vendas || []).filter((v) => v.n > ultima)) app.avisos.push({ tipo: v.tipo, venda: v, ms: VENDA_MS });
  const l = agora.lance;
  if (agora.fase === "jogando" && l && l.dupla && l.n !== (antes.lance && antes.lance.n)) app.avisos.push({ tipo: "dupla", lance: l, ms: DUPLA_MS });
  if (app.avisos.length) setTimeout(proximoAviso, atraso || 0);
}

function proximoAviso() {
  const agora = Date.now();
  if ((app.aviso && agora < app.aviso.ate) || app.passeio) return; // o fim da caminhada chama de novo
  // O aviso grande do aluguel (logo depois da chegada) aparece primeiro; a venda ao banco vem depois.
  const resto = app.destaque ? app.destaque.desde + DESTAQUE_MS - agora : 0;
  if (app.avisos[0] && app.avisos[0].venda && resto > 0) {
    clearTimeout(app.avisoTimer);
    app.avisoTimer = setTimeout(proximoAviso, resto + 30);
    return;
  }
  const item = app.avisos.shift();
  app.aviso = item ? { ...item, desde: agora, ate: agora + item.ms } : null;
  desenhar();
  if (!item) return;
  clearTimeout(app.avisoTimer);
  app.avisoTimer = setTimeout(proximoAviso, item.ms + 30);
  const eu = app.estado && app.estado.eu;
  if (item.venda && eu && item.venda.jogador === eu.id) vibrar([200, 100, 200]);
  if (item.venda && (app.token || (eu && item.venda.jogador === eu.id))) tocar("pagar");
  if (item.tipo === "dupla" && app.token) tocar("grupo");
}

const avisoAtivo = () => (app.aviso && Date.now() < app.aviso.ate ? app.aviso : null);

function fecharAviso() {
  if (app.aviso) app.aviso.ate = 0;
  proximoAviso();
}

// A vez é minha, mas ainda não dá para jogar: a ficha anterior anda, ou falta ler a notícia.
function esperaDaVez(estado) {
  if (!minhaVez(estado) || estado.etapa !== "rolar" || minhaCaminhada(estado)) return null;
  if (sorteioAtivo()) return "Sorteando a ordem dos jogadores… 🎲";
  const outra = passeioDe(estado);
  if (outra) {
    const quem = jogadorPorId(estado, outra.jogador);
    return `Espere a ficha de ${quem ? quem.nome : "quem jogou"} chegar… 👀`;
  }
  const aviso = avisoAtivo();
  if (aviso) return aviso.tipo === "noticia" ? "Leia a notícia no tabuleiro 📰" : aviso.tipo === "dupla" ? "O botão acende em um instante…" : "Veja o que aconteceu no tabuleiro 🏦";
  if (Date.now() < app.livreEm - 250) return "Só um instante: todo mundo está lendo… 📰";
  return null;
}

function centroAviso(estado, aviso) {
  const vars = { "--dur": `${aviso.ms}ms`, "--ja": `${aviso.desde - Date.now()}ms` };
  const tempo = h("span", { class: "aviso-tempo", "aria-hidden": "true" });
  if (aviso.tipo === "dupla") {
    const l = aviso.lance;
    const quem = jogadorPorId(estado, l.jogador);
    const nome = quem ? quem.nome : "Alguém";
    const eu = estado.eu && estado.eu.id === l.jogador;
    return h("div", { class: "centro-tab com-aviso aviso-dupla bom", vars, role: "status", onclick: fecharAviso },
      h("div", { class: "aviso-caixa" },
        h("p", { class: "aviso-etiqueta" }, "🎲🎲 Dados iguais!"),
        h("div", { class: "dupla-dados", "aria-hidden": "true" }, l.dados.map((d) => h("span", { class: "dado iguais" }, d))),
        h("strong", { class: "aviso-titulo" }, eu ? "Você joga de novo!" : `${nome} joga de novo!`),
        h("p", { class: "aviso-efeito" }, "Mais uma jogada!"),
        tempo));
  }
  if (aviso.tipo === "noticia") {
    const n = aviso.noticia;
    return h("div", { class: `centro-tab com-aviso aviso-noticia ${n.bom ? "bom" : "ruim"}`, vars, role: "status", onclick: fecharAviso },
      h("div", { class: "aviso-caixa" },
        h("p", { class: "aviso-etiqueta" }, "📰 Notícia da cidade"),
        h("div", { class: "aviso-topo" },
          n.figura ? h("img", { class: "aviso-figura", src: `noticias/${n.figura}.webp`, alt: "" })
            : h("span", { class: "aviso-icone", "aria-hidden": "true" }, n.bom ? "📈" : "📉"),
          h("strong", { class: "aviso-titulo" }, n.titulo)),
        h("p", { class: "aviso-texto" }, n.texto),
        n.detalhe ? h("p", { class: "aviso-efeito" }, n.detalhe) : null,
        tempo));
  }
  const v = aviso.venda;
  const quem = jogadorPorId(estado, v.jogador);
  const nome = quem ? quem.nome : "Alguém";
  if (v.tipo === "zerou") {
    return h("div", { class: "centro-tab com-aviso aviso-venda ruim", vars, role: "status", onclick: fecharAviso },
      h("div", { class: "aviso-caixa" },
        h("p", { class: "aviso-etiqueta" }, "😮 Ficou sem nada!"),
        h("div", { class: "aviso-topo" }, quem ? avatar(quem.personagem, "grande") : null,
          h("strong", { class: "aviso-titulo" }, `${nome} recomeça do zero`)),
        h("p", { class: "aviso-texto" }, `Faltaram ${grana(v.falta)}.`),
        h("p", { class: "aviso-efeito" }, "A 🏁 Saída ajuda a virar!"),
        tempo));
  }
  const total = v.bairros.reduce((soma, b) => soma + b.valor, 0);
  const nomes = v.bairros.map((b) => app.cidade.bairro[b.bairro].nome);
  return h("div", { class: "centro-tab com-aviso aviso-venda ruim", vars, role: "status", onclick: fecharAviso },
    h("div", { class: "aviso-caixa" },
      h("p", { class: "aviso-etiqueta" }, "🏦 Faltou dinheiro!"),
      h("div", { class: "venda-cena", "aria-hidden": "true" },
        quem ? avatar(quem.personagem, "grande") : null,
        h("span", { class: "venda-seta" }, "→"),
        v.bairros.slice(0, 2).map((b) => {
          const bairro = app.cidade.bairro[b.bairro];
          return h("span", { class: "venda-bairro", vars: { "--grupo": app.cidade.grupo[bairro.grupo].cor } },
            desenhoObra(bairro, b.nivel) || h("span", { class: "venda-casinha" }, "🏠"),
            h("small", {}, bairro.curto || bairro.nome),
            h("i", { class: "carimbo" }, "VENDIDO"));
        }),
        h("span", { class: "venda-seta" }, "→"),
        h("span", { class: "venda-banco" }, "🏦")),
      h("strong", { class: "aviso-titulo" }, `${nome}: faltou ${grana(v.falta)}`),
      h("p", { class: "aviso-texto" }, `O banco pagou ${grana(total)} por ${listaNomes(nomes)}.`),
      h("p", { class: "aviso-efeito" }, "Ninguém sai do jogo!"),
      tempo));
}

// ------------------------------------------------------------ sorteio da ordem

// No começo da partida todos jogam os dados; quem tira mais começa e os empatados jogam de novo.
// O servidor já sorteou e espera o tempo desta animação antes de liberar os primeiros dados.
const SORTEIO = { inicio: 800, lance: 900, empate: 2200, final: 4500 };

const sorteioAtivo = () => Boolean(app.sorteio && Date.now() < app.sorteio.ate);

function duracaoSorteio(s) {
  const lances = s.rodadas.reduce((n, r) => n + r.lances.length, 0);
  return SORTEIO.inicio + lances * SORTEIO.lance + (s.rodadas.length - 1) * SORTEIO.empate + SORTEIO.final;
}

function fecharSorteio() {
  if (!app.sorteio) return;
  app.sorteio.ate = 0;
  app.sorteio.timers.forEach(clearTimeout);
  document.getElementById("sorteio")?.remove();
  desenhar();
}

function mostrarSorteio(anterior, estado) {
  const s = estado.sorteio;
  if (!s || s.n === app.vistos.sorteio) return;
  app.vistos.sorteio = s.n;
  const total = duracaoSorteio(s);
  // Só no começo: quem chega com a partida andando não vê; quem recarrega no meio continua de onde está.
  const comeco = anterior ? anterior.fase !== "jogando" : !estado.lance && (estado.espera || 0) * 1000 > SORTEIO.final;
  if (!comeco || document.visibilityState !== "visible") return;
  const ja = anterior ? 0 : Math.max(0, total - estado.espera * 1000);
  const eu = estado.eu && estado.eu.id;
  const pessoa = new Map(estado.jogadores.map((j) => [j.id, j]));
  const nome = (id) => (pessoa.get(id) || { nome: "?" }).nome;
  const linhas = new Map();
  const lista = h("ol", { class: "sorteio-lista" }, s.rodadas[0].lances.map(({ id }) => {
    const j = pessoa.get(id);
    const d1 = h("span", { class: "dado" }, "?");
    const d2 = h("span", { class: "dado" }, "?");
    const soma = h("strong", { class: "sorteio-soma" }, "");
    const lugar = h("span", { class: "sorteio-lugar" }, "");
    const selo = h("span", { class: "sorteio-selo" }, "");
    const li = h("li", { class: "sorteio-linha" + (id === eu ? " sou-eu" : "") },
      lugar, j ? avatar(j.personagem, "mini") : null,
      h("span", { class: "sorteio-nome" }, nome(id), selo),
      h("span", { class: "sorteio-dados" }, d1, d2), soma);
    linhas.set(id, { li, d1, d2, soma, lugar, selo });
    return li;
  }));
  const titulo = h("h2", {}, "🎲 Quem começa?");
  const sub = h("p", { class: "sorteio-sub" }, "Cada um joga os dois dados. Quem tirar mais começa!");
  const faixa = h("p", { class: "sorteio-faixa", hidden: true }, "");
  const caixa = h("div", { class: "sorteio-caixa" }, titulo, sub, faixa, lista,
    h("button", { class: "btn secundario sorteio-pular", onclick: fecharSorteio }, "Pular ⏭"));
  const pular = caixa.querySelector(".sorteio-pular");
  document.getElementById("sorteio")?.remove();
  document.body.append(h("div", { class: "sorteio-tela", id: "sorteio", role: "dialog", "aria-modal": "true", "aria-live": "polite" }, caixa));

  const passos = [];
  let t = SORTEIO.inicio;
  s.rodadas.forEach((rodada, k) => {
    const ids = rodada.lances.map((l) => l.id);
    if (k > 0) {
      const antes = s.rodadas[k - 1].lances.find((l) => l.id === ids[0]);
      const empate = antes ? antes.dados[0] + antes.dados[1] : "";
      passos.push([t, () => {
        faixa.hidden = false;
        faixa.textContent = `Empate${empate ? ` no ${empate}` : ""} entre ${listaNomes(ids.map(nome))}! Só eles jogam de novo.`;
        ids.forEach((id) => linhas.get(id).li.classList.add("empatou"));
        if (app.token) tocar("rodada");
      }]);
      t += SORTEIO.empate;
      passos.push([t - 350, () => ids.forEach((id) => {
        const l = linhas.get(id);
        l.li.classList.remove("empatou", "jogou");
        l.d1.textContent = l.d2.textContent = "?";
        l.soma.textContent = "";
      })]);
    }
    rodada.lances.forEach(({ id, dados: [a, b] }) => {
      passos.push([t, () => {
        const l = linhas.get(id);
        l.d1.textContent = a;
        l.d2.textContent = b;
        for (const d of [l.d1, l.d2]) { d.classList.remove("rolou"); void d.offsetWidth; d.classList.add("rolou"); }
        l.soma.textContent = a + b;
        l.li.classList.add("jogou");
        if (app.token || id === eu) tocar("dados");
        if (id === eu) vibrar(60);
      }]);
      t += SORTEIO.lance;
    });
  });
  passos.push([t, () => {
    const primeiro = s.ordem[0];
    faixa.hidden = true;
    caixa.classList.add("pronto");
    pular.textContent = "Vamos jogar! ▶";
    titulo.textContent = `🍀 ${nome(primeiro)} começa!`;
    sub.textContent = "Esta é a ordem da partida:";
    s.ordem.forEach((id, i) => {
      const l = linhas.get(id);
      if (!l) return;
      l.li.style.order = i;
      l.lugar.textContent = `${i + 1}º`;
      l.li.classList.remove("empatou");
      l.li.classList.toggle("primeiro", i === 0);
      if (i === 0) l.selo.textContent = "🍀 Que sorte!";
    });
    tocar("grupo");
    if (primeiro === eu) vibrar([120, 60, 120]);
    if (app.token && app.voz) falar(`${nome(primeiro)} tirou mais e começa. Que sorte!`);
  }]);
  passos.push([total, fecharSorteio]);
  app.sorteio = { ate: Date.now() + total - ja, timers: passos.map(([quando, fn]) => setTimeout(fn, Math.max(0, quando - ja))) };
}

// Caminhada em andamento para este lance (ou null).
function passeioDe(estado) {
  const p = app.passeio;
  return p && estado.lance && p.n === estado.lance.n ? p : null;
}

// Momento de destaque logo depois da chegada: aviso grande e animações.
function destaque(estado) {
  const d = app.destaque;
  if (!d || !estado.lance || d.n !== estado.lance.n) return null;
  const decorrido = Date.now() - d.desde;
  return decorrido < DESTAQUE_MS ? { ...d, decorrido } : null;
}

// Casa em que a ficha está no passo k da caminhada.
function casaDoPasso(p, k = p.k) {
  const total = app.cidade.casas.length;
  const pos = k <= p.passos ? p.de + k : p.de + p.passos + Math.sign(p.extra) * (k - p.passos);
  return ((pos % total) + total) % total;
}

function posicaoNaTela(estado, j) {
  const p = passeioDe(estado);
  if (p && p.jogador === j.id) return casaDoPasso(p);
  return j.posicao;
}

// Leva o rosto da casa anterior para a próxima, sem redesenhar a tela inteira.
function moverFicha(p) {
  const destino = casaDoPasso(p);
  for (const tab of document.querySelectorAll(".tabuleiro")) {
    const ficha = tab.querySelector(`.ficha[data-jogador="${p.jogador}"]`);
    const casa = tab.querySelector(`.casa[data-casa="${destino}"]`);
    if (!ficha || !casa) continue;
    const origem = ficha.parentElement;
    let grupo = casa.querySelector(".fichas");
    if (!grupo) {
      grupo = h("span", { class: "fichas" });
      casa.append(grupo);
    }
    grupo.append(ficha);
    grupo.classList.toggle("muitas", grupo.children.length > 2);
    if (origem && origem !== grupo && !origem.children.length) origem.remove();
    ficha.classList.remove("andou");
    casa.classList.remove("pisou");
    void casa.offsetWidth;
    ficha.classList.add("andou");
    casa.classList.add("pisou");
    if (p.k >= p.passos + Math.abs(p.extra)) casa.classList.add("pousou");
    // Quando o dono está no próprio bairro, aparece só a ficha (sem o rosto repetido no canto).
    for (const c of [casa, origem && origem.closest(".casa")]) {
      if (c && c.dataset.dono) c.classList.toggle("dono-aqui", Boolean(c.querySelector(`.ficha[data-jogador="${c.dataset.dono}"]`)));
    }
  }
  ajustarCamera();
}

// ------------------------------------------------------------ câmera

// A câmera aproxima o tabuleiro e segue a ficha de quem anda; depois fica na casa em que
// a pessoa caiu enquanto ela decide, e mostra a obra nova crescendo. No resto do tempo, o
// tabuleiro aparece inteiro. Quem não quiser desliga no botão do canto (fica no aparelho).
const ZOOM = 1.6;
const FOCO_MS = 2800;
app.camera = guardado.ler("rpi:camera") !== "0" && !matchMedia("(prefers-reduced-motion: reduce)").matches;

function alvoCamera(estado) {
  if (!app.camera || !estado || estado.fase !== "jogando") return null;
  const p = passeioDe(estado);
  if (p && p.lendoCarta) return null; // a carta aparece no centro do tabuleiro inteiro
  if (p) return { casa: casaDoPasso(p), tipo: "andando", p };
  if (avisoAtivo()) return null; // o aviso aparece no centro do tabuleiro inteiro
  const foco = app.foco;
  if (foco && Date.now() < foco.ate) return { casa: foco.casa, tipo: foco.tipo, foco };
  const lance = estado.lance;
  // No celular, a câmera fica na casa enquanto a pessoa decide; na TV, a família vê a cidade inteira.
  if (innerWidth < 900 && lance && lance.jogador === estado.vez && ["comprar", "melhorar", "iptu"].includes(estado.etapa)) {
    return { casa: lance.final ?? lance.para, tipo: estado.etapa };
  }
  return null;
}

function transformCamera(casa) {
  if (casa == null) return "";
  const [linha, coluna] = lugar(casa);
  // A casa vai para o meio da tela, sem deixar aparecer nada além da borda do tabuleiro.
  const limite = (v) => Math.min(0, Math.max(1 - ZOOM, v));
  const x = limite(0.5 - (ZOOM * (coluna - 0.5)) / 7) * 100;
  const y = limite(0.5 - (ZOOM * (linha - 0.5)) / 7) * 100;
  return `translate(${x.toFixed(2)}%, ${y.toFixed(2)}%) scale(${ZOOM})`;
}

function ajustarCamera() {
  const estado = vista(app.estado);
  const alvo = alvoCamera(estado);
  const transform = transformCamera(alvo && alvo.casa);
  app.cameraAtual = transform;
  for (const cam of document.querySelectorAll(".camera")) {
    const tab = cam.querySelector(".tabuleiro");
    cam.classList.toggle("zoom", Boolean(transform));
    // Letreiro embaixo quando a casa em foco está na metade de cima, para não cobri-la.
    cam.classList.toggle("letreiro-embaixo", Boolean(alvo) && lugar(alvo.casa)[0] <= 3);
    if (tab && tab.style.transform !== transform) {
      void tab.offsetWidth; // tabuleiro recém-desenhado: parte da posição anterior e desliza
      tab.style.transform = transform;
    }
    const letreiro = cam.querySelector(".letreiro");
    if (letreiro) letreiro.replaceChildren(...conteudoLetreiro(estado, alvo));
  }
}

// Letreiro sobre o tabuleiro aproximado: quem anda, quantas casas faltam, o que está decidindo.
function conteudoLetreiro(estado, alvo) {
  if (!alvo || !estado.lance) return [];
  const lance = estado.lance;
  const quem = jogadorPorId(estado, alvo.p ? alvo.p.jogador : alvo.foco ? alvo.foco.jogador : estado.vez);
  const casa = app.cidade.casas[alvo.casa];
  let texto;
  let detalhe = "";
  let figura = null;
  if (alvo.tipo === "andando") {
    const total = alvo.p.passos + Math.abs(alvo.p.extra);
    const faltam = total - alvo.p.k;
    const naCarta = alvo.p.extra && alvo.p.k > alvo.p.passos;
    if (alvo.p.k === 0) {
      texto = `🎲 ${lance.dados[0]} + ${lance.dados[1]}`;
      detalhe = `vai andar ${alvo.p.passos} ${alvo.p.passos === 1 ? "casa" : "casas"}`;
    } else if (faltam > 0) {
      const resta = `${faltam === 1 ? "falta" : "faltam"} ${faltam} ${faltam === 1 ? "casa" : "casas"}`;
      texto = naCarta ? `🎴 a carta manda ${alvo.p.extra > 0 ? "andar" : "voltar"}: ${resta}` : resta;
      detalhe = `passando por ${casa.nome}${sobreACasa(estado, casa, true)}`;
    } else {
      texto = `chegou em ${casa.nome}!`;
      detalhe = sobreACasa(estado, casa, false).replace(/^ · /, "");
      // Na casa de Notícia, o letreiro já conta qual foi (com a figurinha, se tiver).
      if (casa.tipo === "noticia" && estado.noticia && !estado.noticia.carta) {
        detalhe = `📰 ${estado.noticia.titulo}${estado.noticia.detalhe ? ` · ${estado.noticia.detalhe}` : ""}`;
        figura = estado.noticia.figura;
      }
    }
  } else if (alvo.tipo === "obra") {
    texto = `🔨 ${nomeDaObra(casa, alvo.foco.nivel)}`;
    detalhe = `nova construção em ${casa.nome}`;
  } else if (alvo.tipo === "desaba") {
    texto = "💥 Desabou!";
    detalhe = alvo.foco.nivel ? `${casa.nome}: voltou para ${nomeDaObra(casa, alvo.foco.nivel)}` : `${casa.nome}: sobrou só o terreno`;
  } else if (alvo.tipo === "compra" && alvo.foco.carta) {
    texto = "🎁 Ganhou um bairro!";
    detalhe = `${casa.nome} · 🎴 ${alvo.foco.carta}`;
  } else if (alvo.tipo === "compra") {
    texto = "🔑 Comprou!";
    detalhe = casa.nome;
  } else if (alvo.tipo === "iptu") {
    texto = "🧾 Imposto da cidade";
    detalhe = "escolhendo como pagar";
  } else {
    texto = casa.nome;
    detalhe = alvo.tipo === "comprar" ? "decidindo se compra" : "decidindo se constrói";
  }
  return [quem ? avatar(quem.personagem, "mini") : null, h("span", {}, h("strong", {}, quem ? `${quem.nome} · ${texto}` : texto), h("small", {}, detalhe)),
    figura ? h("img", { class: "figurinha-letreiro", src: `noticias/${figura}.webp`, alt: "" }) : null].filter(Boolean);
}

// O que se diz sobre uma casa no letreiro. De passagem, só de quem é (para ninguém achar que
// vai pagar); na chegada, também o preço ou o aluguel.
function sobreACasa(estado, casa, passando) {
  if (casa.especial) return !passando && casa.tipo === "descanso" && estado.pote ? ` · 💰 ${grana(estado.pote)} guardados aqui` : "";
  const imovel = estado.imoveis[casa.id];
  if (!imovel) return passando ? " · à venda" : ` · à venda por ${grana(estado.valor[casa.id].preco)}`;
  const dono = jogadorPorId(estado, imovel.dono);
  const obra = imovel.nivel ? `${nomeDaObra(casa, imovel.nivel)} ` : "casa ";
  const minha = dono && estado.eu && dono.id === estado.eu.id;
  const quem = minha ? `sua ${obra.trim().toLowerCase()}` : `${obra}de ${dono ? dono.nome : "?"}`;
  return ` · ${quem}${passando ? "" : ` · aluguel ${grana(imovel.aluguel)}`}`;
}

// Compra ou melhoria nova: a câmera vai até o bairro e a obra cresce.
function detectarObras(antes, agora, atraso) {
  if (!antes || antes.fase !== "jogando" || agora.fase !== "jogando" || document.visibilityState !== "visible") return;
  for (const [id, imovel] of Object.entries(agora.imoveis)) {
    const velho = antes.imoveis[id];
    let tipo = null;
    if (!velho) tipo = "compra";
    else if (velho.dono === imovel.dono && imovel.nivel > velho.nivel) tipo = "obra";
    else if (velho.dono === imovel.dono && imovel.nivel < velho.nivel) tipo = "desaba";
    if (!tipo) continue;
    if (app.passeio && app.passeio.chegaEm) atraso = Math.max(atraso, app.passeio.chegaEm - Date.now());
    const desde = Date.now() + atraso;
    const n = agora.noticia;
    const carta = n && n.carta && n.n !== (antes.noticia && antes.noticia.n) && n.bairros.includes(id) ? n.titulo : null;
    app.foco = { casa: app.cidade.tabuleiro.indexOf(id), tipo, nivel: imovel.nivel, anterior: velho ? velho.nivel : 0, jogador: imovel.dono, desde, ate: desde + FOCO_MS, carta };
    clearTimeout(app.focoTimer);
    if (atraso) setTimeout(ajustarCamera, atraso);
    app.focoTimer = setTimeout(() => desenhar(), atraso + FOCO_MS + 20);
    return;
  }
}

function botaoCamera() {
  return h("button", { class: "btn-camera", type: "button", "aria-pressed": String(app.camera),
    title: app.camera ? "Parar de aproximar o tabuleiro" : "Aproximar o tabuleiro e seguir as jogadas",
    onclick: () => {
      app.camera = !app.camera;
      guardado.gravar("rpi:camera", app.camera ? "1" : "0");
      desenhar();
    } }, app.camera ? "🔍 Zoom na ficha: ligado" : "🔍 Zoom na ficha: desligado");
}

// ------------------------------------------------------------ dinheiro voando

const semMovimento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function voo(texto, de, para, { duracao = 900, atraso = 0, classe = "" } = {}) {
  const el = h("span", { class: "voo " + classe, "aria-hidden": "true" }, texto);
  document.body.append(el);
  const meio = { x: (de.x + para.x) / 2, y: Math.min(de.y, para.y) - 60 - Math.random() * 40 };
  const anim = el.animate([
    { transform: `translate(${de.x}px, ${de.y}px) scale(.6) rotate(-10deg)`, opacity: 0 },
    { transform: `translate(${meio.x}px, ${meio.y}px) scale(1.25) rotate(8deg)`, opacity: 1, offset: 0.45 },
    { transform: `translate(${para.x}px, ${para.y}px) scale(.8) rotate(-4deg)`, opacity: 0.9, offset: 0.92 },
    { transform: `translate(${para.x}px, ${para.y}px) scale(.4)`, opacity: 0 },
  ], { duration: duracao, delay: atraso, easing: "cubic-bezier(.4,.1,.4,1)", fill: "both" });
  anim.onfinish = () => el.remove();
}

const centroDe = (el) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2 - 14, y: r.top + r.height / 2 - 14 };
};

// Notas de dinheiro saem do rosto de quem pagou o aluguel e vão para o do dono.
function voarNotas() {
  if (semMovimento()) return;
  const rostos = document.querySelectorAll(".resultado.aluguel .resultado-troca .avatar");
  if (rostos.length < 2) return;
  const de = centroDe(rostos[0]);
  const para = centroDe(rostos[rostos.length - 1]);
  for (let i = 0; i < 7; i++) voo(i % 3 === 2 ? "🪙" : "💵", de, para, { atraso: i * 120, duracao: 950 });
}

// Toda vez que o dinheiro de alguém muda, o valor sobe do saldo: vermelho com notas saindo
// quando paga, verde com moedas caindo quando recebe.
function mostrarDinheiro(antes, agora, atraso) {
  if (!antes || semMovimento() || document.visibilityState !== "visible") return;
  for (const j of agora.jogadores) {
    const velho = jogadorPorId(antes, j.id);
    if (!velho || velho.dinheiro == null || j.dinheiro == null || velho.dinheiro === j.dinheiro) continue;
    const diferenca = j.dinheiro - velho.dinheiro;
    setTimeout(() => {
      for (const alvo of document.querySelectorAll(`[data-dinheiro="${j.id}"]`)) {
        if (!alvo.offsetParent) continue;
        const r = alvo.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight) continue;
        const ponto = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        const rotulo = h("span", { class: "voo valor-voo " + (diferenca > 0 ? "ganho" : "perda"), "aria-hidden": "true" },
          `${diferenca > 0 ? "+" : "−"}${grana(Math.abs(diferenca))}`);
        document.body.append(rotulo);
        const largura = rotulo.offsetWidth;
        const altura = rotulo.offsetHeight;
        // O valor aparece ao lado do saldo, na mesma linha, e sobe só um pouquinho:
        // no placar, não pode parecer que é de outra pessoa.
        const x = Math.max(8, r.left - largura - 6 < 8 ? Math.min(innerWidth - largura - 8, r.right + 6) : r.left - largura - 6);
        const y = ponto.y - altura / 2;
        rotulo.animate([
          { transform: `translate(${x + 12}px, ${y}px) scale(.6)`, opacity: 0 },
          { transform: `translate(${x}px, ${y}px) scale(1.12)`, opacity: 1, offset: 0.15 },
          { transform: `translate(${x}px, ${y - 4}px) scale(1)`, opacity: 1, offset: 0.8 },
          { transform: `translate(${x}px, ${y - 14}px) scale(.95)`, opacity: 0 },
        ], { duration: 2200, easing: "ease-out", fill: "both" }).onfinish = () => rotulo.remove();
        const n = Math.min(6, 2 + Math.round(Math.abs(diferenca) / 60));
        for (let i = 0; i < n; i++) {
          const longe = { x: ponto.x - 14 + (Math.random() * 120 - 60), y: ponto.y - 14 + (diferenca > 0 ? -90 : -70) - Math.random() * 40 };
          const perto = { x: ponto.x - 14, y: ponto.y - 14 };
          if (diferenca > 0) voo("🪙", longe, perto, { atraso: i * 110, duracao: 800 });
          else voo("💸", perto, longe, { atraso: i * 110, duracao: 850 });
        }
        alvo.classList.remove("pulsa-ganho", "pulsa-perda");
        void alvo.offsetWidth;
        alvo.classList.add(diferenca > 0 ? "pulsa-ganho" : "pulsa-perda");
      }
    }, atraso);
  }
}

// ------------------------------------------------------------ regiões

// Cada região (grupo de bairros) com o dono de cada bairro e quem tem a região inteira.
function regioes(estado) {
  return app.cidade.grupos.map((grupo) => {
    const bairros = app.cidade.bairros.filter((b) => b.grupo === grupo.id).map((b) => {
      const imovel = estado.imoveis[b.id];
      return { bairro: b, dono: imovel ? jogadorPorId(estado, imovel.dono) : null };
    });
    const contagem = new Map();
    for (const { dono } of bairros) if (dono) contagem.set(dono, (contagem.get(dono) || 0) + 1);
    const donos = [...contagem.keys()];
    const completo = donos.find((j) => contagem.get(j) === bairros.length) || null;
    return {
      grupo, bairros, completo,
      maioria: donos.filter((j) => j !== completo && contagem.get(j) >= app.cidade.bairros_para_melhorar),
      vendidos: bairros.filter((b) => b.dono).length,
    };
  });
}

function resumoRegiao(r) {
  if (r.completo) return `⭐ ${r.completo.nome} tem a região inteira: cobra o dobro de aluguel`;
  if (r.maioria.length) return `${listaNomes(r.maioria.map((j) => j.nome))} pode melhorar antes dos dados`;
  if (!r.vendidos) return "Tudo à venda";
  return `${r.vendidos} de ${r.bairros.length} vendidos`;
}

function painelRegioes(estado) {
  if (estado.fase !== "jogando") return null;
  const lista = regioes(estado);
  const completas = lista.filter((r) => r.completo).length;
  return h("details", { class: "painel donos-regioes", open: app.regioesAbertas,
    ontoggle: (ev) => { app.regioesAbertas = ev.currentTarget.open; } },
    h("summary", {}, h("h2", {}, "Quem é dono de cada região"),
      h("small", {}, completas ? `⭐ ${completas} completa${completas > 1 ? "s" : ""}` : `${lista.reduce((n, r) => n + r.vendidos, 0)} de ${app.cidade.bairros.length} vendidos`)),
    h("ul", { class: "lista-regioes" }, lista.map((r) =>
      h("li", { class: r.completo ? "completa" : "", vars: { "--grupo": r.grupo.cor } },
        h("div", { class: "regiao-cab" },
          h("strong", {}, r.grupo.nome),
          h("small", {}, resumoRegiao(r))),
        h("div", { class: "regiao-bairros" }, r.bairros.map(({ bairro, dono }) =>
          h("span", { class: "regiao-bairro" + (dono ? " vendido" : ""), vars: dono ? { "--dono": dono.cor } : {},
            title: dono ? `${bairro.nome}: ${dono.nome}` : `${bairro.nome}: à venda` },
            dono ? avatar(dono.personagem, "mini") : h("span", { class: "avatar mini vazio", "aria-hidden": "true" }),
            h("span", { class: "regiao-nome" }, bairro.curto),
            h("small", {}, dono ? dono.nome : "à venda"))))))));
}

// ------------------------------------------------------------ tabuleiro

function tabuleiro(estado) {
  const cidade = app.cidade;
  const lance = estado.lance;
  const noticia = estado.noticia;
  const passeio = passeioDe(estado);
  const agora = destaque(estado);
  const noticiaNova = noticia && (passeio ? false : agora ? agora.noticia === noticia.n : noticia.n !== app.vistos.noticia);
  const fichas = {};
  for (const j of estado.jogadores) {
    const pos = j.posicao == null ? null : posicaoNaTela(estado, j);
    if (pos != null) (fichas[pos] ||= []).push(j);
  }
  const completas = {};
  for (const r of regioes(estado)) if (r.completo) completas[r.grupo.id] = r.completo;
  const foco = app.foco && Date.now() < app.foco.ate ? app.foco : null;
  const casas = cidade.casas.map((casa, i) => {
    const [linha, coluna] = lugar(i);
    const classes = ["casa"];
    const vars = {};
    let conteudo;
    let rotulo = casa.nome;
    if (casa.especial) {
      classes.push("especial", casa.tipo);
      conteudo = [h("span", { class: "icone-casa", "aria-hidden": "true" }, ICONES[casa.tipo] || "•"), h("span", { class: "nome-casa" }, casa.curto)];
      if (casa.tipo === "descanso" && estado.pote) {
        conteudo.push(h("span", { class: "pote" }, `💰 ${grana(estado.pote)}`));
        rotulo += `, ${grana(estado.pote)} acumulados`;
      }
    } else {
      const imovel = estado.imoveis[casa.id];
      const valor = estado.valor[casa.id];
      const dono = imovel ? jogadorPorId(estado, imovel.dono) : null;
      vars["--grupo"] = cidade.grupo[casa.grupo].cor;
      if (imovel) {
        classes.push("comprada");
        vars["--dono"] = dono ? dono.cor : "#888";
        if (dono) rotulo += `, de ${dono.nome}`;
      }
      if (completas[casa.grupo]) classes.push("regiao-completa");
      if (dono) {
        if ((fichas[i] || []).some((j) => j.id === dono.id)) classes.push("dono-aqui");
      }
      conteudo = [
        h("span", { class: "faixa", "aria-hidden": "true" }, completas[casa.grupo] ? h("span", { class: "estrela" }, "★") : null),
        dono ? avatar(dono.personagem, "selo-dono") : null,
        valor.pct !== 100 ? h("span", { class: "seta " + (valor.pct > 100 ? "sobe" : "desce") }, valor.pct > 100 ? "▲" : "▼") : null,
        h("span", { class: "nome-casa" }, casa.curto),
        imovel ? h("span", { class: "preco-casa aluguel-casa", title: "aluguel" }, `💰${grana(imovel.aluguel)}`)
          : h("span", { class: "preco-casa", title: "preço" }, grana(valor.preco)),
        foco && foco.casa === i && foco.tipo === "obra" && foco.anterior ? desenhoObra(casa, foco.anterior, "obra-casa obra-antiga") : null,
        foco && foco.casa === i && foco.tipo === "desaba" ? desenhoObra(casa, foco.anterior, "obra-casa obra-caindo") : null,
        imovel && imovel.nivel ? desenhoObra(casa, imovel.nivel, "obra-casa") : null,
        foco && foco.casa === i ? h("span", { class: "brilhos", "aria-hidden": "true" },
          ({ obra: ["✨", "🔨", "✨"], desaba: ["💥", "🧱", "💨"] }[foco.tipo] || ["🔑", "✨", "⭐"]).map((e) => h("i", {}, e))) : null,
        imovel && imovel.nivel ? h("span", { class: "niveis", "aria-label": `${nomeDaObra(casa, imovel.nivel)}, ${imovel.nivel} de 3` },
          [1, 2, 3].map((n) => h("i", { class: n <= imovel.nivel ? "feito" : "" }))) : null,
      ];
      if (imovel && imovel.nivel) {
        classes.push("construida", `nivel-${imovel.nivel}`);
        rotulo += `, ${nomeDaObra(casa, imovel.nivel)}`;
      }
      if (foco && foco.casa === i) {
        classes.push({ obra: "obra-nova", desaba: "desabou" }[foco.tipo] || "compra-nova");
        vars["--ja"] = `${foco.desde - Date.now()}ms`;
      }
      if (noticiaNova && noticia.bairros.includes(casa.id) && noticia.bairros.length < cidade.bairros.length) classes.push("noticiada");
    }
    const final = lance ? lance.final ?? lance.para : null;
    if (final === i && !passeio) classes.push("chegou");
    // Durante a caminhada, a casa onde a ficha vai parar fica marcada desde o primeiro passo.
    if (passeio && (passeio.extra && passeio.k < passeio.passos ? lance.para : final) === i) classes.push("destino");
    if (agora && final === i) classes.push("pousou");
    const quem = fichas[i] || [];
    const aviso = !estado.exemplo && avisoAtivo();
    const vendida = aviso && aviso.venda && aviso.venda.bairros.some((b) => b.bairro === casa.id) ? jogadorPorId(estado, aviso.venda.jogador) : null;
    if (vendida) {
      classes.push("vendida-banco");
      vars["--ja"] = `${aviso.desde - Date.now()}ms`;
      vars["--dono-antigo"] = vendida.cor;
    }
    return h("button", { class: classes.join(" "), type: "button", style: `grid-row:${linha};grid-column:${coluna}`, vars,
      "data-casa": i,
      "data-dono": !casa.especial && estado.imoveis[casa.id] ? estado.imoveis[casa.id].dono : null,
      "aria-label": `${rotulo}${quem.length ? ", aqui: " + listaNomes(quem.map((j) => j.nome)) : ""}`,
      onclick: () => abrirDetalhe(i) },
      conteudo,
      vendida ? [avatar(vendida.personagem, "selo-caindo"), h("span", { class: "carimbo-banco", "aria-hidden": "true" }, "🏦")] : null,
      quem.length ? h("span", { class: "fichas" + (quem.length > 2 ? " muitas" : "") }, quem.map((j) => {
        const ficha = avatar(j.personagem, "ficha" + (passeio && passeio.jogador === j.id ? " andando" : ""));
        ficha.dataset.jogador = j.id;
        ficha.title = j.nome;
        return ficha;
      })) : null);
  });
  const tab = h("div", { class: "tabuleiro", role: "group", "aria-label": `Tabuleiro de ${cidade.cidade}` }, casas, centroTabuleiro(estado));
  if (estado.exemplo) return tab;
  // Começa onde a câmera estava; ajustarCamera() a leva, deslizando, para o alvo de agora.
  if (app.cameraAtual) tab.style.transform = app.cameraAtual;
  return h("div", { class: "tab-camera" },
    h("div", { class: "camera" + (app.cameraAtual ? " zoom" : "") }, tab, h("div", { class: "letreiro", role: "status" })),
    estado.fase === "jogando" ? botaoCamera() : null);
}

// Os dados do último lance, com o nome de quem jogou. Quando a vez já passou, ficam apagados.
function dados(estado) {
  const lance = estado.lance;
  if (!lance) return null;
  const quem = jogadorPorId(estado, lance.jogador);
  const novo = lance.n !== app.vistos.lance;
  const passeio = passeioDe(estado);
  const antigo = !passeio && !destaque(estado) && estado.etapa === "rolar" && lance.jogador !== estado.vez;
  const destino = app.cidade.casas[lance.final ?? lance.para];
  const nome = quem ? quem.nome : "Alguém";
  const iguais = lance.dados[0] === lance.dados[1];
  const extras = [lance.salario ? `passou pela Saída: +${grana(app.cidade.regras.salario)}` : "",
    lance.dupla ? "🎲🎲 dados iguais: joga de novo!" : iguais ? "iguais de novo, mas a vez extra é uma só" : ""].filter(Boolean);
  return h("div", { class: "lance" + (antigo ? " antigo" : ""), "aria-label": `${nome} tirou ${lance.dados[0]} e ${lance.dados[1]}` },
    h("div", { class: "dados" + (lance.dupla ? " dupla" : "") }, lance.dados.map((d) => h("span", { class: "dado" + (novo ? " rolou" : "") + (lance.dupla ? " iguais" : "") }, d)),
      lance.dupla ? h("span", { class: "selo-dupla" }, "×2") : null),
    h("p", { class: "quem-jogou" },
      quem ? avatar(quem.personagem, "mini") : null,
      h("span", {}, `${nome} tirou ${lance.dados[0]} + ${lance.dados[1]}`,
        h("small", {}, passeio ? "andando…" : [`→ ${destino.nome}`, ...extras].join(" · ")))));
}

// O que aconteceu na chegada: aluguel (de quem para quem) ou IPTU. Grande logo depois da chegada.
function resultadoDoLance(estado) {
  const lance = estado.lance;
  const r = lance && lance.resultado;
  if (!r || passeioDe(estado)) return null;
  const agora = destaque(estado);
  if (!agora && lance.jogador === estado.vez) return null;
  if (!agora && estado.etapa !== "rolar") return null;
  const quem = jogadorPorId(estado, lance.jogador);
  // Grande logo depois da chegada; depois, uma faixa compacta que divide o centro com a notícia.
  const classe = "resultado " + r.tipo + (agora ? " estouro" : " compacto");
  const vars = agora ? { "--ja": `-${agora.decorrido}ms` } : {};
  if (r.tipo === "aluguel") {
    const dono = jogadorPorId(estado, r.dono);
    const bairro = app.cidade.bairro[r.bairro];
    return h("div", { class: classe, vars, role: "status" },
      h("p", { class: "resultado-titulo" }, "💸 Aluguel!"),
      h("div", { class: "resultado-troca" },
        quem ? avatar(quem.personagem, "grande") : null,
        h("strong", { class: "resultado-valor" }, grana(r.valor), h("span", { "aria-hidden": "true" }, " →")),
        dono ? avatar(dono.personagem, "grande") : null),
      h("p", { class: "resultado-texto" }, `${quem ? quem.nome : "?"} → ${dono ? dono.nome : "?"} · ${bairro ? bairro.curto || bairro.nome : ""}`));
  }
  if (r.tipo === "iptu") {
    return h("div", { class: classe, vars, role: "status" },
      h("p", { class: "resultado-titulo" }, "🧾 Imposto da cidade"),
      h("div", { class: "resultado-troca" }, quem ? avatar(quem.personagem, "grande") : null, h("strong", { class: "resultado-valor" }, grana(r.valor))),
      h("p", { class: "resultado-texto" }, "Vai para a Represa 🌳"));
  }
  const simples = (titulo, valor, texto, bom = true) => h("div", { class: classe + (bom ? " bom" : ""), vars, role: "status" },
    h("p", { class: "resultado-titulo" }, titulo),
    h("div", { class: "resultado-troca" }, quem ? avatar(quem.personagem, "grande") : null, valor ? h("strong", { class: "resultado-valor" }, valor) : null),
    h("p", { class: "resultado-texto" }, texto));
  const nome = quem ? quem.nome : "?";
  if (r.tipo === "vale") {
    const dono = jogadorPorId(estado, r.dono);
    return simples("🎟️ Vale-aluguel!", grana(r.valor), `Não pagou a ${dono ? dono.nome : "?"}`);
  }
  if (r.tipo === "isencao") return simples("🎟️ Isento do IPTU", grana(r.valor), "Usou a carta de isenção");
  if (r.tipo === "recurso") {
    return r.ganhou ? simples("🎲 Deu sorte!", null, "Arriscou e não pagou")
      : simples("🎲 Não deu", grana(r.valor), "Arriscou e pagou o dobro", false);
  }
  if (r.tipo === "sem_dinheiro") {
    const bairro = app.cidade.bairro[r.bairro];
    return simples("😕 Faltou dinheiro", grana(r.valor), `Não deu para ${bairro ? bairro.curto || bairro.nome : "o bairro"}`, false);
  }
  if (r.tipo === "pote") return simples("💰 Bolada da Represa!", `+${grana(r.valor)}`, `${nome} levou tudo!`);
  return null;
}

function cartaoNoticia(estado) {
  const n = estado.noticia;
  if (!n) return null;
  const passeio = passeioDe(estado);
  if (passeio && passeio.noticia === n.n && !(n.carta && passeio.k >= passeio.passos)) return null;
  const agora = destaque(estado);
  const nova = agora ? agora.noticia === n.n : n.n !== app.vistos.noticia;
  return h("div", { class: `cartao-noticia ${n.bom ? "bom" : "ruim"}${n.carta ? " carta" : ""}${nova ? " novo" : ""}${n.figura ? " com-figura" : ""}` },
    n.figura ? h("img", { class: "figurinha", src: `noticias/${n.figura}.webp`, alt: "", width: 512, height: 512, decoding: "async" }) : null,
    h("div", { class: "noticia-textos" },
      h("p", { class: "etiqueta" }, n.carta ? "🎴 Imprevisto" : `📰 Notícia · rodada ${n.rodada}`),
      h("strong", {}, n.titulo),
      h("p", {}, n.texto),
      n.detalhe ? h("p", { class: "efeito" }, n.detalhe) : null));
}

function centroTabuleiro(estado) {
  const aviso = !estado.exemplo && avisoAtivo();
  if (aviso) return centroAviso(estado, aviso);
  if (estado.exemplo) {
    return h("div", { class: "centro-tab exemplo-centro" },
      h("p", { class: "rodada" }, "Exemplo de uma jogada"),
      h("div", { class: "dados exemplo-dados" }),
      h("p", { class: "exemplo-narra" }, "🎲"),
      h("p", { class: "exemplo-dica" }, "Toque numa casa para ver o que ela faz 👆"));
  }
  const vez = estado.vez ? jogadorPorId(estado, estado.vez) : null;
  let titulo;
  if (estado.fase === "final") titulo = h("p", { class: "vez-de" }, "Fim de jogo!");
  else if (estado.fase === "espera") titulo = h("p", { class: "vez-de" }, app.cidade.jogo);
  else if (vez) {
    const andando = passeioDe(estado);
    const decidindo = andando ? "" : estado.etapa === "comprar" ? "decidindo a compra" : estado.etapa === "melhorar" ? "decidindo se constrói" : "";
    titulo = h("p", { class: "vez-de" }, avatar(vez.personagem, "grande"), h("span", {}, `Vez de ${vez.nome}`, decidindo ? h("small", {}, decidindo) : null));
  }
  const resultado = resultadoDoLance(estado);
  return h("div", { class: "centro-tab" + (estado.fase !== "jogando" ? " livre" : "") + (resultado && resultado.classList.contains("estouro") ? " com-estouro" : "") },
    estado.exemplo ? null : postalDoTabuleiro(),
    estado.fase === "jogando" ? h("p", { class: "rodada" }, `Rodada ${estado.rodada} de ${estado.config.rodadas}`) : null,
    titulo,
    dados(estado),
    resultado,
    resultado && resultado.classList.contains("estouro") ? null : cartaoNoticia(estado));
}

function abrirDetalhe(i) {
  // Na página inicial não há partida: vale o tabuleiro de exemplo.
  const estado = app.estado || app.exemploEstado;
  const casa = app.cidade.casas[i];
  fecharModal();
  let corpo;
  if (casa.especial) {
    corpo = [h("h2", {}, `${ICONES[casa.tipo] || ""} ${casa.nome}`), h("p", {}, casa.descricao)];
    if (casa.tipo === "inicio") corpo.push(h("p", { class: "nota" }, `Salário: ${grana(app.cidade.regras.salario)}`));
    if (casa.tipo === "imposto") corpo.push(h("p", { class: "nota" }, `Imposto da cidade. Quem cai aqui escolhe: pagar pelos bairros (${grana(app.cidade.regras.imposto_por_bairro)} por bairro e ${grana(app.cidade.regras.imposto_por_melhoria)} por construção), pagar 10% de tudo que tem, ou arriscar: ou não paga nada, ou paga o dobro.`));
    if (casa.tipo === "descanso") corpo.push(
      h("p", { class: "caminho-dinheiro claro" }, h("span", {}, "🧾 Imposto"), h("i", {}, "→"), h("span", {}, "💰 guardado"), h("i", {}, "→"), h("span", {}, "🎉 quem parar leva")),
      h("p", { class: "nota" }, `💰 Guardado agora: ${grana(estado.pote || 0)}`));
    if (casa.tipo === "carta") corpo.push(h("p", { class: "nota" }, "As cartas podem dar ou tirar dinheiro, mandar andar, cobrar de todos ou dar um vale-aluguel e uma isenção de IPTU para guardar."));
  } else {
    const imovel = estado.imoveis[casa.id];
    const valor = estado.valor[casa.id];
    const dono = imovel ? jogadorPorId(estado, imovel.dono) : null;
    const grupo = app.cidade.grupo[casa.grupo];
    const doGrupo = app.cidade.bairros.filter((b) => b.grupo === casa.grupo).map((b) => b.nome);
    const base = Math.round(casa.aluguel * valor.pct / 100);
    corpo = [
      h("p", { class: "etiqueta" }, `Grupo ${grupo.nome}`),
      h("h2", {}, casa.nome),
      h("p", { class: "nota" }, casa.descricao),
      h("div", { class: "oferta", vars: { "--grupo": grupo.cor } }, h("dl", {},
        h("dt", {}, "Dono"), h("dd", {}, dono ? dono.nome : "À venda"),
        h("dt", {}, "Valor hoje"), h("dd", {}, `${grana(valor.preco)}${valor.pct !== 100 ? ` (${valor.pct > 100 ? "+" : ""}${valor.pct - 100}%)` : ""}`),
        h("dt", {}, imovel ? "Aluguel agora" : "Aluguel"), h("dd", {}, grana(imovel ? imovel.aluguel : base)),
        h("dt", {}, "Cada construção"), h("dd", {}, grana(casa.melhoria)))),
      evolucao(casa, imovel ? imovel.nivel : 0, base, dono),
      h("p", { class: "nota" }, `Quem tem ${listaNomes(doGrupo)} cobra o dobro de aluguel nos bairros ainda sem construção.`),
    ];
  }
  abrirModal(h("div", { class: "modal-caixa detalhe-caixa", vars: casa.especial ? {} : { "--grupo": app.cidade.grupo[casa.grupo].cor } },
    corpo, h("button", { class: "btn", onclick: fecharModal }, "Fechar")));
}

// As três construções do bairro, com a atual em destaque e o aluguel de cada etapa.
function evolucao(bairro, nivel, base, dono) {
  const mult = app.cidade.regras.multiplicador_aluguel;
  return h("div", { class: "evolucao", vars: dono ? { "--dono": dono.cor } : {} },
    h("p", { class: "etiqueta" }, nivel ? `Construído: ${nomeDaObra(bairro, nivel)}` : "Construções possíveis"),
    h("ol", {}, [1, 2, 3].map((n) => h("li", { class: n === nivel ? "atual" : n < nivel ? "feita" : "" },
      desenhoObra(bairro, n),
      h("strong", {}, nomeDaObra(bairro, n)),
      h("small", {}, `aluguel ${grana(base * mult[n])}`)))));
}

// ------------------------------------------------------------ peças visuais

function abrirModal(caixa) {
  fecharModal();
  const fundo = h("div", { class: "modal", id: "modal", role: "dialog", "aria-modal": "true",
    onclick: (ev) => { if (ev.target.id === "modal") fecharModal(); } }, caixa);
  document.body.append(fundo);
  (caixa.querySelector("input,select,button") || caixa).focus();
}

function fecharModal() {
  document.getElementById("modal")?.remove();
}

document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") fecharModal();
});

// ------------------------------------------------------------ álbum de cartões-postais

function fotoDoLugar(lugar, classe = "foto") {
  return h("img", { class: classe, src: `lugares/${lugar.id}.webp`, width: 1280, height: 853, decoding: "async",
    alt: `${lugar.nome}, em Rio Preto, como uma maquete de brinquedo` });
}

function fonteCurta(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

// Fotos que se revezam com fusão. O elemento sobrevive às renderizações: quem o usa só o reanexa.
function criarCarrossel(classe, intervalo, legenda) {
  const lugares = app.cidade.lugares || [];
  const fotos = h("div", { class: "fotos" });
  const texto = h("div", { class: "legenda" });
  const el = h("div", { class: "carrossel " + classe }, fotos, texto);
  let relogio = null;
  el.atual = 0;
  el.mostrar = (i) => {
    if (!lugares.length) return;
    el.atual = (i + lugares.length) % lugares.length;
    const lugar = lugares[el.atual];
    const nova = fotoDoLugar(lugar);
    nova.addEventListener("load", () => {
      nova.classList.add("visivel");
      setTimeout(() => { for (const velha of fotos.querySelectorAll(".foto")) if (velha !== nova) velha.remove(); }, 1300);
    }, { once: true });
    fotos.append(nova);
    texto.replaceChildren(...legenda(lugar, el).filter(Boolean));
    new Image().src = `lugares/${lugares[(el.atual + 1) % lugares.length].id}.webp`;
    el.ligar(true);
  };
  el.ligar = (reiniciar) => {
    if (relogio && !reiniciar) return el;
    clearTimeout(relogio);
    relogio = setTimeout(() => {
      relogio = null;
      if (el.isConnected && !document.getElementById("modal")) el.mostrar(el.atual + 1);
      else if (el.isConnected) el.ligar();
    }, intervalo);
    return el;
  };
  el.mostrar(Math.floor(Date.now() / intervalo));
  return el;
}

function postalDoTabuleiro() {
  if (!app.cidade.lugares?.length) return null;
  app.postal ||= criarCarrossel("postal", 20000, (lugar, el) => [
    h("button", { class: "legenda-botao", type: "button", title: "Abrir o álbum de Rio Preto", onclick: () => abrirAlbum(el.atual) },
      h("strong", {}, `📍 ${lugar.nome}`), h("small", {}, lugar.local)),
    h("p", { class: "texto-lugar" }, lugar.texto),
  ]);
  return app.postal.ligar();
}

function albumDaCapa() {
  return criarCarrossel("album-capa", 8000, (lugar, el) => [
    h("p", { class: "etiqueta" }, `Álbum de Rio Preto · ${el.atual + 1} de ${app.cidade.lugares.length}`),
    h("h2", {}, lugar.nome),
    h("p", { class: "local" }, `📍 ${lugar.local}`),
    h("p", { class: "texto-lugar" }, lugar.texto),
    noJogo(lugar),
    h("div", { class: "album-controles" },
      h("button", { class: "btn icone", type: "button", "aria-label": "Lugar anterior", onclick: () => el.mostrar(el.atual - 1) }, "‹"),
      h("div", { class: "pontos" }, app.cidade.lugares.map((l, i) =>
        h("button", { type: "button", class: i === el.atual ? "atual" : "", "aria-label": l.nome, onclick: () => el.mostrar(i) }))),
      h("button", { class: "btn icone", type: "button", "aria-label": "Próximo lugar", onclick: () => el.mostrar(el.atual + 1) }, "›"),
      h("button", { class: "btn", type: "button", onclick: () => abrirAlbum(el.atual) }, "Abrir o álbum")),
  ]);
}

// Lugares que também são casas do tabuleiro contam o que fazem no jogo.
function noJogo(lugar) {
  if (lugar.id !== "represa") return null;
  return h("p", { class: "no-jogo" }, "🎲 No jogo: é o cofrinho da cidade. Quem parar lá leva o dinheiro do imposto!");
}

function abrirAlbum(i) {
  const lugares = app.cidade.lugares;
  const n = (i + lugares.length) % lugares.length;
  const lugar = lugares[n];
  const caixa = h("div", { class: "modal-caixa album-caixa", "aria-label": `Álbum de Rio Preto: ${lugar.nome}`, tabindex: "-1",
    onkeydown: (ev) => {
      if (ev.key === "ArrowLeft") abrirAlbum(n - 1);
      if (ev.key === "ArrowRight") abrirAlbum(n + 1);
    } },
    h("figure", {}, fotoDoLugar(lugar, "foto-album")),
    h("p", { class: "etiqueta" }, `Álbum de Rio Preto · ${n + 1} de ${lugares.length}`),
    h("h2", {}, lugar.nome),
    h("p", { class: "local" }, `📍 ${lugar.local}`),
    h("p", {}, lugar.texto),
    noJogo(lugar),
    h("p", { class: "nota fontes" }, "Fontes: ", lugar.fontes.map((url, k) =>
      [k ? " · " : "", h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, fonteCurta(url))])),
    h("div", { class: "album-controles" },
      h("button", { class: "btn icone", type: "button", "aria-label": "Lugar anterior", onclick: () => abrirAlbum(n - 1) }, "‹"),
      h("button", { class: "btn", type: "button", onclick: fecharModal }, "Fechar"),
      h("button", { class: "btn icone", type: "button", "aria-label": "Próximo lugar", onclick: () => abrirAlbum(n + 1) }, "›")));
  abrirModal(caixa);
  caixa.focus();
}

function svgQr(texto) {
  if (typeof qrcode !== "function") return h("p", { class: "nota" }, "QR Code indisponível.");
  const qr = qrcode(0, "M");
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  const margem = 2;
  let caminho = "";
  for (let l = 0; l < n; l++) {
    for (let c = 0; c < n; c++) if (qr.isDark(l, c)) caminho += `M${c + margem} ${l + margem}h1v1h-1z`;
  }
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${n + margem * 2} ${n + margem * 2}`);
  svg.setAttribute("class", "qr");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "QR Code para entrar na sala");
  const fundo = document.createElementNS(ns, "rect");
  fundo.setAttribute("width", "100%");
  fundo.setAttribute("height", "100%");
  fundo.setAttribute("fill", "#fff");
  const desenho = document.createElementNS(ns, "path");
  desenho.setAttribute("d", caminho);
  desenho.setAttribute("fill", "#111");
  svg.append(fundo, desenho);
  return svg;
}

function linkSala() {
  return `${location.origin}${location.pathname}?sala=${app.codigo}`;
}

function painelRanking(estado, titulo = "Quem tem mais") {
  const meuId = estado.eu ? estado.eu.id : null;
  return h("section", { class: "painel placar ranking-imoveis" },
    h("h2", {}, titulo),
    estado.ranking.length
      ? h("ol", { class: "lista" }, estado.ranking.map((r) =>
        h("li", { class: (r.id === meuId ? "eu " : "") + (r.posicao === 1 ? "p1" : "") },
          h("span", { class: "pos" }, `${r.posicao}º`),
          h("span", { class: "nome" }, avatar(r.personagem, "mini"), r.nome, estado.vez === r.id ? " 🎲" : "",
            ((jogadorPorId(estado, r.id) || {}).cartas || []).map((c) => h("span", { class: "guardada", title: GUARDADAS[c] || c }, " 🎟️"))),
          h("span", { class: "pts", "data-dinheiro": r.id }, grana(r.patrimonio), h("small", {}, `${grana(r.dinheiro)} · ${r.bairros} ${r.bairros === 1 ? "bairro" : "bairros"}`)))))
      : h("p", { class: "nota" }, "A partida ainda não começou."),
    estado.fase === "jogando" ? h("p", { class: "nota", style: "margin:8px 0 0" }, "Fortuna = dinheiro + bairros + construções. Quem tiver mais no fim, ganha!") : null);
}

function podio(estado) {
  const top = estado.ranking.filter((r) => r.posicao <= 3);
  const degraus = [1, 2, 3].map((pos) => {
    const quem = top.filter((r) => r.posicao === pos);
    if (!quem.length) return h("div", { class: `degrau p${pos}` });
    return h("div", { class: `degrau p${pos}` },
      h("div", { class: "bonecos" }, quem.map((r) => {
        const p = app.cidade.personagem[r.personagem];
        return p ? h("img", { src: `personagens/${p.id}.webp`, alt: p.nome, width: 240, height: 240, vars: { "--cor": p.cor } }) : null;
      })),
      h("p", { class: "quem" }, listaNomes(quem.map((r) => r.nome))),
      h("p", { class: "pts" }, grana(quem[0].patrimonio)),
      h("div", { class: "bloco" }, `${pos}º`));
  });
  const primeiros = estado.ranking.filter((r) => r.posicao === 1);
  return [
    primeiros.length
      ? h("p", { class: "campeao" }, primeiros.length === 1 ? `🏆 ${primeiros[0].nome} venceu!` : `🏆 Empate: ${listaNomes(primeiros.map((r) => r.nome))}!`)
      : null,
    h("div", { class: "podio", "aria-label": "Pódio" }, degraus),
  ];
}

function painelFeed(estado, titulo = "O que aconteceu") {
  const itens = estado.feed.slice().reverse();
  return h("section", { class: "painel feed-painel" },
    h("h2", {}, titulo),
    h("ul", { class: "feed" }, itens.map((item) => h("li", { class: "feed-" + item.tipo }, item.texto))));
}

// Como jogar em passos com imagem e uma frase curta; as regras completas ficam recolhidas.
function comoJogar() {
  const r = app.cidade.regras;
  const img = (src, alt = "") => h("img", { src, alt, width: 64, height: 64, loading: "lazy", decoding: "async" });
  const rosto = (id) => img(`personagens/${id}-rosto.webp`);
  const passos = [
    [h("span", { class: "passo-emoji" }, "🎲"), ["Na sua vez, toque em ", h("strong", {}, "Jogar os dados"), " e ande pelo tabuleiro. Saíram iguais (🎲🎲)? ", h("strong", {}, "Joga de novo!")]],
    [[img("construcoes/casas-1.webp"), h("span", { class: "etiqueta-preco" }, "R$ 110")], ["Caiu num bairro à venda? ", h("strong", {}, "Compre"), " e ele fica com o seu rosto."]],
    [[rosto("enzo"), h("span", { class: "passo-seta" }, "💵"), rosto("arlete")], ["Caiu no bairro de alguém? ", h("strong", {}, "Pague o aluguel"), " para o dono."]],
    [[img("construcoes/comercio-1.webp"), h("span", { class: "passo-seta" }, "→"), img("construcoes/comercio-3.webp")], ["Antes dos dados, ", h("strong", {}, "melhore um bairro seu!"), " Não precisa cair nele. Cada construção faz o aluguel subir."]],
    [h("span", { class: "passo-emoji" }, "⭐🏠🏠🏠"), ["Junte os ", h("strong", {}, "3 bairros da mesma cor"), ": o aluguel vale o dobro."]],
    [[h("span", { class: "passo-emoji" }, "🏆"), img("personagens/rafinha.webp")], ["No fim das rodadas, ", h("strong", {}, "ganha quem tiver mais"), ": dinheiro + bairros + construções."]],
  ];
  return h("section", { class: "painel como" },
    h("h2", {}, "Como jogar"),
    h("ol", { class: "passos" }, passos.map(([figura, frase], k) =>
      h("li", {}, h("span", { class: "passo-num" }, k + 1), h("span", { class: "passo-fig", "aria-hidden": "true" }, figura), h("span", { class: "passo-frase" }, frase)))),
    h("p", { class: "passo-extra" }, `Quem começa? Todos jogam os dados: quem tirar mais vai primeiro, e quem empatar joga de novo. Todo mundo começa com ${grana(r.dinheiro_inicial)} e ganha ${grana(r.salario)} ao passar pela 🏁 Saída. Se o dinheiro acabar, o banco compra seus bairros pela metade do preço, e ninguém sai do jogo.`),
    h("details", { class: "regras-completas" }, h("summary", {}, "Regras completas"),
      h("ol", {},
      h("li", {}, `Cada pessoa começa com ${grana(r.dinheiro_inicial)}. Para decidir a ordem, todos jogam os dados: quem tirar mais começa, o segundo maior vem depois, e assim por diante. Empatou? Só os empatados jogam de novo.`),
      h("li", {}, "Na sua vez, jogue os dois dados e ande pelo tabuleiro de Rio Preto. Dados iguais (🎲🎲)? Jogue mais uma vez (só uma vez extra por vez)."),
      h("li", {}, "Caiu num bairro à venda? Compre ou passe. Caiu no bairro de alguém? Pague o aluguel."),
      h("li", {}, `Antes de jogar os dados, você pode melhorar qualquer bairro seu, mesmo sem cair nele ou ter outros da mesma região: uma melhoria por vez, pagando a obra (até ${r.max_melhorias} por bairro). Também pode construir ao cair num bairro seu. Quem tem a região inteira cobra o dobro de aluguel nos bairros sem construção.`),
      h("li", {}, "Notícias da cidade valorizam ou desvalorizam bairros, ou mexem no seu bolso. Toda rodada sai uma notícia nova."),
      h("li", {}, "Negocie quando quiser: ofereça bairros e dinheiro em troca de bairros dos outros."),
      h("li", {}, `Passou pela Saída, recebe ${grana(r.salario)}. Ficou sem dinheiro? Seus bairros mais baratos vão para o banco, mas ninguém sai do jogo.`),
      h("li", {}, "No fim das rodadas vence quem tiver a maior fortuna: dinheiro, bairros e construções."))));
}

// As casas especiais com uma frase cada; a Represa ganha destaque e a ligação com o imposto.
function casasEspeciais() {
  const r = app.cidade.regras;
  const especial = (tipo) => app.cidade.especiais.find((e) => e.tipo === tipo);
  const cartao = (tipo, texto, figura) => h("li", { class: "especial-cartao " + tipo + (figura ? " com-figura" : "") },
    h("span", { class: "especial-icone", "aria-hidden": "true" }, ICONES[tipo]),
    h("strong", {}, especial(tipo).curto === "Imposto" ? "Imposto da cidade" : especial(tipo).curto),
    h("span", {}, texto),
    figura ? h("img", { class: "figurinha", src: `noticias/${figura}.webp`, alt: "", width: 512, height: 512, loading: "lazy", decoding: "async" }) : null);
  return h("section", { class: "painel especiais" },
    h("h2", {}, "As casas especiais"),
    h("ul", { class: "especiais-lista" },
      cartao("inicio", `Passou por aqui? Ganha ${grana(r.salario)} de salário!`),
      cartao("noticia", "Sai uma notícia da cidade: um bairro fica mais caro ▲ ou mais barato ▼, ou mexe no seu dinheiro. Tem até capivara invadindo terreno!", "capivara"),
      cartao("carta", "Tire uma carta surpresa: sorte, azar, andar ou voltar casas."),
      cartao("imposto", "Pague um imposto pelos seus bairros. Esse dinheiro vai para a Represa 🌳."),
      h("li", { class: "especial-cartao descanso destaque" },
        h("span", { class: "especial-icone", "aria-hidden": "true" }, "🌳"),
        h("strong", {}, "Represa: o cofrinho da cidade"),
        h("span", {}, "Todo imposto e toda multa das cartas ficam guardados aqui. Quem ", h("strong", {}, "parar na Represa leva tudo!"), " 💰"),
        h("span", { class: "caminho-dinheiro", "aria-label": "O imposto vai para a Represa e quem parar lá leva o dinheiro" },
          h("span", {}, "🧾 Imposto"), h("i", {}, "→"), h("span", {}, "💰 guardado"), h("i", {}, "→"), h("span", {}, "🎉 quem parar leva")))));
}

// Tabuleiro de exemplo com donos, construções, fichas e R$ 240 guardados na Represa.
function estadoExemplo() {
  const mult = app.cidade.regras.multiplicador_aluguel;
  const pessoas = [["salim", 1, 3], ["arlete", 2, null], ["rafinha", 3, null]];
  const jogadores = pessoas.map(([pid, id, posicao]) => {
    const p = app.cidade.personagem[pid];
    return { id, nome: p.nome, personagem: pid, cor: p.cor, posicao, dinheiro: 1000, ordem: id };
  });
  const donos = { "solo-sagrado": [2, 1], "jardim-nazare": [2, 2], "nova-esperanca": [2, 0], "boa-vista": [3, 3], "centro": [3, 1],
    "quinta-do-golfe": [3, 2], "santa-regina": [1, 2], "jardim-tarraf": [1, 1] };
  const imoveis = {};
  for (const [bid, [dono, nivel]] of Object.entries(donos)) {
    if (app.cidade.bairro[bid]) imoveis[bid] = { dono, nivel, aluguel: app.cidade.bairro[bid].aluguel * mult[nivel] };
  }
  return { exemplo: true, fase: "exemplo", jogadores, imoveis, pote: 240, lance: null, noticia: null, feed: [], propostas: [], ranking: [],
    valor: Object.fromEntries(app.cidade.bairros.map((b) => [b.id, { pct: 100, preco: b.preco }])), config: {} };
}

// Uma vez de exemplo, em loop: dados, a ficha anda, compra um bairro, depois para na Represa.
async function animarExemplo(caixa) {
  const minha = (app.exemploGeracao = (app.exemploGeracao || 0) + 1);
  const vivo = () => caixa.isConnected && minha === app.exemploGeracao;
  const PASSO = 420;
  const lento = semMovimento();
  while (vivo()) {
    const estado = estadoExemplo();
    app.exemploEstado = estado;
    caixa.replaceChildren(tabuleiro(estado));
    const narrar = (conteudo, classe = "") => {
      const el = caixa.querySelector(".exemplo-narra");
      if (el) { el.className = "exemplo-narra " + classe; el.replaceChildren(...[conteudo].flat()); }
    };
    const dados = (a, b) => caixa.querySelector(".exemplo-dados")?.replaceChildren(h("span", { class: "dado rolou" }, a), h("span", { class: "dado rolou" }, b));
    const andar = async (de, passos) => {
      const p = { jogador: 1, de, passos, extra: 0, k: 0 };
      for (let k = 0; k < passos && vivo(); k++) {
        p.k++;
        if (!lento) moverFicha(p);
        await esperar(PASSO);
      }
      if (lento) { p.k = passos; moverFicha(p); }
    };
    narrar([avatar("salim", "mini"), " Vez do Vovô Salim!"]);
    await esperar(1800); if (!vivo()) return;
    dados(1, 2);
    narrar("🎲 Tirou 1 + 2: anda 3 casas");
    await esperar(1300); if (!vivo()) return;
    await andar(3, 3); if (!vivo()) return;
    narrar("🏷️ Vila Itália está à venda!");
    await esperar(1700); if (!vivo()) return;
    const casa = caixa.querySelector('.casa[data-casa="6"]');
    if (casa) {
      casa.classList.add("comprada", "compra-nova");
      casa.style.setProperty("--dono", app.cidade.personagem.salim.cor);
      casa.style.setProperty("--ja", "0ms");
      casa.prepend(avatar("salim", "selo-dono"));
    }
    narrar("🔑 Comprou! Agora quem cair aqui paga aluguel para ele.", "boa");
    await esperar(2800); if (!vivo()) return;
    dados(4, 2);
    narrar("🎲 Tirou 4 + 2: anda 6 casas");
    await esperar(1300); if (!vivo()) return;
    await andar(6, 6); if (!vivo()) return;
    narrar("🌳 Parou na Represa, o cofrinho da cidade!");
    await esperar(1800); if (!vivo()) return;
    const represa = caixa.querySelector('.casa[data-casa="12"]');
    const narra = caixa.querySelector(".exemplo-narra");
    if (represa && narra && !lento) for (let k = 0; k < 6; k++) voo("🪙", centroDe(represa), centroDe(caixa.querySelector(".exemplo-dados") || narra), { atraso: k * 120, duracao: 900 });
    represa?.querySelector(".pote")?.remove();
    narrar("💰 Levou os R$ 240 do imposto guardados lá!", "boa");
    await esperar(3400); if (!vivo()) return;
    narrar("Depois é a vez do próximo… 🔁");
    await esperar(1600);
  }
}

// ------------------------------------------------------------ telas

// Enquanto a última jogada ainda é mostrada, a tela continua a de jogo.
function vista(estado) {
  if (estado && estado.fase === "final" && app.adiarFinal && Date.now() < app.adiarFinal) {
    return { ...estado, fase: "jogando", vez: null, etapa: "rolar", propostas: [], ultimaJogada: true,
      rodada: Math.min(estado.rodada, estado.config.rodadas) };
  }
  return estado;
}

function desenhar() {
  const estado = vista(app.estado);
  document.body.classList.toggle("telao", app.telao && Boolean(app.token));
  if (!estado || !app.cidade) return;
  if (app.token && estado.org) telaOrganizador(estado);
  else if (estado.eu) telaJogador(estado);
  else if (app.tela !== "entrar") telaEntrar(estado);
  ajustarCamera();
}

// Até esta largura, o organizador que também joga usa a tela de celular.
const telaEstreita = matchMedia("(max-width: 820px)");
telaEstreita.addEventListener?.("change", () => desenhar());

function trocarTela(nome, ...conteudo) {
  app.tela = nome;
  document.body.dataset.tela = nome;
  const rolagem = window.scrollY;
  $app.replaceChildren(...conteudo.flat().filter(Boolean));
  if (nome === app.telaAnterior) window.scrollTo(0, rolagem);
  app.telaAnterior = nome;
}

function telaInicio() {
  barraAuto(false);
  $topo.replaceChildren();
  const ultima = guardado.ler("rpi:ultima-sala");
  const nomeGuardado = guardado.ler("rpi:nome") || "";

  const formOrganizar = h("form", { class: "painel organizar", id: "organizar", onsubmit: async (ev) => {
    ev.preventDefault();
    const dadosForm = new FormData(ev.target);
    const botao = ev.target.querySelector("button[type=submit]");
    botao.disabled = true;
    try {
      const nome = String(dadosForm.get("nome") || "").trim();
      guardado.gravar("rpi:nome", nome);
      const personagem = guardado.ler("rpi:personagem") || undefined;
      const sala = await enviar("salas", { nome, joga: dadosForm.get("joga") === "on", personagem });
      guardado.gravar("rpi:org:" + sala.codigo, sala.token);
      guardado.gravar("rpi:ultima-sala", sala.codigo);
      location.href = "?sala=" + sala.codigo;
    } catch (erro) {
      avisar(erro.message, "erro");
      botao.disabled = false;
    }
  } },
    h("h2", {}, "📺 Vai organizar? Abra a sala na TV"),
    h("ol", { class: "passos-org" },
      h("li", {}, "Abra esta página na TV ou no computador."),
      h("li", {}, "Escreva seu nome e toque em ", h("strong", {}, "Abrir sala"), "."),
      h("li", {}, "Cada um lê o QR Code da TV com o celular."),
      h("li", {}, "Pouca gente? Toque em ", h("strong", {}, "🤖 Adicionar robô"), ": ele joga sozinho.")),
    h("label", {}, "Seu nome", h("input", { name: "nome", required: true, maxlength: 20, autocomplete: "nickname", value: nomeGuardado })),
    h("label", { class: "check" }, h("input", { type: "checkbox", name: "joga", checked: true }), "Eu também quero jogar"),
    h("p", { class: "rotulo" }, "Escolha quem você vai ser (se for jogar)"),
    seletorPersonagem(guardado.ler("rpi:personagem"), new Set(), (id) => guardado.gravar("rpi:personagem", id)),
    h("button", { class: "btn primario grande", type: "submit" }, "Abrir sala"));

  const formEntrar = h("form", { class: "entrar-rapido", onsubmit: (ev) => {
    ev.preventDefault();
    const codigo = String(new FormData(ev.target).get("codigo") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (codigo.length !== 4) return avisar("O código tem 4 letras ou números.", "erro");
    location.href = "?sala=" + codigo;
  } },
    h("label", { for: "codigo-sala" }, "🎟️ Tem um código? Digite aqui:"),
    h("div", { class: "entrar-linha" },
      h("input", { id: "codigo-sala", name: "codigo", required: true, maxlength: 4, autocomplete: "off", autocapitalize: "characters", class: "codigo-input", placeholder: "ABCD" }),
      h("button", { class: "btn primario", type: "submit" }, "Entrar")),
    h("small", {}, "O código aparece na TV de quem organiza (ou leia o QR Code com a câmera)."));

  const exemplo = h("div", { class: "tab-exemplo" });
  const personagens = ["salim", "arlete", "rafinha"].filter((id) => app.cidade.personagem[id]);
  trocarTela("inicio",
    h("div", { class: "pagina-inicial" },
      h("section", { class: "hero" },
        h("div", { class: "hero-rua", "aria-hidden": "true" },
          ["casas-2", "comercio-2", "predios-3", "escola-1", "hospital-2"].map((c) => h("img", { src: `construcoes/${c}.webp`, alt: "", width: 80, height: 80, decoding: "async" }))),
        h("div", { class: "hero-bonecos", "aria-hidden": "true" },
          personagens.map((id) => h("img", { src: `personagens/${id}.webp`, alt: "", width: 240, height: 240, decoding: "async", vars: { "--cor": app.cidade.personagem[id].cor } }))),
        h("h1", {}, "Compre bairros de Rio Preto e construa a sua cidade!"),
        h("p", { class: "hero-frase" }, "Cada um joga no celular e o tabuleiro aparece na TV. Quem tiver mais no fim, ganha! 🏆"),
        h("ul", { class: "hero-chips" }, h("li", {}, "👨‍👩‍👧 2 a 6 jogadores (ou robôs 🤖)"), h("li", {}, "⏱️ 30 a 60 min"), h("li", {}, "📱 sem cadastro")),
        formEntrar,
        h("a", { class: "btn grande", href: "#organizar" }, "📺 Vou organizar na TV"),
        ultima && guardado.ler("rpi:org:" + ultima)
          ? h("a", { class: "btn grande retomar", href: "?sala=" + ultima }, `↩️ Voltar para a sala ${ultima}`)
          : null),
      comoJogar(),
      h("section", { class: "painel tabuleiro-exemplo" },
        h("h2", {}, "O tabuleiro"),
        h("p", { class: "nota" }, "As casas coloridas são bairros. O rosto mostra o dono, e o desenho, o que ele já construiu."),
        exemplo),
      casasEspeciais(),
      formOrganizar,
      h("section", { class: "album-inicio" },
        h("h2", {}, "📸 Conheça Rio Preto: os lugares do jogo"),
        albumDaCapa())));
  animarExemplo(exemplo);
}

function telaSalaInexistente(mensagem, titulo) {
  app.geracao++;
  guardado.apagar("rpi:org:" + app.codigo);
  app.token = null;
  app.telao = false;
  document.body.classList.remove("telao", "offline");
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  fecharModal();
  document.getElementById("toast")?.classList.remove("mostrar");
  barraAuto(false);
  $topo.replaceChildren();
  const cabecalho = titulo || (mensagem && mensagem.includes("encerrada") ? "Sala encerrada" : "Sala não encontrada");
  trocarTela("inexistente",
    h("section", { class: "painel centro" },
      h("h1", {}, cabecalho),
      h("p", {}, mensagem || "Confira o código com quem está organizando."),
      h("a", { class: "btn primario", href: "./" }, "Voltar ao início")));
}

function telaEntrar(estado) {
  barraAuto(false);
  $topo.replaceChildren();
  const aberta = estado.fase !== "final";
  const ocupados = ocupadosNa(estado);
  const preferido = guardado.ler("rpi:personagem");
  app.escolha = preferido && !ocupados.has(preferido) ? preferido : app.cidade.personagens.map((p) => p.id).find((id) => !ocupados.has(id)) || null;
  const form = h("form", { class: "painel", onsubmit: async (ev) => {
    ev.preventDefault();
    const botao = ev.target.querySelector("button");
    botao.disabled = true;
    try {
      const nome = String(new FormData(ev.target).get("nome") || "").trim();
      guardado.gravar("rpi:nome", nome);
      app.tela = null;
      aplicar(await enviar(`salas/${app.codigo}/entrar`, { nome, personagem: app.escolha || undefined }));
    } catch (erro) {
      app.tela = "entrar";
      avisar(erro.message, "erro");
      botao.disabled = false;
    }
  } },
    h("label", {}, "Seu nome ou apelido", h("input", { name: "nome", required: true, maxlength: 20, autocomplete: "nickname", value: guardado.ler("rpi:nome") || "" })),
    h("p", { class: "rotulo" }, "Escolha seu personagem"),
    seletorPersonagem(app.escolha, ocupados, (id) => { app.escolha = id; guardado.gravar("rpi:personagem", id); }),
    h("button", { class: "btn primario", type: "submit", disabled: !aberta }, "Pedir para entrar"),
    aberta
      ? (estado.fase === "espera" ? null : h("p", { class: "nota" }, "A partida já começou. Se o organizador liberar, você entra com o dinheiro inicial."))
      : h("p", { class: "nota" }, "A partida terminou. Atualize a página quando o organizador abrir a próxima."));
  trocarTela("entrar",
    h("section", { class: "abertura centro" },
      h("p", { class: "etiqueta" }, `Sala ${estado.codigo}`),
      h("h1", {}, `Jogo de ${estado.organizador_nome}`),
      h("p", { class: "lead" }, `${estado.em_jogo} de ${estado.max_jogadores} jogadores. Sem senha: só o seu nome.`)),
    form);
}

// Painel de ação de quem joga: dados, compra, melhoria e propostas.
function painelAcao(estado) {
  const eu = estado.eu;
  if (!eu || !eu.na_partida || estado.fase !== "jogando") return null;
  const vez = jogadorPorId(estado, estado.vez);
  if (!minhaVez(estado)) {
    return h("div", { class: "vez-outro" }, h("p", {}, vez ? `Agora é a vez de ${vez.nome}. Enquanto isso, dá para negociar.` : ""));
  }
  const espera = esperaDaVez(estado);
  if (espera) {
    // A vez já é sua, mas a jogada anterior ainda está na tela: o botão acende quando todos tiverem visto.
    const deNovo = estado.lance && estado.lance.jogador === eu.id && estado.lance.dupla;
    return h("section", { class: "sua-vez esperando" + (deNovo ? " de-novo" : "") },
      h("h2", {}, deNovo ? "🎲🎲 Você joga de novo!" : "Sua vez já vem!"),
      h("p", { class: "nota" }, espera),
      h("button", { class: "btn enorme botao-dados", disabled: true }, "🎲 Jogar os dados"));
  }
  if (estado.etapa === "rolar") {
    const deNovo = estado.lance && estado.lance.jogador === eu.id && estado.lance.dupla;
    return h("section", { class: "sua-vez" + (deNovo ? " de-novo" : "") },
      h("h2", {}, deNovo ? "🎲🎲 Dados iguais! Jogue de novo" : "Sua vez!"),
      obrasAntesDosDados(estado),
      botaoDados());
  }
  const andando = passeioDe(estado);
  if (andando && andando.jogador === eu.id) {
    return h("p", { class: "andando-linha" }, `🎲 ${estado.lance.dados[0]} + ${estado.lance.dados[1]}: olhe sua ficha andando no tabuleiro!`);
  }
  if (estado.etapa === "iptu") return escolhaIptu(estado);
  const p = estado.pendente;
  const bairro = app.cidade.bairro[p.bairro];
  const grupo = app.cidade.grupo[bairro.grupo];
  const meuDinheiro = jogadorPorId(estado, eu.id).dinheiro;
  const comprar = estado.etapa === "comprar";
  const imovel = estado.imoveis[p.bairro];
  const valor = estado.valor[p.bairro];
  const base = Math.round(bairro.aluguel * valor.pct / 100);
  const mult = app.cidade.regras.multiplicador_aluguel;
  return h("section", { class: "sua-vez" },
    h("h2", {}, comprar ? "🏷️ Comprar este bairro?" : "🔨 Construir aqui?"),
    h("div", { class: "oferta", vars: { "--grupo": grupo.cor } },
      comprar ? null : h("div", { class: "obra-proxima" },
        imovel.nivel ? desenhoObra(bairro, imovel.nivel, "obra-antes") : null,
        imovel.nivel ? h("span", { "aria-hidden": "true" }, "→") : null,
        desenhoObra(bairro, imovel.nivel + 1, "obra-depois"),
        h("small", {}, `Construir: ${nomeDaObra(bairro, imovel.nivel + 1)}`)),
      h("p", { class: "etiqueta" }, grupo.nome),
      h("h3", {}, bairro.nome),
      h("p", { class: "ganho-compra" }, comprar
        ? `💰 Quem cair aqui te paga ${grana(base)}`
        : `💰 Quem cair aqui vai te pagar ${grana(base * mult[imovel.nivel + 1])} (hoje paga ${grana(imovel.aluguel)})`),
      comprar ? h("div", { class: "futuras-obras" },
        h("small", {}, "Depois dá para construir:"),
        h("div", {}, [1, 2, 3].map((n) => h("figure", {}, desenhoObra(bairro, n, "obra-futura"), h("figcaption", {}, nomeDaObra(bairro, n)))))) : null,
      h("dl", {},
        h("dt", {}, comprar ? "Preço" : "Custo da construção"), h("dd", {}, grana(p.valor)),
        h("dt", {}, "Seu dinheiro"), h("dd", {}, grana(meuDinheiro)),
        h("dt", {}, "Sobra"), h("dd", {}, grana(meuDinheiro - p.valor)))),
    h("div", { class: "acoes centro" },
      h("button", { class: "btn", onclick: () => { mostrarTabuleiro(); jogar("comprar"); } }, comprar ? `✅ Comprar por ${grana(p.valor)}` : `🔨 Construir por ${grana(p.valor)}`),
      h("button", { class: "btn secundario", onclick: () => jogar("passar") }, comprar ? "Não comprar" : "Agora não")));
}

// IPTU: três jeitos de pagar. O dinheiro fica na Represa para quem parar lá.
function escolhaIptu(estado) {
  const o = estado.pendente.opcoes;
  const opcao = (id, titulo, valor, texto) => h("button", { class: "btn opcao-iptu", onclick: () => { vibrar(30); mostrarTabuleiro(); jogar("iptu", { opcao: id }); } },
    h("strong", {}, titulo), valor ? h("span", { class: "valor" }, valor) : null, h("small", {}, texto));
  const melhor = o.imovel <= o.percentual ? "imovel" : "percentual";
  const selo = (id) => (melhor === id ? h("span", { class: "mais-barato" }, "✅ mais barato") : null);
  return h("section", { class: "sua-vez iptu" },
    h("h2", {}, "🧾 Imposto da cidade! Como você paga?"),
    h("div", { class: "opcoes-iptu" },
      opcao("imovel", ["🏠 Pelos seus bairros ", selo("imovel")], grana(o.imovel), `${grana(app.cidade.regras.imposto_por_bairro)} por bairro e ${grana(app.cidade.regras.imposto_por_melhoria)} por construção`),
      opcao("percentual", ["💼 Um pedacinho de tudo ", selo("percentual")], grana(o.percentual), "10% do seu dinheiro, bairros e construções"),
      opcao("recurso", "🎲 Arriscar", null, `cara ou coroa: ou não paga nada, ou paga o dobro (${grana(o.recurso)})`)),
    h("p", { class: "nota" }, "Esse dinheiro fica guardado na Represa 🌳: quem parar lá leva tudo."));
}

// Uma melhoria em qualquer bairro próprio antes dos dados, sem depender da posição da ficha.
function obrasAntesDosDados(estado) {
  const lista = estado.eu.melhoraveis || [];
  if (!lista.length) return null;
  const mult = app.cidade.regras.multiplicador_aluguel;
  const botao = (bid) => {
    const bairro = app.cidade.bairro[bid];
    const imovel = estado.imoveis[bid];
    const base = Math.round(bairro.aluguel * estado.valor[bid].pct / 100);
    return h("li", { vars: { "--grupo": app.cidade.grupo[bairro.grupo].cor } },
      h("button", { class: "btn obra", onclick: () => { vibrar(30); mostrarTabuleiro(); jogar("melhorar", { bairro: bid }); } },
        desenhoObra(bairro, imovel.nivel + 1, "obra-botao"),
        h("strong", {}, `🔨 ${bairro.nome}: ${nomeDaObra(bairro, imovel.nivel + 1)}`),
        h("small", {}, `${grana(bairro.melhoria)} · aluguel ${grana(imovel.aluguel)} → ${grana(base * mult[imovel.nivel + 1])}`)));
  };
  // As obras que mais aumentam o aluguel por real gasto aparecem primeiro.
  const ganho = (bid) => {
    const imovel = estado.imoveis[bid];
    const base = app.cidade.bairro[bid].aluguel * estado.valor[bid].pct / 100;
    return base * (mult[imovel.nivel + 1] - mult[imovel.nivel]) / app.cidade.bairro[bid].melhoria;
  };
  const ordem = [...lista].sort((a, b) => ganho(b) - ganho(a));
  return h("section", { class: "obras", "aria-label": "Melhorar imóveis antes dos dados" },
    h("h3", {}, "🔨 Melhore um imóvel antes dos dados"),
    h("p", { class: "nota" }, "Escolha um bairro seu. Não precisa cair nele: você pode fazer uma melhoria nesta vez."),
    h("ul", {}, ordem.map(botao)));
}

function descreverLado(bairros, valor) {
  const partes = bairros.map((b) => app.cidade.bairro[b].nome);
  if (valor) partes.push(grana(valor));
  return partes.length ? listaNomes(partes) : "nada";
}

function painelPropostas(estado) {
  const eu = estado.eu;
  if (!eu || !eu.na_partida || estado.fase !== "jogando") return null;
  const minhas = estado.propostas.filter((p) => p.de === eu.id || p.para === eu.id);
  return h("section", { class: "painel propostas" + (minhas.length ? "" : " sem-propostas") },
    h("div", { class: "painel-cab" },
      h("h2", {}, "🤝 Negociação"),
      h("button", { class: "btn pequeno primario", onclick: () => abrirNegociar() }, "Propor troca")),
    minhas.length
      ? h("ul", { class: "lista" }, minhas.map((p) => {
        const de = jogadorPorId(estado, p.de);
        const para = jogadorPorId(estado, p.para);
        if (p.para === eu.id) {
          return h("li", { class: "para-mim" },
            h("span", { class: "texto" }, `${de.nome} oferece ${descreverLado(p.dou_bairros, p.dou_dinheiro)} e pede ${descreverLado(p.quero_bairros, p.quero_dinheiro)}.`),
            h("span", { class: "acoes" },
              h("button", { class: "btn pequeno primario", onclick: () => jogar("proposta", { proposta: p.id, resposta: "aceitar" }) }, "Aceitar"),
              h("button", { class: "btn pequeno", onclick: () => jogar("proposta", { proposta: p.id, resposta: "recusar" }) }, "Recusar")));
        }
        return h("li", {},
          h("span", { class: "texto" }, `Você ofereceu a ${para.nome} ${descreverLado(p.dou_bairros, p.dou_dinheiro)} por ${descreverLado(p.quero_bairros, p.quero_dinheiro)}. Aguardando…`),
          h("button", { class: "btn pequeno", onclick: () => jogar("proposta", { proposta: p.id, resposta: "cancelar" }) }, "Cancelar"));
      }))
      : h("p", { class: "nota" }, "Troque bairros com dinheiro ou sem. Vale fora da sua vez."));
}

function bairrosDe(estado, id) {
  return app.cidade.tabuleiro.filter((b) => estado.imoveis[b] && estado.imoveis[b].dono === id);
}

function abrirNegociar(paraId) {
  const estado = app.estado;
  const eu = estado.eu;
  const outros = estado.jogadores.filter((j) => j.id !== eu.id && j.ordem != null);
  if (!outros.length) return avisar("Não há com quem negociar.", "erro");
  const alvo = outros.find((j) => j.id === paraId) || outros[0];
  const escolhas = (lista, nome) => lista.length
    ? h("div", { class: "escolhas" }, lista.map((b) => {
      const bairro = app.cidade.bairro[b];
      return h("label", { vars: { "--grupo": app.cidade.grupo[bairro.grupo].cor } },
        h("input", { type: "checkbox", name: nome, value: b }), bairro.nome);
    }))
    : h("p", { class: "nota" }, "Nenhum bairro.");
  const form = h("form", { class: "modal-caixa negociar-caixa", onsubmit: (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const pedido = {
      para: alvo.id,
      dou_bairros: f.getAll("dou"),
      quero_bairros: f.getAll("quero"),
      dou_dinheiro: Number(f.get("dou_dinheiro") || 0),
      quero_dinheiro: Number(f.get("quero_dinheiro") || 0),
    };
    if (!pedido.dou_bairros.length && !pedido.quero_bairros.length) return avisar("Marque pelo menos um bairro.", "erro");
    if (pedido.dou_dinheiro && pedido.quero_dinheiro) return avisar("Ponha dinheiro só de um lado.", "erro");
    fecharModal();
    jogar("propor", pedido).then(() => avisar("Proposta enviada."));
  } },
    h("h2", {}, "Propor troca"),
    h("label", {}, "Negociar com",
      h("select", { onchange: (ev) => abrirNegociar(Number(ev.target.value)) },
        outros.map((j) => h("option", { value: j.id, selected: j.id === alvo.id ? true : null }, j.nome)))),
    h("fieldset", {}, h("legend", {}, "Você oferece"),
      escolhas(bairrosDe(estado, eu.id), "dou"),
      h("label", {}, "e dinheiro (opcional)", h("input", { type: "number", name: "dou_dinheiro", min: 0, step: 10, inputmode: "numeric", placeholder: "0" }))),
    h("fieldset", {}, h("legend", {}, `Você pede a ${alvo.nome}`),
      escolhas(bairrosDe(estado, alvo.id), "quero"),
      h("label", {}, "e dinheiro (opcional)", h("input", { type: "number", name: "quero_dinheiro", min: 0, step: 10, inputmode: "numeric", placeholder: "0" }))),
    h("div", { class: "acoes" },
      h("button", { class: "btn primario", type: "submit" }, "Enviar proposta"),
      h("button", { class: "btn discreto", type: "button", onclick: fecharModal }, "Cancelar")));
  abrirModal(form);
}

function painelMeu(estado, compacto = false) {
  const eu = estado.eu;
  if (!eu || !eu.na_partida) return null;
  const meu = jogadorPorId(estado, eu.id);
  const linha = estado.ranking.find((r) => r.id === eu.id);
  const meus = bairrosDe(estado, eu.id);
  const casa = app.cidade.casas[meu.posicao];
  return h("section", { class: "painel" },
    compacto ? null : h("div", { class: "meu-painel" },
      h("div", { class: "cifra" }, h("small", {}, "Dinheiro"), h("strong", {}, grana(meu.dinheiro))),
      h("div", { class: "cifra" }, h("small", {}, "Fortuna"), h("strong", {}, linha ? grana(linha.patrimonio) : "—")),
      h("div", { class: "cifra" }, h("small", {}, "Você está em"), h("strong", { style: "font-size:1.05rem;display:flex;align-items:center;gap:6px" },
        avatar(meu.personagem, "mini"), casa.nome))),
    h("h2", { style: compacto ? "" : "margin-top:14px" }, `Meus bairros (${meus.length})`),
    meus.length
      ? h("ul", { class: "lista meus-bairros" }, meus.map((b) => {
        const bairro = app.cidade.bairro[b];
        const imovel = estado.imoveis[b];
        const valor = estado.valor[b];
        return h("li", { class: imovel.nivel ? "com-obra" : "", vars: { "--grupo": app.cidade.grupo[bairro.grupo].cor } },
          desenhoObra(bairro, imovel.nivel, "obra-mini"),
          h("span", { class: "nome" }, bairro.nome, imovel.nivel ? h("small", { class: "obra-nome" }, ` · ${nomeDaObra(bairro, imovel.nivel)}`) : ""),
          h("small", {}, `aluguel ${grana(imovel.aluguel)} · vale ${grana(valor.preco)}${valor.pct !== 100 ? ` (${valor.pct > 100 ? "+" : ""}${valor.pct - 100}%)` : ""}`));
      }))
      : h("p", { class: "nota" }, "Você ainda não tem bairros."));
}

// extras: o que vai no fim da tela (o organizador que joga no celular põe ali os controles dele).
function telaJogador(estado, extras = null) {
  const eu = estado.eu;
  montarTopo(controlesSom(), {
    completa: h("span", { class: "sala-tag" }, avatar(eu.personagem, "mini"), `Sala ${estado.codigo} · ${eu.nome}`),
    curta: h("span", { class: "sala-tag", title: `Sala ${estado.codigo} · ${eu.nome}` }, avatar(eu.personagem, "mini"), estado.codigo),
  });
  barraAuto(estado.fase === "jogando");
  const trocarPersonagem = () => h("section", { class: "painel" },
    h("h2", {}, "Seu personagem"),
    seletorPersonagem(eu.personagem, ocupadosNa(estado, eu.id), async (id) => {
      try {
        guardado.gravar("rpi:personagem", id);
        aplicar(await enviar(`salas/${app.codigo}/entrar`, { nome: eu.nome, personagem: id }));
      } catch (erro) {
        avisar(erro.message, "erro");
        desenhar();
      }
    }));
  if (eu.status === "pendente") {
    return trocarTela("pendente",
      h("section", { class: "painel centro" },
        h("div", { class: "girando", "aria-hidden": "true" }),
        h("h1", {}, "Pedido enviado!"),
        h("p", {}, `Aguarde ${estado.organizador_nome} liberar sua entrada.`),
        h("button", { class: "btn", onclick: sair }, "Cancelar pedido")),
      estado.fase === "jogando" ? null : trocarPersonagem());
  }
  if (eu.status === "recusado") {
    return trocarTela("recusado",
      h("section", { class: "painel centro" },
        h("h1", {}, "Fica para a próxima"),
        h("p", {}, "O organizador não liberou este aparelho nesta sala."),
        h("a", { class: "btn", href: "./" }, "Voltar ao início")));
  }
  manterTelaAcesa();
  const botaoSair = !eu.organizador
    ? h("p", { class: "centro" }, h("button", { class: "btn discreto", onclick: sair }, "Sair da sala"))
    : null;

  if (estado.fase === "espera") {
    return trocarTela("jogador-espera",
      h("section", { class: "painel centro" },
        h("p", { class: "etiqueta" }, `Partida ${estado.partida}`),
        avatar(eu.personagem, "enorme"),
        h("h1", {}, "Você está no jogo!"),
        h("p", {}, `Aguarde ${estado.organizador_nome} começar. ${estado.config.rodadas} rodadas.`)),
      trocarPersonagem(),
      h("div", { class: "duas-colunas" },
        h("section", { class: "painel" },
          h("h2", {}, `Jogadores (${estado.em_jogo})`),
          h("ul", { class: "chips com-rosto" }, estado.jogadores.map((j) => h("li", {}, avatar(j.personagem, "mini"), j.nome)))),
        comoJogar()),
      botaoSair);
  }

  if (estado.fase === "final") {
    clearTimeout(temporizadorAviso);
    document.getElementById("toast")?.classList.remove("mostrar");
    const minha = estado.ranking.find((r) => r.id === eu.id);
    return trocarTela("jogador-final",
      h("section", { class: "painel centro" },
        h("p", { class: "etiqueta" }, `Fim da partida ${estado.partida}`),
        podio(estado),
        minha ? h("p", { class: "lead" }, `Você ficou em ${minha.posicao}º lugar com fortuna de ${grana(minha.patrimonio)}.`) : null,
        h("p", { class: "nota" }, "Aguarde o organizador abrir a próxima partida.")),
      h("div", { class: "duas-colunas" }, painelRanking(estado, "Classificação"), painelFeed(estado)),
      botaoSair);
  }

  if (!eu.na_partida) {
    return trocarTela("jogador-fora",
      h("section", { class: "painel centro" }, h("h1", {}, "Partida em andamento"), h("p", {}, "Aguarde o organizador.")),
      tabuleiro(estado));
  }
  const extrasCelular = extras || [botaoSair];
  // Celular: situação em uma linha, o tabuleiro e, logo abaixo dele, o que fazer agora
  // (jogar os dados, comprar, melhorar, pagar o IPTU). O resto fica mais para baixo.
  const decidindo = minhaVez(estado) && estado.etapa !== "rolar";
  trocarTela("jogador-jogo",
    statusJogador(estado),
    h("section", { class: "painel tab-celular" }, tabuleiro(estado)),
    h("div", { id: "o-que-fazer", class: "o-que-fazer" },
      minhaCaminhada(estado) ? h("p", { class: "andando-linha" }, `🎲 ${estado.lance.dados[0]} + ${estado.lance.dados[1]}: olhe sua ficha andando no tabuleiro!`)
        : decidindo ? painelAcao(estado) : nestaRodada(estado)),
    painelPropostas(estado),
    painelMeu(estado, true),
    painelRegioes(estado),
    h("div", { class: "duas-colunas" }, painelRanking(estado), painelFeed(estado)),
    h("p", { class: "nota centro" }, "Toque numa casa do tabuleiro para ver preço, aluguel, dono e construções."),
    ...extrasCelular);
}

// Quando chega a vez (ou a hora de decidir), o painel de ação aparece inteiro na tela.
function mostrarOQueFazer() {
  const painel = document.getElementById("o-que-fazer");
  if (!painel) return;
  // Mostre primeiro as melhorias disponíveis, para que o jogador as veja antes dos dados.
  const alvo = painel.querySelector(".obras") || painel.querySelector(".botao-dados") || painel.querySelector(".acoes, .opcoes-iptu") || painel;
  const r = alvo.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight) alvo.scrollIntoView({ behavior: "auto", block: "end" });
}

function statusJogador(estado) {
  const eu = estado.eu;
  const meu = jogadorPorId(estado, eu.id);
  const linha = estado.ranking.find((r) => r.id === eu.id);
  const vez = jogadorPorId(estado, estado.vez);
  const minha = minhaVez(estado) || minhaCaminhada(estado);
  return h("section", { class: "status-jogador" + (minha ? " minha" : "") },
    avatar(minha ? meu.personagem : vez ? vez.personagem : estado.ultimaJogada && estado.lance ? (jogadorPorId(estado, estado.lance.jogador) || {}).personagem : null, "grande"),
    h("div", { class: "status-vez" },
      h("strong", {}, minhaCaminhada(estado) ? "Sua jogada!" : esperaDaVez(estado) ? "Sua vez já vem!" : minha ? (estado.lance && estado.lance.jogador === estado.eu.id && estado.lance.dupla && estado.etapa === "rolar" ? "🎲🎲 Jogue de novo!" : "Sua vez!") : vez ? `Vez de ${vez.nome}` : estado.ultimaJogada ? "🏁 Última jogada!" : ""),
      h("small", {}, `Rodada ${estado.rodada} de ${estado.config.rodadas}`)),
    h("div", { class: "cifra" + (meu.dinheiro < 100 ? " pouco" : ""), "data-dinheiro": eu.id },
      h("small", {}, meu.dinheiro < 100 ? "⚠️ Pouco dinheiro" : "Dinheiro"), h("strong", {}, grana(meu.dinheiro))),
    h("div", { class: "cifra patrimonio" }, h("small", {}, "Fortuna"), h("strong", {}, linha ? grana(linha.patrimonio) : "—")),
    (meu.cartas || []).length ? h("p", { class: "guardadas" }, "Guardadas: ", meu.cartas.map((c) => h("span", {}, GUARDADAS[c] || c))) : null);
}

// O que a pessoa pode fazer nesta rodada: melhorias antes dos dados, negociar, e o lembrete dos dados.
function nestaRodada(estado) {
  const eu = estado.eu;
  if (!eu || !eu.na_partida) return null;
  if (esperaDaVez(estado)) return painelAcao(estado);
  const minha = minhaVez(estado) && estado.etapa === "rolar" && !minhaCaminhada(estado);
  const vez = jogadorPorId(estado, estado.vez);
  const dicas = [];
  if (vez && !minha) dicas.push(`Agora é a vez de ${vez.nome}. Enquanto isso, dá para negociar.`);
  if (!minha && (eu.melhoraveis || []).length) {
    dicas.push(`Na sua vez, antes dos dados, dá para melhorar ${listaNomes(eu.melhoraveis.map((b) => app.cidade.bairro[b].nome))}.`);
  }
  if (!minha) return dicas.length ? h("div", { class: "vez-outro" }, dicas.map((d) => h("p", {}, d))) : null;
  return h("section", { class: "sua-vez nesta-rodada" },
    obrasAntesDosDados(estado),
    botaoDados(),
    dicas.map((d) => h("p", { class: "nota" }, d)));
}

function botaoDados() {
  return h("button", { class: "btn enorme botao-dados", onclick: () => { vibrar(40); mostrarTabuleiro(); jogar("rolar"); } }, "🎲 Jogar os dados");
}

// Depois de um toque (dados, compra, melhoria, IPTU), a tela volta para o tabuleiro para a
// criança ver a ficha andar, a obra crescer ou o dinheiro sair.
function mostrarTabuleiro() {
  const cam = document.querySelector(".camera");
  if (!cam) return;
  const r = cam.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight) cam.scrollIntoView({ behavior: "auto", block: r.height > innerHeight ? "start" : "nearest" });
}

const minhaCaminhada = (estado) => Boolean(estado.eu && passeioDe(estado) && passeioDe(estado).jogador === estado.eu.id);

async function sair() {
  if (!confirm("Sair da sala? Seus bairros voltam para o banco.")) return;
  try {
    await enviar(`salas/${app.codigo}/sair`);
    app.geracao++;
    location.href = "./";
  } catch (erro) {
    avisar(erro.message, "erro");
  }
}

// ------------------------------------------------------------ organizador

function controlesOrganizador() {
  return [
    ...controlesSom(),
    { icone: "🗣️", rotulo: "Voz", estado: app.voz ? "ligada" : "desligada", ligado: app.voz,
      botao: h("button", { class: "btn pequeno" + (app.voz ? " ativo" : ""), "aria-pressed": String(app.voz),
        "aria-label": app.voz ? "Voz ligada" : "Voz desligada" }, "🗣️", h("span", { class: "rotulo-topo" }, app.voz ? "Voz ligada" : "Voz desligada")),
      acao: () => {
        app.voz = !app.voz;
        guardado.gravar("rpi:voz", app.voz ? "1" : "0");
        if (app.voz) falar("Voz ligada");
        else if ("speechSynthesis" in window) speechSynthesis.cancel();
        desenhar();
      } },
    { icone: "📺", rotulo: app.telao ? "Sair do telão" : "Modo telão", ligado: app.telao, fecha: true,
      botao: h("button", { class: "btn pequeno" + (app.telao ? " ativo" : ""), "aria-pressed": String(app.telao),
        "aria-label": app.telao ? "Sair do telão" : "Modo telão" }, "📺", h("span", { class: "rotulo-topo" }, app.telao ? "Sair do telão" : "Modo telão")),
      acao: alternarTelao },
    { icone: "⏻", rotulo: "Encerrar", perigo: true, fecha: true,
      botao: h("button", { class: "btn pequeno perigo" }, "Encerrar"),
      acao: abrirEncerrar },
  ];
}

// Janela "Encerrar": termina a partida em andamento ou fecha a sala de vez.
function abrirEncerrar() {
  const estado = app.estado;
  const emAndamento = Boolean(estado) && estado.fase === "jogando";
  abrirModal(h("div", { class: "modal-caixa encerrar-caixa", "aria-labelledby": "encerrar-titulo" },
    h("h2", { id: "encerrar-titulo" }, "Encerrar"),
    emAndamento
      ? h("div", { class: "opcao-encerrar" },
        h("button", { class: "btn primario grande", onclick: () => { fecharModal(); acao("encerrar"); } }, "Encerrar a partida agora"),
        h("p", { class: "nota" }, "A partida termina agora e vence quem tem a maior fortuna (dinheiro, bairros e construções). A sala continua aberta para outra partida."))
      : null,
    h("div", { class: "opcao-encerrar" },
      h("button", { class: "btn grande perigo-forte", onclick: encerrarSala }, "Encerrar a sala"),
      h("p", { class: "nota" }, `Todos saem da sala ${app.codigo} e o código deixa de funcionar. Não dá para desfazer.`)),
    h("button", { class: "btn discreto", onclick: fecharModal }, "Cancelar")));
}

async function encerrarSala(ev) {
  const botao = ev.currentTarget;
  botao.disabled = true;
  try {
    await enviar(`salas/${app.codigo}/organizador`, { acao: "fechar_sala" });
  } catch (erro) {
    botao.disabled = false;
    return avisar(erro.message, "erro");
  }
  fecharModal();
  guardado.apagar("rpi:ultima-sala");
  telaSalaInexistente("Você encerrou a sala. Os aparelhos dos participantes também saíram.", "Sala encerrada");
}

function alternarTelao() {
  app.telao = !app.telao;
  if (app.telao && document.documentElement.requestFullscreen && !document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  } else if (!app.telao && document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  desenhar();
}
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && app.telao) {
    app.telao = false;
    desenhar();
  }
});

function painelConvite(estado, compacto = false) {
  if (!app.qr || app.qr.codigo !== estado.codigo) app.qr = { codigo: estado.codigo, svg: svgQr(linkSala()) };
  const link = linkSala();
  return h("section", { class: "painel convite" + (compacto ? " compacto" : "") },
    h("p", { class: "etiqueta" }, "Para entrar"),
    h("div", { class: "convite-corpo" },
      app.qr.svg,
      h("div", {},
        h("p", { class: "codigo-sala" }, estado.codigo),
        compacto ? null : h("p", { class: "nota" }, "Aponte a câmera para o QR Code ou abra ", h("strong", {}, location.host + location.pathname), " e digite o código."),
        compacto ? null : h("div", { class: "acoes so-org" },
          h("button", { class: "btn pequeno", onclick: async () => {
            try {
              if (navigator.share) await navigator.share({ title: "RP Jogo de Imóveis", text: `Entre na sala ${estado.codigo}`, url: link });
              else {
                await navigator.clipboard.writeText(link);
                avisar("Link copiado.");
              }
            } catch { /* cancelado */ }
          } }, navigator.share ? "Compartilhar link" : "Copiar link"),
          h("button", { class: "btn pequeno discreto", onclick: async () => {
            const painel = `${link}#org=${encodeURIComponent(app.token)}`;
            try {
              await navigator.clipboard.writeText(painel);
              avisar("Link do painel copiado. Abra na TV ou no notebook. Não envie para os jogadores.");
            } catch {
              prompt("Copie o link do painel (não envie para os jogadores):", painel);
            }
          } }, "Levar o painel para outra tela")))));
}

function painelParticipantes(estado, soPendentes = false) {
  const pendentes = estado.jogadores.filter((j) => j.status === "pendente");
  if (soPendentes && !pendentes.length) return null;
  const lista = soPendentes ? pendentes : estado.jogadores;
  const rotulo = { pendente: "Aguardando", liberado: "No jogo", recusado: "Não liberado" };
  const cabeRobo = !soPendentes && estado.em_jogo < estado.max_jogadores
    && ocupadosNa(estado).size < Object.keys(app.cidade.personagem).length;
  return h("section", { class: "painel participantes so-org" },
    h("div", { class: "painel-cab" },
      h("h2", {}, soPendentes ? "Pedidos para entrar" : "Participantes"),
      h("span", { class: "contador" }, `${estado.em_jogo}/${estado.max_jogadores}`)),
    pendentes.length > 1
      ? h("button", { class: "btn primario", onclick: () => acao("liberar_todos") }, `Liberar todos (${pendentes.length})`)
      : null,
    lista.length
      ? h("ul", { class: "lista-jogadores" }, lista.map((j) =>
        h("li", { class: "st-" + j.status },
          avatar(j.personagem, "mini"),
          h("span", { class: "nome" }, j.nome, j.organizador ? h("small", {}, " (organizador)") : null),
          h("span", { class: "selo" }, j.robo ? "Robô" : rotulo[j.status]),
          j.robo ? h("span", { class: "acoes" },
            h("button", { class: "btn pequeno", onclick: () => (estado.fase !== "jogando" || confirm(`Tirar ${j.nome} do jogo? Os bairros voltam para o banco.`)) && acao("remover", { id: j.id }) }, "Tirar")) :
          h("span", { class: "acoes" },
            j.status === "pendente" ? h("button", { class: "btn pequeno primario", onclick: () => acao("liberar", { id: j.id }) }, "Liberar") : null,
            j.status === "pendente" ? h("button", { class: "btn pequeno", onclick: () => acao("recusar", { id: j.id }) }, "Recusar") : null,
            j.status === "liberado" && !j.organizador ? h("button", { class: "btn pequeno", onclick: () => confirm(`Tirar ${j.nome} do jogo? Os bairros voltam para o banco.`) && acao("recusar", { id: j.id }) }, "Tirar") : null,
            j.status === "recusado" ? h("button", { class: "btn pequeno", onclick: () => acao("remover", { id: j.id }) }, "Permitir novo pedido") : null))))
      : h("p", { class: "nota" }, "Ninguém entrou ainda. Mostre o QR Code para a família."),
    cabeRobo ? h("button", { class: "btn adicionar-robo", onclick: () => acao("robo") }, "🤖 Adicionar robô") : null,
    cabeRobo ? h("p", { class: "nota" }, "O robô joga sozinho na vez dele: compra quando sobra dinheiro, constrói e responde às trocas.") : null);
}

function painelRegras(estado) {
  const meu = estado.jogadores.find((j) => j.organizador);
  const souJogador = Boolean(meu);
  const faltam = estado.min_jogadores - estado.em_jogo;
  return h("section", { class: "painel regras so-org" },
    h("h2", {}, "Regras da partida"),
    h("label", {}, "Duração",
      h("select", { onchange: (ev) => acao("configurar", { rodadas: Number(ev.target.value) }) },
        estado.opcoes_rodadas.map((n) => h("option", { value: n, selected: n === estado.config.rodadas ? true : null },
          `${n} rodadas (cerca de ${Math.round(n * Math.max(estado.em_jogo, 2) * 0.4)} min)`)))),
    h("label", { class: "check" },
      h("input", { type: "checkbox", checked: souJogador, onchange: (ev) => acao("organizador_joga", { joga: ev.target.checked, personagem: guardado.ler("rpi:personagem") || undefined }) }),
      "Eu (organizador) também jogo"),
    souJogador ? [h("p", { class: "rotulo" }, "Seu personagem"), seletorPersonagem(meu.personagem, ocupadosNa(estado, meu.id), (id) => {
      guardado.gravar("rpi:personagem", id);
      acao("personagem", { id: meu.id, personagem: id });
    })] : null,
    h("p", { class: "nota" }, `Cada um começa com ${grana(app.cidade.regras.dinheiro_inicial)}. A ordem é decidida nos dados: quem tirar mais começa; empatou, os empatados jogam de novo.`),
    h("button", { class: "btn primario grande", disabled: faltam > 0, onclick: () => acao("iniciar") },
      faltam > 0 ? `Faltam ${faltam} ${faltam === 1 ? "jogador" : "jogadores"}` : (estado.fase === "final" ? "Jogar outra partida" : "Começar a partida")));
}

function telaOrganizador(estado) {
  montarTopo(controlesOrganizador());
  barraAuto(estado.fase === "jogando");
  manterTelaAcesa();
  guardado.gravar("rpi:ultima-sala", estado.codigo);

  if (estado.fase === "espera") {
    trocarTela("org-espera",
      h("div", { class: "org-titulo" },
        h("h1", {}, `Sala ${estado.codigo}`),
        h("p", { class: "nota" }, `Partida ${estado.partida} · organizada por ${estado.organizador_nome}`)),
      h("div", { class: "org-grade espera" }, painelConvite(estado), painelParticipantes(estado), painelRegras(estado)));
    return;
  }

  if (estado.fase === "final") {
    trocarTela("org-final",
      h("section", { class: "painel centro" },
        h("p", { class: "etiqueta" }, `Sala ${estado.codigo} · Fim da partida ${estado.partida}`),
        podio(estado)),
      h("div", { class: "duas-colunas" }, painelRanking(estado, "Classificação final"), painelFeed(estado)),
      h("div", { class: "duas-colunas" }, painelRegras(estado), painelParticipantes(estado)),
      painelConvite(estado, true));
    return;
  }

  const vez = jogadorPorId(estado, estado.vez);
  const souJogador = Boolean(estado.eu && estado.eu.na_partida);
  const destravar = vez && !vez.robo && !(souJogador && vez.id === estado.eu.id)
    ? h("p", { class: "acoes so-org" },
      h("button", { class: "btn pequeno", onclick: () => confirm(`Jogar por ${vez.nome}? Os dados são jogados e ninguém compra nada.`) && acao("jogar_por") },
        `Destravar a vez de ${vez.nome}`))
    : null;
  if (souJogador && telaEstreita.matches && !app.telao) {
    // Organizador que joga pelo celular: a mesma tela de quem joga, com os controles da sala no fim.
    telaJogador(estado, [painelParticipantes(estado, true), destravar, painelConvite(estado, true)]);
    montarTopo(controlesOrganizador());
    return;
  }
  trocarTela("org-jogo",
    h("div", { class: "org-grade imoveis" },
      h("div", { class: "principal-tab" },
        h("section", { class: "painel tab-celular" }, tabuleiro(estado)),
        souJogador ? h("div", { id: "o-que-fazer", class: "o-que-fazer" }, painelAcao(estado)) : null,
        souJogador ? painelPropostas(estado) : null),
      h("div", { class: "lado" },
        painelRanking(estado, `Quem tem mais · Sala ${estado.codigo}`),
        painelRegioes(estado),
        painelParticipantes(estado, true),
        painelFeed(estado),
        destravar,
        painelConvite(estado, true))));
}

// ------------------------------------------------------------ início

(async () => {
  await carregarCidade();
  if (app.codigo) {
    $app.replaceChildren(h("p", { class: "carregando" }, `Abrindo a sala ${app.codigo}…`));
    acompanhar();
  } else {
    telaInicio();
  }
})();
