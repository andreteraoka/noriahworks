// Nova Vida · interface do jogo (versão 0.7). Sem dependências.
// O motor (moral.js) decide pontos, moedas, faltas e finais. Esta camada mede o tempo,
// mostra as telas e salva a partida como uma lista de ações reproduzível.
(() => {
'use strict';
const {casas, pares, julgar, criarMesa, campanha, ECONOMIA} = window.Moral;
const ALMAS = window.ALMAS, R = window.ROTEIRO;
const VERSAO = 9, CHAVE = 'nova-vida-partida', CHAVE_SOM = 'nova-vida-som';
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
const NOMES_CURTOS = {'Jardim dos Pequenos':'Pequenos','Palácio das Mãos Abertas':'Palácio','Lago dos Cristais':'Cristais',
  'Pomar da Aurora':'Pomar','Mosteiro da Serenidade':'Mosteiro','Vale do Silêncio':'Vale','Oficina das Estrelas':'Oficina',
  'Torre dos Espelhos':'Torre','Cofre sem Fundo':'Cofre','Salão dos Desejos':'Salão','Jardim dos Olhos':'Olhos',
  'Banquete Eterno':'Banquete','Fornalha dos Gritos':'Fornalha','Pântano do Amanhã':'Pântano'};
const nomeCurto = n => NOMES_CURTOS[n] || n;
const DESC = Object.fromEntries((window.DESCRICOES || []).map(d => [d.nome, d]));
function gerador(s) { s = (s >>> 0) % 2147483647 || 1; return () => (s = s * 16807 % 2147483647) / 2147483647; }
function hash(t) { let x = 7; for (const c of String(t)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; }
const espera = ms => new Promise(r => setTimeout(r, ms));
const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
const virgula = n => String(Math.round(n * 100) / 100).replace('.', ',');

// Artigos para frases como "no Pomar da Aurora" e "A Oficina das Estrelas".
const FEMININAS = ['Oficina das Estrelas', 'Torre dos Espelhos', 'Fornalha dos Gritos'];
const no = n => (FEMININAS.includes(n) ? 'na ' : 'no ') + n;
const oa = n => (FEMININAS.includes(n) ? 'A ' : 'O ') + n;
const para = n => (FEMININAS.includes(n) ? 'para a ' : 'para o ') + n;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const ultimaFrase = {};
function frase(tipo, alma, destino) {
  const lista = R.resultados[tipo];
  let k = (hash(alma.id) + (S ? S.semente : 0)) % lista.length;
  if (ultimaFrase[tipo] === k) k = (k + 1) % lista.length;   // nunca a mesma duas vezes seguidas
  ultimaFrase[tipo] = k;
  const nome = alma.nome.split(' ')[0];
  return lista[k].replaceAll('{nome}', nome).replaceAll('{no_casa}', destino ? no(destino) : '')
    .replaceAll('{a_casa}', destino ? oa(destino) : '');
}

// ---------- a alma em camadas: corpo tingido, rosto, acessórios do grupo ----------
// Oito cores escolhidas à mão (revisão de arte 0.6). Davi mantém o laranja da prancha original.
const CORES = ['#f2a54a', '#9fc08f', '#8fb8d8', '#c4a6d8', '#eea0a8', '#ecd06a', '#7fb7ae', '#d88f6a'];
const GRUPOS = ['Entregas de moto', 'Medicina', 'Advocacia', 'Pequenos negócios', 'Tecnologia da informação', 'Bancos',
  'Ensino primário', 'Política', 'Dona de casa', 'Música', 'Serviço militar', 'Futebol profissional', 'Ensino universitário',
  'Herdeiros de empresas'];
const SLUG_GRUPO = ['moto', 'medicina', 'advocacia', 'negocios', 'ti', 'bancos', 'ensino-primario', 'politica', 'dona-de-casa',
  'musica', 'militar', 'futebol', 'universitario', 'herdeiros'];
// Proporção da peça e onde ficam o rosto e o alto da cabeça, em frações da largura e da altura.
const CORPOS = {
  padrao: {r: 340 / 374, cx: .60, cy: .25, fw: .50, topo: .03, cw: .62},
  esguio: {r: 267 / 420, cx: .58, cy: .22, fw: .60, topo: .03, cw: .72},
  baixo: {r: 343 / 324, cx: .57, cy: .28, fw: .50, topo: .04, cw: .60},
};
// Onde vai o acessório de cabeça: no alto (padrão), sobre os olhos, em arco sobre a cabeça ou ao lado dela.
const CABECA = {advocacia: 'olhos', ti: 'arco', politica: 'broche'};
// Ajuste por grupo do acessório de cabeça: w = largura em múltiplos de cw; d = quanto a base desce abaixo do alto da cabeça.
const CHAPEU = {moto: {w: .98, d: .24}, medicina: {w: .78, d: .12}, 'ensino-primario': {w: .62, d: .13}, 'dona-de-casa': {w: .98, d: .21},
  universitario: {w: .9, d: .14}, musica: {w: .95, d: .12}, militar: {w: .95, d: .12}, herdeiros: {w: .9, d: .12}, bancos: {w: .95, d: .13},
  negocios: {w: .95, d: .12}, futebol: {w: .95, d: .11}, politica: {w: .95, d: .1}};
// Acessório de corpo: na frente das mãos (dx a partir de cx, topo e altura em frações do corpo).
const PEITO = {padrao: {dx: .16, top: .44, a: .40}, esguio: {dx: .2, top: .42, a: .36}, baixo: {dx: .17, top: .42, a: .42}};
const ALTOS = ['bancos', 'politica', 'musica', 'medicina', 'herdeiros', 'militar'];   // peças estreitas e compridas
const VESTE = ['negocios', 'dona-de-casa'];   // aventais: vestidos, centrados na barriga
function figuraAlma(alma) {
  if (alma.id === '08.02') {
    const el = h('div', {class: 'alma-grupo alzira', style: 'aspect-ratio:268/420'}, img('alzira', {class: 'corpo', alt: alma.nome}));
    return {el, tipo: 'alzira', cor: null, rosto: () => {}};
  }
  const x = Math.imul(hash(alma.id), 2654435761) >>> 0, tipo = Object.keys(CORPOS)[(x >>> 20) % 3], c = CORPOS[tipo];
  const cor = alma.id === '01.01' ? CORES[0] : CORES[(x >>> 26) % CORES.length];
  const g = SLUG_GRUPO[GRUPOS.indexOf(alma.grupo)];
  const pos = (cx, w, extra) => `left:${(cx - w / 2) * 100}%;width:${w * 100}%;${extra}`;
  const rosto = img('rosto-neutra', {class: 'rosto', alt: alma.nome, style: pos(c.cx, c.fw, `top:${(c.cy - c.fw * c.r * .36) * 100}%`)});
  const corpo = img(`corpo-${tipo}`, {class: 'corpo'});
  const tinta = h('div', {class: 'tinta', style: `background:${cor};-webkit-mask-image:url(arte/corpo-${tipo}.webp);mask-image:url(arte/corpo-${tipo}.webp)`});
  const modo = CABECA[g], ch = CHAPEU[g] || {w: 1, d: .1};
  const cabeca = modo === 'olhos' ? pos(c.cx, c.fw * .95, `top:${(c.cy - .06) * 100}%`)
    : modo === 'arco' ? pos(c.cx, c.cw * 1.02, 'top:-4%')
    : modo === 'broche' ? `left:${(c.cx - .2) * 100}%;top:${(c.cy + .2) * 100}%;height:20%;width:auto;transform:translateX(-50%)`
    : pos(c.cx, c.cw * ch.w, `bottom:${(1 - c.topo - ch.d) * 100}%`);
  const pe = PEITO[tipo], alto = ALTOS.includes(g);
  const peito = VESTE.includes(g) ? `left:${c.cx * 100}%;top:${(c.cy + .2) * 100}%;height:${({padrao: .5, esguio: .5, baixo: .44})[tipo] * 100}%;width:auto;transform:translateX(-50%)`
    : `left:${(c.cx + pe.dx) * 100}%;top:${(pe.top - (alto ? .06 : 0)) * 100}%;height:${pe.a * (alto ? 1.3 : 1) * 100}%;width:auto;transform:translateX(-50%)`;
  const el = h('div', {class: 'alma-grupo', style: `aspect-ratio:${c.r}`, 'data-corpo': tipo},
    corpo, tinta, rosto,
    g ? img(`corpo-${g}`, {class: 'acessorio peito' + (VESTE.includes(g) ? ' veste' : ''), style: peito}) : null,
    g ? img(`cabeca-${g}`, {class: 'acessorio cabeca', style: cabeca}) : null);
  return {el, tipo, cor, rosto: n => { rosto.src = `arte/rosto-${n}.webp`; }};
}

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
const CHAVE_FINS = 'nova-vida-finais';
const jaTerminou = () => { try { return +localStorage.getItem(CHAVE_FINS) > 0; } catch { return false; } };
function contarFim() { try { localStorage.setItem(CHAVE_FINS, String((+localStorage.getItem(CHAVE_FINS) || 0) + 1)); } catch {} }
function apagar() { try { localStorage.removeItem(CHAVE); } catch {} }
function montar() {
  fila = campanha(ALMAS, S.total, gerador(S.semente));
  mesa = criarMesa(S.iniciais, S.total);
  for (const a of S.acoes) {
    if (a.t === 'c') mesa.comprar(a.casa);
    else mesa.decidir(fila.find(x => x.id === a.id), a.destino, a.seg);   // a fila guarda as barras variadas da partida
  }
}
function novaPartida() {
  const r = gerador(Date.now() ^ (Math.random() * 1e9));
  const profs = Object.keys(R.passados), falhas = ['Rigidez', 'Vaidade', 'Indiferença'];
  S = {versao: VERSAO, semente: Math.floor(r() * 2e9) + 1, total: 40 + Math.floor(r() * 6), iniciais: null,
       acoes: [], passado: {prof: profs[Math.floor(r() * 3)], falha: falhas[Math.floor(r() * 3)]},
       fase: 'abertura', emCurso: null, cenasVistas: 0, tutorial: false, lado: 'Céu', viuNada: false};
}
const estado = () => mesa.estado();
const indice = () => estado().livro.length;

// ---------- telas genéricas ----------
function tela(fundo, ...filhos) {
  app.replaceChildren(h('section', {class: 'tela entra'},
    fundo ? h('div', {class: 'fundo', style: `background-image:url(arte/${fundo}.webp)`}) : null,
    h('div', {class: 'conteudo'}, ...filhos)));
}

// Mostra falas em sequência; chama fim() ao terminar.
// O fundo só troca quando a fala pede outro; quem continua falando não entra de novo.
// Caronte muda de lado, de entrada e de objeto da bolsa, para a cena não se repetir.
const NOMES = {marechal: 'O Marechal', caronte: 'Caronte', senhor: 'O Senhor', demiurgo: 'Você'};
const ENTRADAS = {caronte: ['de-esq', 'de-dir', 'espia', 'pula-dentro'], marechal: ['marcha'], senhor: ['desce'], demiurgo: ['entra-baixo']};
const BOLSA = ['envelope', 'moedas', 'carimbo', 'livro', 'chave', 'quadro-chaves'];
let vezCaronte = 0;
const troca = t => t.replaceAll('{preco}', mesa ? mesa.economia.preco : ECONOMIA.preco).replaceAll('{vagas}', mesa ? mesa.economia.vagas : ECONOMIA.vagas);
function dialogo(falas, fim, fundo = 'sala') {
  let i = 0, antes = null, fundoAtual = null;
  const passo = () => {
    if (i >= falas.length) return fim();
    const f = falas[i++];
    if (f.quem === 'caronte') som.tocar('caronte', 0.5);
    if (f.quem === 'marechal' && f.quem !== antes) som.tocar('passos', 0.5);
    const nome = NOMES[f.quem] || '';
    const lado = f.quem === 'caronte' ? (vezCaronte++ % 2 ? 'dir' : 'esq') : '';
    const op = ENTRADAS[f.quem] || ['entra-baixo'];
    const entrada = f.quem === antes ? 'fica' : op[hash(f.fala) % op.length];
    const objeto = f.objeto || (f.quem === 'caronte' && f.quem !== antes ? BOLSA[hash(f.fala + i) % BOLSA.length] : null);
    const corpo = [
      objeto ? img(objeto, {class: 'objeto-cena ' + (lado === 'dir' ? 'a-esq' : '')}) : null,
      h('div', {class: 'conteudo dialogo', onclick: passo, role: 'button', tabindex: '0',
        onkeydown: e => (e.key === 'Enter' || e.key === ' ') && passo()},
        f.quem ? h('div', {class: `falante-caixa q-${f.quem} ${lado}`}, img(f.quem, {class: 'falante ' + entrada, alt: nome})) : null,
        h('div', {class: 'balao ' + lado + (f.quem === antes ? '' : ' novo')}, nome ? h('span', {class: 'nome'}, nome) : null, troca(f.fala),
          h('span', {class: 'continuar'}, i < falas.length ? 'Toque para continuar ▸' : 'Toque para seguir ▸')))];
    const fd = f.fundo || fundo, caixa = app.querySelector('.tela.cena > .conteudo');
    if (caixa && fd === fundoAtual) caixa.replaceChildren(...corpo.filter(Boolean));
    else { tela(fd, ...corpo); app.querySelector('.tela').classList.add('cena', 'fundo-' + fd); fundoAtual = fd; }
    antes = f.quem;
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
        dialogo(jaTerminou() ? R.aberturaDeNovo : R.abertura, escolhaInicial);
      }}, salvo && salvo.fase !== 'fim' ? 'Nova partida' : 'Começar'),
      h('div', {class: 'linha'},
        h('button', {class: 'btn sec', 'aria-pressed': String(som.ligado), onclick: e => {
          som.alternar(); e.target.textContent = som.ligado ? 'Som: ligado' : 'Som: desligado';
          e.target.setAttribute('aria-pressed', String(som.ligado)); som.tocar('chave'); }},
          som.ligado ? 'Som: ligado' : 'Som: desligado'),
        h('a', {class: 'btn sec', href: '../', style: 'text-decoration:none;display:grid;place-items:center'}, 'Outros jogos')),
      h('p', {class: 'creditos'}, 'Um jogo Noriah Works · versão 0.9')));
}

function retomar() {
  if (S.fase === 'abertura' || !S.iniciais) return escolhaInicial();
  if (!S.tutorial) return dialogo(R.tutorial, () => { S.tutorial = true; salvar(); proximo(); });
  // Recarregou no meio de um resultado: as cenas daquela alma (parte, memória, aviso, Alzira) não se perdem.
  if (S.pendente) {
    const alma = fila.find(x => x.id === S.pendente.id), r = estado().livro.find(x => x.id === S.pendente.id);
    if (alma && r) return depois(alma, r, S.pendente.aviso);
    S.pendente = null;
  }
  proximo();
}

// ---------- escolha das duas primeiras casas ----------
function escolhaInicial() {
  const escolha = {Céu: null, Inferno: null};
  const desenhar = () => {
    const lista = lado => casas.filter(c => c.lado === lado).map(c =>
      h('button', {class: 'item-casa', 'aria-pressed': String(escolha[lado] === c.nome), onclick: () => { rolar = app.querySelector('.painel').scrollTop; escolha[lado] = c.nome; som.tocar('papel', .4); desenhar();
          if (lado === 'Céu' && !escolha.Inferno) app.querySelectorAll('.painel h2')[1]?.scrollIntoView({behavior: calmo ? 'auto' : 'smooth'}); }},
        img(slug(c.nome)),
        h('span', {class: 'txt'}, h('b', {}, c.nome), `Recebe quem tem ${c.principal.toLowerCase()} (vale dobrado), ${c.afinidades.map(a => a.toLowerCase()).join(' e ')}.`,
          escolha[lado] === c.nome && DESC[c.nome] ? h('span', {class: 'pequeno', style: 'display:block;font-style:italic;margin-top:2px'}, DESC[c.nome].loja) : null)));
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
  let selecionado = null, inicio = performance.now(), base = em.gasto, pausado = false, encerrado = false;
  const gasto = () => pausado ? base : base + (performance.now() - inicio) / 1000;
  const parte = alma.tipo === 'principal' ? `Os onze segundos · ${alma.parte}/14` : null;
  const fig = figuraAlma(alma);
  const tempo = h('div', {class: 'relogio', role: 'timer', 'aria-label': 'Segundos restantes'}, String(Math.ceil(PRAZO - em.gasto)));
  const minhas = lado => Object.keys(s.vagas).filter(n => casa(n).lado === lado)
    .sort((a, b) => (!s.vagas[a]) - (!s.vagas[b]));                 // casas com vaga primeiro
  const leitura = h('p', {class: 'leitura'});
  const confirmar = h('button', {class: 'btn', disabled: true, onclick: () => decidir(selecionado)}, 'Carimbar');
  const reenc = h('button', {class: 'btn esc', disabled: !s.vidas, 'aria-pressed': 'false', onclick: () => escolher('Reencarnação')},
    img('portal-mini', {class: 'ico'}), `Reencarnar · ${s.vidas}`);
  const faixas = h('div', {class: 'faixas'});
  const ficha = fichaAlma(alma);
  const palco = h('div', {class: 'palco', style: 'background-image:url(arte/sala.webp)'}, fig.el, tempo,
    parte ? h('div', {class: 'selo-parte'}, parte) : null);

  // Céu em cima, inferno embaixo: duas faixas fixas. Escolher e carimbar são dois toques, sem trocar de aba.
  function desenharCasas() {
    const preco = mesa.economia.preco, podeComprar = s.moedas >= preco;
    const rolagem = [...faixas.querySelectorAll('.casas')].map(e => e.scrollLeft);
    faixas.replaceChildren(...['Céu', 'Inferno'].map(l => {
      const ns = minhas(l), vagas = ns.reduce((t, n) => t + s.vagas[n], 0);
      const aVenda = casas.some(c => c.lado === l && !Object.hasOwn(s.vagas, c.nome));
      return h('div', {class: 'faixa ' + (l === 'Céu' ? 'ceu' : 'inf'), role: 'group', 'aria-label': `${l}: ${plural(vagas, 'vaga', 'vagas')}`},
        h('span', {class: 'rotulo'}, h('b', {}, l), h('small', {}, plural(vagas, 'vaga', 'vagas'))),
        h('div', {class: 'casas'},
          // Com moedas para uma chave, a loja fica a um toque: o relógio para e a mesma alma espera.
          podeComprar && aVenda ? h('button', {class: 'casa mais', onclick: () => irLoja(l), 'aria-label': `Comprar casa no ${l.toLowerCase()} por ${preco} moedas`},
            img('chave'), h('b', {}, '+ Casa'), h('span', {class: 'vagas'}, `${preco} moedas`)) : null,
          ...ns.map(n => h('button', {class: 'casa', disabled: !s.vagas[n],
            'aria-pressed': String(selecionado === n), onclick: () => selecionado === n ? decidir(n) : escolher(n),
            'aria-label': `${n}, ${s.vagas[n] ? s.vagas[n] + ' vagas' : 'cheia'}`},
            img(s.vagas[n] ? `mini-${slug(n)}` : 'cadeado'), h('b', {}, nomeCurto(n)),
            h('span', {class: 'vagas'}, s.vagas[n] ? `${s.vagas[n]} ${s.vagas[n] > 1 ? 'vagas' : 'vaga'}` : 'cheia'))),
          !ns.length && !(podeComprar && aVenda) ? h('span', {class: 'vazio'}, `Nenhuma casa ainda. Chave: ${preco} moedas.`) : null));
    }));
    faixas.querySelectorAll('.casas').forEach((e, k) => { e.scrollLeft = rolagem[k] || 0; });
    requestAnimationFrame(() => faixas.querySelectorAll('.casas').forEach(e => e.classList.toggle('transborda', e.scrollWidth > e.clientWidth + 1 && e.scrollLeft + e.clientWidth < e.scrollWidth - 2)));
  }
  function irLoja(lado) {
    if (encerrado) return;
    base = gasto(); pausado = true; cancelAnimationFrame(relogio);
    S.emCurso.gasto = base; salvar();
    encerrado = true; document.removeEventListener('visibilitychange', aoOcultar);
    loja(false, lado);
  }
  function escolher(d) {
    if (encerrado) return;
    selecionado = selecionado === d ? null : d;
    som.tocar('papel', .35);
    reenc.setAttribute('aria-pressed', String(selecionado === 'Reencarnação'));
    confirmar.disabled = !selecionado;
    confirmar.textContent = selecionado === 'Reencarnação' ? 'Confirmar reencarnação' : selecionado ? `Carimbar ${nomeCurto(selecionado)}` : 'Carimbar';
    ficha.querySelectorAll('.lida,.dobro').forEach(e => e.classList.remove('lida', 'dobro'));
    if (selecionado && selecionado !== 'Reencarnação') {
      const c = casa(selecionado);
      S.lado = c.lado;
      leitura.textContent = `Esta casa olha ${c.principal} (dobro), ${c.afinidades.join(' e ')}.`;
      [c.principal, ...c.afinidades].forEach(t => ficha.querySelectorAll(`[data-t="${t}"]`).forEach(e => e.classList.add('lida')));
      ficha.querySelectorAll(`[data-t="${c.principal}"]`).forEach(e => e.classList.add('dobro'));
    } else leitura.textContent = selecionado ? 'A alma segue para uma vida nova. Não usa vaga nem rende moeda.' : semVaga();
    ficha.classList.toggle('escolhendo', !!selecionado);
    desenharCasas();
  }
  function semVaga() {
    if (Object.values(s.vagas).some(Boolean)) return '';
    return s.moedas >= mesa.economia.preco ? 'Casas cheias. Toque em “+ Casa” para comprar outra.' : 'Casas cheias: reencarne ou junte moedas.';
  }
  function tique() {
    if (encerrado) return;
    const resta = Math.max(0, PRAZO - gasto());
    const n = Math.ceil(resta);
    if (tempo.textContent !== String(n)) {
      tempo.textContent = n;
      if (n <= 5 && n > 0) som.tocar('relogio', .5);
      if (n === 10) fig.rosto('apreensiva');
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
    const sair = () => { encerrado = true; document.removeEventListener('visibilitychange', aoOcultar); };
    app.append(h('div', {class: 'pausado'}, h('h2', {}, 'Pausa'),
      h('p', {}, 'A ficha fica escondida. O relógio está parado.'),
      h('button', {class: 'btn grande', onclick: e => { e.target.parentElement.remove(); pausado = false; inicio = performance.now(); tique(); }}, 'Voltar à mesa'),
      h('button', {class: 'btn sec grande', onclick: () => { sair(); loja(false); }}, 'Casas e loja'),
      h('button', {class: 'btn sec grande', onclick: () => { sair(); menu(); }}, 'Sair para o menu')));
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
    S.emCurso = null;
    S.pendente = {id: alma.id, aviso: Math.floor(estado().faltas / 3) > Math.floor(antes.faltas / 3)};
    salvar();
    if (r.destino === 'Extermínio') tempo.textContent = '0';
    resultado(alma, r, antes, fig, palco, segundos);
  }
  const aoOcultar = () => document.hidden && pausar();
  document.addEventListener('visibilitychange', aoOcultar);

  app.replaceChildren(h('section', {class: 'tela entra'},
    barraTopo(s, pausar), palco, ficha,
    h('div', {class: 'destinos'}, faixas, leitura, h('div', {class: 'acoes'}, reenc, confirmar))));
  fig.el.classList.add('chega');
  if (s.moedas >= mesa.economia.preco && Object.keys(s.vagas).length < casas.length) app.querySelector('.topo .moedas').classList.add('da-compra');
  desenharCasas();
  leitura.textContent = semVaga();
  som.tocar('papel', .5);
  faixas.addEventListener('scroll', e => e.target.classList?.toggle('transborda', e.target.scrollLeft + e.target.clientWidth < e.target.scrollWidth - 2), true);
  // O relógio só começa depois que a alma termina de entrar.
  setTimeout(() => { if (!encerrado) { inicio = performance.now(); tique(); } }, calmo ? 0 : 550);
}

function barraTopo(s, pausar, decidida) {
  return h('header', {class: 'topo'},
    h('span', {}, `Alma ${String(Math.min(s.livro.length + (decidida ? 0 : 1), S.total)).padStart(2, '0')}/${S.total}`),
    h('span', {class: 'contador moedas', title: 'Moedas'}, img('moeda', {class: 'ico', alt: 'Moedas'}), h('b', {}, s.moedas)),
    h('span', {class: 'contador faltas', title: 'Faltas'}, img('cartao-falta', {class: 'ico', alt: 'Faltas'}), h('b', {}, s.faltas)),
    h('span', {class: 'contador vidas', title: 'Reencarnações'}, img(s.vidas ? 'vela-acesa' : 'vela-apagada', {class: 'ico', alt: 'Reencarnações'}), h('b', {}, s.vidas)),
    pausar ? h('button', {class: 'pausa', onclick: pausar, 'aria-label': 'Pausar'}, 'II') : h('span', {class: 'pausa-vazia'}));
}

function fichaAlma(alma) {
  const barras = [];
  for (const [v, p] of pares) {
    const a = alma.atributos;
    const seg = (n, cls) => h('span', {class: 'seg ' + cls, 'aria-hidden': 'true'}, [1, 2, 3, 4, 5].map(k => h('i', {class: k <= n ? 'on' : ''})));
    barras.push(h('span', {class: 'v', 'data-t': v}, v),
      h('span', {class: 'b', 'data-t': v, 'aria-label': `${v} ${a[v]} de 5`}, h('span', {class: 'n'}, a[v]), seg(a[v], 'vi')),
      h('span', {class: 'b', 'data-t': p, 'aria-label': `${p} ${a[p]} de 5`}, seg(a[p], 'pe'), h('span', {class: 'n'}, a[p])),
      h('span', {class: 'p', 'data-t': p}, p));
  }
  return h('article', {class: 'ficha'},
    h('h2', {}, alma.nome),
    h('p', {class: 'sub'}, `${alma.idade} anos · ${alma.grupo}`),
    h('p', {class: 'historia'}, alma.historia),
    h('div', {class: 'barras'}, barras),
    traco(alma));
}
// Uma frase curta quando a melhor casa lê uma barra em 5. As barras variadas nunca criam 5.
function traco(alma) {
  const melhor = casas.map(c => julgar(alma, c.nome)).sort((x, y) => y.afinidade - x.afinidade)[0];
  const t = casa(melhor.destino).principal;
  if (alma.atributos[t] !== 5 || !R.tracos[t]) return null;
  const l = R.tracos[t];
  return h('p', {class: 'traco'}, l[hash(alma.id) % l.length]);
}

// ---------- resultado: o ganho aparece na tela e o jogo segue sozinho ----------
async function resultado(alma, r, antes, fig, palco, segundos = 15) {
  const s = estado();
  const tela_ = app.querySelector('.tela');
  const novoAviso = Math.floor(s.faltas / 3) > Math.floor(antes.faltas / 3);
  const destinos = app.querySelector('.destinos');
  let titulo, texto, selo, marca, rosto;
  if (r.destino === 'Extermínio') {
    [titulo, texto, selo, marca, rosto] = ['Deixou de existir', frase('exterminio', alma), '0', 'Desaparecida', 'medo'];
    await cenaNada(fig, palco);
  } else if (r.destino === 'Reencarnação') {
    [titulo, texto, selo, marca, rosto] = ['Uma nova vida', frase('reencarnacao', alma), '+80', 'Reencarnada', 'surpresa'];
    som.tocar('portal');
    palco.append(img('portal', {class: 'portal-palco'}));
    fig.el.classList.add('parte');
  } else {
    const k = {100: ['Combinou muito bem', 'alegre'], 85: ['Combinou bem', 'aliviada'], 50: ['Combinou pouco', 'neutra'], 0: ['Não combinou', 'triste']}[r.pontos];
    [titulo, texto, selo, marca, rosto] = [k[0], frase(String(r.pontos), alma, r.destino), r.pontos ? `+${r.pontos}` : '0', nomeCurto(r.destino), k[1]];
    som.tocar('carimbo');
    if (r.pontos === 100) palco.append(img('brilho', {class: 'brilho'}));
  }
  fig.rosto(rosto);
  palco.querySelector('.relogio')?.classList.add('parado');
  // O cartão cobre a ficha: a história sai e ficam as três barras que a casa leu, logo acima dele.
  if (r.lado) app.querySelector('.ficha')?.classList.add('so-barras');
  palco.append(h('div', {class: 'carimbo-marca' + (r.destino === 'Extermínio' ? ' cinza' : '')}, marca));

  // O cartão mostra o que a casa leu: principal ×2, as duas afinidades e a média.
  let conta = null;
  const aprendendo = s.livro.length <= 3;
  const ensina = s.livro.length <= 5;          // a dica de quanto faltou só aparece no começo: depois, o jogador lê a ficha
  if (r.lado) {
    const c = casa(r.destino), a = alma.atributos;
    const prox = [2.5, 3, 4].find(t => t > r.afinidade);
    conta = h('div', {class: 'conta'},
      h('span', {}, `${c.principal} ${a[c.principal]} (vale 2×) · ${c.afinidades.map(t => `${t} ${a[t]}`).join(' · ')}`),
      h('div', {class: 'medidor', 'aria-label': `Afinidade ${virgula(r.afinidade)} de 5`},
        h('i', {style: `width:${r.afinidade / 5 * 100}%`, class: 'f' + r.moedas}),
        [2.5, 3, 4].map((m, k) => h('b', {style: `left:${m / 5 * 100}%`}, h('em', {}, k + 1)))),
      h('span', {class: 'af'}, `combinou ${virgula(r.afinidade)} de 5`),
      prox && ensina ? h('span', {class: 'dica'}, `Faltou ${virgula(prox - r.afinidade)} para ganhar ${plural(r.moedas + 1, 'moeda', 'moedas')}.`) : null,
      r.pontos === 0 ? (() => {
        const alt = Object.keys(antes.vagas).filter(n => antes.vagas[n] && n !== r.destino).map(n => julgar(alma, n)).sort((x, y) => y.afinidade - x.afinidade)[0];
        return alt && alt.pontos > 0 ? h('span', {class: 'dica'}, `${oa(alt.destino)} daria +${alt.pontos} pontos.`) : null;
      })() : null);
  }
  // Momentos que pedem um toque. Nos três primeiros resultados da partida o jogador aprende a ler o cartão.
  const podeComprar = !s.derrota && s.moedas >= mesa.economia.preco && Object.keys(s.vagas).length < casas.length;
  // Aviso de compra: na primeira vez que as moedas alcançam o preço, e de novo depois de cada compra.
  const avisaCompra = podeComprar && !S.avisouCompra;
  if (avisaCompra) S.avisouCompra = true;
  const parar = r.pontos === 0 || novoAviso || s.derrota || aprendendo || (avisaCompra && !S.compras);
  const falas = [reacao(alma, r)];
  const extra = !avisaCompra && !aprendendo ? (moral(alma, r, s) || especial(alma, r, s, segundos)) : null;
  if (extra) falas.push(extra);
  if (avisaCompra) {
    const fc = troca(R.compra[(S.compras || 0) % R.compra.length]);
    // Se quem já falou é Caronte, o aviso entra no mesmo balão.
    if (falas[0].quem === 'caronte') { falas[0] = {...falas[0], fala: falas[0].fala + ' ' + fc, cls: 'compra'}; }
    else falas.push({quem: 'caronte', fala: fc, cls: 'compra'});
  }
  salvar();
  let feito = false, auto = null;
  const seguir = () => { if (feito) return; feito = true; clearTimeout(auto); depois(alma, r, novoAviso); };
  const cartao = h('div', {class: 'cartao res-cartao' + (parar ? '' : ' curto')},
    h('div', {class: 'res-topo'},
      r.lado ? img(`emblema-${slug(r.destino)}`, {class: 'emblema'}) : img(r.destino === 'Reencarnação' ? 'portal-mini' : 'vela-apagada', {class: 'emblema'}),
      h('div', {}, h('h3', {}, titulo), h('p', {class: 'frase'}, texto)),
      h('span', {class: 'selo f' + (r.moedas ?? 0) + (r.faltas ? ' ruim' : '')}, h('b', {}, selo), h('small', {}, 'pontos'))),
    h('div', {class: 'reacoes'}, falas.map(f => h('div', {class: 'reacao ' + (f.cls || '') + ' q-' + f.quem},
      img('busto-' + f.quem, {class: 'cabeca-falante', alt: ''}), h('p', {}, h('b', {}, NOMES[f.quem] + ': '), f.fala)))),
    conta,
    h('div', {class: 'ganhos'},
      r.moedas ? h('span', {class: 'ganho'}, img('moeda', {class: 'ico'}), `+${r.moedas}`) : null,
      r.faltas ? h('span', {class: 'ganho ruim'}, img('cartao-falta', {class: 'ico'}), `+${r.faltas} falta${r.faltas > 1 ? 's' : ''}`) : null,
      r.destino === 'Reencarnação' ? h('span', {class: 'ganho'}, img('vela-apagada', {class: 'ico'}), s.vidas === 1 ? 'resta 1' : `restam ${s.vidas}`) : null),
    h('div', {class: 'linha'},
      podeComprar ? h('button', {class: 'btn sec' + (avisaCompra ? ' chama' : ''), disabled: true, onclick: e => { e.stopPropagation(); feito = true; clearTimeout(auto); depois(alma, r, novoAviso, true); }},
        img('chave', {class: 'ico'}), 'Comprar') : null,
      h('button', {class: 'btn', disabled: true, onclick: e => { e.stopPropagation(); seguir(); }}, parar ? 'Continuar' : 'Próxima ▸')),
    parar ? null : h('div', {class: 'barra-auto'}));
  destinos.replaceChildren(cartao);
  destinos.classList.add('com-resultado');
  // Um toque duplo no Carimbar não pode pular o resultado: botões e toque livre só valem depois de 0,7 s.
  setTimeout(() => {
    cartao.querySelectorAll('button').forEach(b => { b.disabled = false; });
    if (!parar) tela_.addEventListener('click', () => { if (!feito) S.pulos = (S.pulos || 0) + 1; seguir(); });
  }, 700);
  // Segurar o dedo no cartão segura o avanço automático.
  cartao.addEventListener('pointerdown', () => { clearTimeout(auto); cartao.classList.add('segurado'); });

  // Moedas voam do carimbo até o contador; depois o topo mostra o saldo novo.
  await voarMoedas(r.moedas, tela_);
  const novoTopo = barraTopo(s, null, true);
  tela_.querySelector('.topo').replaceWith(novoTopo);
  if (r.faltas) novoTopo.querySelector('.faltas').classList.add('treme');
  if (r.moedas) { som.tocar('moeda', .6); novoTopo.querySelector('.moedas').classList.add('pula'); }
  if (!parar && !feito) {
    // Quem já pulou três resultados lê rápido: o cartão espera menos.
    const palavras = falas.reduce((n, f) => n + f.fala.split(' ').length, 0);
    const tempoAuto = (S.pulos || 0) >= 3 ? 1600 + 20 * palavras : (podeComprar ? 2800 : 2000) + 30 * palavras;
    cartao.querySelector('.barra-auto').style.animationDuration = tempoAuto + 'ms';
    auto = setTimeout(seguir, tempoAuto);
  }
}

// Quem fala depois do carimbo diz a qualidade da decisão e quantas moedas ela rendeu.
function reacao(alma, r) {
  const tipo = r.destino === 'Extermínio' ? 'exterminio' : r.destino === 'Reencarnação' ? 'reencarnacao' : String(r.pontos);
  const g = R.reacoes[tipo], ult = ultimaFrase['r' + tipo];
  let i = (hash(alma.id) + (S ? S.semente : 0)) % g.falas.length;
  if (g.falas.length > 1 && i === ult) i = (i + 1) % g.falas.length;
  ultimaFrase['r' + tipo] = i;
  return {quem: g.quem, fala: g.falas[i]};
}
// O Senhor repara quando a casa combina, mas a barra mais forte da história aponta para o outro lado.
// No máximo uma vez a cada quatro almas, só para avulsas.
function moral(alma, r, s) {
  if (!r.lado || alma.tipo !== 'avulsa' || s.livro.length - (S.ultimaMoral ?? -9) < 4) return null;
  const lista = r.lado === 'Céu' ? pares.map(p => p[1]) : pares.map(p => p[0]);
  const t = lista.find(k => alma.atributos[k] === 5);
  if (!t) return null;
  S.ultimaMoral = s.livro.length;
  const l = R.moral[r.lado === 'Céu' ? 'ceu' : 'inferno'];
  return {quem: 'senhor', fala: l[hash(alma.id) % l.length].replaceAll('{nome}', alma.nome.split(' ')[0]).replaceAll('{traco}', t)};
}

// Comentários de passagem: uma vez cada por partida, no máximo um a cada cinco almas, nunca depois de erro,
// de parte do acidente ou de memória.
function especial(alma, r, s, segundos) {
  const n = s.livro.length, ditas = S.ditas || (S.ditas = []);
  if (!(r.pontos > 0) || alma.tipo !== 'avulsa' || n - (S.ultimaEspecial ?? -9) < 5) return null;
  const ult = s.livro.slice(-3), anterior = fila[n - 2];
  const conds = {
    primeiraCheia: r.lado && s.vagas[r.destino] === 0,
    tresSeguidas: ult.length === 3 && ult.every(x => x.pontos === 100),
    rapida: segundos < 4,
    ultimoSegundo: segundos >= 27,
    metade: n === Math.floor(S.total / 2),
    mesmoGrupo: anterior && anterior.grupo === alma.grupo,
  };
  const k = Object.keys(conds).find(c => conds[c] && !ditas.includes(c));
  if (!k) return null;
  ditas.push(k); S.ultimaEspecial = n;
  return {quem: R.especiais[k].quem, fala: troca(R.especiais[k].fala)};
}

async function voarMoedas(n, tela_) {
  if (!n || calmo) return;
  const alvo = tela_.querySelector('.topo .moedas')?.getBoundingClientRect();
  const de = tela_.querySelector('.carimbo-marca')?.getBoundingClientRect();
  const raiz = app.getBoundingClientRect();
  if (!alvo || !de) return;
  for (let i = 0; i < n; i++) {
    const m = img('moeda', {class: 'moeda-voa', style: `left:${de.left - raiz.left + de.width / 2 - 14 + i * 12}px;top:${de.top - raiz.top}px;` +
      `--dx:${alvo.left - de.left - de.width / 2 - i * 12 + 10}px;--dy:${alvo.top - de.top}px;animation-delay:${i * 110}ms`});
    app.append(m);
    setTimeout(() => m.remove(), 900 + i * 110);
  }
  await espera(650 + n * 110);
}

// A alma perde a cor, vira pontos de luz e some. Fica o banco vazio. Nada sobe: ela não vai a lugar nenhum.
async function cenaNada(fig, palco) {
  som.tocar('desaparecimento');
  const ficha = app.querySelector('.ficha');
  palco.prepend(h('div', {class: 'nada-fundo'}));   // atrás da alma: ela precisa ser vista sumindo
  fig.rosto('medo');
  fig.el.classList.add('apagando');
  ficha?.classList.add('apagada');
  if (calmo) { fig.el.classList.add('sumida'); palco.append(img('banco', {class: 'banco-vazio'})); return; }
  await espera(700);
  const luz = img('luzes-1', {class: 'luzes'});
  fig.el.after(luz);
  fig.el.classList.add('sumida');
  for (const k of [2, 3, 4]) { await espera(330); luz.src = `arte/luzes-${k}.webp`; }
  await espera(330);
  luz.classList.add('fim');
  palco.append(img('banco', {class: 'banco-vazio'}));
  await espera(350);
}

// Ordem: derrota, aviso, lembrança/cena; depois a próxima alma (ou a loja, se pedida).
function depois(alma, r, novoAviso, abrirLoja) {
  const s = estado();
  if (s.derrota) {
    const falas = s.derrota === 'Terceiro aviso' ? [{quem: 'marechal', fala: R.avisos[3]}] : [];
    return dialogo(falas, () => derrota(s.derrota));
  }
  const cenas = [];
  if (r.destino === 'Extermínio' && !S.viuNada) { S.viuNada = true; salvar(); cenas.push({...R.primeiroExterminio, fundo: 'o-nada'}); }
  if (novoAviso) { som.tocar('aviso'); cenas.push({quem: 'marechal', fala: R.avisos[s.avisos]}); }
  if (alma.tipo === 'principal' && R.partes[alma.parte]) cenas.push(R.partes[alma.parte]);
  if (alma.tipo === 'memória' && alma.id !== '08.02')
    cenas.push({quem: 'demiurgo', fala: 'Esse rosto... eu conheço.', fundo: 'cozinha'}, {quem: 'demiurgo', fala: R.memorias[alma.id], fundo: 'cozinha'});
  if (alma.id === '08.02') {
    cenas.push(...R.alzira.map(f => ({...f, fundo: 'cozinha'})));
    if (r.destino === 'Extermínio') cenas.push(R.alziraExterminada);
    cenas.push({quem: 'senhor', fala: R.epilogo.senhorPergunta});
  }
  S.pendente = null; salvar();
  const seguir = () => s.livro.length >= S.total ? epilogo() : abrirLoja ? loja(false) : proximo();
  cenas.length ? dialogo(cenas, seguir) : seguir();
}

// ---------- loja e mapa ----------
function loja(obrigatoria, ladoPedido) {
  const aVenda = l => casas.some(c => c.lado === l && !Object.hasOwn(estado().vagas, c.nome));
  let lado = null, escolhida = null;
  const falaCaronte = troca(R.loja[((S.visitasLoja = (S.visitasLoja || 0) + 1) - 1) % R.loja.length]);
  // Caronte traz só três chaves por visita (sorteadas pela partida); a lista muda a cada compra.
  const sorteio = gerador(S.semente + 7919 * ((S.compras || 0) + 1));
  const ofertas = new Set(casas.filter(c => !Object.hasOwn(estado().vagas, c.nome)).map(c => [sorteio(), c.nome]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(x => x[1]));
  // A próxima alma aparece na loja só quando o relógio dela ainda não começou.
  const s0 = estado(), seguinte = !S.emCurso && s0.livro.length < S.total ? fila[s0.livro.length] : null;
  const previa = () => {
    if (!seguinte) return null;
    const top = Object.entries(seguinte.atributos).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return h('div', {class: 'cartao previa'}, h('span', {class: 'pequeno'}, 'Próxima alma'),
      h('b', {}, `${seguinte.nome} · ${seguinte.grupo}`),
      h('span', {class: 'pequeno'}, 'Barras mais altas: ' + top.map(([k, v]) => `${k} ${v}`).join(' · ')));
  };
  const temOferta = l => casas.some(c => c.lado === l && ofertas.has(c.nome));
  lado = ladoPedido && temOferta(ladoPedido) ? ladoPedido : temOferta('Céu') || !temOferta('Inferno') ? 'Céu' : 'Inferno';
  const desenhar = () => {
    const s = estado(), preco = mesa.economia.preco;
    const lista = casas.filter(c => c.lado === lado && (ofertas.has(c.nome) || Object.hasOwn(s.vagas, c.nome))).map(c => {
      const tem = Object.hasOwn(s.vagas, c.nome);
      return h('button', {class: 'item-casa', 'aria-pressed': String(escolhida === c.nome), onclick: () => { escolhida = c.nome; som.tocar('papel', .4); desenhar(); app.querySelector('.painel').scrollTop = 0; }},
        img(slug(c.nome), {style: tem || s.moedas >= preco ? '' : 'filter:saturate(.6)'}),
        h('span', {class: 'txt'}, h('b', {}, c.nome), `${c.principal} (dobro), ${c.afinidades.join(' e ')}`),
        h('span', {class: 'estado'}, tem ? `${s.vagas[c.nome]} vaga${s.vagas[c.nome] === 1 ? '' : 's'}` : `${preco} moedas`));
    });
    const c = escolhida && casa(escolhida), d = escolhida && DESC[escolhida];
    const tem = c && Object.hasOwn(s.vagas, c.nome);
    const comprar = c && !tem ? () => {
      mesa.comprar(c.nome); S.acoes.push({t: 'c', casa: c.nome}); S.lado = c.lado;
      S.compras = (S.compras || 0) + 1; S.avisouCompra = false; salvar(); som.tocar('chave');
      if (obrigatoria || estado().moedas < preco) return proximo();
      loja(false, lado);
    } : null;
    tela('loja-balcao',
      h('div', {class: 'painel'},
        h('h2', {}, obrigatoria ? 'Sem vagas! Compre uma casa' : 'Casas da Terceira Pedra'),
        h('div', {class: 'caronte-loja'}, img('busto-caronte', {class: 'cabeca-falante', alt: ''}), h('p', {}, h('b', {}, 'Caronte: '), falaCaronte)),
        previa(),
        h('p', {class: 'saldo'}, img('moeda', {class: 'ico'}), ` ${plural(s.moedas, 'moeda', 'moedas')} · uma casa nova custa ${preco} e abre ${mesa.economia.vagas} vagas`),
        h('div', {class: 'abas'}, ['Céu', 'Inferno'].map(l => h('button', {class: 'aba ' + (l === 'Céu' ? 'ceu' : 'inf'), role: 'tab',
          'aria-selected': String(lado === l), onclick: () => { lado = l; escolhida = null; desenhar(); }}, l))),
        c ? h('div', {class: 'cartao detalhe', style: 'margin:8px 0'},
          h('b', {}, c.nome), d ? h('p', {style: 'margin:4px 0'}, d.descricao) : null,
          d ? h('p', {class: 'fala', style: 'margin:4px 0'}, `Caronte: “${d.caronte}”`) : null,
          tem ? h('p', {style: 'margin:4px 0;font-weight:bold'}, 'Esta casa já é sua.') : null) : h('p', {class: 'saldo pequeno'}, 'Toque numa casa para ver como é morar lá.'),
        h('div', {class: 'lista-casas'}, lista),
        h('p', {class: 'saldo pequeno'}, `Caronte trouxe ${plural(ofertas.size, 'chave', 'chaves')} desta vez. Depois de uma compra, ele busca outras.`),
        (comprar || !obrigatoria) ? h('div', {class: 'rodape'},
          comprar ? h('button', {class: 'btn grande', disabled: s.moedas < preco, onclick: comprar},
            s.moedas < preco ? (preco - s.moedas === 1 ? 'Falta 1 moeda' : `Faltam ${preco - s.moedas} moedas`) : `Pagar ${preco} · sobram ${s.moedas - preco}`) : null,
          obrigatoria ? null : h('button', {class: 'btn grande' + (comprar ? ' sec' : ''), onclick: proximo}, comprar ? 'Próxima alma' : 'Chamar a próxima alma')) : null));
  };
  som.tocar('gaveta', .5);
  desenhar();
}

// ---------- derrota ----------
function derrota(causa) {
  S.fase = 'fim'; salvar(); contarFim();
  const f = R.derrota[causa], s = estado(), P = R.passados[S.passado.prof];
  const pista = h('div', {class: 'cartao pista'}, img('caco-azul', {class: 'ico-pista', alt: ''}),
    h('p', {}, h('b', {}, `Você foi ${S.passado.prof.toLowerCase()}. `), `Dizia: “${P.frase}” `, R.derrotaPista));
  const botoes = [
    h('p', {class: 'creditos'}, `Você julgou ${s.livro.length} de ${S.total} almas.`),
    h('button', {class: 'btn grande', disabled: true, onclick: () => { apagar(); novaPartida(); salvar(); dialogo(jaTerminou() ? R.aberturaDeNovo : R.abertura, escolhaInicial); }}, 'Tentar de novo'),
    h('button', {class: 'btn sec grande', disabled: true, onclick: menu}, 'Menu')];
  const liberar = ms => setTimeout(() => { app.querySelectorAll('.final .btn').forEach(b => { b.disabled = false; }); app.querySelector('.final')?.classList.add('pronto'); }, ms);
  if (causa !== 'Lotação') {
    tela('sala', h('div', {class: 'conteudo final'},
      img(f.quem, {class: 'falante'}),
      h('div', {class: 'balao'}, h('span', {class: 'nome'}, 'Fim da partida'), f.fala), pista, botoes));
    return liberar(calmo ? 0 : 900);
  }
  // Lotação: as almas que ainda esperavam na fila não têm porta. Elas se apagam no corredor.
  const espera_ = fila.slice(s.livro.length, s.livro.length + 3);
  const figs = espera_.map(figuraAlma);
  const corredor = h('div', {class: 'corredor'}, figs.map(fg => fg.el));
  const balao = h('div', {class: 'balao esconde'}, h('span', {class: 'nome'}, 'Lotação'),
    espera_[0] ? frase('semVaga', espera_[0]) + ' ' : '', f.fala);
  tela('o-nada', h('div', {class: 'conteudo final'}, corredor, img(f.quem, {class: 'falante pequeno-falante'}), balao, pista, botoes));
  som.tocar('desaparecimento');
  figs.forEach((fg, k) => {
    fg.rosto('medo');
    setTimeout(() => fg.el.classList.add('apagando'), 300 + k * 500);
    setTimeout(() => fg.el.classList.add('sumida'), (calmo ? 300 : 1000) + k * 500);
  });
  const t = calmo ? 400 : 1000 + figs.length * 500;
  setTimeout(() => balao.classList.remove('esconde'), t);
  liberar(t + 300);
}

// ---------- epílogo ----------
function epilogo() {
  const s = estado(), cat = mesa.final();
  if (cat !== 'Nova Vida' && cat !== 'A sentença') return derrota(cat);
  const P = R.passados[S.passado.prof];
  const infernais = s.livro.filter(r => r.lado === 'Inferno').map(r => ({r, a: ALMAS.find(x => x.id === r.id)}))
    .filter(x => x.a.tipo !== 'memória');   // um desconhecido, não alguém que ele conhecia
  const alvo = {Rigidez: ['Fornalha dos Gritos', 'Torre dos Espelhos'], Vaidade: ['Torre dos Espelhos', 'Salão dos Desejos'],
    Indiferença: ['Cofre sem Fundo', 'Pântano do Amanhã']}[S.passado.falha];
  const cond = infernais.find(x => alvo.includes(x.r.destino)) || infernais[0];
  const media = s.livro.reduce((t, r) => t + r.pontos, 0) / s.livro.length;
  const mae = s.livro.find(r => r.id === '08.02');
  const maePesa = mae && (mae.lado === 'Inferno' || mae.destino === 'Extermínio');
  const folha = () => h('dl', {class: 'folha'},
    h('h3', {}, 'Ficha do demiurgo'),
    h('dt', {}, 'Profissão'), h('dd', {}, S.passado.prof),
    h('dt', {}, 'O que dizia em vida'), h('dd', {}, `“${P.frase}”`),
    h('dt', {}, 'Uma escolha'), h('dd', {}, P[S.passado.falha]),
    h('dt', {}, 'O destino de um desconhecido'), h('dd', {}, cond ? `Mandou ${cond.a.nome} ${para(cond.r.destino)}.` : 'Não mandou ninguém para o inferno.'),
    h('dt', {}, 'A mãe'), h('dd', {}, R.epilogo.mae),
    mae ? h('dt', {}, 'O carimbo na mãe') : null,
    mae ? h('dd', {}, mae.destino === 'Reencarnação' ? R.epilogo.maeNaFolha.reencarnacao : mae.destino === 'Extermínio'
      ? R.epilogo.maeNaFolha.exterminio : R.epilogo.maeNaFolha.casa.replace('{para_casa}', para(mae.destino))) : null,
    h('dt', {}, 'Como morreu'), h('dd', {}, P.morte),
    S.caderno ? h('dt', {}, 'Os onze segundos') : null,
    S.caderno ? h('dd', {}, S.caderno === R.caderno.certa ? 'Juntou as peças: semáforo apagado, pressa e uma mentira contada por muitos.' : 'Acreditou na primeira versão.') : null);
  dialogo([
    {quem: 'marechal', objeto: 'carimbo', fala: 'O livro está completo. Agora, por favor, troque de cadeira.'},
    {quem: 'marechal', fala: cat !== 'Nova Vida' ? R.epilogo.mediano : maePesa ? R.epilogo.excepcionalMae : R.epilogo.excepcional},
  ], caderno, 'sala-noite');
  // Caderno dos onze segundos: uma pergunta, nenhum ponto. A resposta vira uma linha da folha.
  function caderno() {
    const C = R.caderno;
    tela('sala-noite', h('div', {class: 'conteudo final'},
      img('foto', {class: 'falante', style: 'width:min(40vw,170px);height:auto'}),
      h('div', {class: 'balao'}, h('span', {class: 'nome'}, 'Caderno'), C.pergunta),
      C.opcoes.map(([k, txt]) => h('button', {class: 'btn sec grande opcao', onclick: () => {
        S.caderno = k; salvar(); som.tocar('papel', .5);
        dialogo([{quem: 'senhor', fala: k === C.certa ? C.acertou : C.errou}], folhaFinal, 'sala-noite');
      }}, txt))));
  }
  function folhaFinal() {
    tela('cozinha', h('div', {class: 'conteudo final'},
      folha(),
      h('p', {class: 'creditos'}, `Média do livro: ${virgula(Math.round(media * 10) / 10)} · ${s.livro.length} almas`),
      h('button', {class: 'btn grande', onclick: () => dialogo([
        {quem: 'demiurgo', fala: cond ? R.epilogo.comCondenacao.replace('{nome}', cond.a.nome.split(' ')[0]).replace('{para_casa}', para(cond.r.destino)) : R.epilogo.semCondenacao},
        {quem: 'senhor', fala: R.epilogo.senhor}], escolhaFinal, 'cozinha')}, 'Virar a folha')));
  }
  function escolhaFinal() {
    const ops = [['aceitar', 'Aceitar o julgamento', 'sec'], ['reencarnar', 'Reencarnar', 'esc']];
    if (cat === 'Nova Vida') ops.push(['todos', 'Pedir justiça para todos', 'vinho']);
    tela('cozinha', h('div', {class: 'conteudo final'},
      img('senhor', {class: 'falante', style: 'width:min(46vw,210px)'}),
      h('div', {class: 'balao'}, h('span', {class: 'nome'}, 'A última folha'), 'Não há verso. O que você escolhe?'),
      ops.map(([k, t, c]) => h('button', {class: 'btn grande ' + c, onclick: () => fim(k)}, t))));
  }
  function fim(k) {
    S.fase = 'fim'; S.escolhaFinal = k; salvar(); contarFim();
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
window.__novaVida = {estado: () => mesa && estado(), partida: () => S, fila: () => fila, julgar, figura: figuraAlma, derrota};
menu();
})();
