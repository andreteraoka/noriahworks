"use strict";
// Brincadeira dos Números: telas de início, entrada, jogador e organizador (telão).

const LETRAS = "BINGO";
const API = "api/";
const PREMIO_TEXTO = {
  horizontal: "a linha horizontal",
  vertical: "a linha vertical",
  cheia: "a cartela cheia",
  azarao: "o azarão",
};
const PREMIO_AJUDA = {
  horizontal: "Primeira cartela com uma linha deitada completa.",
  vertical: "Primeira cartela com uma coluna em pé completa.",
  cheia: "Primeira cartela com os 24 números marcados.",
  azarao: "Última cartela a ficar cheia. A rodada continua até todo mundo completar.",
};
const PREMIOS_ORDEM = ["horizontal", "vertical", "cheia", "azarao"];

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
  let id = guardado.ler("bdn:aparelho");
  if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    guardado.gravar("bdn:aparelho", id);
  }
  return id;
}

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const letra = (n) => LETRAS[Math.floor((n - 1) / 15)];

function listaNomes(nomes) {
  if (nomes.length <= 1) return nomes.join("");
  return nomes.slice(0, -1).join(", ") + " e " + nomes[nomes.length - 1];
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
  auto: Number(guardado.ler("bdn:auto") || 0),
  voz: guardado.ler("bdn:voz") === "1",
  telao: false,
  sorteando: false,
  ultimoSorteio: 0,
  qr: null,
};
if (app.codigo) {
  // Link do painel para outra tela (TV, notebook): ?sala=XXXX#org=<token>.
  const tokenNoLink = new URLSearchParams(location.hash.slice(1)).get("org");
  if (tokenNoLink) {
    guardado.gravar("bdn:org:" + app.codigo, tokenNoLink);
    history.replaceState(null, "", location.pathname + location.search);
  }
  app.token = guardado.ler("bdn:org:" + app.codigo);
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

async function acao(nome, extra = {}) {
  try {
    aplicar(await enviar(`salas/${app.codigo}/organizador`, { acao: nome, ...extra }));
  } catch (erro) {
    avisar(erro.message, "erro");
  }
}

async function acompanhar() {
  const minha = ++app.geracao;
  while (minha === app.geracao) {
    let resposta;
    try {
      const anterior = app.versao;
      resposta = await fetch(`${API}salas/${app.codigo}/estado?v=${app.versao}&d=${aparelho}`, {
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
    guardado.apagar("bdn:org:" + app.codigo);
    app.token = null;
  }
  desenhar();
  efeitos(anterior, estado);
}

function efeitos(antes, agora) {
  if (!antes) return;
  const nova = agora.sorteados.length > antes.sorteados.length ? agora.sorteados.at(-1) : null;
  if (nova && app.token && app.voz) falar(`${letra(nova)}, ${nova}`);
  if (nova && agora.eu && agora.eu.cartela && agora.eu.cartela.flat().includes(nova)) vibrar(60);

  const ganhosAntes = antes.eu ? antes.eu.ganhou.length : 0;
  if (agora.eu && agora.eu.ganhou.length > ganhosAntes) {
    const premio = agora.eu.ganhou.at(-1);
    avisar(`Você completou ${PREMIO_TEXTO[premio]}!`, "vitoria");
    vibrar([200, 80, 200, 80, 400]);
  } else {
    for (const premio of Object.keys(agora.vencedores)) {
      if (!antes.vencedores[premio] && !app.token) {
        const quem = listaNomes(agora.vencedores[premio].nomes);
        avisar(`${quem} completou ${PREMIO_TEXTO[premio]}!`, "vitoria");
      }
    }
  }
  if (app.token && app.voz && agora.org && agora.org.avisos.length > (antes.org ? antes.org.avisos.length : 0)) {
    falar("Temos ganhador!");
  }
  if (antes.eu && antes.eu.status === "pendente" && agora.eu && agora.eu.status === "liberado") {
    avisar("Você foi liberado! Sua cartela está pronta.", "vitoria");
    vibrar(120);
  }
}

function falar(texto) {
  if (!("speechSynthesis" in window)) return;
  const fala = new SpeechSynthesisUtterance(texto);
  fala.lang = "pt-BR";
  fala.rate = 0.95;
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

// ------------------------------------------------------------ peças visuais

function bola(numero, classe = "") {
  if (!numero) return h("div", { class: "bola vazia " + classe }, h("span", { class: "bola-num" }, "–"));
  return h("div", { class: `bola letra-${letra(numero)} ${classe}`, "aria-label": `${letra(numero)} ${numero}` },
    h("span", { class: "bola-letra" }, letra(numero)),
    h("span", { class: "bola-num" }, numero));
}

function cartela(grade, sorteados, opcoes = {}) {
  const marcados = new Set(sorteados);
  const ultima = sorteados.at(-1);
  const tabela = h("div", { class: "cartela" + (opcoes.mini ? " mini" : ""), role: "grid", "aria-label": "Cartela" });
  for (const l of LETRAS) tabela.append(h("div", { class: `cab letra-${l}`, role: "columnheader" }, l));
  for (const linha of grade) {
    for (const n of linha) {
      if (n === 0) {
        tabela.append(h("div", { class: "casa livre marcada", role: "gridcell", "aria-label": "Livre" }, "★"));
      } else {
        const classes = ["casa"];
        if (marcados.has(n)) classes.push("marcada");
        if (n === ultima && !opcoes.mini) classes.push("nova");
        tabela.append(h("div", { class: classes.join(" "), role: "gridcell" }, n));
      }
    }
  }
  return tabela;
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

function painelPremios(estado) {
  return h("section", { class: "painel premios-painel" },
    h("h2", {}, "Valendo"),
    h("ul", { class: "premios" }, estado.premios.map((p) => {
      const venc = estado.vencedores[p.id];
      return h("li", { class: venc ? "ganho" : "" },
        h("strong", {}, p.nome),
        venc
          ? h("span", {}, `${listaNomes(venc.nomes)} · na ${venc.ordem}ª bola`)
          : h("span", { class: "nota" }, "Ainda valendo"));
    })));
}

function painelFeed(estado) {
  const itens = estado.feed.slice().reverse();
  return h("section", { class: "painel feed-painel" },
    h("h2", {}, "Na roda"),
    h("ul", { class: "feed" }, itens.map((item) => h("li", { class: "feed-" + item.tipo }, item.texto))));
}

function dicaFaltas(estado, faltas) {
  if (!faltas || estado.fase === "espera") return null;
  const abertos = estado.premios.map((p) => p.id).filter((p) => !estado.vencedores[p] && p !== "azarao");
  const textos = abertos.map((p) => {
    const f = faltas[p];
    if (f === 0) return null;
    return `${f === 1 ? "Falta 1" : `Faltam ${f}`} para ${PREMIO_TEXTO[p]}`;
  }).filter(Boolean);
  if (!textos.length) return null;
  return h("p", { class: "dica" + (Object.values(faltas).includes(1) ? " quente" : "") }, textos.join(" · "));
}

function ultimasBolas(sorteados, quantidade) {
  return h("div", { class: "ultimas" }, sorteados.slice(-quantidade - 1, -1).reverse().map((n) => bola(n, "pequena")));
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

function avisoLegal(curto = false) {
  return h("div", { class: "aviso-legal" },
    h("strong", {}, "Só brincadeira. "),
    curto
      ? "Proibido usar em bingo pago, com apostas, venda de cartelas ou prêmios em dinheiro."
      : "Este jogo é para diversão em família e entre amigos. É proibido usá-lo em bingo pago, com venda de cartelas, apostas ou prêmios em dinheiro. Por isso cada sala aceita no máximo 11 cartelas.");
}

function telaInicio() {
  $topo.replaceChildren();
  const ultima = guardado.ler("bdn:ultima-sala");
  const nomeGuardado = guardado.ler("bdn:nome") || "";

  const formOrganizar = h("form", { class: "painel", onsubmit: async (ev) => {
    ev.preventDefault();
    const dados = new FormData(ev.target);
    const botao = ev.target.querySelector("button");
    botao.disabled = true;
    try {
      const nome = String(dados.get("nome") || "").trim();
      guardado.gravar("bdn:nome", nome);
      const sala = await enviar("salas", { nome, joga: dados.get("joga") === "on", aceite: dados.get("aceite") === "on" });
      guardado.gravar("bdn:org:" + sala.codigo, sala.token);
      guardado.gravar("bdn:ultima-sala", sala.codigo);
      location.href = "?sala=" + sala.codigo;
    } catch (erro) {
      avisar(erro.message, "erro");
      botao.disabled = false;
    }
  } },
    h("h2", {}, "Organizar"),
    h("p", { class: "nota" }, "Você abre a sala, libera quem entra e sorteia os números. Sua tela pode ir para a TV ou o projetor."),
    h("label", {}, "Seu nome", h("input", { name: "nome", required: true, maxlength: 20, autocomplete: "nickname", value: nomeGuardado })),
    h("label", { class: "check" }, h("input", { type: "checkbox", name: "joga" }), "Quero uma cartela também"),
    h("label", { class: "check" }, h("input", { type: "checkbox", name: "aceite", required: true }),
      "Confirmo que é só brincadeira, sem apostas nem prêmios em dinheiro"),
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
      h("h1", {}, "Números sorteados, cartela no celular e a família toda junto."),
      h("p", { class: "lead" }, "Cartela tradicional de 75 números com marcação automática. Até 11 cartelas por sala, sem cadastro e sem senha."),
      avisoLegal()),
    ultima && guardado.ler("bdn:org:" + ultima)
      ? h("p", { class: "retomar" }, h("a", { class: "btn", href: "?sala=" + ultima }, `Voltar para a sala ${ultima}`))
      : null,
    h("div", { class: "duas-colunas" }, formOrganizar, formEntrar),
    h("section", { class: "painel como" },
      h("h2", {}, "Como funciona"),
      h("ol", {},
        h("li", {}, "Quem organiza abre a sala e mostra o QR Code."),
        h("li", {}, "Cada pessoa entra com o nome, no próprio celular. Um celular, uma cartela."),
        h("li", {}, "O organizador libera quem pode jogar e escolhe o que vale: linha horizontal, linha vertical, cartela cheia e azarão."),
        h("li", {}, "Os números saem na tela do organizador e são marcados sozinhos em todas as cartelas."),
        h("li", {}, "Quando alguém completa, o organizador recebe o aviso, com a cartela para conferir."))));
}

function telaSalaInexistente(mensagem, titulo) {
  app.geracao++;
  guardado.apagar("bdn:org:" + app.codigo);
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
  const aberta = estado.fase === "espera";
  const form = h("form", { class: "painel", onsubmit: async (ev) => {
    ev.preventDefault();
    const dados = new FormData(ev.target);
    const botao = ev.target.querySelector("button");
    botao.disabled = true;
    try {
      const nome = String(dados.get("nome") || "").trim();
      guardado.gravar("bdn:nome", nome);
      app.tela = null;
      aplicar(await enviar(`salas/${app.codigo}/entrar`, { nome }));
    } catch (erro) {
      app.tela = "entrar";
      avisar(erro.message, "erro");
      botao.disabled = false;
    }
  } },
    h("label", {}, "Seu nome ou apelido", h("input", { name: "nome", required: true, maxlength: 20, autocomplete: "nickname", value: guardado.ler("bdn:nome") || "" })),
    h("label", { class: "check" }, h("input", { type: "checkbox", required: true }), "Entendi: é só brincadeira, sem apostas"),
    h("button", { class: "btn primario", type: "submit", disabled: !aberta }, "Pedir para entrar"),
    aberta ? null : h("p", { class: "nota" }, "A rodada já começou. Atualize a página quando o organizador abrir a próxima."));
  trocarTela("entrar",
    h("section", { class: "abertura centro" },
      h("p", { class: "etiqueta" }, `Sala ${estado.codigo}`),
      h("h1", {}, `Brincadeira de ${estado.organizador_nome}`),
      h("p", { class: "lead" }, `${estado.cartelas} de ${estado.max_cartelas} cartelas em jogo. Sem senha: só o seu nome.`)),
    form,
    avisoLegal(true));
}

function telaJogador(estado) {
  const eu = estado.eu;
  $topo.replaceChildren(h("span", { class: "sala-tag" }, `Sala ${estado.codigo} · ${eu.nome}`));
  if (eu.status === "pendente") {
    return trocarTela("pendente",
      h("section", { class: "painel centro" },
        h("div", { class: "girando", "aria-hidden": "true" }),
        h("h1", {}, "Pedido enviado!"),
        h("p", {}, `Aguarde ${estado.organizador_nome} liberar sua cartela.`),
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
  const ultima = estado.sorteados.at(-1);
  const situacao = {
    espera: "Sua cartela está pronta. Aguarde o organizador começar.",
    jogando: `${estado.sorteados.length} de 75 números sorteados. A marcação é automática.`,
    encerrada: "Rodada encerrada. Aguarde o organizador abrir a próxima.",
  }[estado.fase];
  trocarTela("jogador",
    eu.ganhou.length
      ? h("div", { class: "faixa-vitoria" }, `Você completou ${listaNomes(eu.ganhou.map((p) => PREMIO_TEXTO[p]))}! Mostre ao organizador.`)
      : null,
    h("section", { class: "jogador-topo" },
      bola(ultima, "grande"),
      h("div", {},
        h("p", { class: "situacao" }, situacao),
        ultimasBolas(estado.sorteados, 4))),
    cartela(eu.cartela, estado.sorteados),
    dicaFaltas(estado, eu.faltas),
    h("div", { class: "duas-colunas" }, painelPremios(estado), painelFeed(estado)),
    estado.fase !== "jogando" && !estado.jogadores.find((j) => j.id === eu.id && j.organizador)
      ? h("p", { class: "centro" }, h("button", { class: "btn discreto", onclick: sair }, "Sair da sala"))
      : null);
}

async function sair() {
  if (!confirm("Sair da sala? Sua cartela será liberada para outra pessoa.")) return;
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
      guardado.gravar("bdn:voz", app.voz ? "1" : "0");
      if (app.voz) falar("Voz ligada");
      desenhar();
    } }, app.voz ? "Voz ligada" : "Voz desligada"),
    h("button", { class: "btn pequeno" + (app.telao ? " ativo" : ""), "aria-pressed": String(app.telao), onclick: alternarTelao },
      app.telao ? "Sair do telão" : "Modo telão"),
    h("button", { class: "btn pequeno perigo", onclick: abrirEncerrar }, "Encerrar"),
  ];
}

// Janela "Encerrar": termina a rodada em andamento ou fecha a sala de vez.
function abrirEncerrar() {
  fecharEncerrar();
  const estado = app.estado;
  const emAndamento = Boolean(estado) && ['jogando'].includes(estado.fase);
  const caixa = h("div", { class: "modal", id: "encerrar", role: "dialog", "aria-modal": "true", "aria-labelledby": "encerrar-titulo",
    onclick: (ev) => { if (ev.target.id === "encerrar") fecharEncerrar(); } },
    h("div", { class: "modal-caixa encerrar-caixa" },
      h("h2", { id: "encerrar-titulo" }, "Encerrar"),
      emAndamento
        ? h("div", { class: "opcao-encerrar" },
          h("button", { class: "btn primario grande", onclick: () => { fecharEncerrar(); acao("encerrar"); } }, "Encerrar a rodada agora"),
          h("p", { class: "nota" }, "O sorteio para e a rodada termina. A sala continua aberta para uma nova rodada."))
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
  guardado.apagar("bdn:ultima-sala");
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
        h("p", { class: "nota" }, "Aponte a câmera para o QR Code ou abra ", h("strong", {}, location.host + location.pathname), " e digite o código."),
        h("div", { class: "acoes so-org" },
          h("button", { class: "btn pequeno", onclick: async () => {
            try {
              if (navigator.share) await navigator.share({ title: "Brincadeira dos Números", text: `Entre na sala ${estado.codigo}`, url: link });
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

function painelParticipantes(estado) {
  const pendentes = estado.jogadores.filter((j) => j.status === "pendente");
  const rotulo = { pendente: "Aguardando", liberado: "Com cartela", recusado: "Não liberado" };
  return h("section", { class: "painel participantes" },
    h("div", { class: "painel-cab" },
      h("h2", {}, "Participantes"),
      h("span", { class: "contador" }, `${estado.cartelas}/${estado.max_cartelas} cartelas`)),
    pendentes.length > 1
      ? h("button", { class: "btn primario so-org", onclick: () => acao("liberar_todos") }, `Liberar todos (${pendentes.length})`)
      : null,
    estado.jogadores.length
      ? h("ul", { class: "lista-jogadores" }, estado.jogadores.map((j) =>
        h("li", { class: "st-" + j.status },
          h("span", { class: "nome" }, j.nome, j.organizador ? h("small", {}, " (organizador)") : null),
          h("span", { class: "selo" }, rotulo[j.status]),
          h("span", { class: "acoes so-org" },
            j.status === "pendente" ? h("button", { class: "btn pequeno primario", onclick: () => acao("liberar", { id: j.id }) }, "Liberar") : null,
            j.status === "pendente" ? h("button", { class: "btn pequeno", onclick: () => acao("recusar", { id: j.id }) }, "Recusar") : null,
            j.status === "liberado" && !j.organizador ? h("button", { class: "btn pequeno", onclick: () => acao("recusar", { id: j.id }) }, "Tirar") : null,
            j.status === "recusado" ? h("button", { class: "btn pequeno", onclick: () => acao("remover", { id: j.id }) }, "Permitir novo pedido") : null))))
      : h("p", { class: "nota" }, "Ninguém entrou ainda. Mostre o QR Code para a família."));
}

function painelRegras(estado) {
  const ativos = new Set(estado.premios.map((p) => p.id));
  const eu = estado.jogadores.find((j) => j.organizador);
  return h("section", { class: "painel regras so-org" },
    h("h2", {}, "O que vale nesta rodada"),
    h("div", { class: "opcoes" }, PREMIOS_ORDEM.map((p) =>
      h("label", { class: "check opcao" },
        h("input", { type: "checkbox", checked: ativos.has(p), onchange: (ev) => {
          const novos = PREMIOS_ORDEM.filter((x) => (x === p ? ev.target.checked : ativos.has(x)));
          acao("premios", { premios: novos });
        } }),
        h("span", {}, h("strong", {}, PREMIO_TEXTO[p].replace(/^(a|o) /, "").replace(/^./, (c) => c.toUpperCase())), h("small", {}, PREMIO_AJUDA[p]))))),
    h("label", { class: "check" },
      h("input", { type: "checkbox", checked: Boolean(eu), onchange: (ev) => acao("cartela_organizador", { joga: ev.target.checked }) }),
      "Eu (organizador) também jogo com uma cartela"),
    h("button", { class: "btn primario grande", disabled: !estado.cartelas, onclick: () => acao("iniciar") },
      estado.cartelas ? "Começar a rodada" : "Libere ao menos uma cartela"));
}

function quadroNumeros(sorteados) {
  const saiu = new Set(sorteados);
  const ultima = sorteados.at(-1);
  return h("div", { class: "quadro", "aria-label": "Números sorteados" },
    [...LETRAS].map((l, i) => h("div", { class: "quadro-linha" },
      h("span", { class: `quadro-letra letra-${l}` }, l),
      Array.from({ length: 15 }, (_, k) => {
        const n = i * 15 + k + 1;
        return h("span", { class: "quadro-num" + (saiu.has(n) ? " saiu" : "") + (n === ultima ? " ultima" : "") }, n);
      }))));
}

function painelPlacar(estado) {
  const abertos = estado.premios.map((p) => p.id).filter((p) => p !== "azarao" && !estado.vencedores[p]);
  const jogadores = estado.jogadores.filter((j) => j.status === "liberado" && j.faltas);
  const menor = (j) => Math.min(...(abertos.length ? abertos : ["cheia"]).map((p) => j.faltas[p]));
  jogadores.sort((a, b) => menor(a) - menor(b) || a.faltas.cheia - b.faltas.cheia);
  return h("section", { class: "painel placar" },
    h("h2", {}, "Quem tá perto"),
    h("ul", {}, jogadores.map((j) => {
      const m = menor(j);
      return h("li", { class: m === 1 ? "quente" : m === 0 ? "feito" : "" },
        h("span", { class: "nome" }, j.nome),
        h("span", { class: "falta" },
          j.ganhou.length ? `★ ${j.ganhou.length}` : "",
          " ",
          m === 0 ? "completou" : m === 1 ? "na boa!" : `faltam ${m}`));
    })));
}

function telaOrganizador(estado) {
  $topo.replaceChildren(...botoesTopoOrganizador());
  manterTelaAcesa();
  guardado.gravar("bdn:ultima-sala", estado.codigo);
  const minha = estado.jogadores.find((j) => j.organizador);
  const meuCartao = minha && estado.eu && estado.eu.cartela
    ? h("section", { class: "painel minha so-org" }, h("h2", {}, "Sua cartela"), cartela(estado.eu.cartela, estado.sorteados), dicaFaltas(estado, estado.eu.faltas))
    : null;

  if (estado.fase === "espera") {
    trocarTela("org-espera",
      h("div", { class: "org-titulo" },
        h("h1", {}, `Sala ${estado.codigo}`),
        h("p", { class: "nota" }, `Rodada ${estado.rodada} · organizada por ${estado.organizador_nome}`)),
      h("div", { class: "org-grade espera" }, painelConvite(estado), painelParticipantes(estado), painelRegras(estado), meuCartao),
      avisoLegal(true),
      modalAvisos(estado));
    return;
  }

  const ultima = estado.sorteados.at(-1);
  const restantes = 75 - estado.sorteados.length;
  const controles = estado.fase === "jogando"
    ? h("div", { class: "controles" },
      h("button", { class: "btn primario enorme", title: "Atalho: barra de espaço", disabled: app.sorteando || (estado.org.avisos.length > 0), onclick: sortearAgora }, "Sortear"),
      h("label", { class: "auto so-org" }, "Automático",
        h("select", { onchange: (ev) => {
          app.auto = Number(ev.target.value);
          guardado.gravar("bdn:auto", String(app.auto));
          app.ultimoSorteio = Date.now();
        } }, [0, 5, 8, 12, 20].map((s) => h("option", { value: s, selected: s === app.auto ? true : null }, s ? `a cada ${s} s` : "desligado")))),
      h("button", { class: "btn pequeno", onclick: abrirEncerrar }, "Encerrar rodada"))
    : h("div", { class: "controles so-org" },
      h("button", { class: "btn primario enorme", onclick: () => acao("nova_rodada") }, "Nova rodada"),
      h("p", { class: "nota" }, "Cartelas novas para quem já está na sala. Novas pessoas podem entrar antes de começar."));

  trocarTela("org-jogo",
    h("div", { class: "org-grade jogo" },
      h("section", { class: "painel destaque" },
        h("p", { class: "etiqueta" }, estado.fase === "jogando" ? `Sala ${estado.codigo} · Rodada ${estado.rodada}` : "Rodada encerrada"),
        bola(ultima, "gigante"),
        h("p", { class: "contagem" }, `${estado.sorteados.length} sorteados · ${restantes} restantes`),
        ultimasBolas(estado.sorteados, 6),
        controles),
      h("section", { class: "painel quadro-painel" }, h("h2", {}, "Números que já saíram"), quadroNumeros(estado.sorteados)),
      painelPremios(estado),
      painelPlacar(estado),
      painelFeed(estado),
      meuCartao),
    modalAvisos(estado));
}

async function sortearAgora() {
  if (app.sorteando) return;
  app.sorteando = true;
  app.ultimoSorteio = Date.now();
  try {
    aplicar(await enviar(`salas/${app.codigo}/organizador`, { acao: "sortear" }));
  } catch (erro) {
    avisar(erro.message, "erro");
  } finally {
    app.sorteando = false;
  }
}

document.addEventListener("keydown", (ev) => {
  if (ev.code !== "Space" || ev.repeat || !app.token || app.estado?.fase !== "jogando") return;
  if (ev.target.closest("input,select,textarea,button")) return;
  ev.preventDefault();
  if (!app.estado.org.avisos.length) sortearAgora();
});

setInterval(() => {
  const estado = app.estado;
  if (!app.token || !app.auto || !estado || !estado.org || estado.fase !== "jogando") return;
  if (estado.org.avisos.length || app.sorteando) return;
  if (Date.now() - app.ultimoSorteio >= app.auto * 1000) sortearAgora();
}, 400);

function modalAvisos(estado) {
  const avisos = estado.org ? estado.org.avisos : [];
  if (!avisos.length) return null;
  const aviso = avisos[0];
  const varios = aviso.ganhadores.length > 1;
  const titulo = aviso.premio === "azarao"
    ? (varios ? `${aviso.ganhadores.length} azarões!` : "Temos um azarão!")
    : (varios ? `${aviso.ganhadores.length} pessoas ganharam` : "1 pessoa ganhou");
  return h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "aviso-titulo" },
    h("div", { class: "modal-caixa" },
      h("p", { class: "etiqueta" }, `${aviso.titulo} · bola ${letra(aviso.bola)} ${aviso.bola}`),
      h("h2", { id: "aviso-titulo" }, titulo, varios && aviso.premio !== "azarao" ? h("small", {}, " (empate)") : null),
      h("p", { class: "nomes-vencedores" }, listaNomes(aviso.ganhadores.map((g) => g.nome))),
      h("div", { class: "conferencia" }, aviso.ganhadores.map((g) =>
        h("figure", {}, cartela(g.cartela, estado.sorteados, { mini: true }), h("figcaption", {}, g.nome)))),
      h("p", { class: "nota" }, "Confira as cartelas. O sorteio automático fica pausado até você continuar."),
      h("button", { class: "btn primario grande", onclick: () => acao("lido", { aviso: aviso.id }) },
        avisos.length > 1 ? "Próximo aviso" : (estado.fase === "jogando" ? "Continuar o sorteio" : "Ver resultado"))));
}

// ------------------------------------------------------------ início

if (app.codigo) {
  $app.replaceChildren(h("p", { class: "carregando" }, `Abrindo a sala ${app.codigo}…`));
  acompanhar();
} else {
  telaInicio();
}
