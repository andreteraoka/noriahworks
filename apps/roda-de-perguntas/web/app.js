"use strict";
// Roda de Perguntas: telas de início, entrada, jogador e organizador (telão).

const API = "api/";
const LETRAS = "ABCD";
const FAIXAS = {
  todas: "Todas as idades",
  adulto: "Só adultos",
  infantil: "Até 12 anos",
  junior: "9 a 10 anos · mais fácil",
};
const CHAVE_VISTAS = "rdp:vistas";
const MAX_VISTAS = 600;

const $app = document.getElementById("app");
const $topo = document.getElementById("topo-acoes");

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
  let id = guardado.ler("rdp:aparelho");
  if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    guardado.gravar("rdp:aparelho", id);
  }
  return id;
}

// Perguntas que este aparelho já viu: o servidor evita repeti-las.
function vistas() {
  try {
    const lista = JSON.parse(guardado.ler(CHAVE_VISTAS) || "[]");
    return Array.isArray(lista) ? lista.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function marcarVista(id) {
  const lista = vistas();
  if (lista.includes(id)) return;
  lista.push(id);
  guardado.gravar(CHAVE_VISTAS, JSON.stringify(lista.slice(-MAX_VISTAS)));
}

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

function listaNomes(nomes) {
  if (nomes.length <= 1) return nomes.join("");
  return nomes.slice(0, -1).join(", ") + " e " + nomes[nomes.length - 1];
}

function pontos(n) {
  return `${n} ${n === 1 ? "ponto" : "pontos"}`;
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
  codigo: (parametros.get("sala") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4),
  token: null,
  estado: null,
  versao: 0,
  tela: null,
  geracao: 0,
  voz: guardado.ler("rdp:voz") === "1",
  telao: false,
  enviando: false,
  prazo: null,
  qr: null,
};
if (app.codigo) {
  // Link do painel para outra tela (TV, notebook): ?sala=XXXX#org=<token>.
  const tokenNoLink = new URLSearchParams(location.hash.slice(1)).get("org");
  if (tokenNoLink) {
    guardado.gravar("rdp:org:" + app.codigo, tokenNoLink);
    history.replaceState(null, "", location.pathname + location.search);
  }
  app.token = guardado.ler("rdp:org:" + app.codigo);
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

// As ações do organizador vão em fila: um toque durante o envio anterior não se perde.
// Toque duplo em "Próxima pergunta" ou "Revelar" não repete a ação.
let filaAcoes = Promise.resolve();
const acoesNaFila = new Set();
const ACOES_UNICAS = new Set(["iniciar", "revelar", "proxima", "encerrar", "nova_partida"]);
function acao(nome, extra = {}) {
  if (ACOES_UNICAS.has(nome)) {
    if (acoesNaFila.has(nome)) return filaAcoes;
    acoesNaFila.add(nome);
  }
  filaAcoes = filaAcoes.then(async () => {
    try {
      aplicar(await enviar(`salas/${app.codigo}/organizador`, { acao: nome, ...extra }));
    } catch (erro) {
      avisar(erro.message, "erro");
    } finally {
      acoesNaFila.delete(nome);
    }
  });
  return filaAcoes;
}

async function responder(indice) {
  const estado = app.estado;
  if (!estado || !estado.pergunta || app.enviando) return;
  app.enviando = true;
  vibrar(30);
  try {
    aplicar(await enviar(`salas/${app.codigo}/responder`, { pergunta: estado.pergunta.numero - 1, alternativa: indice }));
  } catch (erro) {
    avisar(erro.message, "erro");
  } finally {
    app.enviando = false;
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
  const restante = estado.fase === "pergunta" && estado.pergunta ? estado.pergunta.restante : null;
  app.prazo = restante == null ? null : Date.now() + restante * 1000;
  if (app.token && !estado.org) {
    // Token antigo de outra sala com o mesmo código.
    guardado.apagar("rdp:org:" + app.codigo);
    app.token = null;
  }
  if (estado.fase === "revelacao" && estado.pergunta) marcarVista(estado.pergunta.id);
  desenhar();
  efeitos(anterior, estado);
}

function efeitos(antes, agora) {
  if (!antes) return;
  const p = agora.pergunta;
  const novaPergunta = agora.fase === "pergunta" && p && (antes.fase !== "pergunta" || antes.numero !== agora.numero);
  const revelou = agora.fase === "revelacao" && antes.fase === "pergunta";
  if (novaPergunta) {
    vibrar(80);
    if (app.token && app.voz) {
      falar(`Pergunta ${p.numero}. ${p.texto} ` + p.alternativas.map((a, i) => `${LETRAS[i]}: ${a}.`).join(" "));
    }
  }
  if (revelou && p) {
    if (app.token && app.voz) falar(`Resposta certa: ${LETRAS[p.certa]}, ${p.alternativas[p.certa]}.`);
    if (agora.eu && agora.eu.status === "liberado" && !app.token) {
      if (agora.eu.ganho > 0) {
        avisar(`Acertou! +${agora.eu.ganho}`, "vitoria");
        vibrar([120, 60, 120]);
      } else {
        vibrar(300);
      }
    }
  }
  if (agora.fase === "final" && antes.fase !== "final") {
    vibrar([200, 80, 200, 80, 400]);
    const primeiros = agora.ranking.filter((r) => r.posicao === 1);
    if (app.token && app.voz && primeiros.length) {
      falar(primeiros.length === 1 ? `${primeiros[0].nome} venceu a partida!` : `Empate! ${listaNomes(primeiros.map((r) => r.nome))}.`);
    }
  }
  if (antes.eu && antes.eu.status === "pendente" && agora.eu && agora.eu.status === "liberado") {
    avisar("Você foi liberado! Prepare-se.", "vitoria");
    vibrar(120);
  }
}

function falar(texto) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const fala = new SpeechSynthesisUtterance(texto);
  fala.lang = "pt-BR";
  fala.rate = 1;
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

// Cronômetro: atualiza só os números e a barra, sem redesenhar a tela.
setInterval(() => {
  const estado = app.estado;
  if (!estado || estado.fase !== "pergunta" || !app.prazo || !estado.pergunta) return;
  const restante = Math.max(0, (app.prazo - Date.now()) / 1000);
  const fracao = estado.pergunta.tempo ? restante / estado.pergunta.tempo : 0;
  const urgente = restante <= 5;
  for (const el of document.querySelectorAll(".cronometro")) {
    el.textContent = `${Math.ceil(restante)} s`;
    el.classList.toggle("urgente", urgente);
  }
  for (const el of document.querySelectorAll(".barra-tempo")) {
    el.classList.toggle("urgente", urgente);
    el.firstChild.style.width = `${(fracao * 100).toFixed(1)}%`;
  }
}, 200);

// ------------------------------------------------------------ peças visuais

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

function cabecalhoPergunta(estado) {
  const p = estado.pergunta;
  const temTempo = estado.fase === "pergunta" && p.tempo;
  return [
    h("div", { class: "pergunta-cab" },
      h("span", { class: "tema-tag" }, p.tema_nome),
      h("span", { class: "contagem" }, `Pergunta ${p.numero} de ${estado.total}`),
      temTempo ? h("span", { class: "cronometro", "aria-label": "Tempo restante" }, `${Math.ceil(p.restante)} s`) : null),
    temTempo
      ? h("div", { class: "barra-tempo", "aria-hidden": "true" }, h("span", { style: `width:${(100 * p.restante / p.tempo).toFixed(1)}%` }))
      : null,
    h("p", { class: "texto-pergunta" }, p.texto),
  ];
}

// Alternativas: botões quando a pessoa pode responder; depois, marcação da certa.
function listaAlternativas(estado, opcoes = {}) {
  const p = estado.pergunta;
  const revelada = estado.fase === "revelacao";
  const minha = estado.eu ? estado.eu.resposta : null;
  const total = revelada ? p.contagem.reduce((a, b) => a + b, 0) : 0;
  const longas = p.alternativas.some((a) => a.length > 38);
  return h("ul", { class: "alternativas" + (longas ? "" : " duas") }, p.alternativas.map((texto, i) => {
    const classes = ["alt", `alt-${LETRAS[i]}`];
    if (minha === i) classes.push("escolhida");
    if (!revelada && minha != null && minha !== i) classes.push("apagada");
    if (revelada) classes.push(i === p.certa ? "certa" : (minha === i ? "errada" : "apagada"));
    const conteudo = [
      h("span", { class: "letra", "aria-hidden": "true" }, LETRAS[i]),
      h("span", { class: "alt-texto" }, texto),
      revelada && opcoes.contagem ? h("span", { class: "alt-qtd" }, `${p.contagem[i]}`) : null,
      revelada && opcoes.contagem && total
        ? h("span", { class: "barra", style: `width:${(100 * p.contagem[i] / total).toFixed(0)}%`, "aria-hidden": "true" })
        : null,
    ];
    const clicavel = opcoes.responder && !revelada && minha == null;
    return h("li", {}, clicavel
      ? h("button", { class: classes.join(" "), type: "button", "aria-label": `${LETRAS[i]}: ${texto}`, onclick: () => responder(i) }, conteudo)
      : h("div", { class: classes.join(" ") }, conteudo));
  }));
}

function explicacao(p) {
  return h("div", { class: "explicacao" },
    h("strong", {}, `Resposta: ${LETRAS[p.certa]}) ${p.alternativas[p.certa]}`),
    h("p", {}, p.explicacao),
    p.motivos ? h("dl", { class: "explicacao-alternativas" }, p.motivos.map(({ alternativa, texto }) => [
      h("dt", {}, `${LETRAS[alternativa]}) ${p.alternativas[alternativa]}`),
      h("dd", {}, texto),
    ])) : null,
    p.fonte ? h("p", { class: "nota" }, h("a", { href: p.fonte.url, target: "_blank", rel: "noopener noreferrer" },
      p.fonte.referencia)) : null);
}

function painelPlacar(estado, titulo = "Placar", limite = 0) {
  const meuId = estado.eu ? estado.eu.id : null;
  const lista = limite ? estado.ranking.slice(0, limite) : estado.ranking;
  return h("section", { class: "painel placar" },
    h("h2", {}, titulo),
    lista.length
      ? h("ol", { class: "lista" }, lista.map((r) =>
        h("li", { class: (r.id === meuId ? "eu " : "") + (r.posicao === 1 ? "p1" : "") },
          h("span", { class: "pos" }, `${r.posicao}º`),
          h("span", { class: "nome" }, r.nome),
          h("span", { class: "pts" }, r.pontos, " ", h("small", {}, `· ${r.acertos} ✓`)))))
      : h("p", { class: "nota" }, "Ninguém na roda ainda."));
}

function podio(estado) {
  const top = estado.ranking.filter((r) => r.posicao <= 3);
  const degraus = [1, 2, 3].map((pos) => {
    const quem = top.filter((r) => r.posicao === pos);
    if (!quem.length) return h("div", { class: `degrau p${pos}` });
    return h("div", { class: `degrau p${pos}` },
      h("p", { class: "quem" }, listaNomes(quem.map((r) => r.nome))),
      h("p", { class: "pts" }, pontos(quem[0].pontos)),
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

function painelFeed(estado) {
  const itens = estado.feed.slice().reverse();
  return h("section", { class: "painel feed-painel" },
    h("h2", {}, "Na roda"),
    h("ul", { class: "feed" }, itens.map((item) => h("li", { class: "feed-" + item.tipo }, item.texto))));
}

function perguntasTema(tema, faixa) {
  return (faixa === "todas" ? tema.total : tema[faixa]) || 0;
}

function totalDisponivel(estado) {
  const { temas, faixa } = estado.config;
  return estado.temas.filter((t) => temas.includes(t.id)).reduce((soma, tema) => soma + perguntasTema(tema, faixa), 0);
}

function resumoRegras(estado) {
  const c = estado.config;
  const padrao = estado.temas.filter((t) => t.padrao !== false).map((t) => t.id);
  const todos = c.temas.length === padrao.length && padrao.every((id) => c.temas.includes(id));
  return h("section", { class: "painel" },
    h("h2", {}, "Regras da partida"),
    h("p", {}, `${Math.min(15, totalDisponivel(estado))} perguntas · ${c.tempo ? `${c.tempo} s para responder` : "sem limite de tempo"} · ${c.faixa_nome}`),
    h("p", { class: "nota" }, "Acerto vale 100 pontos", c.tempo ? ", mais um bônus de até 50 para quem responde rápido." : "."),
    h("ul", { class: "temas-lista" }, todos ? h("li", {}, "Todos os temas padrão") : c.temas_nomes.map((n) => h("li", {}, n))));
}

// ------------------------------------------------------------ telas

function desenhar() {
  const estado = app.estado;
  document.body.classList.toggle("telao", app.telao && Boolean(app.token));
  if (!estado) return;
  if (app.token && estado.org) return telaOrganizador(estado);
  if (estado.eu) return telaJogador(estado);
  if (app.tela !== "entrar") telaEntrar(estado);
}

function trocarTela(nome, ...conteudo) {
  app.tela = nome;
  document.body.dataset.tela = nome;
  const rolagem = window.scrollY;
  $app.replaceChildren(...conteudo.flat().filter(Boolean));
  if (nome === app.telaAnterior) window.scrollTo(0, rolagem);
  app.telaAnterior = nome;
}

function telaInicio() {
  $topo.replaceChildren();
  const ultima = guardado.ler("rdp:ultima-sala");
  const nomeGuardado = guardado.ler("rdp:nome") || "";

  const formOrganizar = h("form", { class: "painel", onsubmit: async (ev) => {
    ev.preventDefault();
    const dados = new FormData(ev.target);
    const botao = ev.target.querySelector("button");
    botao.disabled = true;
    try {
      const nome = String(dados.get("nome") || "").trim();
      guardado.gravar("rdp:nome", nome);
      const sala = await enviar("salas", {
        nome,
        joga: dados.get("joga") === "on",
        faixa: dados.get("faixa"),
        vistas: vistas(),
      });
      guardado.gravar("rdp:org:" + sala.codigo, sala.token);
      guardado.gravar("rdp:ultima-sala", sala.codigo);
      location.href = "?sala=" + sala.codigo;
    } catch (erro) {
      avisar(erro.message, "erro");
      botao.disabled = false;
    }
  } },
    h("h2", {}, "Organizar"),
    h("p", { class: "nota" }, "Você abre a sala, libera quem entra e conduz as perguntas. Sua tela pode ir para a TV."),
    h("label", {}, "Seu nome", h("input", { name: "nome", required: true, maxlength: 20, autocomplete: "nickname", value: nomeGuardado })),
    h("label", { class: "check" }, h("input", { type: "checkbox", name: "joga", checked: true }), "Eu também quero jogar"),
    h("label", {}, "Faixa de perguntas",
      h("select", { name: "faixa" }, Object.entries(FAIXAS).map(([valor, texto]) =>
        h("option", { value: valor }, texto)))),
    h("button", { class: "btn primario", type: "submit" }, "Abrir sala"));

  const formEntrar = h("form", { class: "painel", onsubmit: (ev) => {
    ev.preventDefault();
    const codigo = String(new FormData(ev.target).get("codigo") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (codigo.length !== 4) return avisar("O código tem 4 letras ou números.", "erro");
    location.href = "?sala=" + codigo;
  } },
    h("h2", {}, "Entrar numa sala"),
    h("p", { class: "nota" }, "Leia o QR Code da tela do organizador ou digite o código da sala."),
    h("label", {}, "Código da sala", h("input", { name: "codigo", required: true, maxlength: 4, autocomplete: "off", autocapitalize: "characters", class: "codigo-input", inputmode: "text" })),
    h("button", { class: "btn primario", type: "submit" }, "Entrar"));

  trocarTela("inicio",
    h("section", { class: "abertura" },
      h("h1", {}, "Perguntas na TV, respostas no celular e a família toda na disputa."),
      h("p", { class: "lead" }, "Até 15 perguntas por partida, com explicação da resposta certa. Sem cadastro e sem senha."),
      h("ul", { class: "temas-lista" },
        ["Português", "Literatura", "Ciências", "História", "Geografia", "Atualidades", "Música Brasileira", "Bíblia", "Matemática", "Conhecimentos Gerais", "Economia doméstica", "Saúde humana"].map((t) => h("li", {}, t)))),
    ultima && guardado.ler("rdp:org:" + ultima)
      ? h("p", { class: "retomar" }, h("a", { class: "btn", href: "?sala=" + ultima }, `Voltar para a sala ${ultima}`))
      : null,
    h("div", { class: "duas-colunas" }, formOrganizar, formEntrar),
    h("section", { class: "painel como" },
      h("h2", {}, "Como funciona"),
      h("ol", {},
        h("li", {}, "Quem organiza abre a sala, escolhe os temas e mostra o QR Code."),
        h("li", {}, "Cada pessoa entra com o nome, no próprio celular. O organizador libera quem joga e pode jogar também."),
        h("li", {}, "A pergunta aparece na tela do organizador e nos celulares. Cada um toca na resposta antes do tempo acabar."),
        h("li", {}, "Acerto vale 100 pontos, mais um bônus de até 50 para quem responde rápido. Depois, todo mundo vê a resposta certa e o porquê."),
        h("li", {}, "No fim da partida aparece o pódio. As próximas partidas evitam repetir perguntas que alguém da sala já viu."))));
}

function telaSalaInexistente(mensagem, titulo) {
  app.geracao++;
  guardado.apagar("rdp:org:" + app.codigo);
  app.token = null;
  app.telao = false;
  document.body.classList.remove("telao", "offline");
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  fecharEncerrar();
  document.getElementById("toast")?.classList.remove("mostrar");
  $topo.replaceChildren();
  const encerrada = titulo || (mensagem && mensagem.includes("encerrada") ? "Sala encerrada" : "Sala não encontrada");
  trocarTela("inexistente",
    h("section", { class: "painel centro" },
      h("h1", {}, encerrada),
      h("p", {}, mensagem || "Confira o código com quem está organizando."),
      h("a", { class: "btn primario", href: "./" }, "Voltar ao início")));
}

function telaEntrar(estado) {
  $topo.replaceChildren();
  const aberta = estado.fase !== "final";
  const form = h("form", { class: "painel", onsubmit: async (ev) => {
    ev.preventDefault();
    const dados = new FormData(ev.target);
    const botao = ev.target.querySelector("button");
    botao.disabled = true;
    try {
      const nome = String(dados.get("nome") || "").trim();
      guardado.gravar("rdp:nome", nome);
      app.tela = null;
      aplicar(await enviar(`salas/${app.codigo}/entrar`, { nome, vistas: vistas() }));
    } catch (erro) {
      app.tela = "entrar";
      avisar(erro.message, "erro");
      botao.disabled = false;
    }
  } },
    h("label", {}, "Seu nome ou apelido", h("input", { name: "nome", required: true, maxlength: 20, autocomplete: "nickname", value: guardado.ler("rdp:nome") || "" })),
    h("button", { class: "btn primario", type: "submit", disabled: !aberta }, "Pedir para entrar"),
    aberta
      ? (estado.fase === "espera" ? null : h("p", { class: "nota" }, "A partida já começou. Se o organizador liberar, você entra com zero ponto."))
      : h("p", { class: "nota" }, "A partida terminou. Atualize a página quando o organizador abrir a próxima."));
  trocarTela("entrar",
    h("section", { class: "abertura centro" },
      h("p", { class: "etiqueta" }, `Sala ${estado.codigo}`),
      h("h1", {}, `Roda de ${estado.organizador_nome}`),
      h("p", { class: "lead" }, `${estado.em_jogo} de ${estado.max_jogadores} pessoas na roda. Sem senha: só o seu nome.`)),
    form);
}

function telaJogador(estado) {
  const eu = estado.eu;
  $topo.replaceChildren(h("span", { class: "sala-tag" }, `Sala ${estado.codigo} · ${eu.nome}`));
  if (eu.status === "pendente") {
    return trocarTela("pendente",
      h("section", { class: "painel centro" },
        h("div", { class: "girando", "aria-hidden": "true" }),
        h("h1", {}, "Pedido enviado!"),
        h("p", {}, `Aguarde ${estado.organizador_nome} liberar sua entrada.`),
        h("button", { class: "btn", onclick: sair }, "Cancelar pedido")));
  }
  if (eu.status === "recusado") {
    return trocarTela("recusado",
      h("section", { class: "painel centro" },
        h("h1", {}, "Fica para a próxima"),
        h("p", {}, "O organizador não liberou este aparelho nesta sala."),
        h("a", { class: "btn", href: "./" }, "Voltar ao início")));
  }
  manterTelaAcesa();
  const botaoSair = !eu.organizador && (estado.fase === "espera" || estado.fase === "final")
    ? h("p", { class: "centro" }, h("button", { class: "btn discreto", onclick: sair }, "Sair da sala"))
    : null;

  if (estado.fase === "espera") {
    return trocarTela("jogador-espera",
      h("section", { class: "painel centro" },
        h("p", { class: "etiqueta" }, `Partida ${estado.partida}`),
        h("h1", {}, "Você está na roda!"),
        h("p", {}, `Aguarde ${estado.organizador_nome} começar. Fique de olho no celular: a pergunta aparece aqui.`)),
      h("div", { class: "duas-colunas" },
        resumoRegras(estado),
        h("section", { class: "painel" },
          h("h2", {}, `Na roda (${estado.em_jogo})`),
          h("ul", { class: "chips" }, estado.jogadores.map((j) => h("li", {}, j.nome))))),
      botaoSair);
  }

  if (estado.fase === "final") {
    const minha = estado.ranking.find((r) => r.id === eu.id);
    return trocarTela("jogador-final",
      h("section", { class: "painel centro" },
        h("p", { class: "etiqueta" }, `Fim da partida ${estado.partida}`),
        podio(estado),
        minha ? h("p", { class: "lead" }, `Você ficou em ${minha.posicao}º lugar com ${pontos(minha.pontos)} e ${minha.acertos} de ${estado.total} acertos.`) : null,
        historico(eu.historico),
        h("p", { class: "nota" }, "Aguarde o organizador abrir a próxima partida.")),
      h("div", { class: "duas-colunas" }, painelPlacar(estado, "Classificação"), painelFeed(estado)),
      botaoSair);
  }

  const p = estado.pergunta;
  if (!p) return trocarTela("jogador-carregando", h("p", { class: "carregando" }, "Carregando…"));
  const revelada = estado.fase === "revelacao";
  let faixa = null;
  if (revelada) {
    if (eu.resposta == null) faixa = h("div", { class: "resultado vazio" }, "Não deu tempo!", h("small", {}, "A próxima é sua."));
    else if (eu.ganho > 0) faixa = h("div", { class: "resultado acertou" }, `Acertou! +${eu.ganho}`, h("small", {}, `${eu.posicao}º lugar · ${pontos(eu.pontos)}`));
    else faixa = h("div", { class: "resultado errou" }, "Errou!", h("small", {}, `${eu.posicao}º lugar · ${pontos(eu.pontos)}`));
  }
  trocarTela("jogador-pergunta",
    faixa,
    h("section", { class: "painel" },
      cabecalhoPergunta(estado),
      listaAlternativas(estado, { responder: true }),
      !revelada && eu.resposta != null
        ? h("p", { class: "aguarde" }, `Resposta ${LETRAS[eu.resposta]} registrada. Aguarde os outros…`)
        : null,
      !revelada && eu.resposta == null ? h("p", { class: "nota centro" }, "Toque na resposta. Não dá para mudar depois!") : null,
      revelada ? explicacao(p) : null),
    revelada
      ? h("div", { class: "duas-colunas" }, painelPlacar(estado, "Placar", 5), painelFeed(estado))
      : null);
}

function historico(lista) {
  if (!lista || !lista.length) return null;
  return h("div", { class: "historico", "aria-label": `${lista.filter(Boolean).length} acertos` },
    lista.map((ok) => h("span", { class: ok ? "ok" : "" })));
}

async function sair() {
  if (!confirm("Sair da sala?")) return;
  try {
    await enviar(`salas/${app.codigo}/sair`);
    app.geracao++;
    location.href = "./";
  } catch (erro) {
    avisar(erro.message, "erro");
  }
}

// ------------------------------------------------------------ organizador

function botoesTopoOrganizador() {
  return [
    h("button", { class: "btn pequeno" + (app.voz ? " ativo" : ""), "aria-pressed": String(app.voz), onclick: () => {
      app.voz = !app.voz;
      guardado.gravar("rdp:voz", app.voz ? "1" : "0");
      if (app.voz) falar("Voz ligada");
      else if ("speechSynthesis" in window) speechSynthesis.cancel();
      desenhar();
    } }, app.voz ? "Voz ligada" : "Voz desligada"),
    h("button", { class: "btn pequeno" + (app.telao ? " ativo" : ""), "aria-pressed": String(app.telao), onclick: alternarTelao },
      app.telao ? "Sair do telão" : "Modo telão"),
    h("button", { class: "btn pequeno perigo", onclick: abrirEncerrar }, "Encerrar"),
  ];
}

// Janela "Encerrar": termina a partida em andamento ou fecha a sala de vez.
function abrirEncerrar() {
  fecharEncerrar();
  const estado = app.estado;
  const emAndamento = Boolean(estado) && ['pergunta', 'revelacao'].includes(estado.fase);
  const caixa = h("div", { class: "modal", id: "encerrar", role: "dialog", "aria-modal": "true", "aria-labelledby": "encerrar-titulo",
    onclick: (ev) => { if (ev.target.id === "encerrar") fecharEncerrar(); } },
    h("div", { class: "modal-caixa encerrar-caixa" },
      h("h2", { id: "encerrar-titulo" }, "Encerrar"),
      emAndamento
        ? h("div", { class: "opcao-encerrar" },
          h("button", { class: "btn primario grande", onclick: () => { fecharEncerrar(); acao("encerrar"); } }, "Encerrar a partida agora"),
          h("p", { class: "nota" }, "A partida termina agora e o pódio aparece com os pontos até aqui. A sala continua aberta para outra partida."))
        : null,
      h("div", { class: "opcao-encerrar" },
        h("button", { class: "btn grande perigo-forte", onclick: encerrarSala }, "Encerrar a sala"),
        h("p", { class: "nota" }, `Todos saem da sala ${app.codigo} e o código deixa de funcionar. Não dá para desfazer.`)),
      h("button", { class: "btn discreto", onclick: fecharEncerrar }, "Cancelar")));
  document.body.append(caixa);
  caixa.querySelector("button").focus();
}

function fecharEncerrar() {
  document.getElementById("encerrar")?.remove();
}

document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") fecharEncerrar();
});

async function encerrarSala(ev) {
  const botao = ev.currentTarget;
  botao.disabled = true;
  try {
    await enviar(`salas/${app.codigo}/organizador`, { acao: "fechar_sala" });
  } catch (erro) {
    botao.disabled = false;
    return avisar(erro.message, "erro");
  }
  fecharEncerrar();
  guardado.apagar("rdp:ultima-sala");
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
              if (navigator.share) await navigator.share({ title: "Roda de Perguntas", text: `Entre na sala ${estado.codigo}`, url: link });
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
  const rotulo = { pendente: "Aguardando", liberado: "Na roda", recusado: "Não liberado" };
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
          h("span", { class: "nome" }, j.nome, j.organizador ? h("small", {}, " (organizador)") : null),
          h("span", { class: "selo" }, rotulo[j.status]),
          h("span", { class: "acoes" },
            j.status === "pendente" ? h("button", { class: "btn pequeno primario", onclick: () => acao("liberar", { id: j.id }) }, "Liberar") : null,
            j.status === "pendente" ? h("button", { class: "btn pequeno", onclick: () => acao("recusar", { id: j.id }) }, "Recusar") : null,
            j.status === "liberado" && !j.organizador ? h("button", { class: "btn pequeno", onclick: () => confirm(`Tirar ${j.nome} da roda?`) && acao("recusar", { id: j.id }) }, "Tirar") : null,
            j.status === "recusado" ? h("button", { class: "btn pequeno", onclick: () => acao("remover", { id: j.id }) }, "Permitir novo pedido") : null))))
      : h("p", { class: "nota" }, "Ninguém entrou ainda. Mostre o QR Code para a família."));
}

function painelRegras(estado) {
  const c = estado.config;
  const ativos = new Set(c.temas);
  const disponiveis = totalDisponivel(estado);
  const souJogador = estado.jogadores.some((j) => j.organizador);
  return h("section", { class: "painel regras so-org" },
    h("h2", {}, "Regras da partida"),
    h("fieldset", {},
      h("legend", {}, "Temas"),
      h("div", { class: "temas-opcoes" }, estado.temas.map((t) =>
        h("label", { class: "check" },
          h("input", { type: "checkbox", checked: ativos.has(t.id), onchange: (ev) => {
            const novos = estado.temas.map((x) => x.id).filter((x) => (x === t.id ? ev.target.checked : ativos.has(x)));
            if (!novos.length) {
              ev.target.checked = true;
              return avisar("Deixe pelo menos um tema.", "erro");
            }
            acao("configurar", { temas: novos });
          } }),
          h("span", {}, t.nome, " ", h("small", {}, `(${perguntasTema(t, c.faixa)})`),
            t.padrao === false ? h("small", {}, " · opcional") : null)))),
      h("p", { class: "acoes", style: "margin-top:8px" },
        h("button", { class: "btn pequeno", type: "button", onclick: () => acao("configurar", { temas: estado.temas.filter((t) => t.padrao !== false || ativos.has(t.id)).map((t) => t.id) }) }, "Marcar temas padrão"))),
    h("fieldset", {},
      h("legend", {}, "Para quem"),
      h("div", { class: "faixas" },
        Object.entries(estado.faixas || FAIXAS).map(([valor, texto]) =>
          h("label", {}, h("input", { type: "radio", name: "faixa", value: valor, checked: c.faixa === valor, onchange: () => acao("configurar", { faixa: valor }) }), texto)))),
    h("label", {}, "Tempo para responder",
      h("select", { onchange: (ev) => acao("configurar", { tempo: Number(ev.target.value) }) },
        estado.tempos.map((s) => h("option", { value: s, selected: s === c.tempo ? true : null }, s ? `${s} segundos` : "Sem limite (o organizador revela)")))),
    h("label", { class: "check" },
      h("input", { type: "checkbox", checked: souJogador, onchange: (ev) => acao("organizador_joga", { joga: ev.target.checked }) }),
      "Eu (organizador) também jogo"),
    h("p", { class: "nota" }, `${disponiveis} perguntas disponíveis com estes filtros. O sorteio evita as que alguém da sala já viu.`),
    h("button", { class: "btn primario grande", disabled: !estado.em_jogo || disponiveis < 5, onclick: () => acao("iniciar", { vistas: vistas() }) },
      !estado.em_jogo ? "Libere ao menos uma pessoa" : disponiveis < 5 ? "Selecione temas com perguntas nesta faixa" :
        estado.fase === "final" ? "Jogar outra partida" : "Começar a partida"));
}

function telaOrganizador(estado) {
  $topo.replaceChildren(...botoesTopoOrganizador());
  manterTelaAcesa();
  guardado.gravar("rdp:ultima-sala", estado.codigo);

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
      h("div", { class: "duas-colunas" }, painelPlacar(estado, "Classificação final"), painelFeed(estado)),
      h("div", { class: "duas-colunas" }, painelRegras(estado), painelParticipantes(estado)),
      painelConvite(estado, true));
    return;
  }

  const p = estado.pergunta;
  const revelada = estado.fase === "revelacao";
  const souJogador = Boolean(estado.eu && estado.eu.status === "liberado");
  const naRoda = estado.jogadores.filter((j) => j.status === "liberado");
  const ultima = estado.numero >= estado.total;

  let rodape;
  if (!revelada) {
    rodape = [
      h("ul", { class: "chips", "aria-label": "Quem já respondeu" }, naRoda.map((j) => h("li", { class: j.respondeu ? "ja" : "" }, j.nome))),
      h("p", { class: "nota" }, `${p.respondidas} de ${naRoda.length} responderam.`, p.tempo ? " A resposta aparece quando o tempo acaba ou todos respondem." : ""),
      h("div", { class: "acoes" },
        h("button", { class: "btn primario", onclick: () => acao("revelar") }, "Revelar resposta"),
        h("button", { class: "btn pequeno", onclick: abrirEncerrar }, "Encerrar partida")),
    ];
  } else {
    const respostas = estado.org.respostas || {};
    const ganhos = estado.org.ganhos || {};
    rodape = [
      explicacao(p),
      h("ul", { class: "respostas-org", "aria-label": "Respostas de cada um" }, Object.entries(respostas).map(([nome, a]) =>
        h("li", { class: a === p.certa ? "ok" : (a == null ? "nao" : "") },
          `${nome}: ${a == null ? "—" : LETRAS[a]}${ganhos[nome] ? ` (+${ganhos[nome]})` : ""}`))),
      h("div", { class: "acoes centro", style: "margin-top:14px" },
        h("button", { class: "btn primario enorme", title: "Atalho: barra de espaço", onclick: () => acao("proxima") },
          ultima ? "Ver o resultado final" : "Próxima pergunta"),
        ultima ? null : h("button", { class: "btn pequeno so-org", onclick: abrirEncerrar }, "Encerrar partida")),
    ];
  }

  trocarTela("org-jogo",
    h("div", { class: "org-grade jogo" },
      h("section", { class: "painel principal" },
        cabecalhoPergunta(estado),
        listaAlternativas(estado, { responder: souJogador, contagem: true }),
        souJogador && !revelada && estado.eu.resposta != null ? h("p", { class: "aguarde so-org" }, `Sua resposta: ${LETRAS[estado.eu.resposta]}`) : null,
        rodape),
      painelPlacar(estado, revelada ? "Placar" : `Placar · Sala ${estado.codigo}`),
      painelParticipantes(estado, true),
      painelFeed(estado),
      painelConvite(estado, true)));
}

document.addEventListener("keydown", (ev) => {
  if (ev.code !== "Space" || ev.repeat || !app.token || app.estado?.fase !== "revelacao") return;
  if (ev.target.closest("input,select,textarea,button")) return;
  ev.preventDefault();
  acao("proxima");
});

// ------------------------------------------------------------ início

if (app.codigo) {
  $app.replaceChildren(h("p", { class: "carregando" }, `Abrindo a sala ${app.codigo}…`));
  acompanhar();
} else {
  telaInicio();
}
