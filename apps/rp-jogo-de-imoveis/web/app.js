"use strict";
// RP Jogo de Imóveis: telas de início, entrada, jogador (celular) e organizador (tabuleiro na TV).

const API = "api/";
const $app = document.getElementById("app");
const $topo = document.getElementById("topo-acoes");
const ICONES = { inicio: "🏁", noticia: "📰", imposto: "🧾", descanso: "🌳" };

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
  codigo: (parametros.get("sala") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4),
  token: null,
  cidade: null,
  estado: null,
  versao: 0,
  tela: null,
  geracao: 0,
  voz: guardado.ler("rpi:voz") === "1",
  telao: false,
  qr: null,
  vistos: { lance: 0, noticia: 0 },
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
const ACOES_UNICAS = new Set(["iniciar", "encerrar", "nova_partida", "jogar_por", "rolar", "comprar", "passar"]);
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
  desenhar();
  efeitos(anterior, estado);
  if (estado.lance) app.vistos.lance = estado.lance.n;
  if (estado.noticia) app.vistos.noticia = estado.noticia.n;
}

const jogadorPorId = (estado, id) => estado.jogadores.find((j) => j.id === id);
const minhaVez = (estado) => Boolean(estado.eu && estado.vez === estado.eu.id && estado.fase === "jogando");

function efeitos(antes, agora) {
  if (!antes) return;
  if (minhaVez(agora) && !minhaVez(antes)) {
    avisar("Sua vez! Jogue os dados.", "vitoria");
    vibrar([120, 60, 120]);
  }
  const novas = agora.propostas.filter((p) => agora.eu && p.para === agora.eu.id && !antes.propostas.some((q) => q.id === p.id));
  if (novas.length) {
    avisar("Você recebeu uma proposta de troca!", "vitoria");
    vibrar(200);
  }
  if (app.token && app.voz) {
    const noticia = agora.noticia;
    if (noticia && noticia.n !== app.vistos.noticia) falar(`${noticia.titulo}. ${noticia.texto}`);
    else if (agora.vez && agora.vez !== antes.vez) {
      const quem = jogadorPorId(agora, agora.vez);
      if (quem) falar(`Vez de ${quem.nome}`);
    }
  }
  if (agora.fase === "final" && antes.fase !== "final") {
    vibrar([200, 80, 200, 80, 400]);
    const primeiros = agora.ranking.filter((r) => r.posicao === 1);
    if (app.token && app.voz && primeiros.length) falar(`${listaNomes(primeiros.map((r) => r.nome))} venceu!`);
  }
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

// ------------------------------------------------------------ tabuleiro

// Casa i do contorno de uma grade 7 × 7, no sentido horário a partir do canto de cima.
function lugar(i) {
  if (i <= 6) return [1, i + 1];
  if (i <= 11) return [i - 5, 7];
  if (i <= 18) return [7, 7 - (i - 12)];
  return [7 - (i - 18), 1];
}

function tabuleiro(estado) {
  const cidade = app.cidade;
  const lance = estado.lance;
  const noticia = estado.noticia;
  const noticiaNova = noticia && noticia.n !== app.vistos.noticia;
  const fichas = {};
  for (const j of estado.jogadores) if (j.posicao != null) (fichas[j.posicao] ||= []).push(j);
  const casas = cidade.casas.map((casa, i) => {
    const [linha, coluna] = lugar(i);
    const classes = ["casa"];
    const vars = {};
    let conteudo;
    if (casa.especial) {
      classes.push("especial", casa.tipo);
      conteudo = [h("span", { class: "icone-casa", "aria-hidden": "true" }, ICONES[casa.tipo] || "•"), h("span", { class: "nome-casa" }, casa.curto)];
    } else {
      const imovel = estado.imoveis[casa.id];
      const valor = estado.valor[casa.id];
      vars["--grupo"] = cidade.grupo[casa.grupo].cor;
      if (imovel) {
        const dono = jogadorPorId(estado, imovel.dono);
        classes.push("comprada");
        vars["--dono"] = dono ? dono.cor : "#888";
      }
      conteudo = [
        h("span", { class: "faixa", "aria-hidden": "true" }),
        valor.pct !== 100 ? h("span", { class: "seta " + (valor.pct > 100 ? "sobe" : "desce") }, valor.pct > 100 ? "▲" : "▼") : null,
        h("span", { class: "nome-casa" }, casa.curto),
        h("span", { class: "preco-casa" }, imovel ? grana(imovel.aluguel) : grana(valor.preco)),
        imovel && imovel.nivel ? h("span", { class: "niveis", "aria-label": `${imovel.nivel} melhorias` }, "■".repeat(imovel.nivel)) : null,
      ];
      if (noticiaNova && noticia.bairros.includes(casa.id) && noticia.bairros.length < cidade.bairros.length) classes.push("noticiada");
    }
    if (lance && lance.para === i) classes.push("chegou");
    const quem = fichas[i] || [];
    return h("button", { class: classes.join(" "), type: "button", style: `grid-row:${linha};grid-column:${coluna}`, vars,
      "aria-label": `${casa.nome}${quem.length ? ", aqui: " + listaNomes(quem.map((j) => j.nome)) : ""}`,
      onclick: () => abrirDetalhe(i) },
      conteudo,
      quem.length ? h("span", { class: "fichas" }, quem.map((j) => h("span", { class: "ficha", vars: { "--cor": j.cor }, title: j.nome }))) : null);
  });
  return h("div", { class: "tabuleiro", role: "group", "aria-label": `Tabuleiro de ${cidade.cidade}` }, casas, centroTabuleiro(estado));
}

function dados(estado) {
  const lance = estado.lance;
  if (!lance) return null;
  const novo = lance.n !== app.vistos.lance;
  return h("div", { class: "dados", "aria-label": `Dados: ${lance.dados[0]} e ${lance.dados[1]}` },
    lance.dados.map((d) => h("span", { class: "dado" + (novo ? " rolou" : "") }, d)));
}

function cartaoNoticia(estado) {
  const n = estado.noticia;
  if (!n) return null;
  return h("div", { class: `cartao-noticia ${n.bom ? "bom" : "ruim"}${n.n !== app.vistos.noticia ? " novo" : ""}` },
    h("p", { class: "etiqueta" }, `📰 Notícia · rodada ${n.rodada}`),
    h("strong", {}, n.titulo),
    h("p", {}, n.texto),
    n.detalhe ? h("p", { class: "efeito" }, n.detalhe) : null);
}

function centroTabuleiro(estado) {
  const vez = estado.vez ? jogadorPorId(estado, estado.vez) : null;
  let titulo;
  if (estado.fase === "final") titulo = h("p", { class: "vez-de" }, "Fim de jogo!");
  else if (estado.fase === "espera") titulo = h("p", { class: "vez-de" }, app.cidade.jogo);
  else if (vez) {
    const decidindo = estado.etapa === "comprar" ? " · decidindo a compra" : estado.etapa === "melhorar" ? " · decidindo a melhoria" : "";
    titulo = h("p", { class: "vez-de" }, h("span", { class: "ficha", vars: { "--cor": vez.cor } }), `Vez de ${vez.nome}${decidindo}`);
  }
  return h("div", { class: "centro-tab" },
    estado.fase === "jogando" ? h("p", { class: "rodada" }, `Rodada ${estado.rodada} de ${estado.config.rodadas}`) : null,
    titulo,
    dados(estado),
    cartaoNoticia(estado));
}

function abrirDetalhe(i) {
  const estado = app.estado;
  const casa = app.cidade.casas[i];
  fecharModal();
  let corpo;
  if (casa.especial) {
    corpo = [h("h2", {}, `${ICONES[casa.tipo] || ""} ${casa.nome}`), h("p", {}, casa.descricao)];
    if (casa.tipo === "inicio") corpo.push(h("p", { class: "nota" }, `Salário: ${grana(app.cidade.regras.salario)}`));
    if (casa.tipo === "imposto") corpo.push(h("p", { class: "nota" }, `${grana(app.cidade.regras.imposto_por_bairro)} por bairro e ${grana(app.cidade.regras.imposto_por_melhoria)} por melhoria.`));
  } else {
    const imovel = estado.imoveis[casa.id];
    const valor = estado.valor[casa.id];
    const dono = imovel ? jogadorPorId(estado, imovel.dono) : null;
    const grupo = app.cidade.grupo[casa.grupo];
    const doGrupo = app.cidade.bairros.filter((b) => b.grupo === casa.grupo).map((b) => b.nome);
    const mult = app.cidade.regras.multiplicador_aluguel;
    const base = Math.round(casa.aluguel * valor.pct / 100);
    corpo = [
      h("p", { class: "etiqueta" }, `Grupo ${grupo.nome}`),
      h("h2", {}, casa.nome),
      h("p", { class: "nota" }, casa.descricao),
      h("div", { class: "oferta", vars: { "--grupo": grupo.cor } }, h("dl", {},
        h("dt", {}, "Dono"), h("dd", {}, dono ? dono.nome : "À venda"),
        h("dt", {}, "Valor hoje"), h("dd", {}, `${grana(valor.preco)}${valor.pct !== 100 ? ` (${valor.pct > 100 ? "+" : ""}${valor.pct - 100}%)` : ""}`),
        h("dt", {}, imovel ? "Aluguel agora" : "Aluguel"), h("dd", {}, grana(imovel ? imovel.aluguel : base)),
        h("dt", {}, "Melhoria"), h("dd", {}, `${grana(casa.melhoria)} cada`),
        h("dt", {}, "Aluguel com melhorias"), h("dd", {}, mult.slice(1).map((m) => grana(base * m)).join(" · ")))),
      h("p", { class: "nota" }, `Quem tem ${listaNomes(doGrupo)} cobra aluguel em dobro nos bairros sem melhoria.`),
    ];
  }
  abrirModal(h("div", { class: "modal-caixa detalhe-caixa", vars: casa.especial ? {} : { "--grupo": app.cidade.grupo[casa.grupo].cor } },
    corpo, h("button", { class: "btn", onclick: fecharModal }, "Fechar")));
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

function painelRanking(estado, titulo = "Patrimônio") {
  const meuId = estado.eu ? estado.eu.id : null;
  return h("section", { class: "painel placar ranking-imoveis" },
    h("h2", {}, titulo),
    estado.ranking.length
      ? h("ol", { class: "lista" }, estado.ranking.map((r) =>
        h("li", { class: (r.id === meuId ? "eu " : "") + (r.posicao === 1 ? "p1" : "") },
          h("span", { class: "pos" }, `${r.posicao}º`),
          h("span", { class: "nome" }, h("span", { class: "ficha", vars: { "--cor": r.cor } }), r.nome, estado.vez === r.id ? " 🎲" : ""),
          h("span", { class: "pts" }, grana(r.patrimonio), h("small", {}, `${grana(r.dinheiro)} · ${r.bairros} ${r.bairros === 1 ? "bairro" : "bairros"}`)))))
      : h("p", { class: "nota" }, "A partida ainda não começou."),
    estado.fase === "jogando" ? h("p", { class: "nota", style: "margin:8px 0 0" }, "Patrimônio = dinheiro + valor dos bairros + melhorias.") : null);
}

function podio(estado) {
  const top = estado.ranking.filter((r) => r.posicao <= 3);
  const degraus = [1, 2, 3].map((pos) => {
    const quem = top.filter((r) => r.posicao === pos);
    if (!quem.length) return h("div", { class: `degrau p${pos}` });
    return h("div", { class: `degrau p${pos}` },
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

function comoJogar() {
  const r = app.cidade.regras;
  return h("section", { class: "painel como" },
    h("h2", {}, "Como jogar"),
    h("ol", {},
      h("li", {}, `Cada pessoa começa com ${grana(r.dinheiro_inicial)}. Na sua vez, jogue os dois dados e ande pelo tabuleiro de Rio Preto.`),
      h("li", {}, "Caiu num bairro à venda? Compre ou passe. Caiu no bairro de alguém? Pague o aluguel."),
      h("li", {}, `Caiu no seu bairro? Faça uma melhoria (até ${r.max_melhorias}) e o aluguel sobe. Quem tem o grupo inteiro cobra aluguel em dobro.`),
      h("li", {}, "Notícias da cidade valorizam ou desvalorizam bairros, ou mexem no seu bolso. Toda rodada sai uma notícia nova."),
      h("li", {}, "Negocie quando quiser: ofereça bairros e dinheiro em troca de bairros dos outros."),
      h("li", {}, `Passou pela Saída, recebe ${grana(r.salario)}. Ficou sem dinheiro? Seus bairros mais baratos vão para o banco, mas ninguém sai do jogo.`),
      h("li", {}, "No fim das rodadas vence quem tiver o maior patrimônio: dinheiro, bairros e melhorias.")));
}

// ------------------------------------------------------------ telas

function desenhar() {
  const estado = app.estado;
  document.body.classList.toggle("telao", app.telao && Boolean(app.token));
  if (!estado || !app.cidade) return;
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
  const ultima = guardado.ler("rpi:ultima-sala");
  const nomeGuardado = guardado.ler("rpi:nome") || "";

  const formOrganizar = h("form", { class: "painel", onsubmit: async (ev) => {
    ev.preventDefault();
    const dadosForm = new FormData(ev.target);
    const botao = ev.target.querySelector("button");
    botao.disabled = true;
    try {
      const nome = String(dadosForm.get("nome") || "").trim();
      guardado.gravar("rpi:nome", nome);
      const sala = await enviar("salas", { nome, joga: dadosForm.get("joga") === "on" });
      guardado.gravar("rpi:org:" + sala.codigo, sala.token);
      guardado.gravar("rpi:ultima-sala", sala.codigo);
      location.href = "?sala=" + sala.codigo;
    } catch (erro) {
      avisar(erro.message, "erro");
      botao.disabled = false;
    }
  } },
    h("h2", {}, "Organizar"),
    h("p", { class: "nota" }, "Você abre a sala e mostra o tabuleiro na TV. Cada pessoa joga no próprio celular."),
    h("label", {}, "Seu nome", h("input", { name: "nome", required: true, maxlength: 20, autocomplete: "nickname", value: nomeGuardado })),
    h("label", { class: "check" }, h("input", { type: "checkbox", name: "joga", checked: true }), "Eu também quero jogar"),
    h("button", { class: "btn primario", type: "submit" }, "Abrir sala"));

  const formEntrar = h("form", { class: "painel", onsubmit: (ev) => {
    ev.preventDefault();
    const codigo = String(new FormData(ev.target).get("codigo") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (codigo.length !== 4) return avisar("O código tem 4 letras ou números.", "erro");
    location.href = "?sala=" + codigo;
  } },
    h("h2", {}, "Entrar numa sala"),
    h("p", { class: "nota" }, "Leia o QR Code da tela do organizador ou digite o código da sala."),
    h("label", {}, "Código da sala", h("input", { name: "codigo", required: true, maxlength: 4, autocomplete: "off", autocapitalize: "characters", class: "codigo-input" })),
    h("button", { class: "btn primario", type: "submit" }, "Entrar"));

  const exemplo = { fase: "espera", jogadores: [], imoveis: {}, valor: Object.fromEntries(app.cidade.bairros.map((b) => [b.id, { pct: 100, preco: b.preco }])), config: {} };
  trocarTela("inicio",
    h("section", { class: "abertura" },
      h("h1", {}, "Compre os bairros de Rio Preto, cobre aluguel e negocie com a família."),
      h("p", { class: "lead" }, `${app.cidade.bairros.length} bairros, dados, notícias que mexem com o valor dos imóveis e partida com hora para acabar. Sem cadastro.`)),
    ultima && guardado.ler("rpi:org:" + ultima)
      ? h("p", { class: "retomar" }, h("a", { class: "btn", href: "?sala=" + ultima }, `Voltar para a sala ${ultima}`))
      : null,
    h("div", { class: "duas-colunas" }, formOrganizar, formEntrar),
    h("div", { class: "duas-colunas" }, comoJogar(), h("section", { class: "painel" }, h("h2", {}, "O tabuleiro"), tabuleiro(exemplo))));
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
  $topo.replaceChildren();
  const cabecalho = titulo || (mensagem && mensagem.includes("encerrada") ? "Sala encerrada" : "Sala não encontrada");
  trocarTela("inexistente",
    h("section", { class: "painel centro" },
      h("h1", {}, cabecalho),
      h("p", {}, mensagem || "Confira o código com quem está organizando."),
      h("a", { class: "btn primario", href: "./" }, "Voltar ao início")));
}

function telaEntrar(estado) {
  $topo.replaceChildren();
  const aberta = estado.fase !== "final";
  const form = h("form", { class: "painel", onsubmit: async (ev) => {
    ev.preventDefault();
    const botao = ev.target.querySelector("button");
    botao.disabled = true;
    try {
      const nome = String(new FormData(ev.target).get("nome") || "").trim();
      guardado.gravar("rpi:nome", nome);
      app.tela = null;
      aplicar(await enviar(`salas/${app.codigo}/entrar`, { nome }));
    } catch (erro) {
      app.tela = "entrar";
      avisar(erro.message, "erro");
      botao.disabled = false;
    }
  } },
    h("label", {}, "Seu nome ou apelido", h("input", { name: "nome", required: true, maxlength: 20, autocomplete: "nickname", value: guardado.ler("rpi:nome") || "" })),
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
    return h("p", { class: "vez-outro" }, vez ? `Vez de ${vez.nome}. Enquanto isso, dá para negociar.` : "");
  }
  if (estado.etapa === "rolar") {
    return h("section", { class: "sua-vez" },
      h("h2", {}, "Sua vez!"),
      h("button", { class: "btn grande", onclick: () => { vibrar(40); jogar("rolar"); } }, "🎲 Jogar os dados"));
  }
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
    h("h2", {}, comprar ? "Comprar este bairro?" : "Fazer uma melhoria?"),
    h("div", { class: "oferta", vars: { "--grupo": grupo.cor } },
      h("p", { class: "etiqueta" }, `Grupo ${grupo.nome}`),
      h("h3", {}, bairro.nome),
      h("dl", {},
        h("dt", {}, comprar ? "Preço" : "Custo da melhoria"), h("dd", {}, grana(p.valor)),
        h("dt", {}, "Aluguel hoje"), h("dd", {}, grana(comprar ? base : imovel.aluguel)),
        comprar ? null : [h("dt", {}, "Aluguel depois"), h("dd", {}, grana(base * mult[imovel.nivel + 1]))],
        h("dt", {}, "Seu dinheiro"), h("dd", {}, grana(meuDinheiro)))),
    h("div", { class: "acoes centro" },
      h("button", { class: "btn", onclick: () => jogar("comprar") }, comprar ? `Comprar por ${grana(p.valor)}` : `Melhorar por ${grana(p.valor)}`),
      h("button", { class: "btn secundario", onclick: () => jogar("passar") }, comprar ? "Não comprar" : "Agora não")));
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
  return h("section", { class: "painel propostas" },
    h("div", { class: "painel-cab" },
      h("h2", {}, "Negociação"),
      h("button", { class: "btn pequeno primario", onclick: abrirNegociar }, "🤝 Propor troca")),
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
      : h("p", { class: "nota", style: "margin:8px 0 0" }, "Troque bairros com os outros jogadores, com ou sem dinheiro no meio. Dá para negociar fora da sua vez."));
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

function painelMeu(estado) {
  const eu = estado.eu;
  if (!eu || !eu.na_partida) return null;
  const meu = jogadorPorId(estado, eu.id);
  const linha = estado.ranking.find((r) => r.id === eu.id);
  const meus = bairrosDe(estado, eu.id);
  const casa = app.cidade.casas[meu.posicao];
  return h("section", { class: "painel" },
    h("div", { class: "meu-painel" },
      h("div", { class: "cifra" }, h("small", {}, "Dinheiro"), h("strong", {}, grana(meu.dinheiro))),
      h("div", { class: "cifra" }, h("small", {}, "Patrimônio"), h("strong", {}, linha ? grana(linha.patrimonio) : "—")),
      h("div", { class: "cifra" }, h("small", {}, "Você está em"), h("strong", { style: "font-size:1.05rem;display:flex;align-items:center;gap:6px" },
        h("span", { class: "ficha", vars: { "--cor": meu.cor } }), casa.nome))),
    h("h2", { style: "margin-top:14px" }, `Meus bairros (${meus.length})`),
    meus.length
      ? h("ul", { class: "lista meus-bairros" }, meus.map((b) => {
        const bairro = app.cidade.bairro[b];
        const imovel = estado.imoveis[b];
        const valor = estado.valor[b];
        return h("li", { vars: { "--grupo": app.cidade.grupo[bairro.grupo].cor } },
          h("span", { class: "nome" }, bairro.nome, imovel.nivel ? ` ${"■".repeat(imovel.nivel)}` : ""),
          h("small", {}, `aluguel ${grana(imovel.aluguel)} · vale ${grana(valor.preco)}${valor.pct !== 100 ? ` (${valor.pct > 100 ? "+" : ""}${valor.pct - 100}%)` : ""}`));
      }))
      : h("p", { class: "nota" }, "Você ainda não tem bairros."));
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
  const botaoSair = !eu.organizador
    ? h("p", { class: "centro" }, h("button", { class: "btn discreto", onclick: sair }, "Sair da sala"))
    : null;

  if (estado.fase === "espera") {
    return trocarTela("jogador-espera",
      h("section", { class: "painel centro" },
        h("p", { class: "etiqueta" }, `Partida ${estado.partida}`),
        h("h1", {}, "Você está no jogo!"),
        h("p", {}, `Aguarde ${estado.organizador_nome} começar. ${estado.config.rodadas} rodadas.`)),
      h("div", { class: "duas-colunas" },
        h("section", { class: "painel" },
          h("h2", {}, `Jogadores (${estado.em_jogo})`),
          h("ul", { class: "chips" }, estado.jogadores.map((j) => h("li", {}, j.nome)))),
        comoJogar()),
      botaoSair);
  }

  if (estado.fase === "final") {
    const minha = estado.ranking.find((r) => r.id === eu.id);
    return trocarTela("jogador-final",
      h("section", { class: "painel centro" },
        h("p", { class: "etiqueta" }, `Fim da partida ${estado.partida}`),
        podio(estado),
        minha ? h("p", { class: "lead" }, `Você ficou em ${minha.posicao}º lugar com patrimônio de ${grana(minha.patrimonio)}.`) : null,
        h("p", { class: "nota" }, "Aguarde o organizador abrir a próxima partida.")),
      h("div", { class: "duas-colunas" }, painelRanking(estado, "Classificação"), painelFeed(estado)),
      botaoSair);
  }

  if (!eu.na_partida) {
    return trocarTela("jogador-fora",
      h("section", { class: "painel centro" }, h("h1", {}, "Partida em andamento"), h("p", {}, "Aguarde o organizador.")),
      tabuleiro(estado));
  }
  trocarTela("jogador-jogo",
    painelAcao(estado),
    painelMeu(estado),
    painelPropostas(estado),
    h("section", { class: "painel" }, h("h2", {}, "Tabuleiro"), tabuleiro(estado),
      h("p", { class: "nota", style: "margin:8px 0 0" }, "Toque numa casa para ver preço, aluguel e dono.")),
    h("div", { class: "duas-colunas" }, painelRanking(estado), painelFeed(estado)),
    botaoSair);
}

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

function botoesTopoOrganizador() {
  return [
    h("button", { class: "btn pequeno" + (app.voz ? " ativo" : ""), "aria-pressed": String(app.voz), onclick: () => {
      app.voz = !app.voz;
      guardado.gravar("rpi:voz", app.voz ? "1" : "0");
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
  const estado = app.estado;
  const emAndamento = Boolean(estado) && estado.fase === "jogando";
  abrirModal(h("div", { class: "modal-caixa encerrar-caixa", "aria-labelledby": "encerrar-titulo" },
    h("h2", { id: "encerrar-titulo" }, "Encerrar"),
    emAndamento
      ? h("div", { class: "opcao-encerrar" },
        h("button", { class: "btn primario grande", onclick: () => { fecharModal(); acao("encerrar"); } }, "Encerrar a partida agora"),
        h("p", { class: "nota" }, "A partida termina agora e vence quem tem o maior patrimônio. A sala continua aberta para outra partida."))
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
            j.status === "liberado" && !j.organizador ? h("button", { class: "btn pequeno", onclick: () => confirm(`Tirar ${j.nome} do jogo? Os bairros voltam para o banco.`) && acao("recusar", { id: j.id }) }, "Tirar") : null,
            j.status === "recusado" ? h("button", { class: "btn pequeno", onclick: () => acao("remover", { id: j.id }) }, "Permitir novo pedido") : null))))
      : h("p", { class: "nota" }, "Ninguém entrou ainda. Mostre o QR Code para a família."));
}

function painelRegras(estado) {
  const souJogador = estado.jogadores.some((j) => j.organizador);
  const faltam = estado.min_jogadores - estado.em_jogo;
  return h("section", { class: "painel regras so-org" },
    h("h2", {}, "Regras da partida"),
    h("label", {}, "Duração",
      h("select", { onchange: (ev) => acao("configurar", { rodadas: Number(ev.target.value) }) },
        estado.opcoes_rodadas.map((n) => h("option", { value: n, selected: n === estado.config.rodadas ? true : null },
          `${n} rodadas (cerca de ${Math.round(n * Math.max(estado.em_jogo, 2) * 0.4)} min)`)))),
    h("label", { class: "check" },
      h("input", { type: "checkbox", checked: souJogador, onchange: (ev) => acao("organizador_joga", { joga: ev.target.checked }) }),
      "Eu (organizador) também jogo"),
    h("p", { class: "nota" }, `Cada um começa com ${grana(app.cidade.regras.dinheiro_inicial)}. A ordem de jogada é sorteada.`),
    h("button", { class: "btn primario grande", disabled: faltam > 0, onclick: () => acao("iniciar") },
      faltam > 0 ? `Faltam ${faltam} ${faltam === 1 ? "jogador" : "jogadores"}` : (estado.fase === "final" ? "Jogar outra partida" : "Começar a partida")));
}

function telaOrganizador(estado) {
  $topo.replaceChildren(...botoesTopoOrganizador());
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
  trocarTela("org-jogo",
    h("div", { class: "org-grade imoveis" },
      h("div", {},
        souJogador ? painelAcao(estado) : null,
        h("section", { class: "painel" }, tabuleiro(estado))),
      h("div", { class: "lado" },
        painelRanking(estado, `Patrimônio · Sala ${estado.codigo}`),
        painelParticipantes(estado, true),
        souJogador ? painelPropostas(estado) : null,
        painelFeed(estado),
        vez && !(souJogador && vez.id === estado.eu.id)
          ? h("p", { class: "acoes so-org" },
            h("button", { class: "btn pequeno", onclick: () => confirm(`Jogar por ${vez.nome}? Os dados são jogados e ninguém compra nada.`) && acao("jogar_por") },
              `Destravar a vez de ${vez.nome}`))
          : null,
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
