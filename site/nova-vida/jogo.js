// Nova Vida · interface do jogo (versão 0.5). Sem dependências.
// O motor (moral.js) decide pontos, moedas, faltas e finais. Esta camada mede o tempo,
// mostra as telas e salva a partida como uma lista de ações reproduzível.
(() => {
'use strict';
const {casas, pares, julgar, criarMesa, campanha, ECONOMIA} = window.Moral;
const ALMAS = window.ALMAS, R = window.ROTEIRO;
const VERSAO = 5, CHAVE = 'nova-vida-partida', CHAVE_SOM = 'nova-vida-som';
const app = document.getElementById('app');

// ---------- utilidades ----------
const h = (tag, attrs = {}, ...filhos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f.nodeType ? f : String(f));
  return e;
};
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '-');
const img = (nome, attrs = {}) => h('img', {src: `arte/${nome}.webp`, alt: '', draggable: 'false', ...attrs});
const casa = nome => casas.find(c => c.nome === nome);
const NOMES_CURTOS = {'Jardim dos Pequenos':'Pequenos','Palácio das Mãos Abertas':'Mãos Abertas','Lago dos Cristais':'Cristais',
  'Pomar da Aurora':'Pomar','Mosteiro da Serenidade':'Mosteiro','Vale do Silêncio':'Vale','Oficina das Estrelas':'Oficina',
  'Torre dos Espelhos':'Torre','Cofre sem Fundo':'Cofre','Salão dos Desejos':'Salão','Jardim dos Olhos':'Olhos',
  'Banquete Eterno':'Banquete','Fornalha dos Gritos':'Fornalha','Pântano do Amanhã':'Pântano'};
const nomeCurto = n => NOMES_CURTOS[n] || n;
const DESC = Object.fromEntries((window.DESCRICOES || []).map(d => [d.nome, d]));
function gerador(s) { s = (s >>> 0) % 2147483647 || 1; return () => (s = s * 16807 % 2147483647) / 2147483647; }
function hash(t) { let x = 7; for (const c of t) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; }

// ---------- som ----------
const som = {
  ligado: (() => { try { return localStorage.getItem(CHAVE_SOM) !== 'off'; } catch { return true; } })(),
  cache: {},
  tocar(n, vol = 0.7) {
    if (!this.ligado) return;
    try {
      const a = (this.cache[n] ||= new Audio(`audio/${n}.mp3`)).cloneNode();
      a.volume = vol; a.play().catch(() => {});
    } catch {}
  },
  alternar() { this.ligado = !this.ligado; try { localStorage.setItem(CHAVE_SOM, this.ligado ? 'on' : 'off'); } catch {} },
};

// ---------- estado e salvamento ----------
let S = null, mesa = null, fila = null;
function salvar() { try { localStorage.setItem(CHAVE, JSON.stringify(S)); } catch {} }
function carregar() {
  try { const s = JSON.parse(localStorage.getItem(CHAVE)); return s && s.versao === VERSAO ? s : null; } catch { return null; }
}
function apagar() { try { localStorage.removeItem(CHAVE); } catch {} }
function montar() {
  fila = campanha(ALMAS, S.total, gerador(S.semente));
  mesa = criarMesa(S.iniciais, S.total);
  for (const a of S.acoes) {
    if (a.t === 'c') mesa.comprar(a.casa);
    else mesa.decidir(ALMAS.find(x => x.id === a.id), a.destino, a.seg);
  }
}
function novaPartida() {
  const r = gerador(Date.now() ^ (Math.random() * 1e9));
  const profs = Object.keys(R.passados), falhas = ['Rigidez', 'Vaidade', 'Indiferença'];
  S = {versao: VERSAO, semente: Math.floor(r() * 2e9) + 1, total: 40 + Math.floor(r() * 6), iniciais: null,
       acoes: [], passado: {prof: profs[Math.floor(r() * 3)], falha: falhas[Math.floor(r() * 3)]},
       fase: 'abertura', emCurso: null, cenasVistas: 0, tutorial: false};
}
const estado = () => mesa.estado();
const indice = () => estado().livro.length;

// ---------- telas genéricas ----------
function tela(fundo, ...filhos) {
  app.replaceChildren(h('section', {class: 'tela'},
    fundo ? h('div', {class: 'fundo', style: `background-image:url(arte/${fundo}.webp)`}) : null,
    h('div', {class: 'conteudo'}, ...filhos)));
}

// Mostra falas em sequência; chama fim() ao terminar.
function dialogo(falas, fim, fundo = 'sala') {
  let i = 0;
  const passo = () => {
    if (i >= falas.length) return fim();
    const f = falas[i++];
    if (f.quem === 'caronte') som.tocar('caronte', 0.5);
    if (f.quem === 'marechal' && i === 1) som.tocar('passos', 0.5);
    const nome = {marechal: 'O Marechal', caronte: 'Caronte', senhor: 'O Senhor', demiurgo: 'Você'}[f.quem] || '';
    tela(fundo,
      f.objeto ? img(f.objeto, {class: 'objeto-cena'}) : null,
      h('div', {class: 'conteudo dialogo', onclick: passo, role: 'button', tabindex: '0',
        onkeydown: e => (e.key === 'Enter' || e.key === ' ') && passo()},
        f.quem ? img(f.quem, {class: 'falante', alt: nome}) : null,
        h('div', {class: 'balao'}, nome ? h('span', {class: 'nome'}, nome) : null, f.fala,
          h('span', {class: 'continuar'}, i < falas.length ? 'Toque para continuar ▸' : 'Toque para seguir ▸'))));
    app.querySelector('.dialogo').focus({preventScroll: true});
  };
  passo();
}

// ---------- menu ----------
function menu() {
  const salvo = carregar();
  tela('abertura',
    h('div', {class: 'titulo'}, h('h1', {}, 'Nova Vida'),
      h('p', {}, 'Você tem 30 segundos para decidir o destino de uma alma. Quanto da vida dela cabe nesse tempo?')),
    h('div', {class: 'conteudo menu'},
      h('div', {class: 'cartao aviso-conteudo'}, R.aviso),
      salvo && salvo.fase !== 'fim' ? h('button', {class: 'btn grande', onclick: () => { S = carregar() || salvo; montar(); retomar(); }}, 'Continuar') : null,
      h('button', {class: 'btn grande ' + (salvo && salvo.fase !== 'fim' ? 'sec' : ''), onclick: e => {
        if (salvo && salvo.fase !== 'fim' && !e.currentTarget.dataset.certeza) {
          e.currentTarget.dataset.certeza = '1'; e.currentTarget.textContent = 'Toque de novo para apagar a partida salva'; return;
        }
        novaPartida(); salvar();
        dialogo(R.abertura, escolhaInicial);
      }}, salvo && salvo.fase !== 'fim' ? 'Nova partida' : 'Começar'),
      h('div', {class: 'linha'},
        h('button', {class: 'btn sec', 'aria-pressed': String(som.ligado), onclick: e => {
          som.alternar(); e.target.textContent = som.ligado ? 'Som: ligado' : 'Som: desligado';
          e.target.setAttribute('aria-pressed', String(som.ligado)); som.tocar('chave'); }},
          som.ligado ? 'Som: ligado' : 'Som: desligado'),
        h('a', {class: 'btn sec', href: '../', style: 'text-decoration:none;display:grid;place-items:center'}, 'Outros jogos')),
      h('p', {class: 'creditos'}, 'Um jogo Noriah Works · versão 0.5')));
}

function retomar() {
  if (S.fase === 'abertura' || !S.iniciais) return escolhaInicial();
  if (!S.tutorial) return dialogo(R.tutorial, () => { S.tutorial = true; salvar(); proximo(); });
  proximo();
}

// ---------- escolha das duas primeiras casas ----------
function escolhaInicial() {
  const escolha = {Céu: null, Inferno: null};
  const desenhar = () => {
    const lista = lado => casas.filter(c => c.lado === lado).map(c =>
      h('button', {class: 'item-casa', 'aria-pressed': String(escolha[lado] === c.nome), onclick: () => { rolar = app.querySelector('.painel').scrollTop; escolha[lado] = c.nome; som.tocar('papel', .4); desenhar(); }},
        img(slug(c.nome)),
        h('span', {class: 'txt'}, h('b', {}, c.nome), `Recebe quem tem ${c.principal.toLowerCase()} (vale dobrado), ${c.afinidades.map(a => a.toLowerCase()).join(' e ')}.`,
          DESC[c.nome] ? h('span', {class: 'pequeno', style: 'display:block;font-style:italic;margin-top:2px'}, DESC[c.nome].loja) : null)));
    tela('mapa-ceu',
      h('div', {class: 'painel'},
        h('h2', {}, 'Escolha uma casa no céu'), h('div', {class: 'lista-casas'}, lista('Céu')),
        h('h2', {style: 'margin-top:18px'}, 'E uma no inferno'), h('div', {class: 'lista-casas'}, lista('Inferno')),
        h('div', {class: 'rodape'}, h('button', {class: 'btn grande', disabled: !(escolha.Céu && escolha.Inferno), onclick: () => {
          S.iniciais = [escolha.Céu, escolha.Inferno]; S.fase = 'jogo'; montar(); salvar(); som.tocar('chave');
          dialogo(R.tutorial, () => { S.tutorial = true; salvar(); proximo(); });
        }}, escolha.Céu && escolha.Inferno ? `Abrir ${nomeCurto(escolha.Céu)} e ${nomeCurto(escolha.Inferno)}` : 'Escolha as duas casas'))));
    app.querySelector('.painel').scrollTop = rolar;
  };
  let rolar = 0;
  desenhar();
}

// ---------- fluxo principal ----------
function proximo() {
  const s = estado();
  if (s.derrota) return derrota(s.derrota);
  if (s.livro.length >= S.total) return epilogo();
  const semVaga = !Object.values(s.vagas).some(Boolean);
  if (semVaga && !s.vidas && s.moedas >= mesa.economia.preco) return loja(true);
  julgamento(fila[s.livro.length]);
}

// ---------- julgamento ----------
let relogio = null;
function julgamento(alma) {
  const s = estado();
  const PRAZO = mesa.economia.prazo;
  const em = S.emCurso && S.emCurso.id === alma.id ? S.emCurso : (S.emCurso = {id: alma.id, gasto: 0});
  let selecionado = null, aba = 'Céu', inicio = performance.now(), base = em.gasto, pausado = false, encerrado = false;
  const gasto = () => pausado ? base : base + (performance.now() - inicio) / 1000;
  const parte = alma.tipo === 'principal' ? `Os onze segundos · ${alma.parte}/14` : null;
  const matiz = alma.id === '01.01' ? 0 : hash(alma.id) % 360;
  const acessorio = alma.grupo === 'Entregas de moto' ? img('capacete', {class: 'acessorio'}) : null;
  const rosto = img('alma-neutra', {style: `filter:hue-rotate(${matiz}deg)`, alt: alma.nome});
  const figura = h('div', {class: 'alma-grupo'}, rosto, acessorio);
  const tempo = h('div', {class: 'relogio', role: 'timer', 'aria-label': 'Segundos restantes'}, String(PRAZO));
  const minhas = lado => Object.keys(s.vagas).filter(n => casa(n).lado === lado);
  const leitura = h('p', {class: 'leitura'});
  const confirmar = h('button', {class: 'btn', disabled: true, onclick: () => decidir(selecionado)}, 'Carimbar');
  const reenc = h('button', {class: 'btn esc', disabled: !s.vidas, 'aria-pressed': 'false', onclick: () => escolher('Reencarnação')}, `Reencarnar · ${s.vidas}`);
  const listaCasas = h('div', {class: 'casas', role: 'group', 'aria-label': 'Suas casas'});
  const abas = h('div', {class: 'abas', role: 'tablist'});
  const ficha = fichaAlma(alma);
  ficha.append(leitura);

  function desenharCasas() {
    abas.replaceChildren(...['Céu', 'Inferno'].map(l => h('button', {class: 'aba ' + (l === 'Céu' ? 'ceu' : 'inf'), role: 'tab',
      'aria-selected': String(aba === l), onclick: () => { aba = l; desenharCasas(); }},
      `${l} · ${minhas(l).reduce((t, n) => t + s.vagas[n], 0)} vagas`)));
    const ns = minhas(aba);
    listaCasas.replaceChildren(...(ns.length ? ns.map(n => h('button', {class: 'casa', disabled: !s.vagas[n],
      'aria-pressed': String(selecionado === n), onclick: () => escolher(n)},
      img(slug(n)), h('b', {}, nomeCurto(n)), h('span', {class: 'vagas'}, s.vagas[n] ? `${s.vagas[n]} ${s.vagas[n] > 1 ? 'vagas' : 'vaga'}` : 'cheia')))
      : [h('div', {class: 'vazio'}, `Você ainda não tem casa no ${aba.toLowerCase()}. Compre uma entre os casos.`)]));
  }
  function escolher(d) {
    if (encerrado) return;
    selecionado = selecionado === d ? null : d;
    som.tocar('papel', .35);
    reenc.setAttribute('aria-pressed', String(selecionado === 'Reencarnação'));
    reenc.style.outline = selecionado === 'Reencarnação' ? '3px solid var(--marfim)' : '';
    confirmar.disabled = !selecionado;
    confirmar.textContent = selecionado === 'Reencarnação' ? 'Confirmar reencarnação' : selecionado ? `Carimbar ${nomeCurto(selecionado)}` : 'Carimbar';
    ficha.querySelectorAll('.lida').forEach(e => e.classList.remove('lida'));
    if (selecionado && selecionado !== 'Reencarnação') {
      const c = casa(selecionado);
      leitura.textContent = `${nomeCurto(c.nome)} olha ${c.principal} (dobro), ${c.afinidades.join(' e ')}.`;
      [c.principal, ...c.afinidades].forEach(t => ficha.querySelector(`[data-t="${t}"]`)?.classList.add('lida'));
    } else leitura.textContent = selecionado ? 'A alma segue para uma vida nova. Não usa vaga nem rende moeda.' : '';
    desenharCasas();
  }
  function tique() {
    if (encerrado) return;
    const resta = Math.max(0, PRAZO - gasto());
    const n = Math.ceil(resta);
    if (tempo.textContent !== String(n)) {
      tempo.textContent = n;
      if (n <= 5 && n > 0) som.tocar('relogio', .5);
      if (n === 10) rosto.src = 'arte/alma-apreensiva.webp';
      S.emCurso.gasto = gasto(); salvar();
    }
    tempo.classList.toggle('urgente', resta <= 10);
    if (resta <= 0) return decidir('', PRAZO);
    relogio = requestAnimationFrame(tique);
  }
  function pausar() {
    if (pausado || encerrado) return;
    base = gasto(); pausado = true; cancelAnimationFrame(relogio);
    S.emCurso.gasto = base; salvar();
    app.append(h('div', {class: 'pausado'}, h('h2', {}, 'Pausa'),
      h('p', {}, 'A ficha fica escondida. O relógio está parado.'),
      h('button', {class: 'btn grande', onclick: e => { e.target.parentElement.remove(); pausado = false; inicio = performance.now(); tique(); }}, 'Voltar à mesa'),
      h('button', {class: 'btn sec grande', onclick: () => { encerrado = true; menu(); }}, 'Sair para o menu')));
  }
  function decidir(destino, seg) {
    if (encerrado) return;
    encerrado = true; cancelAnimationFrame(relogio);
    document.removeEventListener('visibilitychange', aoOcultar);
    const segundos = seg ?? Math.min(gasto(), PRAZO - 0.001);
    const antes = estado();
    let r;
    try { r = mesa.decidir(alma, destino, segundos); }
    catch (e) { encerrado = false; leitura.textContent = 'Não foi possível: ' + e.message; tique(); return; }
    S.acoes.push({t: 'd', id: alma.id, destino: r.destino, seg: Math.round(segundos * 10) / 10});
    S.emCurso = null; salvar();
    resultado(alma, r, antes, figura, rosto);
  }
  const aoOcultar = () => document.hidden && pausar();
  document.addEventListener('visibilitychange', aoOcultar);

  app.replaceChildren(h('section', {class: 'tela'},
    barraTopo(s, pausar),
    h('div', {class: 'palco', style: 'background-image:url(arte/sala.webp)'}, figura, tempo,
      parte ? h('div', {class: 'selo-parte'}, parte) : null),
    ficha,
    h('div', {class: 'destinos'}, abas, listaCasas, h('div', {class: 'acoes'}, reenc, confirmar))));
  desenharCasas();
  som.tocar('papel', .5);
  tique();
}

function barraTopo(s, pausar) {
  return h('header', {class: 'topo'},
    h('span', {}, `Alma ${String(s.livro.length + 1).padStart(2, '0')}/${S.total}`),
    h('span', {title: 'Moedas'}, `🪙 ${s.moedas}`),
    h('span', {title: 'Faltas'}, `⚠ ${s.faltas} falta${s.faltas === 1 ? '' : 's'}`),
    pausar ? h('button', {class: 'pausa', onclick: pausar, 'aria-label': 'Pausar'}, 'II') : h('span'));
}

function fichaAlma(alma) {
  const barras = [];
  for (const [v, p] of pares) {
    const a = alma.atributos;
    const seg = (n, cls) => h('span', {class: 'seg ' + cls, 'aria-hidden': 'true'}, [1, 2, 3, 4, 5].map(k => h('i', {class: k <= n ? 'on' : ''})));
    barras.push(h('span', {class: 'v', 'data-t': v}, v),
      h('span', {style: 'display:flex;gap:4px;align-items:center', 'aria-label': `${v} ${a[v]} de 5`}, h('span', {class: 'n'}, a[v]), seg(a[v], 'vi')),
      h('span', {style: 'display:flex;gap:4px;align-items:center', 'aria-label': `${p} ${a[p]} de 5`}, seg(a[p], 'pe'), h('span', {class: 'n'}, a[p])),
      h('span', {class: 'p', 'data-t': p}, p));
  }
  return h('article', {class: 'ficha'},
    h('h2', {}, alma.nome),
    h('p', {class: 'sub'}, `${alma.idade} anos · ${alma.grupo}`),
    h('p', {class: 'historia'}, alma.historia),
    h('div', {class: 'barras'}, barras));
}

// ---------- resultado de uma decisão ----------
function resultado(alma, r, antes, figura, rosto) {
  const s = estado();
  const msg = r.destino === 'Extermínio' ? ['O tempo acabou', 'A alma desapareceu de vez. O Marechal anotou duas faltas.', 'alma-medo']
    : r.destino === 'Reencarnação' ? ['Uma nova vida', 'A alma seguiu pelo portal. Não usou vaga nem rendeu moedas.', 'alma-surpresa']
    : r.pontos === 100 ? ['Combinou muito bem', `${alma.nome.split(' ')[0]} se sentiu em casa em ${r.destino}.`, 'alma-alegre']
    : r.pontos === 85 ? ['Combinou bem', `${r.destino} tem lugar para ${alma.nome.split(' ')[0]}.`, 'alma-aliviada']
    : r.pontos === 50 ? ['Combinou pouco', 'Serve, mas a casa combina pouco com a alma.', 'alma-neutra']
    : ['Não combinou', 'Essa casa combina pouco com a alma. Você recebeu uma falta.', 'alma-medo'];
  rosto.src = `arte/${msg[2]}.webp`;
  if (r.destino === 'Extermínio') { som.tocar('desaparecimento'); figura.classList.add('sumiu'); }
  else if (r.destino === 'Reencarnação') som.tocar('portal');
  else { som.tocar('carimbo'); if (r.moedas) setTimeout(() => som.tocar('moeda', .6), 350); }
  const marca = r.destino === 'Extermínio' ? 'Desaparecida' : r.destino === 'Reencarnação' ? 'Reencarnar' : nomeCurto(r.destino);
  const novoAviso = Math.floor(s.faltas / 3) > Math.floor(antes.faltas / 3);
  app.querySelector('.destinos')?.remove();
  app.querySelector('.tela').append(
    h('div', {class: 'carimbo-marca'}, marca),
    h('div', {class: 'resultado'}, h('div', {class: 'cartao'},
      h('h3', {}, msg[0]), h('p', {style: 'margin:0'}, msg[1]),
      h('div', {class: 'ganhos'},
        h('span', {}, `+${r.moedas} moeda${r.moedas === 1 ? '' : 's'}`),
        r.faltas ? h('span', {style: 'color:var(--vinho)'}, `+${r.faltas} falta${r.faltas > 1 ? 's' : ''}`) : null,
        h('span', {}, `Saldo: ${s.moedas}`)),
      h('button', {class: 'btn grande', onclick: () => depois(alma, r, novoAviso)}, 'Continuar'))));
}

// Ordem: derrota, aviso, lembrança/cena, gestão.
function depois(alma, r, novoAviso) {
  const s = estado();
  if (s.derrota) {
    const falas = s.derrota === 'Terceiro aviso' ? [{quem: 'marechal', fala: R.avisos[3]}] : [];
    return dialogo(falas, () => derrota(s.derrota));
  }
  const cenas = [];
  if (novoAviso) { som.tocar('aviso'); cenas.push({quem: 'marechal', fala: R.avisos[s.avisos]}); }
  if (alma.tipo === 'principal' && R.partes[alma.parte]) cenas.push(R.partes[alma.parte]);
  if (alma.tipo === 'memória' && alma.id !== '08.02')
    cenas.push({quem: 'demiurgo', fala: `${alma.nome}... você conhece esse rosto.`}, {quem: 'demiurgo', fala: R.memorias[alma.id]});
  if (alma.id === '08.02') {
    if (r.destino === 'Extermínio') cenas.push(R.alziraExterminada);
    cenas.push(...R.alzira, {quem: 'senhor', fala: R.epilogo.senhorPergunta});
  }
  const seguir = () => s.livro.length >= S.total ? epilogo() : entreCasos();
  cenas.length ? dialogo(cenas, seguir) : seguir();
}

function entreCasos() {
  const s = estado();
  const comprar = s.moedas >= mesa.economia.preco && Object.keys(s.vagas).length < 14;
  const vagas = Object.values(s.vagas).reduce((a, b) => a + b, 0);
  tela('sala',
    h('div', {class: 'conteudo dialogo'},
      img('caronte', {class: 'falante', style: 'width:min(44vw,200px)'}),
      h('div', {class: 'balao'},
        h('span', {class: 'nome'}, 'Entre um caso e outro'),
        `Vagas livres: ${vagas} · Moedas: ${s.moedas} · Reencarnações: ${s.vidas} · Faltas: ${s.faltas}`,
        h('span', {class: 'pequeno', style: 'display:block;margin-top:4px'},
          comprar ? 'Caronte tem chaves para vender. Uma casa nova custa 8 moedas.' :
          vagas <= 2 ? 'Poucas vagas. Junte moedas para abrir outra casa.' : 'Próxima alma na fila.')),
      h('div', {class: 'linha', style: 'margin-top:10px'},
        h('button', {class: 'btn sec', onclick: () => loja(false)}, comprar ? 'Loja de casas ✦' : 'Ver casas'),
        h('button', {class: 'btn', onclick: proximo}, 'Próxima alma'))));
}

// ---------- loja e mapa ----------
function loja(obrigatoria) {
  const aVenda = l => casas.some(c => c.lado === l && !Object.hasOwn(estado().vagas, c.nome));
  let lado = aVenda('Céu') || !aVenda('Inferno') ? 'Céu' : 'Inferno', escolhida = null, confirmando = false;
  const desenhar = () => {
    const s = estado(), preco = mesa.economia.preco;
    const lista = casas.filter(c => c.lado === lado).map(c => {
      const tem = Object.hasOwn(s.vagas, c.nome);
      return h('button', {class: 'item-casa', 'aria-pressed': String(escolhida === c.nome), onclick: () => { escolhida = c.nome; confirmando = false; som.tocar('papel', .4); desenhar(); app.querySelector('.painel').scrollTop = 0; }},
        img(slug(c.nome), {style: tem ? '' : 'filter:saturate(.35) brightness(.9)'}),
        h('span', {class: 'txt'}, h('b', {}, c.nome), `${c.principal} (dobro), ${c.afinidades.join(' e ')}`),
        h('span', {class: 'estado'}, tem ? `${s.vagas[c.nome]} vaga${s.vagas[c.nome] === 1 ? '' : 's'}` : `🔒 ${preco}`));
    });
    const c = escolhida && casa(escolhida), d = escolhida && DESC[escolhida];
    const tem = c && Object.hasOwn(s.vagas, c.nome);
    tela(lado === 'Céu' ? 'mapa-ceu' : 'mapa-inferno',
      h('div', {class: 'painel'},
        h('h2', {}, obrigatoria ? 'Sem vagas! Compre uma casa' : 'Casas da Terceira Pedra'),
        h('p', {class: 'saldo'}, `🪙 ${s.moedas} moedas · uma casa nova custa ${preco} e abre ${mesa.economia.vagas} vagas`),
        h('div', {class: 'abas'}, ['Céu', 'Inferno'].map(l => h('button', {class: 'aba ' + (l === 'Céu' ? 'ceu' : 'inf'), role: 'tab',
          'aria-selected': String(lado === l), onclick: () => { lado = l; escolhida = null; confirmando = false; desenhar(); }}, l))),
        c ? h('div', {class: 'cartao detalhe', style: 'margin:8px 0'},
          h('b', {}, c.nome), d ? h('p', {style: 'margin:4px 0'}, d.descricao) : null,
          d ? h('p', {class: 'fala', style: 'margin:4px 0'}, `Caronte: “${d.caronte}”`) : null,
          tem ? h('p', {style: 'margin:4px 0;font-weight:bold'}, 'Esta casa já é sua.') :
          h('button', {class: 'btn grande', disabled: s.moedas < preco, onclick: () => {
            if (!confirmando) { confirmando = true; return desenhar(); }
            confirmando = false;
            mesa.comprar(c.nome); S.acoes.push({t: 'c', casa: c.nome}); salvar(); som.tocar('chave');
            if (obrigatoria) return proximo();
            desenhar();
          }}, s.moedas < preco ? `Faltam ${preco - s.moedas} moedas` : confirmando ? `Confirmar: pagar ${preco} e ficar com ${s.moedas - preco}` : `Comprar por ${preco} moedas`),
          confirmando ? h('button', {class: 'btn sec grande', style: 'margin-top:6px', onclick: () => { confirmando = false; desenhar(); }}, 'Desistir') : null) : h('p', {class: 'saldo pequeno'}, 'Toque numa casa para ver como é morar lá.'),
        h('div', {class: 'lista-casas'}, lista),
        obrigatoria ? null : h('div', {class: 'rodape'}, h('button', {class: 'btn grande', onclick: proximo}, 'Voltar e chamar a próxima alma'))));
  };
  som.tocar('gaveta', .5);
  desenhar();
}

// ---------- derrota ----------
function derrota(causa) {
  S.fase = 'fim'; salvar();
  const f = R.derrota[causa];
  tela('sala', h('div', {class: 'conteudo final'},
    img(f.quem, {class: 'falante'}),
    h('div', {class: 'balao'}, h('span', {class: 'nome'}, causa === 'Lotação' ? 'Lotação' : 'Fim da partida'), f.fala),
    h('p', {class: 'creditos'}, `Você julgou ${estado().livro.length} de ${S.total} almas.`),
    h('button', {class: 'btn grande', onclick: () => { apagar(); novaPartida(); salvar(); dialogo(R.abertura, escolhaInicial); }}, 'Tentar de novo'),
    h('button', {class: 'btn sec grande', onclick: menu}, 'Menu')));
}

// ---------- epílogo ----------
function epilogo() {
  const s = estado(), cat = mesa.final();
  if (cat !== 'Nova Vida' && cat !== 'A sentença') return derrota(cat);
  const P = R.passados[S.passado.prof];
  const infernais = s.livro.filter(r => r.lado === 'Inferno').map(r => ({r, a: ALMAS.find(x => x.id === r.id)}));
  const alvo = {Rigidez: ['Fornalha dos Gritos', 'Torre dos Espelhos'], Vaidade: ['Torre dos Espelhos', 'Salão dos Desejos'],
    Indiferença: ['Cofre sem Fundo', 'Pântano do Amanhã']}[S.passado.falha];
  const cond = infernais.find(x => alvo.includes(x.r.destino)) || infernais[0];
  const media = s.livro.reduce((t, r) => t + r.pontos, 0) / s.livro.length;
  const folha = () => h('dl', {class: 'folha'},
    h('h3', {}, 'Ficha do demiurgo'),
    h('dt', {}, 'Profissão'), h('dd', {}, S.passado.prof),
    h('dt', {}, 'O que dizia em vida'), h('dd', {}, `“${P.frase}”`),
    h('dt', {}, 'Uma escolha'), h('dd', {}, P[S.passado.falha]),
    h('dt', {}, 'O destino de um desconhecido'), h('dd', {}, cond ? `Mandou ${cond.a.nome} para ${cond.r.destino}.` : 'Não mandou ninguém para o inferno.'),
    h('dt', {}, 'A mãe'), h('dd', {}, R.epilogo.mae),
    h('dt', {}, 'Como morreu'), h('dd', {}, P.morte));
  dialogo([
    {quem: 'marechal', objeto: 'carimbo', fala: 'O livro está completo. Agora, por favor, troque de cadeira.'},
    {quem: 'marechal', fala: cat === 'Nova Vida' ? R.epilogo.excepcional : R.epilogo.mediano},
  ], () => {
    tela('cozinha', h('div', {class: 'conteudo final'},
      folha(),
      h('p', {class: 'creditos'}, `Média do livro: ${media.toFixed(1)} · ${s.livro.length} almas`),
      h('button', {class: 'btn grande', onclick: () => dialogo([
        {quem: 'demiurgo', fala: cond ? R.epilogo.comCondenacao : R.epilogo.semCondenacao},
        {quem: 'senhor', fala: R.epilogo.senhor}], escolhaFinal, 'cozinha')}, 'Virar a folha')));
  }, 'sala');
  function escolhaFinal() {
    const ops = [['aceitar', 'Aceitar o julgamento', 'sec'], ['reencarnar', 'Reencarnar', 'esc']];
    if (cat === 'Nova Vida') ops.push(['todos', 'Pedir justiça para todos', 'vinho']);
    tela('cozinha', h('div', {class: 'conteudo final'},
      img('senhor', {class: 'falante', style: 'width:min(46vw,210px)'}),
      h('div', {class: 'balao'}, h('span', {class: 'nome'}, 'A última folha'), 'Não há verso. O que você escolhe?'),
      ops.map(([k, t, c]) => h('button', {class: 'btn grande ' + c, onclick: () => fim(k)}, t))));
  }
  function fim(k) {
    S.fase = 'fim'; S.escolhaFinal = k; salvar();
    if (k === 'reencarnar') som.tocar('portal'); else if (k === 'aceitar') som.tocar('carimbo'); else som.tocar('passos');
    const f = R.finais[k];
    tela(k === 'todos' ? 'sala' : k === 'reencarnar' ? 'abertura' : 'cozinha', h('div', {class: 'conteudo final'},
      img(k === 'todos' ? 'marechal' : k === 'reencarnar' ? 'portal' : 'carimbo', {class: 'falante', style: 'width:min(50vw,220px)'}),
      h('div', {class: 'balao'}, h('span', {class: 'nome'}, f.titulo), f.texto),
      h('p', {class: 'creditos'}, 'Nova Vida · um jogo de André para o portal Noriah Works. Obrigado por jogar.'),
      h('button', {class: 'btn grande', onclick: () => { apagar(); menu(); }}, 'Jogar de novo'),
      h('a', {class: 'btn sec grande', href: '../', style: 'text-decoration:none;text-align:center;display:grid;place-items:center'}, 'Voltar ao portal')));
  }
}

// Ganchos para testes automatizados (não afetam o jogo).
window.__novaVida = {estado: () => mesa && estado(), partida: () => S, fila: () => fila, julgar};
menu();
})();
