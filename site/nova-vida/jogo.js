// Nova Vida · interface do jogo (versão 1.6: 1.5.2 com o roteiro de 13/12). Sem dependências.
// O motor (moral.js) decide pontos, moedas, faltas e finais. Esta camada mede o tempo,
// mostra as telas e salva a partida como uma lista de ações reproduzível.
(() => {
'use strict';
const {casas, pares, julgar, criarMesa, campanha, ECONOMIA, TRILHAS} = window.Moral;
const ALMAS = window.ALMAS, R = window.ROTEIRO;
const VERSAO = 10, CHAVE = 'nova-vida-partida', CHAVE_SOM = 'nova-vida-som';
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
// 1.4.1: pré-carga das imagens do próximo bloco de telas (Designer B1).
const precarregar = nomes => nomes.forEach(n => { const i = new Image(); i.src = `arte/${n}.webp`; });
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
const ao = n => (FEMININAS.includes(n) ? 'à ' : 'ao ') + n;
const da = n => (FEMININAS.includes(n) ? 'da ' : 'do ') + n;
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

// ---------- 1.3.1: as almas nas casas, animadas ----------
// Duas janelas: no céu as almas flutuam com auréola entre faíscas douradas; no inferno balançam entre brasas.
// Recebe registros do livro ({id, lado, destino}); mostra até `max` almas por lado, com o total no rótulo.
function cenaAlmas(registros, {max = 12, compacta = false} = {}) {
  const lado = (l, fundo, cls, rotulo) => {
    // 1.4.1: no máximo 8 por janela (duas fileiras de 4), com “+N” para o resto (Designer A4).
    const todos = registros.filter(r => r.lado === l), mostrar = todos.slice(-Math.min(max, 8)), extra = todos.length - mostrar.length;
    const fig = mostrar.map((r, i) => {
      const a = ALMAS.find(x => x.id === r.id) || {id: r.id, grupo: '', nome: ''};
      const f = figuraAlma(a);
      f.rosto(l === 'Céu' ? (i % 3 ? 'serena' : 'alegre') : (i % 2 ? 'neutra' : 'apreensiva'));
      // Até cinco por fileira; as fileiras de trás ficam mais altas e um pouco menores.
      const n = mostrar.length, linhas = Math.max(1, Math.ceil(n / 4)), porLinha = Math.ceil(n / linhas);
      const lin = Math.floor(i / porLinha), col = i % porLinha, nl = Math.min(porLinha, n - lin * porLinha);
      const x = (col + .5) / nl, passo = (compacta ? 52 : 66) / linhas;
      return h('div', {class: 'mora', title: a.nome,
        style: `left:${(8 + x * 84).toFixed(1)}%;bottom:${(6 + (linhas - 1 - lin) * passo).toFixed(1)}%;z-index:${2 + lin};--esc:${(1 - (linhas - 1 - lin) * .1).toFixed(2)};--d:${(-(i * .73) % 4).toFixed(2)}s;--t:${(3.2 + (i % 4) * .45).toFixed(2)}s`},
        f.el, compacta ? null : h('small', {}, a.nome.split(' ')[0]));
    });
    const brilhos = Array.from({length: compacta ? 6 : 10}, (_, i) => h('i', {style: `left:${(i * 37 + 11) % 97}%;--d:${(-(i * .9) % 5).toFixed(2)}s;--t:${(3 + (i % 3)).toFixed(1)}s`}));
    return h('div', {class: 'janela ' + cls, style: `background-image:url(arte/${fundo}.webp)`},
      h('div', {class: 'particulas'}, brilhos), fig,
      h('span', {class: 'janela-rotulo'}, `${rotulo} · ${todos.length}`), extra > 0 ? h('span', {class: 'janela-mais'}, `+${extra}`) : null);
  };
  return h('div', {class: 'cena-almas' + (compacta ? ' compacta' : '')},
    lado('Céu', 'mapa-ceu', 'ceu', '☁ No céu'), lado('Inferno', 'mapa-inferno', 'inf', '🔥 No inferno'));
}

// ---------- som ----------
const som = {
  ligado: (() => { try { return localStorage.getItem(CHAVE_SOM) !== 'off'; } catch { return true; } })(),
  cache: {},
  // 1.1: nível de cada arquivo, medido para todos soarem parecidos (ferramentas/sons.py e audio/README.md).
  nivel: {aviso: .5, carta: .5, ceu: .65, compra: .45, fimdia: .45, gaveta: .55, inferno: .5, moeda: .55, papel: .6,
    fornalha: .65, 'tema-mesa': .6, freada: .6, virada: .5, porta: .7, toc: .8, pena: .8, folha: .8},
  tocar(n, vol = 0.7) {
    if (!this.ligado) return;
    try {
      const a = (this.cache[n] ||= new Audio(`audio/${n}.mp3`)).cloneNode();
      a.volume = Math.min(1, vol * (this.nivel[n] ?? 1)); a.play().catch(() => {});
    } catch {}
  },
  alternar() { this.ligado = !this.ligado; try { localStorage.setItem(CHAVE_SOM, this.ligado ? 'on' : 'off'); } catch {} musica.aplicar(); },
};

// ---------- música ----------
// Faixas gravadas, em laço, baixas, com entrada e saída suaves. null é silêncio (prólogo, o nada, a própria ficha).
// 'mesa': tema do julgamento e da loja (Runway). As outras quatro saem de MIDIs compostos para o jogo
// (ferramentas/musica.py → audio/midi/*.mid, renderizados com FluidSynth). O navegador só toca depois do primeiro toque.
const FAIXAS = {mesa: ['tema-mesa', .22], menu: ['musica-menu', .2], noite: ['musica-noite', .24], epilogo: ['musica-epilogo', .16], final: ['musica-final', .22]};
const musica = {
  modo: null, audios: {},
  querer(m) { if (m === 'caixa') m = 'noite'; if (this.modo === m) return; this.modo = m; this.aplicar(); },
  aplicar() {
    const m = som.ligado && !document.hidden ? this.modo : null;
    for (const k of Object.keys(FAIXAS)) this.faixa(k, k === m);
  },
  faixa(k, on) {
    const [arquivo, alvo] = FAIXAS[k];
    let f = this.audios[k];
    if (on) {
      if (!f) { f = this.audios[k] = new Audio(`audio/${arquivo}.mp3`); f.loop = true; f.volume = 0; }
      if (!f.paused && f.volume >= alvo) return;
      clearInterval(f._fade);
      f.play().catch(() => {});
      f._fade = setInterval(() => { f.volume = Math.min(alvo, f.volume + 0.02); if (f.volume >= alvo) clearInterval(f._fade); }, 80);
    } else if (f && !f.paused) {
      clearInterval(f._fade);
      f._fade = setInterval(() => { f.volume = Math.max(0, f.volume - 0.03); if (!f.volume) { clearInterval(f._fade); f.pause(); } }, 60);
    }
  },
};
document.addEventListener('visibilitychange', () => musica.aplicar());

// 1.6.3: no computador, a faixa de casas também rola: roda do mouse vira rolagem lateral, e dá para arrastar com o mouse.
// No celular nada muda (o dedo já rola a faixa).
(() => {
  const faixa = e => e.target.closest?.('.faixa .casas');
  document.addEventListener('wheel', e => {
    const el = faixa(e);
    if (!el || el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    el.scrollLeft += e.deltaY;
  }, {passive: false});
  let arrasto = null, semClique = 0;
  document.addEventListener('pointerdown', e => {
    const el = faixa(e);
    if (el && e.pointerType === 'mouse' && e.button === 0 && el.scrollWidth > el.clientWidth) arrasto = {el, x: e.clientX, ini: el.scrollLeft, moveu: false};
  });
  document.addEventListener('pointermove', e => {
    if (!arrasto) return;
    const dx = e.clientX - arrasto.x;
    if (Math.abs(dx) > 6) { arrasto.moveu = true; arrasto.el.classList.add('arrastando'); }
    if (arrasto.moveu) arrasto.el.scrollLeft = arrasto.ini - dx;
  });
  document.addEventListener('pointerup', () => {
    if (!arrasto) return;
    const a = arrasto; arrasto = null;
    a.el.classList.remove('arrastando');
    // Quem arrastou não quis tocar na casa em que soltou o mouse.
    if (a.moveu) semClique = Date.now() + 80;
  });
  document.addEventListener('click', ev => { if (Date.now() < semClique) { ev.stopPropagation(); ev.preventDefault(); } }, {capture: true});
})();
// O primeiro toque libera o áudio no celular.
addEventListener('pointerdown', () => { if (!musica.modo) return; const f = musica.audios[musica.modo]; if (!f || f.paused) musica.aplicar(); }, {capture: true});

// 1.5.1: só anúncios curtos vão para o leitor de tela, não a tela inteira (UX B5).
function anunciar(t) { const r = document.getElementById('anuncio'); if (r) { r.textContent = ''; setTimeout(() => { r.textContent = t; }, 50); } }

// ---------- estado e salvamento ----------
let S = null, mesa = null, fila = null;
function salvar() { try { localStorage.setItem(CHAVE, JSON.stringify(S)); } catch {} }
function carregar() {
  try { const s = JSON.parse(localStorage.getItem(CHAVE)); return s && s.versao === VERSAO ? s : null; } catch { return null; }
}
const CHAVE_FINS = 'nova-vida-finais';
const jaTerminou = () => { try { return +localStorage.getItem(CHAVE_FINS) > 0; } catch { return false; } };
function contarFim() { try { localStorage.setItem(CHAVE_FINS, String((+localStorage.getItem(CHAVE_FINS) || 0) + 1)); } catch {} }
// 1.6.10: os riscos na mesa (S.voltas) contam só as derrotas, como no cânone (decisões 7 e 28).
// Quem chega a um final não volta para a sala; CHAVE_FINS continua dizendo só se a pessoa já terminou alguma partida.
const CHAVE_VOLTAS = 'nova-vida-voltas';
function contarVolta() { try { localStorage.setItem(CHAVE_VOLTAS, String((+localStorage.getItem(CHAVE_VOLTAS) || 0) + 1)); } catch {} }
function apagar() { try { localStorage.removeItem(CHAVE); } catch {} }
function montar() {
  fila = campanha(ALMAS, S.total, gerador(S.semente), {daviEm: S.daviEm});
  // 1.5: cada partida guarda a própria economia. Partidas antigas (sem S.economia) seguem com a chave a 6.
  // 1.5.2: 7 vagas e chave a 6. Partidas antigas guardam o que tinham (6 vagas; chave 6 até a 1.4.1, 7 na 1.5).
  mesa = criarMesa(S.iniciais, S.total, {vagas: 6, preco: 6, ...(S.economia || {})});
  for (const a of S.acoes) {
    if (a.t === 'c') mesa.comprar(a.casa);
    else if (a.t === 'k') mesa.carta(a.op, a.arg);
    else if (a.t === 'a') mesa.ampulheta();
    else if (a.t === 'g') mesa.gastar(a.n);
    else if (a.t === 'p' || a.t === 'o') mesa.gastar(a.n);   // 1.6.14: contas da avenida e óbolo
    else if (a.t === 'm') mesa.corrigir(a.id, a.destino, a.custo);
    else mesa.decidir(fila.find(x => x.id === a.id), a.destino, a.seg, a.extra || 0);   // a fila guarda as barras variadas da partida
  }
}
function novaPartida() {
  const r = gerador(Date.now() ^ (Math.random() * 1e9));
  const profs = Object.keys(R.passados), falhas = ['Rigidez', 'Vaidade', 'Indiferença'];
  S = {versao: VERSAO, semente: Math.floor(r() * 2e9) + 1, total: 40 + Math.floor(r() * 6), iniciais: null,
       acoes: [], passado: {prof: profs[Math.floor(r() * 3)], falha: falhas[Math.floor(r() * 3)]},
       fase: 'abertura', voltas: (() => { try { return +localStorage.getItem(CHAVE_VOLTAS) || 0; } catch { return 0; } })(), vistas: {}, emCurso: null, economia: {preco: ECONOMIA.preco, vagas: ECONOMIA.vagas}, cenasVistas: 0, tutorial: false, lado: 'Céu', viuNada: false};
  // 1.5.2: quem já terminou uma partida não repete o guia, e Davi muda de lugar no primeiro dia (Gamer, rejogabilidade).
  if (jaTerminou()) { S.tutorial = true; S.daviEm = 1 + Math.floor(r() * 4); }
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
const NOMES = {marechal: 'O Marechal', caronte: 'Caronte', senhor: 'O Velho', demiurgo: 'Julgador'};
const ENTRADAS = {caronte: ['de-esq', 'de-dir', 'espia', 'pula-dentro'], marechal: ['marcha'], senhor: ['desce'], demiurgo: ['entra-baixo']};
const BOLSA = ['envelope', 'moedas', 'carimbo', 'livro', 'chave', 'quadro-chaves'];
let vezCaronte = 0;
const troca = t => t.replaceAll('{preco}', mesa ? mesa.economia.preco : ECONOMIA.preco).replaceAll('{vagas}', mesa ? mesa.economia.vagas : ECONOMIA.vagas);
// Imagem de quem fala: depois da transformação, Caronte é anjo e o Velho tem asas.
function formaDe(f) {
  if (f.quem === 'caronte') return S && S.anjo ? 'caronte-anjo' : f.semBone ? 'caronte-sem-bone' : 'caronte';
  if (f.quem === 'senhor') return S && (S.asas || S.arcanjo) ? 'arcanjo' : 'senhor';
  return f.quem;
}
function dialogo(falas, fim, fundo = 'sala') {
  let i = 0, antes = null, fundoAtual = null, brilhar = false;
  const passo = () => {
    if (i >= falas.length) return fim();
    const f = falas[i++];
    if (f.som) som.tocar(f.som, .7);
    // 1.6.7: rubricas marcadas com [anjo] ou [arcanjo] transformam quem fala dali em diante
    if (f.transforma && S) { S[f.transforma === 'anjo' ? 'anjo' : 'asas'] = true; som.tocar('transforma', .8); }
    if (f.quem === 'caronte') som.tocar('caronte', 0.5);
    if (f.quem === 'marechal' && f.quem !== antes) som.tocar('passos', 0.5);
    const nome = f.rubrica ? '' : f.nome || (f.quem === 'senhor' && S && S.arcanjo ? 'Arcanjo' : NOMES[f.quem]) || '';
    const lado = f.quem === 'caronte' ? (vezCaronte++ % 2 ? 'dir' : 'esq') : '';
    const op = ENTRADAS[f.quem] || ['entra-baixo'];
    const entrada = f.quem === antes ? 'fica' : op[hash(f.fala) % op.length];
    const objeto = f.objeto || (f.quem === 'caronte' && f.quem !== antes && !(S && S.anjo) ?   // 1.6.10: revelado, Caronte não tira moedas da bolsa
      BOLSA[hash(f.fala + i) % BOLSA.length] : null);
    const corpo = [
      objeto ? img(objeto, {class: 'objeto-cena ' + (lado === 'dir' ? 'a-esq' : '')}) : null,
      h('div', {class: 'conteudo dialogo', onclick: passo, role: 'button', tabindex: '0',
        onkeydown: e => (e.key === 'Enter' || e.key === ' ') && passo()},
        f.quem ? h('div', {class: `falante-caixa q-${f.quem} ${lado}`}, img(f.img || formaDe(f), {class: 'falante ' + entrada, alt: nome})) : null,
        h('div', {class: 'balao ' + lado + (f.rubrica ? ' rubrica' : '') + (f.quem === antes ? '' : ' novo')}, nome ? h('span', {class: 'nome'}, nome) : null, troca(f.fala),
          h('span', {class: 'continuar'}, i < falas.length ? 'Toque para continuar ▸' : 'Toque para seguir ▸')))];
    const fd = f.fundo || fundo, caixa = app.querySelector('.tela.cena > .conteudo');
    if (caixa && fd === fundoAtual) caixa.replaceChildren(...corpo.filter(Boolean));
    else { tela(fd, ...corpo); app.querySelector('.tela').classList.add('cena', 'fundo-' + fd); fundoAtual = fd; }
    if (f.transforma) { const t = app.querySelector('.tela'); t.classList.remove('transformando'); void t.offsetWidth; t.classList.add('transformando'); setTimeout(() => t.classList.remove('transformando'), 2300); brilhar = true; }
    else if (brilhar && f.quem) { app.querySelector('.falante')?.classList.add('nasce'); brilhar = false; }
    antes = f.quem;
    app.querySelector('.dialogo').focus({preventScroll: true});
  };
  passo();
}

// ---------- 1.6 · cenas do roteiro novo (dados/cenas-v1.json; contrato em docs/roteiro/contrato-cenas.md) ----------
// O roteiro de 13/12 (purgatório, Arcanjo, Caronte anjo da guarda, misericórdia) entra nos mesmos pontos
// do fluxo da 1.5.2. Cada cena tem variantes com condições; toca a primeira que servir.
const CENAS = window.CENAS || {};
const FACE = {Pastor: 'pastor', Juiz: 'juiz', 'Árbitro': 'arbitro'};
const FACE_TXT = {pastor: 'pastor', juiz: 'juiz', arbitro: 'árbitro'};
const OBJETO_FACE = {pastor: 'uma Bíblia marcada', juiz: 'uma toga dobrada', arbitro: 'um apito'};
const ALVO_FALHA = {Rigidez: ['Fornalha dos Gritos', 'Torre dos Espelhos'], Vaidade: ['Torre dos Espelhos', 'Salão dos Desejos'],
  Indiferença: ['Cofre sem Fundo', 'Pântano do Amanhã']};
const VAZIO = {livro: [], vagas: {}, faltas: 0, avisos: 0, moedas: 0, derrota: null};
const st = () => mesa ? estado() : VAZIO, mor = () => mesa ? mesa.moradores() : [], eco = () => mesa ? mesa.economia : ECONOMIA;
const faceDe = () => FACE[S.passado.prof] || 'juiz';
const atoDe = p => p <= 14 ? 1 : p <= 26 ? 2 : p <= 41 ? 3 : 4;
const almaPorId = id => ALMAS.find(a => a.id === id);
const posDe = id => st().livro.findIndex(r => r.id === id) + 1;
const segDe = id => (S.acoes.find(a => a.id === id && a.t === 'd') || {}).seg ?? 99;
function moradaDe(id) { return mor().find(m => m.id === id); }
function destinoDe(id) {
  const r = st().livro.find(x => x.id === id); if (!r) return '';
  if (r.destino === 'Reencarnação') return 'nova_chance';
  if (r.destino === 'Extermínio') return 'exterminio';
  const m = moradaDe(id); return (m ? m.lado : r.lado) === 'Céu' ? 'ceu' : 'inferno';
}
const casaDe = id => { const m = moradaDe(id); if (m) return m.destino; const r = st().livro.find(x => x.id === id); return r ? (r.destino === 'Reencarnação' ? 'Nova chance' : r.destino) : ''; };
// Os dois envelopes de C25: a condenação mais apressada e a mais recente, entre quem ainda mora no inferno.
function envelopes() {
  const eleg = mor().filter(m => m.lado === 'Inferno' && !m.movida && !['01.01', '08.02'].includes(m.id));
  if (!eleg.length) {
    const dura = st().livro.filter(r => r.lado && !['01.01', '08.02'].includes(r.id))
      .sort((a, b) => a.pontos - b.pontos || posDe(b.id) - posDe(a.id))[0];
    return {lista: dura ? [dura.id] : [], dura: dura ? dura.id : null};
  }
  const pressa = eleg.slice().sort((a, b) => segDe(a.id) - segDe(b.id) || posDe(a.id) - posDe(b.id))[0];
  const resto = eleg.filter(m => m.id !== pressa.id).sort((a, b) => posDe(b.id) - posDe(a.id));
  return {lista: [pressa.id, ...(resto.length ? [resto[0].id] : [])].sort((a, b) => posDe(a) - posDe(b)), dura: null};
}
// Um desconhecido no inferno, numa casa que lê a mesma falha do Julgador (a mesma régua da 1.5.2).
function almaParecida() {
  const alvo = ALVO_FALHA[S.passado.falha] || [];
  const inf = mor().filter(m => m.lado === 'Inferno' && alvo.includes(m.destino)).map(m => almaPorId(m.id))
    .filter(a => a && a.tipo !== 'memória');
  return inf.sort((a, b) => posDe(b.id) - posDe(a.id))[0] || null;
}
function decisaoConferida() {
  const ds = S.acoes.filter(a => a.t === 'd' && atoDe(posDe(a.id)) === 2 && almaPorId(a.id)?.tipo === 'avulsa' && a.seg < eco().prazo)
    .map(a => ({a, r: st().livro.find(x => x.id === a.id)})).filter(x => x.r).sort((x, y) => x.r.pontos - y.r.pontos || x.a.seg - y.a.seg);
  if (!ds.length) return '';
  const {a, r} = ds[0];
  return `${almaPorId(a.id).nome}, ${r.destino === 'Reencarnação' ? 'Nova chance' : r.destino}, ${Math.max(1, Math.round(a.seg))} segundos`;
}
function contexto() {
  const s = st(), f = !s.derrota && s.livro.length >= S.total ? mesa.final() : '';
  const env = envelopes();
  return {voltas: S.voltas || 0, face: faceDe(), final: f === 'Nova Vida' ? 'novavida' : f === 'A sentença' ? 'sentenca' : '',
    escolha: S.escolha || '', derrota: s.derrota === 'Terceiro aviso' ? 'faltas' : s.derrota === 'Lotação' ? 'lotacao' : '',
    alzira_exterminada: destinoDe('08.02') === 'exterminio', davi: destinoDe('01.01'), celso: destinoDe('02.10'),
    faltas: s.faltas, avisos: s.avisos, ato: atoDe(Math.max(1, Math.min(S.total, s.livro.length))),
    condenadas: env.dura ? 0 : env.lista.length, tem_alma_parecida: !!almaParecida(),
    caderno: S.cadernoTentou || S.caderno || '',
    pagou_pizza: (S.pagas || []).includes('pizza'), pagou_bicicleta: (S.pagas || []).includes('bicicleta'), pagou_prato: (S.pagas || []).includes('prato')};   // 1.6.13: a primeira resposta escrita no caderno
}
const semAc = t => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function condicao(c, x) {
  c = String(c).trim();
  const m = /^(\w+)\s*(>=|<=|!=|=|>|<)\s*(.+)$/.exec(c);
  if (!m) return c[0] === '!' ? !x[c.slice(1)] : !!x[c];
  const [, k, op, v] = m, a = x[k] === undefined ? '' : x[k];
  if (op === '=' || op === '!=') { const r = v.split('|').some(w => semAc(a) === semAc(w.trim())); return op === '=' ? r : !r; }
  const an = +a, n = +v;
  return op === '>=' ? an >= n : op === '<=' ? an <= n : op === '>' ? an > n : an < n;
}
function marcar(t) {
  if (!t) return '';
  const s = st(), env = envelopes(), ap = almaParecida(), nome = id => id ? almaPorId(id).nome : '';
  const mems = s.livro.filter(r => almaPorId(r.id).tipo === 'memória' && r.id !== '08.02').map(r => r.id);
  const mp = {casa_de_davi: casaDe('01.01'), casa_de_celso: casaDe('02.10'),
    casa_inicial_ceu: (S.iniciais || [])[0] || '', casa_inicial_inferno: (S.iniciais || [])[1] || '',
    casa_comprada: (S.acoes.filter(a => a.t === 'c').pop() || {}).casa || '', face: FACE_TXT[faceDe()], objeto_passado: OBJETO_FACE[faceDe()],
    memoria_1: nome(mems[0]), memoria_2: nome(mems[1]), condenada_1: nome(env.lista[0]), condenada_2: nome(env.lista[1]),
    faltas: plural(s.faltas, 'falta', 'faltas'), faltam: plural(Math.max(0, 9 - s.faltas), 'falta', 'faltas'), voltas_anteriores: S.voltas || 0,
    alma_parecida: ap ? ap.nome : '', decisao_mais_dura: nome(env.dura || env.lista[0]), moedas: s.moedas,
    decisao_conferida: decisaoConferida(), conferida_nome: decisaoConferida().split(',')[0],
    alma_movida: nome((S.acoes.filter(a => a.t === 'm').pop() || {}).id).split(' ')[0], casa_movida: (S.acoes.filter(a => a.t === 'm').pop() || {}).destino || '',
    mancha_perdoada: st().livro.some(r => r.pontos < 50) ? 'Uma mancha. Essa o livro perdoa.' : 'Nenhuma mancha.', preco: eco().preco, vagas: eco().vagas};
  return String(t).replace(/\{(\w+)\}/g, (x, k) => k in mp ? String(mp[k]) : '…');
}
// Onde cada cena acontece (fundos da 1.5.2).
const FUNDO_CENA = {C01: 'sala', C02: 'sala', C03: 'sala', C04: 'loja-balcao', C05: 'sala', C06: 'sala', C07: 'sala', C09: 'cozinha', C10: 'sala', C11: 'sala', C11b: 'sala', C12: 'avenida-noite', C13: 'loja-balcao', C14: 'loja-balcao', C14b: 'loja-balcao',
  C15: 'loja-balcao', C16: 'cozinha', C17: 'avenida-noite', C18: 'avenida-noite', C19: 'sala-noite', C20: 'sala-noite', C21: 'cozinha',
  C21b: 'sala-noite', C22: 'cozinha', C23: 'cadeira-alma', C24: 'cadeira-alma', C25: 'final-porta', C26: 'o-nada'};
const QUEM = {Marechal: 'marechal', Velho: 'senhor', Arcanjo: 'senhor', Caronte: 'caronte', Julgador: 'demiurgo'};
function converter(id, f) {
  const fundo = FUNDO_CENA[id];
  if (f.rubrica) {
    const m = /^\[(anjo|arcanjo|quintal)\]\s*/.exec(f.rubrica);
    return {quem: '', rubrica: true, fala: marcar(m ? f.rubrica.slice(m[0].length) : f.rubrica), fundo,
      transforma: m && m[1] !== 'quintal' ? m[1] : null, quintal: !!m && m[1] === 'quintal'};
  }
  const o = {quem: QUEM[f.quem] || '', fala: marcar(f.texto), fundo};
  if (f.quem === 'Arcanjo') o.nome = 'Arcanjo';
  if (f.quem === 'Alma') o.nome = f.nome || 'Alma';
  if (f.quem === 'Livro') { o.nome = 'Livro'; o.objeto = 'livro'; }
  if (id === 'C22' && f.quem === 'Caronte') o.semBone = true;
  return o;
}
const cenasDo = g => Object.keys(CENAS).filter(id => CENAS[id].gatilho === g);
const jaViu = g => cenasDo(g).some(id => (S.vistas || {})[id]);
// Devolve as falas (já no formato de dialogo) das cenas de um gatilho e marca como vistas.
function falasDe(g, {repetir = false, alma = null} = {}) {
  const out = [];
  for (const id of cenasDo(g)) {
    const c = CENAS[id];
    S.vistas = S.vistas || {};
    if (S.vistas[id] && !repetir) continue;
    const x = contexto(), v = (c.variantes || []).find(v => (v.se || []).every(k => condicao(k, x)));
    if (!v || !(v.falas || []).length) continue;
    // 1.6.13: uma fala pode ter o próprio "se" (por exemplo, caderno=entrega em C23).
    let falas = v.falas.filter(f => !f.se || f.se.every(k => condicao(k, x)));
    if (c.lembrancas && alma && c.lembrancas[alma]) {   // C08 e C16: a lembrança da memória sorteada entra depois da primeira fala do Julgador
      const j = falas.findIndex(f => f.quem === 'Julgador');
      falas = [...falas.slice(0, j + 1), ...c.lembrancas[alma], ...falas.slice(j + 1)];
    }
    S.vistas[id] = (S.vistas[id] || 0) + 1;
    const conv = falas.map(f => converter(id, f));
    // 1.6.8: na morte (C21b), o filme na parede vira o quadro da face, do segundo passo até "A imagem apaga".
    if (id === 'C21b' && (v.se || []).some(k => k.startsWith('face='))) {
      const fim = conv.findIndex(f => f.rubrica && /^A imagem apaga/.test(f.fala));
      conv.forEach((f, k) => { if (k > 0 && (fim < 0 || k < fim)) f.fundo = 'morte-' + faceDe(); });
    }
    // 1.6.8: [quintal] mostra Caronte guardando o menino; as duas falas seguintes continuam na lembrança.
    conv.forEach((f, k) => { if (f.quintal) { f.fundo = 'quintal-menino'; f.som = 'pena'; for (const g of conv.slice(k + 1, k + 3)) g.fundo = 'quintal-menino'; } });
    out.push(...conv);
  }
  return out;
}
const temCena = g => cenasDo(g).length > 0;

// ---------- menu ----------
function menu() {
  musica.querer('menu');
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
        comecar();
      }}, salvo && salvo.fase !== 'fim' ? 'Nova partida' : 'Começar'),
      h('div', {class: 'linha'},
        h('button', {class: 'btn sec', 'aria-pressed': String(som.ligado), onclick: e => {
          som.alternar(); e.target.textContent = som.ligado ? 'Som: ligado' : 'Som: desligado';
          e.target.setAttribute('aria-pressed', String(som.ligado)); som.tocar('chave'); }},
          som.ligado ? 'Som: ligado' : 'Som: desligado'),
        h('a', {class: 'btn sec', href: '../', style: 'text-decoration:none;display:grid;place-items:center'}, 'Outros jogos')),
      h('p', {class: 'creditos'}, 'Um jogo Noriah Works · versão 1.6.18')));
}

// 1.2: abertura fria. Onze segundos contados no escuro, imagens do acidente piscando, a freada e uma frase.
function comecar() {
  // 1.6: C01 (o Marechal) e C02 (Caronte e as chaves) no lugar da abertura antiga, quando o arquivo de cenas existe.
  const depois = () => dialogo(temCena('inicio') ? [...falasDe('inicio', {repetir: true}), ...falasDe('casas_iniciais', {repetir: true})]
    : jaTerminou() ? R.aberturaDeNovo : R.abertura, () => { salvar(); escolhaInicial(); });
  musica.querer(null);
  const num = h('div', {class: 'prologo-num'}, '11'), flash = h('div', {class: 'prologo-flash'});
  const frase = h('p', {class: 'prologo-frase'}, R.prologo.texto);
  let feito = false;
  const seguir = () => { if (feito) return; feito = true; depois(); };
  app.replaceChildren(h('section', {class: 'tela prologo', onclick: () => num.dataset.fim && seguir()}, flash, num, frase,
    h('button', {class: 'pular', onclick: e => { e.stopPropagation(); seguir(); }}, 'Pular ▸')));
  const imagens = ['bicicleta', 'semaforo', 'foto', 'caco-azul'];
  let n = 11;
  const passo = () => {
    if (feito) return;
    if (n === 0) {
      som.tocar('freada', .9); num.textContent = '0'; num.dataset.fim = '1'; num.classList.add('fim');
      flash.replaceChildren(); setTimeout(() => frase.classList.add('ve'), 700);
      setTimeout(() => app.querySelector('.prologo')?.append(h('p', {class: 'prologo-toque'}, 'Toque para continuar')), 1800);
      return;
    }
    num.textContent = String(n); som.tocar('relogio', .45);
    const im = imagens[n % imagens.length];
    flash.replaceChildren(n % 2 ? img(im) : '');
    n--; setTimeout(passo, calmo ? 120 : 420);
  };
  passo();
}

function retomar() {
  if (S.fase === 'abertura' || !S.iniciais) return escolhaInicial();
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
  precarregar(casas.map(c => `mini-${slug(c.nome)}`));
  const escolha = {Céu: null, Inferno: null};
  const desenhar = () => {
    const lista = lado => casas.filter(c => c.lado === lado).map(c =>
      h('button', {class: 'item-casa', 'aria-pressed': String(escolha[lado] === c.nome), onclick: () => { rolar = app.querySelector('.painel').scrollTop; escolha[lado] = c.nome; som.tocar('papel', .4); desenhar();
          if (lado === 'Céu' && !escolha.Inferno) app.querySelectorAll('.painel h2')[1]?.scrollIntoView({behavior: calmo ? 'auto' : 'smooth'}); }},
        img(slug(c.nome)),
        h('span', {class: 'txt'}, h('b', {}, c.nome), `Recebe quem tem ${c.principal.toLowerCase()} (${(R.glossa || {})[c.principal] || ''}; vale o dobro), ${c.afinidades.map(a => a.toLowerCase()).join(' e ')}.`,
          escolha[lado] === c.nome && DESC[c.nome] ? h('span', {class: 'pequeno', style: 'display:block;font-style:italic;margin-top:2px'}, DESC[c.nome].explica || DESC[c.nome].loja) : null)));
    tela('mapa-ceu',
      h('div', {class: 'painel'},
        h('h2', {}, 'Escolha uma casa no céu'), h('div', {class: 'lista-casas'}, lista('Céu')),
        h('h2', {style: 'margin-top:18px'}, 'E uma no inferno'), h('div', {class: 'lista-casas'}, lista('Inferno')),
        h('div', {class: 'rodape'}, h('button', {class: 'btn grande', disabled: !(escolha.Céu && escolha.Inferno), onclick: () => {
          S.iniciais = [escolha.Céu, escolha.Inferno]; S.fase = 'jogo'; montar(); salvar(); som.tocar('chave');
          proximo();
        }}, escolha.Céu && escolha.Inferno ? `Abrir ${nomeCurto(escolha.Céu)} e ${nomeCurto(escolha.Inferno)}` : 'Escolha as duas casas'))));
    app.querySelector('.painel').scrollTop = rolar;
  };
  let rolar = 0;
  desenhar();
}

// ---------- fluxo principal ----------
// Cinco dias de oito ou nove almas. Entre eles: resumo, Boletim do Além e uma carta surpresa.
const fimDosDias = () => [1, 2, 3, 4, 5].map(k => Math.round(S.total * k / 5));
const diaAtual = n => fimDosDias().findIndex(f => n < f);
function proximo() {
  const s = estado();
  if (s.derrota) return derrota(s.derrota);
  if (s.livro.length >= S.total) return epilogo();
  if (S.dia == null) return abrirDia(0);
  if (S.dia < 4 && s.livro.length >= fimDosDias()[S.dia]) return interludio(S.dia);
  // 1.6 · C20: antes da última ficha, a mesa volta a balançar.
  if (s.livro.length === S.total - 1 && !jaViu('penultima')) { const f = falasDe('penultima'); salvar(); if (f.length) return dialogo(f, proximo, 'sala-noite'); }
  const semVaga = !Object.values(s.vagas).some(Boolean);
  if (semVaga && !s.vidas && s.moedas >= mesa.economia.preco) return loja(true);
  julgamento(fila[s.livro.length]);
}

// ---------- julgamento ----------
let relogio = null;
function julgamento(alma) {
  let s = estado();
  const PRAZO = mesa.economia.prazo;
  const em = S.emCurso && S.emCurso.id === alma.id ? S.emCurso : (S.emCurso = {id: alma.id, gasto: 0});
  // 1.5: a Ampulheta de Caronte soma segundos ao prazo desta alma (uma por dia).
  const prazo = () => PRAZO + (em.extra || 0);
  let selecionado = null, inicio = performance.now(), base = em.gasto, pausado = false, encerrado = false;
  // 1.4: a história fica sozinha na mesa de 5 a 8 segundos antes das barras.
  // 1.6.16 (pedido do autor): o relógio corre desde que a ficha vira, também durante a leitura.
  // Na primeira alma (guia) e numa alma retomada, as barras aparecem logo. Tocar na ficha ou numa casa também mostra.
  let lendo = !S.tutorial || em.gasto > 0 ? false : true;
  const atraso = lendo ? tempoLeitura(alma) : 0;
  // Primeira alma da partida: o Marechal e Caronte explicam a mesa apontando cada parte. O relógio espera.
  let passoGuia = S.tutorial ? -1 : 0, balaoGuia = null, tela_ = null;
  musica.querer('mesa');
  const gasto = () => pausado ? base : base + (performance.now() - inicio) / 1000;
  let correndo = false;
  const parte = alma.tipo === 'principal' ? `Os onze segundos · ${alma.parte}/14` : null;
  const fig = figuraAlma(alma);
  const tempo = h('div', {class: 'relogio', role: 'timer', 'aria-label': 'Segundos restantes'}, String(Math.ceil(prazo() - em.gasto)));
  const E5 = mesa.economia;
  // Com poucas vagas livres, a ampulheta só aparece se sobrar o preço de uma chave (não empurra para a lotação).
  const livresAgora = Object.values(s.vagas).reduce((t, v) => t + v, 0);
  const reservaChave = livresAgora <= 3 && Object.keys(s.vagas).length < casas.length ? E5.preco : 0;
  const ampulhetaBtn = E5.ampulheta && !em.extra && S.ampDia !== (S.dia ?? 0) && s.moedas >= E5.ampulheta + reservaChave
    ? h('button', {class: 'amp-btn', onclick: () => usarAmpulheta(), 'aria-label': `Ampulheta de Caronte: mais ${E5.extra} segundos por ${E5.ampulheta} moedas`},
      img('ampulheta', {class: 'ico', alt: ''}), h('span', {}, `+${E5.extra} s · ${E5.ampulheta}`)) : null;
  function usarAmpulheta() {
    if (encerrado || em.extra) return;
    try { mesa.ampulheta(); } catch { return; }
    S.acoes.push({t: 'a'}); em.extra = E5.extra; S.ampDia = S.dia ?? 0;
    em.gasto = gasto(); salvar();
    ampulhetaBtn.remove(); som.tocar('ampulheta', .7);
    tempo.textContent = Math.ceil(prazo() - gasto()); tempo.classList.add('ganhou');
    const m = app.querySelector('.topo .moedas b'); if (m) m.textContent = estado().moedas;
    app.querySelector('.topo .moedas')?.classList.remove('da-compra', 'cheia');
    s = estado(); desenharCasas();
    leitura.textContent = troca(R.ampulhetaUsada || '').replace('{extra}', E5.extra);
  }
  const minhas = lado => Object.keys(s.vagas).filter(n => casa(n).lado === lado)
    .sort((a, b) => (!s.vagas[a]) - (!s.vagas[b]));                 // casas com vaga primeiro
  const leitura = h('p', {class: 'leitura'});
  const confirmar = h('button', {class: 'btn', disabled: true, onclick: () => decidir(selecionado)}, 'Carimbar');
  const reenc = h('button', {class: 'btn esc', disabled: !s.vidas, 'aria-pressed': 'false', onclick: () => selecionado === 'Reencarnação' ? decidir('Reencarnação') : escolher('Reencarnação')},
    img('portal-mini', {class: 'ico'}), h('span', {class: 'reenc-txt'}, `Nova chance · ${s.vidas}`));
  const faixas = h('div', {class: 'faixas'});
  const ficha = fichaAlma(alma, false, atraso);
  // 1.4.1: a espera de leitura também congela na pausa e no bloqueio do celular (UX A2), e conta os segundos.
  let leituraResta = atraso, leituraIni = 0, timerLeitura = null, contagem = null, lido = 0;
  const avisoLeitura = () => ficha.querySelector('.espera-barras small');
  function iniciarLeitura() {
    if (!lendo || timerLeitura) return;
    leituraIni = performance.now(); ficha.classList.remove('pausada');
    timerLeitura = setTimeout(revelar, leituraResta);
    const mostra = () => { const n = Math.ceil((leituraResta - (performance.now() - leituraIni)) / 1000); const el = avisoLeitura(); if (el && n > 0) el.textContent = `Toque para ver agora · ${n} s`; };
    mostra(); contagem = setInterval(mostra, 250);
  }
  function pararLeitura() {
    if (!timerLeitura) return;
    clearTimeout(timerLeitura); clearInterval(contagem); timerLeitura = null;
    const t = performance.now() - leituraIni; leituraResta = Math.max(0, leituraResta - t); lido += t;
    ficha.classList.add('pausada');
  }
  function revelar() {
    if (!lendo) return;
    pararLeitura(); ficha.classList.remove('pausada');
    lendo = false; ficha.classList.remove('lendo'); ficha.classList.add('revela'); ficha.removeAttribute('tabindex');
    anunciar(`Barras visíveis. ${Math.ceil(prazo() - gasto())} segundos.`);
    if (!encerrado && !pausado && passoGuia < 0 && !correndo) { inicio = performance.now(); tique(); }
  }
  if (lendo) {
    ficha.classList.add('lendo'); ficha.addEventListener('click', revelar);
    ficha.setAttribute('tabindex', '0'); ficha.setAttribute('aria-label', 'A história primeiro. As barras aparecem em seguida; Enter mostra agora.');
    ficha.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); revelar(); } });
  }
  const palco = h('div', {class: 'palco', style: 'background-image:url(arte/sala.webp)'}, fig.el, tempo, ampulhetaBtn,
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
  function mostrarGuia() {
    app.querySelectorAll('.guia-alvo').forEach(e => e.classList.remove('guia-alvo'));
    balaoGuia?.remove(); balaoGuia = null;
    if (passoGuia < 0 || passoGuia >= R.guia.length || encerrado) return;
    const g = R.guia[passoGuia], alvo = tela_.querySelector(g.alvo);
    if (!alvo) { passoGuia++; return passoGuia >= R.guia.length ? fimGuia() : mostrarGuia(); }
    alvo.classList.add('guia-alvo');
    const ult = passoGuia === R.guia.length - 1;
    balaoGuia = h('div', {class: 'guia q-' + g.quem, role: 'dialog', 'aria-live': 'polite'},
      img('busto-' + g.quem, {class: 'cabeca-falante', alt: ''}),
      h('p', {}, h('b', {}, NOMES[g.quem] + ': '), troca(g.fala)),
      h('div', {class: 'guia-pe'}, h('span', {class: 'pequeno'}, `${passoGuia + 1} de ${R.guia.length}`),
        g.espera ? h('span', {class: 'espera'}, 'Toque numa casa ▸')
          : h('button', {class: 'btn', onclick: avancarGuia}, ult ? 'Começar ▸' : 'Entendi ▸')));
    tela_.append(balaoGuia);
    if (g.quem === 'caronte') som.tocar('caronte', .4);
    // O balão fica do lado do alvo que tem espaço, sem cobrir o que ele aponta quando possível.
    const r = alvo.getBoundingClientRect(), t = tela_.getBoundingClientRect(), b = balaoGuia.getBoundingClientRect();
    const embaixo = r.bottom + b.height + 8 <= t.bottom, emcima = r.top - b.height - 8 >= t.top;
    let top = (embaixo && (!emcima || r.top - t.top < t.bottom - r.bottom)) ? r.bottom + 8 : r.top - b.height - 8;
    top = Math.max(t.top + 4, Math.min(top, t.bottom - b.height - 4));
    balaoGuia.style.top = (top - t.top) + 'px';
  }
  function avancarGuia() {
    som.tocar('papel', .3);
    if (++passoGuia >= R.guia.length) return fimGuia();
    mostrarGuia();
  }
  function fimGuia() {
    passoGuia = -1; mostrarGuia(); S.tutorial = true; salvar();
    if (!encerrado && !pausado) { inicio = performance.now(); tique(); }
  }
  function escolher(d) {
    if (encerrado) return;
    // 1.4.1: durante a leitura, tocar numa casa só mostra as barras. Escolher fica para o toque seguinte (UX B2).
    if (lendo) { revelar(); return; }
    selecionado = selecionado === d ? null : d;
    som.tocar('papel', .35);
    reenc.setAttribute('aria-pressed', String(selecionado === 'Reencarnação'));
    // 1.2: dois toques reencarnam, como nas casas.
    reenc.querySelector('.reenc-txt').textContent = selecionado === 'Reencarnação' ? 'Toque de novo' : `Nova chance · ${s.vidas}`;
    confirmar.disabled = !selecionado;
    confirmar.textContent = selecionado === 'Reencarnação' ? 'Confirmar nova chance' : selecionado ? `Carimbar ${nomeCurto(selecionado)}` : 'Carimbar';
    ficha.querySelectorAll('.lida,.dobro').forEach(e => e.classList.remove('lida', 'dobro'));
    if (selecionado && selecionado !== 'Reencarnação') {
      const c = casa(selecionado);
      S.lado = c.lado;
      leitura.textContent = `Esta casa olha ${c.principal} (dobro: ${(R.glossa || {})[c.principal] || ''}), ${c.afinidades.join(' e ')}.`;
      [c.principal, ...c.afinidades].forEach(t => ficha.querySelectorAll(`[data-t="${t}"]`).forEach(e => e.classList.add('lida')));
      ficha.querySelectorAll(`[data-t="${c.principal}"]`).forEach(e => e.classList.add('dobro'));
    } else leitura.textContent = selecionado ? 'Toque de novo em Nova chance para confirmar. Não usa vaga nem rende moeda.' : semVaga();
    ficha.classList.toggle('escolhendo', !!selecionado);
    desenharCasas();
    if (passoGuia >= 0 && R.guia[passoGuia].espera === 'casa' && selecionado && selecionado !== 'Reencarnação') avancarGuia();
  }
  function semVaga() {
    if (Object.values(s.vagas).some(Boolean)) return '';
    return s.moedas >= mesa.economia.preco ? 'Casas cheias. Toque em “+ Casa” para comprar outra.' : 'Casas cheias: dê uma nova chance ou junte moedas.';
  }
  function tique() {
    if (encerrado) return;
    correndo = true;
    const resta = Math.max(0, prazo() - gasto());
    const n = Math.ceil(resta);
    if (tempo.textContent !== String(n)) {
      tempo.textContent = n;
      if (n <= 5 && n > 0) som.tocar('relogio', .5);
      S.emCurso.gasto = gasto(); salvar();
    }
    tempo.classList.toggle('urgente', resta <= 10);
    if (resta <= 0) return decidir('', prazo());
    relogio = requestAnimationFrame(tique);
  }
  function pausar() {
    if (pausado || encerrado) return;
    base = gasto(); pausado = true; correndo = false; cancelAnimationFrame(relogio); pararLeitura();
    S.emCurso.gasto = base; salvar();
    const sair = () => { encerrado = true; document.removeEventListener('visibilitychange', aoOcultar); };
    app.append(h('div', {class: 'pausado'}, h('h2', {}, 'Pausa'),
      h('p', {}, 'A ficha fica escondida. O relógio está parado.'),
      h('button', {class: 'btn grande', onclick: e => { e.target.parentElement.remove(); pausado = false; inicio = performance.now(); if (lendo) iniciarLeitura(); if (passoGuia < 0) tique(); }}, 'Voltar à mesa'),
      h('button', {class: 'btn sec grande', onclick: () => { sair(); loja(false); }}, 'Casas e loja'),
      // 1.5.1: o som também se liga e desliga na pausa (UX C6).
      h('button', {class: 'btn sec grande', 'aria-pressed': String(som.ligado), onclick: e => {
        som.alternar(); e.target.textContent = som.ligado ? 'Som: ligado' : 'Som: desligado'; e.target.setAttribute('aria-pressed', String(som.ligado)); }},
        som.ligado ? 'Som: ligado' : 'Som: desligado'),
      h('button', {class: 'btn sec grande', onclick: () => { sair(); menu(); }}, 'Sair para o menu')));
  }
  function decidir(destino, seg) {
    if (encerrado) return;
    encerrado = true; cancelAnimationFrame(relogio);
    if (passoGuia >= 0) { passoGuia = -1; mostrarGuia(); S.tutorial = true; }
    document.removeEventListener('visibilitychange', aoOcultar);
    const segundos = seg ?? Math.min(gasto(), prazo() - 0.001);
    const antes = estado(), extra = em.extra || 0;
    let r;
    try { r = mesa.decidir(alma, destino, segundos, extra); }
    catch (e) { encerrado = false; leitura.textContent = 'Não foi possível: ' + e.message; tique(); return; }
    pararLeitura();
    // 1.4.1: 'ler' guarda a espera de leitura, para a ficha do demiurgo não contar quem leu com calma como apressado.
    S.acoes.push({t: 'd', id: alma.id, destino: r.destino, seg: Math.floor(segundos * 10) / 10, ...(extra ? {extra} : {})});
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
  leitura.textContent = semVaga() || (em.gasto > 0 ? 'Você saiu no meio desta ficha. O relógio continua de onde parou.' : '');
  som.tocar('papel', .5);
  faixas.addEventListener('scroll', e => e.target.classList?.toggle('transborda', e.target.scrollLeft + e.target.clientWidth < e.target.scrollWidth - 2), true);
  // O relógio só começa depois que a alma termina de entrar.
  tela_ = app.querySelector('.tela');
  if (passoGuia >= 0) setTimeout(mostrarGuia, calmo ? 0 : 600);
  else if (lendo) { iniciarLeitura(); inicio = performance.now(); tique(); }
  else setTimeout(() => { if (!encerrado && !pausado) { inicio = performance.now(); tique(); } }, calmo ? 0 : 900);
  // 1.2: a mesa balança de vez em quando (e depois de uma falta). O caco azul calça o pé dela.
  const ultimo = s.livro.at(-1);
  if (!calmo && (s.livro.length % 9 === 4 || ultimo?.faltas || alma.id === '08.02')) {
    setTimeout(() => { ficha.classList.add('balanca', ...(alma.id === '08.02' ? ['forte'] : [])); som.tocar('toc', alma.id === '08.02' ? .8 : .5); }, 1300);
  }
}

function barraTopo(s, pausar, decidida) {
  const preco = mesa.economia.preco, n = Math.min(s.livro.length + (decidida ? 0 : 1), S.total);
  // As moedas mostram quanto falta para a próxima chave: uma barrinha enche até o preço.
  return h('header', {class: 'topo'},
    h('span', {class: 'dia-alma'}, h('small', {}, `Dia ${(S.dia ?? 0) + 1}`), `${String(n).padStart(2, '0')}/${S.total}`),
    h('span', {class: 'contador moedas' + (s.moedas >= preco ? ' cheia' : ''), title: `Moedas: ${s.moedas} de ${preco} para uma chave`},
      img('moeda', {class: 'ico', alt: 'Moedas'}), h('b', {}, s.moedas),
      h('i', {class: 'progresso', 'aria-hidden': 'true'}, h('i', {style: `width:${Math.min(1, s.moedas / preco) * 100}%`}))),
    h('span', {class: 'contador faltas', title: 'Faltas'}, img('cartao-falta', {class: 'ico', alt: 'Faltas'}), h('b', {}, s.faltas)),
    h('span', {class: 'contador vidas', title: 'Novas chances'}, img(s.vidas ? 'vela-acesa' : 'vela-apagada', {class: 'ico', alt: 'Novas chances'}), h('b', {}, s.vidas)),
    pausar ? h('button', {class: 'pausa', onclick: pausar, 'aria-label': 'Pausar'}, 'II') : h('span', {class: 'pausa-vazia'}));
}

// 1.4: de 5 a 8 segundos, conforme o tamanho da história (cerca de 40 palavras = 8 s).
function tempoLeitura(alma) {
  const palavras = alma.historia.split(/\s+/).length;
  return Math.round(Math.max(5000, Math.min(8000, 3000 + palavras * 125)));
}
// 1.2: a última frase (a virada) aparece um instante depois, e as barras por último: história antes dos números.
// 1.4: com atraso, a virada chega na metade da leitura e as barras esperam numa linha que enche.
function glossa(e, t) {
  const g = (R.glossa || {})[t], ficha = e.currentTarget.closest('.ficha');
  if (!g || !ficha || ficha.classList.contains('lendo')) return;
  e.stopPropagation();
  ficha.querySelectorAll('.glossa').forEach(x => x.remove());
  const dica = h('span', {class: 'glossa', role: 'status'}, h('b', {}, t + ': '), g);
  e.currentTarget.closest('.barras').appendChild(dica);
  som.tocar('papel', .2);
  setTimeout(() => dica.remove(), 3200);
}
function fichaAlma(alma, semVirada, atraso = 0) {
  const frases = alma.historia.split(/(?<=[.!?”])\s+/);
  const ultima = frases.length > 2 && !semVirada ? frases.pop() : null;
  const barras = [];
  for (const [v, p] of pares) {
    const a = alma.atributos;
    const seg = (n, cls) => h('span', {class: 'seg ' + cls, 'aria-hidden': 'true'}, [1, 2, 3, 4, 5].map(k => h('i', {class: k <= n ? 'on' : ''})));
    // 1.6.13: tocar no nome da barra mostra o que a palavra quer dizer (leitura de 14 anos).
    const nome = t => h('span', {class: t === v ? 'v' : 'p', 'data-t': t, title: (R.glossa || {})[t] || '', onclick: e => glossa(e, t)}, t);
    barras.push(nome(v),
      h('span', {class: 'b', 'data-t': v, role: 'img', 'aria-label': `${v} ${a[v]} de 5`}, h('span', {class: 'n'}, a[v]), seg(a[v], 'vi')),
      h('span', {class: 'b', 'data-t': p, role: 'img', 'aria-label': `${p} ${a[p]} de 5`}, seg(a[p], 'pe'), h('span', {class: 'n'}, a[p])),
      nome(p));
  }
  return h('article', {class: 'ficha' + (alma.tipo === 'memória' ? ' memoria' : '')},
    h('h2', {}, alma.nome),
    h('p', {class: 'sub'}, `${alma.idade == null ? 'Idade esquecida' : alma.idade + ' anos'} · ${alma.grupo}`),
    h('p', {class: 'historia'}, frases.join(' '), ultima ? h('span', {class: 'virada', style: atraso ? `animation-delay:${(atraso * .45 / 1000).toFixed(2)}s` : null, onanimationstart: () => alma.tipo !== 'avulsa' && alma.tipo !== 'demiurgo' && som.tocar('virada', .35)}, ' ' + ultima) : null),
    h('div', {class: 'barras'}, barras,
      atraso ? h('div', {class: 'espera-barras', 'aria-hidden': 'true'},
        h('span', {}, 'Leia. As barras já vêm.'), h('small', {}, 'Toque para ver agora'),
        h('b', {}, h('i', {style: `animation-duration:${atraso}ms`}))) : null),
    traco(alma));
}
// Uma frase curta quando a melhor casa lê uma barra em 5. As barras variadas nunca criam 5.
function traco(alma) {
  if (alma.id === '08.02') return null;   // 1.4.1: Alzira e Bia tinham a mesma frase de traço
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
    [titulo, texto, selo, marca, rosto] = ['Deixou de existir', frase('exterminio', alma), '0', 'Desaparecida', 'triste'];
    await cenaNada(fig, palco);
  } else if (r.destino === 'Reencarnação') {
    [titulo, texto, selo, marca, rosto] = ['Nova chance', frase('reencarnacao', alma), '+80', 'Nova chance', 'surpresa'];
    som.tocar('portal');
    // 1.2: o portal gira, a alma entra em espiral e sobra uma chuva de faíscas.
    palco.append(img('portal', {class: 'portal-palco gira'}), h('div', {class: 'feixe portal'}, h('i'), h('i'), h('i')));
    setTimeout(() => fig.el.classList.add('espiral'), calmo ? 0 : 350);
  } else {
    const k = {100: ['Combinou muito bem', 'alegre'], 85: ['Combinou bem', 'aliviada'], 50: ['Combinou pouco', 'neutra'], 0: ['Não combinou', 'surpresa']}[r.pontos];
    [titulo, texto, selo, marca, rosto] = [k[0], frase(String(r.pontos), alma, r.destino), r.pontos ? `+${r.pontos}` : '0', nomeCurto(r.destino), k[1]];
    som.tocar('carimbo');
    // A alma sobe com harpa ou desce com brasas, conforme o lado.
    if (r.pontos) setTimeout(() => som.tocar(r.lado === 'Céu' ? 'ceu' : 'inferno', .4 + r.pontos / 250), 320);
    if (r.pontos === 100) palco.append(img('brilho', {class: 'brilho'}));
    // 1.2: depois do carimbo, a alma parte: sobe num feixe de luz ou desce entre brasas.
    setTimeout(() => partir(fig, palco, r), calmo ? 0 : 500);
  }
  fig.rosto(rosto);
  palco.querySelector('.relogio')?.classList.add('parado');
  // O cartão cobre a ficha: a história sai e ficam as três barras que a casa leu, logo acima dele.
  if (r.lado) app.querySelector('.ficha')?.classList.add('so-barras');
  palco.append(h('div', {class: 'carimbo-marca' + (r.destino === 'Extermínio' ? ' cinza' : '')}, marca));
  anunciar(`${titulo}. ${selo} pontos.`);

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
      ensina ? h('span', {class: 'af'}, `combinou ${virgula(r.afinidade)} de 5`) : null,   // 1.6.13: depois, só a barra (sem cara de prova)
      prox && ensina ? h('span', {class: 'dica'}, `Faltou ${virgula(prox - r.afinidade)} para ganhar ${plural(r.moedas + 1, 'moeda', 'moedas')}.`) : null,
      r.pontos === 0 ? (() => {
        const alt = Object.keys(antes.vagas).filter(n => antes.vagas[n] && n !== r.destino).map(n => julgar(alma, n)).sort((x, y) => y.afinidade - x.afinidade)[0];
        return alt && alt.pontos > 0 ? h('span', {class: 'dica'}, `${oa(alt.destino)} daria +${alt.pontos} pontos.`) : null;
      })() : null);
  }
  // Momentos que pedem um toque. Nos três primeiros resultados da partida o jogador aprende a ler o cartão.
  // 1.6.5: depois da última alma (Alzira) não há mais o que alojar; Caronte não oferece chave.
  const podeComprar = !s.derrota && r.pontos > 0 && s.livro.length < S.total && s.moedas >= mesa.economia.preco && Object.keys(s.vagas).length < casas.length;
  // Aviso de compra: na primeira vez que as moedas alcançam o preço, e de novo depois de cada compra.
  const avisaCompra = podeComprar && !S.avisouCompra;
  if (avisaCompra) S.avisouCompra = true;
  // 1.6.15: com todas as casas compradas, Caronte fala da vida cada vez que as moedas passam de um patamar (uma vez cada).
  // Só depois de um bom resultado, fora da ficha de Alzira e sem aviso do Marechal: a frase espera a próxima boa vez.
  const sabia = r.pontos >= 85 && alma.id !== '08.02' && !novoAviso ? sabedoria(s) : null;
  const parar = r.pontos === 0 || novoAviso || s.derrota || aprendendo || (avisaCompra && !S.compras) || !!sabia;
  const falas = [sabia ? {quem: 'caronte', fala: sabia, cls: 'sabia'} : reacao(alma, r)];
  const extra = !avisaCompra && !aprendendo ? (moral(alma, r, s) || especial(alma, r, s, segundos)) : null;
  if (extra && extra.quem !== falas[0].quem) falas.push(extra);   // 1.6.7: nunca duas falas seguidas do mesmo personagem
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
const velhoApresentado = () => !Object.keys(CENAS).length || !!(S.vistas || {}).C07;
function todasCasas(s = estado()) { return Object.keys(s.vagas).length >= casas.length; }
function sabedoria(s) {
  const L = R.sabedoria, P = R.sabedoriaPatamares || [];
  if (!L || !todasCasas(s) || s.derrota) return null;
  const k = S.sabedoriaDita || 0;
  if (k >= L.length || s.moedas < (P[k] ?? Infinity)) return null;
  S.sabedoriaDita = k + 1;
  return L[k];
}
function reacao(alma, r) {
  const tipo = r.destino === 'Extermínio' ? 'exterminio' : r.destino === 'Reencarnação' ? 'reencarnacao' : String(r.pontos);
  const g = R.reacoes[tipo], ult = ultimaFrase['r' + tipo];
  let i = (hash(alma.id) + (S ? S.semente : 0)) % g.falas.length;
  if (g.falas.length > 1 && i === ult) i = (i + 1) % g.falas.length;
  ultimaFrase['r' + tipo] = i;
  // 1.6.5: na ficha da mãe, Caronte (o anjo da guarda, que guardou o caco) não faz piada de recibo.
  if (alma.id === '08.02' && R.reacaoAlzira?.[tipo]) return {quem: 'caronte', fala: R.reacaoAlzira[tipo]};
  // 1.6: o Velho só comenta depois de se apresentar em C07. Antes, Caronte fala no lugar dele.
  if (g.quem === 'senhor' && !velhoApresentado() && R.reacoesAntesDoVelho?.[tipo]) { const l = R.reacoesAntesDoVelho[tipo]; return {quem: 'caronte', fala: l[i % l.length]}; }
  // 1.6.13: piada de papelada só de vez em quando (no mínimo quatro reações entre duas) e cada uma uma vez por partida.
  if (g.piadas && S) {
    const n = S.reacoesDadas = (S.reacoesDadas || 0) + 1, ditas = S.piadasDitas || (S.piadasDitas = []);
    const livre = g.piadas.find((p, k) => !ditas.includes(tipo + ':' + k) && (hash(alma.id) + k) % 2 === 0)
      || g.piadas.find((p, k) => !ditas.includes(tipo + ':' + k));
    if (livre && n - (S.ultimaPiada ?? -9) >= 5) {
      S.ultimaPiada = n; ditas.push(tipo + ':' + g.piadas.indexOf(livre));
      return {quem: g.quem, fala: livre};
    }
  }
  return {quem: g.quem, fala: g.falas[i]};
}
// O Senhor repara quando a casa combina, mas a barra mais forte da história aponta para o outro lado.
// No máximo uma vez a cada quatro almas, só para avulsas.
function moral(alma, r, s) {
  if (!r.lado || alma.tipo !== 'avulsa' || !velhoApresentado() || s.livro.length - (S.ultimaMoral ?? -9) < 4) return null;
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
  const k = Object.keys(conds).find(c => conds[c] && !ditas.includes(c) && (R.especiais[c].quem !== 'senhor' || velhoApresentado()));
  if (!k) return null;
  ditas.push(k); S.ultimaEspecial = n;
  return {quem: R.especiais[k].quem, fala: troca(R.especiais[k].fala)};
}

function partir(fig, palco, r) {
  const ceu = r.lado === 'Céu';
  if (ceu && r.pontos >= 85) fig.rosto('serena');
  palco.append(h('div', {class: 'feixe ' + (ceu ? 'ceu' : 'inf')}, h('i'), h('i'), h('i')));
  fig.el.classList.add(ceu ? 'sobe' : 'desce');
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
  musica.querer(null);
  som.tocar('desaparecimento');
  const ficha = app.querySelector('.ficha');
  palco.prepend(h('div', {class: 'nada-fundo'}));   // atrás da alma: ela precisa ser vista sumindo
  fig.rosto('triste');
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
    const falas = s.derrota === 'Terceiro aviso' && !temCena('derrota') ? [{quem: 'marechal', fala: R.avisos[3]}] : [];
    return dialogo(falas, () => derrota(s.derrota));
  }
  const cenas = [];
  if (r.destino === 'Extermínio' && !S.viuNada) { S.viuNada = true; salvar(); cenas.push({...R.primeiroExterminio, fundo: 'o-nada'}); }
  if (novoAviso) { som.tocar('aviso'); const c = falasDe('aviso:' + s.avisos); cenas.push(...(c.length ? c : [{quem: 'marechal', fala: R.avisos[s.avisos]}])); }
  // 1.6: cenas do roteiro novo. Cada uma toca uma vez por partida.
  if (r.destino === 'Reencarnação') cenas.push(...falasDe('primeira_nova_chance'));
  if (S.aposMemoria && alma.tipo !== 'memória') { S.aposMemoria = false; cenas.push(...falasDe('primeira_apos_memoria')); }
  const daParte = alma.tipo === 'principal' ? falasDe('apos_parte:' + alma.parte) : [];
  cenas.push(...daParte);
  // 1.4: o demiurgo reage no meio da fila; os dois fios se cruzam.
  if (alma.tipo === 'principal' && R.ecos?.[alma.parte]) cenas.push({quem: 'demiurgo', fala: R.ecos[alma.parte]});
  // 1.6.1: a conferência do Marechal vem depois da reação à parte, para a fala de Caronte não cair solta.
  if (s.livro.length === 26 && !s.avisos) cenas.push(...falasDe('c11b'));
  const memNova = alma.tipo === 'memória' && alma.id !== '08.02'
    ? falasDe('memoria:' + Math.min(2, (S.memoriasVistas || 0) + 1), {alma: alma.id}) : [];
  if (memNova.length) { S.memoriasVistas = (S.memoriasVistas || 0) + 1; if (S.memoriasVistas === 1) S.aposMemoria = true; cenas.push(...memNova); }
  else if (alma.tipo === 'memória' && alma.id !== '08.02')
    cenas.push({quem: 'demiurgo', fala: (S.memoriasVistas = (S.memoriasVistas || 0) + 1) > 1 ? R.segundaMemoria : R.primeiraMemoria, fundo: 'cozinha'},
      {quem: 'demiurgo', fala: R.memorias[alma.id], fundo: 'cozinha'});
  if (alma.id === '08.02') cenas.push(...falasDe('apos_alzira'));
  S.pendente = null; salvar();
  const seguir = () => s.livro.length >= S.total ? epilogo() : abrirLoja ? loja(false) : proximo();
  // 1.3: o caderno dos onze segundos vem logo depois da parte 14, com o acidente ainda fresco.
  const antes = alma.tipo === 'principal' && alma.parte === 14 && !S.caderno ? () => cadernoBia(seguir) : seguir;
  cenas.length ? dialogo(cenas, antes) : antes();
}

// Caderno dos onze segundos: uma pergunta, nenhum ponto. A resposta vira uma linha da folha final.
function cadernoBia(seguir) {
  // 1.6.13 (sugestão do jogador indie): cada resposta tem reação própria. Uma resposta errada aponta a ficha que a
  // desmente e deixa tentar de novo, com uma opção a menos. Não rende ponto.
  const C = R.caderno, tentou = S.cadernoTentou;
  const final = k => {
    S.caderno = k; salvar(); som.tocar('pena', .7);
    const ponte = estado().livro.length >= S.total ? [] : [R.depoisDoCaderno];
    const fala = k === C.certa ? (tentou ? C.acertouSegunda : C.acertou) : C.errou;
    dialogo([{quem: 'caronte', fala}, ...(R.ecoCaderno ? [{quem: 'demiurgo', fala: R.ecoCaderno}] : []), ...ponte], seguir, 'sala-noite');
  };
  const escolher = k => {
    if (k === C.certa || tentou) return final(k);
    S.cadernoTentou = k; salvar(); som.tocar('folha', .6);
    const r = C.reacoes[k];
    dialogo([{quem: 'caronte', fala: r.caronte}, ...(r.julgador ? [{quem: 'demiurgo', fala: r.julgador}] : []), {quem: 'caronte', fala: C.deNovo}],
      () => cadernoBia(seguir), 'sala-noite');
  };
  tela('sala-noite', h('div', {class: 'conteudo final'},
    img('foto', {class: 'falante', style: 'width:min(40vw,170px);height:auto'}),
    h('div', {class: 'balao'}, h('span', {class: 'nome'}, 'Caderno'), tentou ? C.perguntaDeNovo : C.pergunta),
    C.opcoes.filter(([k]) => k !== tentou).map(([k, txt]) => h('button', {class: 'btn sec grande opcao', onclick: () => escolher(k)}, txt))));
}

// ---------- 1.6 · correção sugerida por Caronte ----------
// Quem escolhe é Caronte, não o Julgador (pedido do autor, 14/12): depois da parte 9 do acidente, quando sobram
// as moedas da taxa, ele aponta uma alma do inferno que caberia bem numa casa do céu com vaga. O jogador só aceita
// ou recusa. No último trecho da fila a taxa some (cânone, decisão 29). A ficha, os pontos e a média não mudam.
function sugestaoCorrecao() {
  const s = estado(), E = mesa.economia;
  if (!E.correcao || s.derrota || s.livro.length >= S.total) return null;
  const p9 = ALMAS.find(a => a.tipo === 'principal' && a.parte === 9);
  if (!p9 || !s.livro.some(r => r.id === p9.id)) return null;
  const gratis = atoDe(s.livro.length + 1) === 4, custo = gratis ? 0 : E.correcao;
  if (s.moedas < custo) return null;
  // Não empurra para a lotação: sem nova chance e com poucas vagas, a taxa não pode comer o preço da próxima chave.
  const livres = Object.values(s.vagas).reduce((t, v) => t + v, 0);
  if (!gratis && !s.vidas && livres < 3 && s.moedas - custo < E.preco && Object.keys(s.vagas).length < casas.length) return null;
  const ceu = Object.keys(s.vagas).filter(n => casa(n).lado === 'Céu' && s.vagas[n]);
  if (!ceu.length) return null;
  let melhor = null;
  for (const m of mesa.moradores()) {
    if (m.lado !== 'Inferno' || m.movida || (S.recusadas || []).includes(m.id) || ['01.01', '08.02'].includes(m.id)) continue;
    const alma = fila.find(x => x.id === m.id); if (!alma) continue;
    const aqui = julgar(alma, m.destino).afinidade;
    const [para_, af] = ceu.map(n => [n, julgar(alma, n).afinidade]).sort((a, b) => b[1] - a[1])[0];
    if (af < 3 || af <= aqui) continue;
    if (!melhor || af - aqui > melhor.ganho) melhor = {id: m.id, alma, de: m.destino, para: para_, af, aqui, ganho: af - aqui, custo};
  }
  return melhor;
}
function cartaoCorrecao(o, depois) {
  const s = estado(), T = R.correcao;
  // 1.6.15: textos no roteiro (Caronte claro) e a imagem da alma que espera a luz.
  const fala = T.fala.replace('{nome}', o.alma.nome.split(' ')[0]).replace('{no_de}', no(o.de)).replace('{a_para}', oa(o.para)) + ' ' +
    (o.custo ? T.preco.replace('{preco}', o.custo) : T.gratis);
  return h('div', {class: 'cartao correcao'},
    img('alma-espera', {class: 'correcao-img', alt: 'Uma alma no inferno olha para a luz que desce'}),
    h('div', {class: 'caronte-loja'}, img('busto-caronte', {class: 'cabeca-falante', alt: ''}), h('p', {}, h('b', {}, 'Caronte: '), fala)),
    h('p', {class: 'pequeno'}, T.nota + (o.custo ? ` Você tem ${plural(s.moedas, 'moeda', 'moedas')}.` : '')),
    h('div', {class: 'linha'},
      h('button', {class: 'btn', onclick: () => {
        try { mesa.corrigir(o.id, o.para, o.custo); } catch (e) { return; }
        S.acoes.push({t: 'm', id: o.id, destino: o.para, custo: o.custo}); salvar();
        som.tocar('chave', .7); if (o.custo) som.tocar('moeda', .5);
        const f = falasDe('corrigir:aceita'); salvar();
        if (f[0]) f[0].som = 'merce';
        // 1.6.15: a alma sobe. As primeiras falas da cena da misericórdia ficam sobre o quadro dela.
        f.slice(0, 3).forEach(x => { x.fundo = 'alma-sobe'; });
        const fim = () => depois(true);
        f.length ? dialogo(f, fim, 'alma-sobe') : (anunciar(`${o.alma.nome} agora mora ${no(o.para)}.`), fim());
      }}, (o.custo ? `${T.mudar} · ${o.custo} moedas` : T.mudar)),
      h('button', {class: 'btn sec', onclick: () => { S.recusadas = [...(S.recusadas || []), o.id]; S.recusaCasa = {...(S.recusaCasa || {}), [o.id]: o.de}; salvar(); depois(false); }}, T.deixar)));
}

// ---------- loja e mapa ----------
// 1.0: sem abas. Cada chave oferecida é um cartão com o próprio botão de compra.
// Em cima, o cofre e quanto falta; embaixo, as casas que já são suas.
function loja(obrigatoria, ladoPedido) {
  musica.querer('mesa');
  const visita = (S.visitasLoja = (S.visitasLoja || 0) + 1) - 1;
  // 1.5: duas filas de chaves, uma do céu e outra do inferno. Caronte entrega a próxima de cada lado (Editor, rodada 6).
  const ofertas = ['Céu', 'Inferno'].map(l => mesa.proxima(l)).filter(Boolean)
    .sort((a, b) => (casa(b).lado === ladoPedido) - (casa(a).lado === ladoPedido));
  const acabou = ['Céu', 'Inferno'].find(l => !mesa.proxima(l));
  const falaCaronte = troca(!ofertas.length && R.lojaSemChaves ? R.lojaSemChaves : acabou && ofertas.length && R.trilhaCompleta ? R.trilhaCompleta[acabou]
    : visita === 0 && R.lojaTrilhas ? R.lojaTrilhas : R.loja[visita % R.loja.length]);
  // A próxima alma aparece na loja só quando o relógio dela ainda não começou.
  const s0 = estado(), seguinte = !S.emCurso && s0.livro.length < S.total ? fila[s0.livro.length] : null;
  const previa = () => {
    if (!seguinte) return null;
    return h('div', {class: 'cartao previa'}, h('span', {class: 'pequeno'}, 'Próxima alma'),
      h('b', {}, `${seguinte.nome} · ${seguinte.grupo}`),
      // 1.3.1: sem as barras. A ficha só aparece na mesa, com o relógio (Nerd).
      h('span', {class: 'pequeno'}, 'A ficha só abre na mesa.'));
  };
  const s = estado(), preco = mesa.economia.preco, falta = Math.max(0, preco - s.moedas);
  const comprar = nome => {
    const c = casa(nome);
    mesa.comprar(nome); S.acoes.push({t: 'c', casa: nome}); S.lado = c.lado;
    S.compras = (S.compras || 0) + 1; S.avisouCompra = false; salvar();
    celebrar(nome, () => {
      const seguir = () => (obrigatoria || estado().moedas < preco) ? proximo() : loja(false, c.lado);
      // 1.6 · C04 na primeira compra; C15 quando as catorze chaves são suas.
      const extra = [...falasDe('primeira_compra'), ...(Object.keys(estado().vagas).length === casas.length ? falasDe('todas_casas') : [])];
      salvar(); extra.length ? dialogo(extra, seguir, 'loja-balcao') : seguir();
    });
  };
  const cartaoOferta = nome => {
    const c = casa(nome), d = DESC[nome];
    return h('article', {class: 'oferta ' + (c.lado === 'Céu' ? 'ceu' : 'inf')},
      h('div', {class: 'oferta-img'}, img(slug(nome)), h('span', {class: 'lado'}, c.lado)),
      h('div', {class: 'oferta-txt'},
        h('h3', {}, nome),
        d && d.explica ? h('p', {class: 'explica'}, d.explica) : null,
        h('p', {class: 'le'}, `Olha ${c.principal} (dobro), e também ${c.afinidades.join(' e ')}.`),
        h('p', {class: 'pequeno passo'}, `Chave ${TRILHAS[c.lado].indexOf(nome) + 1} de 7 do ${c.lado.toLowerCase()}`),
        h('button', {class: 'btn comprar', disabled: !!falta, onclick: () => comprar(nome)},
          img('chave', {class: 'ico'}), falta ? `Faltam ${falta}` : `Comprar · ${preco}`)));
  };
  const minhas = Object.keys(s.vagas).sort((a, b) => (casa(a).lado === 'Inferno') - (casa(b).lado === 'Inferno'));
  const livres = Object.values(s.vagas).reduce((t, v) => t + v, 0);
  tela('loja-balcao',
    h('div', {class: 'painel loja'},
      h('h2', {}, obrigatoria ? 'Sem vagas! Compre uma casa' : 'Casas da Terceira Pedra'),
      h('div', {class: 'caronte-loja'}, img('busto-caronte', {class: 'cabeca-falante', alt: ''}), h('p', {}, h('b', {}, 'Caronte: '), falaCaronte)),
      h('div', {class: 'cofre' + (falta ? '' : ' cheia')},
        img('moeda', {class: 'ico'}), h('b', {}, plural(s.moedas, 'moeda', 'moedas')),
        h('i', {class: 'progresso'}, h('i', {style: `width:${Math.min(1, s.moedas / preco) * 100}%`})),
        h('small', {}, falta ? `faltam ${falta} para uma chave` : `dá para ${plural(Math.floor(s.moedas / preco), 'chave', 'chaves')} · cada uma abre ${mesa.economia.vagas} vagas`)),
      (() => { const o = sugestaoCorrecao(); return o ? cartaoCorrecao(o, () => loja(obrigatoria, ladoPedido)) : null; })(),
      previa(),
      h('h3', {class: 'sec-titulo'}, ofertas.length > 1 ? 'A próxima chave de cada lado' : 'A próxima chave'),
      ofertas.length ? h('div', {class: 'ofertas'}, ofertas.map(cartaoOferta)) : h('p', {class: 'saldo'}, 'Você já tem todas as casas.'),
      // 1.6.15: sem chave para vender, o balcão mostra o que as moedas que sobram ainda fazem.
      !ofertas.length && (envelopeDaVez() || contasAbertas().length) ? h('button', {class: 'btn grande ouro excedentes', onclick: () => excedentes(() => loja(obrigatoria, ladoPedido))},
        img('moeda', {class: 'ico'}), ' ' + (R.excedentes || 'O que as moedas ainda fazem')) : null,
      h('p', {class: 'saldo pequeno'}, 'Você escolhe o lado. A ordem das chaves vem de cima.'),
      h('h3', {class: 'sec-titulo'}, `Suas casas · ${minhas.length} de 14 · ${plural(livres, 'vaga livre', 'vagas livres')}`),
      h('div', {class: 'minhas'}, minhas.map(n => h('div', {class: 'minha ' + (casa(n).lado === 'Céu' ? 'ceu' : 'inf') + (s.vagas[n] ? '' : ' cheia')},
        img(`mini-${slug(n)}`), h('b', {}, nomeCurto(n)), h('small', {}, s.vagas[n] ? plural(s.vagas[n], 'vaga', 'vagas') : 'cheia'),
        mesa.foiAmpliada(n) ? h('em', {}, 'ampliada') : null))),
      s.livro.some(r => r.lado) ? cenaAlmas(s.livro, {max: 10, compacta: true}) : null,
      obrigatoria ? null : h('div', {class: 'rodape'}, h('button', {class: 'btn grande' + (falta ? '' : ' sec'), onclick: proximo}, 'Chamar a próxima alma'))));
  som.tocar('gaveta', .5);
}
// A compra merece uma cena: a casa aparece, a chave gira, as vagas novas contam na tela.
function celebrar(nome, fim) {
  som.tocar('compra', .9);
  let feito = false;
  const seguir = () => { if (feito) return; feito = true; fim(); };
  tela('loja-balcao', h('div', {class: 'conteudo final celebra', onclick: seguir},
    h('div', {class: 'celebra-img'}, img('brilho', {class: 'brilho'}), img(slug(nome))),
    h('h2', {}, `${oa(nome)} é sua!`),
    h('p', {class: 'vagas-novas'}, `+${mesa.economia.vagas} vagas`),
    DESC[nome]?.chave ? h('p', {class: 'balao celebra-fala'}, h('span', {class: 'nome'}, 'Caronte'), DESC[nome].chave) : null,
    h('p', {class: 'creditos'}, `Agora são ${Object.keys(estado().vagas).length} casas. Toque para seguir.`)));
  // 1.5: com a fala de Caronte, a cena fica o tempo de ler.
  setTimeout(seguir, calmo ? 1200 : DESC[nome]?.chave ? Math.max(3500, DESC[nome].chave.split(' ').length * 260) : 2200);
}

// ---------- dias ----------
// Telas de leitura: o botão nasce travado e enche como uma barra. Um toque apressado (ou o toque da tela anterior) não pula o texto.
function segurar(btn, ms) {
  if (!btn || calmo && ms < 1000) return;
  // 1.4.1: travado de um jeito que se vê (UX B4): o rótulo vira “Lendo…” até liberar.
  const rotulo = btn.textContent;
  btn.disabled = true; btn.classList.add('lendo'); btn.style.setProperty('--ler', ms + 'ms');
  if (ms >= 2500) btn.textContent = 'Lendo…';
  setTimeout(() => { btn.disabled = false; btn.classList.remove('lendo'); btn.textContent = rotulo; }, ms);
}
// 1.5: o resumo mostra o livro inteiro, para o jogador ver a meta do Senhor (Gamer).
function seloLivro(s) {
  const n = s.livro.length; if (!n) return null;
  const m = Math.round(s.livro.reduce((t, r) => t + r.pontos, 0) / n), manchas = s.livro.filter(r => r.pontos < 50).length;
  // 1.6: uma mancha é perdoada. Meta e perdão vêm do motor.
  const E = mesa.economia, meta = E.meta ?? 88, perdao = E.manchas ?? 0;
  return h('p', {class: 'selo-livro ' + (manchas > perdao ? 'manchado' : 'limpo')},
    h('b', {}, manchas > perdao ? 'Livro manchado' : manchas ? 'Uma mancha perdoada' : 'Livro limpo'),
    manchas > perdao ? ` · ${plural(manchas, 'alma', 'almas')} com zero ponto · média ${m}`
      : ` · média ${m} · o livro pede ${meta}${perdao ? ' e perdoa uma alma abaixo de 50' : ' e nenhuma alma abaixo de 50'}`);
}
const ORDINAIS = ['primeiro', 'segundo', 'terceiro', 'quarto', 'último'];
function abrirDia(d) {
  precarregar(['sala', 'sala-noite', 'foto', 'cozinha', 'caco-azul', ...[1, 2, 3, 4].map(n => 'boletim-' + n), 'carta-galochas', 'carta-chaves', 'carta-foto', 'carta-bolso', 'corredor-nada', 'alma-espera', 'alma-sobe']);
  musica.querer('noite');
  const fins = fimDosDias(), de = d ? fins[d - 1] + 1 : 1;
  som.tocar('ampulheta', .6);
  tela('abertura', h('div', {class: 'conteudo final dia-titulo'},
    h('p', {class: 'dia-num'}, `Dia ${d + 1} de 5`),
    h('h1', {class: 'dia-tema'}, R.dias.titulos[d]),
    h('p', {class: 'dia-texto'}, R.dias.aberturas[d]),
    h('p', {class: 'creditos'}, `Almas ${de} a ${fins[d]} · ${plural(fins[d] - de + 1, 'alma', 'almas')} na fila`),
    h('button', {class: 'btn grande', id: 'abrir-porta', onclick: () => { S.dia = d; salvar(); som.tocar('porta', .6); monologo(d, proximo); }}, 'Abrir a porta ▸')));
  segurar(app.querySelector('#abrir-porta'), 1500);
}
// 1.2: no começo de cada dia o demiurgo pensa alto. A memória volta aos poucos, até a epifania no fim.
function monologo(d, fim) {
  const M = R.monologoMarcadores, P = R.passados[S.passado.prof];
  const troca_ = t => t.replaceAll('{frase}', P.frase).replaceAll('{instrumento}', M.instrumento[S.passado.prof])
    .replaceAll('{um_prof}', M.um_prof[S.passado.prof]).replaceAll('{eco_falha}', M.eco_falha[S.passado.falha]);
  // 1.4: no dia 4, se Renato (a mesa) já passou, o demiurgo já sabe de onde a mesa veio.
  const mesaConhecida = d === 3 && estado().livro.some(r => r.id === '08.10') && R.monologoMesaConhecida;
  dialogo((R.monologos[d] || []).map(f => ({...f, fala: mesaConhecida && f.fala.startsWith('Esta mesa balança') ? R.monologoMesaConhecida : troca_(f.fala)})), fim, 'sala');
}
// Fim do dia: primeiro a história (o gancho), depois os números, o jornal e a carta surpresa.
function interludio(d) {
  // 1.6.12: cena do roteiro no fim de um dia (gatilho "noite:N", N de 1 a 5), antes do gancho. Toca uma vez por partida.
  const daNoite = falasDe('noite:' + (d + 1));
  if (daNoite.length) return dialogo(daNoite, () => interludio(d), daNoite[0].fundo || 'sala-noite');
  if ((S.ganchosVistos || 0) <= d && R.ganchosDia[d] && (R.ganchosDia[d].quem !== 'senhor' || velhoApresentado())) {
    return dialogo([R.ganchosDia[d]], () => { S.ganchosVistos = d + 1; salvar(); interludio(d); }, 'sala-noite');
  }
  musica.querer('noite');
  const s = estado(), fins = fimDosDias(), dia = s.livro.slice(d ? fins[d - 1] : 0, fins[d]);
  const soma = k => dia.reduce((t, r) => t + r[k], 0), media = dia.length ? soma('pontos') / dia.length : 0;
  const ganhas = soma('moedas'), faltas = soma('faltas');
  const nCasas = Object.keys(s.vagas).length, livres = Object.values(s.vagas).reduce((t, v) => t + v, 0);
  const ceu = Object.keys(s.vagas).filter(n => casa(n).lado === 'Céu'), inf = Object.keys(s.vagas).filter(n => casa(n).lado === 'Inferno');
  const estrelas = media >= (mesa.economia.meta ?? 88) ? 3 : media >= 70 ? 2 : media >= 50 ? 1 : 0;
  const veredito = estrelas === 3 ? 'Dia limpo. O Marechal procurou o que anotar e não achou.' : estrelas === 2 ? 'Um bom dia de trabalho. Algumas almas saíram tortas, mas saíram.'
    : estrelas === 1 ? (faltas ? 'Dia difícil. O Marechal contou as faltas duas vezes.' : 'Dia difícil. Ninguém errou de casa, mas quase ninguém se encaixou.')
    : 'Um dia ruim. O livro ficou manchado, e o Marechal não usa borracha.';
  const quadro = (rotulo, valor, nota, cls = '') => h('div', {class: 'quadro ' + cls}, h('small', {}, rotulo), h('b', {}, valor), h('span', {}, nota));
  const botao = h('button', {class: 'btn grande', onclick: () => boletim(d)}, 'Ler o Boletim do Além ▸');
  tela('sala-noite', h('div', {class: 'conteudo final resumo-dia'},
    h('div', {class: 'cartao resumo-card'},
      h('h2', {}, `Fim do ${ORDINAIS[d]} dia`),
      h('div', {class: 'estrelas', 'aria-label': `${estrelas} de 3 estrelas`}, [0, 1, 2].map(k => h('span', {class: k < estrelas ? 'on' : ''}, '★'))),
      h('p', {class: 'veredito'}, veredito),
      seloLivro(s),
      dia.length ? h('p', {class: 'casa-certa'}, `Na casa certa hoje: ${dia.filter(r => r.pontos === 100).length} de ${dia.length}`) : null,
      h('div', {class: 'numeros'},
        quadro('Almas', dia.length, 'julgadas hoje'),
        quadro('Média', Math.round(media), 'pontos'),
        quadro('Moedas', `+${ganhas}`, `no cofre: ${s.moedas}`),
        quadro('Faltas', faltas ? `+${faltas}` : '0', `total: ${s.faltas} de 9`, faltas ? 'ruim' : '')),
      dia.some(r => r.lado) ? cenaAlmas(dia, {max: 9, compacta: true}) : null,
      h('p', {class: 'casas-tit'}, `Suas casas: ${nCasas} de 14 · ${plural(livres, 'vaga livre', 'vagas livres')}`,
        Object.values(s.vagas).some(v => !v) ? h('small', {class: 'legenda'}, ' · cinza = cheia') : null),
      h('div', {class: 'casinhas'}, [...ceu, ...inf].map(n => img(`mini-${slug(n)}`, {title: n, class: s.vagas[n] ? '' : 'cheia'})))),
    botao));
  segurar(botao, 1500);
  som.tocar('fimdia', .9);
}
function boletim(d) {
  const b = R.dias.boletins[d];
  const botao = h('button', {class: 'btn grande', onclick: () => (S.cartasFeitas || 0) > d ? depoisDaCarta(d) : carta(d)}, 'Seguir ▸');
  tela('sala-noite', h('div', {class: 'conteudo final'},
    h('article', {class: 'jornal'},
      h('p', {class: 'jornal-cab'}, `BOLETIM DO ALÉM · edição ${d + 1}`),
      // 1.5.2: uma foto por edição (bicicleta, caixa de pizza, semáforo, pensão).
      img(`boletim-${d + 1}`, {class: 'jornal-foto', alt: 'Foto do jornal: ' + ['a bicicleta', 'a caixa de pizza no chão', 'o semáforo apagado', 'a pensão da Rua das Louças'][d]}),
      h('h2', {}, b.manchete), h('p', {}, b.texto),
      b.nota ? h('p', {class: 'jornal-nota'}, b.nota) : null),
    botao));
  // A notícia se monta aos poucos e o botão só libera depois do tempo de leitura (cerca de 3 palavras por segundo).
  segurar(botao, Math.min(8000, Math.max(2500, (b.manchete + ' ' + b.texto + ' ' + (b.nota || '')).split(' ').length * 200)));
  som.tocar('boletim', 1);
}
// Quatro cartas por partida, sorteadas entre seis. Três grupos chegam juntos: sempre sai pelo menos um.
function baralho() {
  const r = gerador(S.semente + 31337);
  const b = Object.keys(R.cartas).map(k => [r(), k]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 4);
  // 1.6.2: o Velho só aparece depois de C07 (parte 6, no segundo dia). Na primeira noite, a visita dele troca de lugar.
  if (b[0] === 'senhor' && CENAS.C07) [b[0], b[1]] = [b[1], b[0]];
  return b;
}
const CARTA_ARTE = {galochas: 'carta-galochas', foto: 'carta-foto', chave: 'carta-chaves', obra: 'quadro-chaves', senhor: 'vela-acesa', bolso: 'carta-bolso'};
function opcoesCarta(k) {
  const C = R.cartas[k], s = estado(), ops = [];
  const agradece = [['moedas', {n: 2}]];
  if (C.grupo) {
    const n = C.grupo, cabe = l => !C.lado || l === C.lado;
    Object.keys(s.vagas).filter(x => cabe(casa(x).lado) && s.vagas[x] >= n).slice(0, 3).forEach(x => ops.push({
      rotulo: `Acolher ${no(x)}`, nota: `${casa(x).lado === 'Céu' ? '☁ céu' : '🔥 inferno'} · usa ${n} das ${s.vagas[x]} vagas · +2 moedas`, lado: casa(x).lado,
      acoes: [['acolher', {casa: x, n}], ...agradece], resposta: R.grupoAcolhido}));
    if (C.vale >= mesa.economia.preco) {
      // 1.5: o vale abre a próxima chave da trilha (o lado da carta; sem lado, o que tem menos vagas livres).
      const livresDe = l => Object.keys(s.vagas).filter(x => casa(x).lado === l).reduce((t, x) => t + s.vagas[x], 0);
      const nova = ['Céu', 'Inferno'].filter(cabe).sort((a, b) => livresDe(a) - livresDe(b)).map(l => mesa.proxima(l)).find(Boolean);
      if (nova) ops.push({rotulo: `Abrir ${oa(nova).replace(/^./, c => c.toLowerCase())} com o vale`, lado: casa(nova).lado, nota: `${casa(nova).lado === 'Céu' ? '☁ céu' : '🔥 inferno'} · casa nova de graça · o grupo ocupa ${n} de ${mesa.economia.vagas} vagas · +2 moedas`,
        acoes: [['casa', {casa: nova}], ['acolher', {casa: nova, n}], ...agradece], resposta: R.grupoAcolhidoVale || R.grupoAcolhido, nova});
    }
    ops.push({rotulo: 'Deixar o grupo esperar', nota: 'nada muda na mesa', acoes: [], resposta: R.grupoAdiado, sec: true});
  } else if (k === 'obra') {
    // 1.5: no máximo quatro casas, as mais cheias primeiro.
    Object.keys(s.vagas).filter(x => !mesa.foiAmpliada(x)).sort((a, b) => s.vagas[a] - s.vagas[b]).slice(0, 4).forEach(x => ops.push({rotulo: `Ampliar ${nomeCurto(x)}`,
      nota: `${s.vagas[x]} → ${s.vagas[x] + 2} vagas`, acoes: [['ampliar', {casa: x}]], resposta: `Obra feita. ${oa(x)} ganhou duas vagas.`}));
  } else if (k === 'senhor') {
    ops.push({rotulo: 'Mais uma nova chance', nota: `${s.vidas} → ${s.vidas + 1}`, acoes: [['vida']], resposta: 'Uma vela nova. Para quem você vai acender?'});
    if (s.faltas % 3) ops.push({rotulo: 'Perdão de uma falta', nota: `${s.faltas} → ${s.faltas - 1} faltas`, acoes: [['perdao']], resposta: 'Uma falta a menos. O Marechal não gostou, mas anotou.'});
    // 1.6: o Velho não dá moedas (pergunta 4 do Editor). Só nova chance ou perdão.
  } else ops.push({rotulo: 'Guardar as moedas', nota: `+${C.moedas} moedas`, acoes: [['moedas', {n: C.moedas}]], resposta: 'Arquivado. Quer dizer: no bolso do senhor.'});
  return ops;
}
function carta(d) {
  const k = baralho()[d], C = R.cartas[k];
  let virada = false;
  const face = h('div', {class: 'carta-face'},
    h('div', {class: 'carta-topo'}, img('busto-' + C.quem, {class: 'cabeca-falante', alt: ''}), h('h2', {}, C.titulo)),
    k === 'foto' ? h('div', {class: 'carta-arte trio'}, ['91.01', '91.02', '91.03'].map(id => figuraAlma({id, grupo: 'Serviço militar', nome: 'Soldado'}).el))
      // 1.5.1: as crianças e as vizinhas também aparecem (Designer B5), com as peças que já existem.
      : k === 'galochas' ? h('div', {class: 'carta-arte trio criancas'}, ['93.01', '93.02', '93.03', '93.04'].map(id => figuraAlma({id, grupo: '', nome: 'Criança'}).el))
      : k === 'chave' ? h('div', {class: 'carta-arte trio vizinhas'}, ['94.01', '94.02', '94.03', '94.04', '94.05'].map(id => figuraAlma({id, grupo: 'Dona de casa', nome: 'Vizinha'}).el))
      : img(CARTA_ARTE[k], {class: 'carta-arte'}),
    // 1.5.2: o objeto que o grupo traz aparece pequeno, no canto da carta.
    C.grupo ? img(CARTA_ARTE[k], {class: 'carta-objeto', alt: ''}) : null,
    h('p', {}, C.texto),
    C.vale ? h('p', {class: 'vale'}, img('moeda', {class: 'ico'}), ` Vale de ${C.vale} moedas: paga uma casa nova (custa ${mesa.economia.preco}) · ${plural(C.grupo, 'alma', 'almas')}`) : null);
  const opcoes = h('div', {class: 'carta-opcoes'});
  const cartao = h('div', {class: 'carta-surpresa', role: 'button', tabindex: '0', 'aria-label': 'Virar a carta surpresa', onclick: virar,
    onkeydown: e => (e.key === 'Enter' || e.key === ' ') && virar()},
    h('div', {class: 'carta-verso'}, img('ampulheta'), h('b', {}, 'Carta surpresa'), h('small', {}, 'Toque para virar')), face);
  function virar() {
    if (virada) return; virada = true;
    cartao.classList.add('virada'); som.tocar('carta', .9);
    setTimeout(() => {
      opcoes.replaceChildren(...opcoesCarta(k).map(o => h('button', {class: 'btn grande opcao-carta' + (o.sec ? ' sec' : '') + (o.lado ? (o.lado === 'Céu' ? ' lado-ceu' : ' lado-inf') : ''), onclick: () => escolher(o)},
        h('b', {}, o.rotulo), h('small', {}, o.nota))));
      opcoes.classList.add('mostra');
    }, calmo ? 0 : 450);
  }
  function escolher(o) {
    if (opcoes.dataset.feito) return; opcoes.dataset.feito = '1';
    for (const [op, arg] of o.acoes) { mesa.carta(op, arg); S.acoes.push({t: 'k', op, arg}); }
    S.cartasFeitas = d + 1; salvar();
    if (o.acoes.some(([op]) => op === 'moedas')) som.tocar('moeda', .6);
    if (o.nova) som.tocar('chave', .7);
    dialogo([{quem: C.quem, fala: o.resposta}], () => depoisDaCarta(d), 'sala-noite');
  }
  tela('sala-noite', h('div', {class: 'conteudo final'}, h('p', {class: 'dia-num'}, `Entre o ${ORDINAIS[d]} e o ${ORDINAIS[d + 1]} dia`), cartao, opcoes));
  som.tocar('gaveta', .5);
}

// 1.5 · Arquivo de Caronte: nas noites antes dos dias 4 e 5, um envelope à venda, se sobrar a reserva da ampulheta.
// Só texto. Nada do final depende dele.
const ENVELOPES = [6, 8, 10, 12];
function envelopeDaVez() {
  const k = S.acoes.filter(a => a.t === 'g').length, preco = ENVELOPES[k], E = mesa.economia;
  if (!E.ampulheta || preco == null || !R.arquivo || !R.arquivo.envelopes[k]) return null;
  return estado().moedas >= preco + E.ampulheta ? {k, preco, ...R.arquivo.envelopes[k]} : null;
}
function depoisDaCarta(d) {
  // 1.6: uma vez por noite, Caronte sugere uma mudança de endereço, se houver alguém que caiba melhor lá em cima.
  if (!(S.correcaoNoite || []).includes(d)) {
    const o = sugestaoCorrecao();
    if (o) {
      S.correcaoNoite = [...(S.correcaoNoite || []), d]; salvar();
      return tela('sala-noite', h('div', {class: 'conteudo final'}, h('p', {class: 'dia-num'}, 'Antes de apagar a luz'),
        cartaoCorrecao(o, () => depoisDaCarta(d))));
    }
  }
  // 1.6.15 (pedido do autor): o que se compra com moedas que sobram só aparece quando não há mais casa para comprar.
  if (todasCasas() && !(S.arquivoVisto || []).includes(d) && envelopeDaVez()) return arquivo(d);
  if (todasCasas() && !(S.contasVistas || []).includes(d) && contasAbertas().length) return contas(d);
  abrirDia(d + 1);
}
// 1.6.15: no balcão, depois da última chave, o Arquivo e as contas ficam à mão a qualquer hora.
function excedentes(volta) {
  const depois = () => contasAbertas().length ? contas(null, volta) : volta();
  return envelopeDaVez() ? arquivo(null, depois) : contas(null, volta);
}
// ---------- 1.6.14 · contas da avenida ----------
// Nas noites dos dias 3 e 4, Caronte mostra o que ficou devendo na vida de quem já passou pela mesa. A entrega é na casa
// onde o Julgador pôs a alma (sem casa, não há onde entregar). Não rende ponto nem muda a média. Cada conta, uma vez.
function contasAbertas() {
  const C = R.contas; if (!C) return [];
  const s = estado(), alzira = s.livro.some(r => r.id === '08.02');
  return Object.entries(C.itens).filter(([k, it]) => !(S.pagas || []).includes(k) &&
    (it.alma ? !!(s.livro.find(r => r.id === it.alma) || {}).lado : !alzira)).map(([k, it]) => ({k, ...it}));
}
function contas(d, volta) {
  const C = R.contas, s = estado(), E = mesa.economia;
  const todas = Object.keys(s.vagas).length >= casas.length;
  const sair = volta || (() => { S.contasVistas = [...(S.contasVistas || []), d]; salvar(); abrirDia(d + 1); });
  const pagar = it => {
    const r = s.livro.find(x => x.id === it.alma);
    mesa.gastar(it.preco); S.acoes.push({t: 'p', n: it.preco, k: it.k}); S.pagas = [...(S.pagas || []), it.k]; salvar();
    som.tocar('moeda', .6); som.tocar('pena', .5);
    const txt = it.entrega.replace('{ao_casa}', r ? ao(r.destino) : '').replace('{da_casa}', r ? da(r.destino) : '');
    const botao = h('button', {class: 'btn grande', onclick: () => contasAbertas().length ? contas(d, volta) : sair()}, 'Seguir ▸');
    tela('sala-noite', h('div', {class: 'conteudo final'},
      h('article', {class: 'jornal conta-paga'}, h('p', {class: 'jornal-cab'}, 'ENTREGA DE CARONTE'), h('h2', {}, it.titulo), h('p', {}, txt)), botao));
    segurar(botao, Math.min(6000, Math.max(2500, txt.split(' ').length * 200)));
  };
  const lista = contasAbertas();
  tela('sala-noite', h('div', {class: 'conteudo final contas'},
    h('div', {class: 'caronte-loja'}, img('busto-caronte', {class: 'cabeca-falante', alt: ''}), h('p', {}, h('b', {}, 'Caronte: '), C.intro)),
    lista.map(it => {
      // Não empurra para a lotação: enquanto houver chave à venda, guarda o preço de uma.
      const pode = s.moedas >= it.preco && (todas || s.moedas - it.preco >= E.preco);   // com todas as casas (1.6.15), só o saldo
      // 1.6.16: classe própria (a antiga “conta” pegava a grade do cartão de resultado).
      return h('div', {class: 'cartao conta-avenida' + (pode ? '' : ' sem-saldo')}, h('h3', {}, it.titulo), h('p', {}, it.nota),
        h('div', {class: 'conta-pe'},
          h('button', {class: 'btn', disabled: !pode, onclick: () => pagar(it)}, img('moeda', {class: 'ico'}), ` ${C.paga} ${it.preco}`),
          !pode ? h('small', {}, s.moedas >= it.preco ? C.reserva : `Faltam ${plural(it.preco - s.moedas, 'moeda', 'moedas')}.`) : null));
    }),
    h('small', {class: 'legenda'}, `Você tem ${plural(s.moedas, 'moeda', 'moedas')}.`),
    h('button', {class: 'btn sec grande', onclick: sair}, C.sair)));
  som.tocar('gaveta', .5);
}
function arquivo(d, volta) {
  const env = envelopeDaVez(), s = estado();
  const marcar = () => { if (!volta) S.arquivoVisto = [...(S.arquivoVisto || []), d]; salvar(); };
  const seguir = () => { marcar(); volta ? volta() : depoisDaCarta(d); };   // 1.6.14: depois do Arquivo vêm as contas da avenida
  const comprar = () => {
    mesa.gastar(env.preco); S.acoes.push({t: 'g', n: env.preco}); marcar(); som.tocar('moeda', .6); som.tocar('folha', .7);
    const botao = h('button', {class: 'btn grande', onclick: () => envelopeDaVez() ? arquivo(d, volta) : volta ? volta() : depoisDaCarta(d)}, 'Guardar o envelope ▸');
    tela('sala-noite', h('div', {class: 'conteudo final'},
      h('article', {class: 'jornal envelope-aberto'}, h('p', {class: 'jornal-cab'}, `ARQUIVO DE CARONTE · envelope ${env.k + 1}`),
        h('h2', {}, env.titulo), h('p', {}, env.texto)), botao));
    segurar(botao, Math.min(7000, Math.max(2500, env.texto.split(' ').length * 200)));
  };
  tela('sala-noite', h('div', {class: 'conteudo final arquivo'},
    h('div', {class: 'caronte-loja'}, img('busto-caronte', {class: 'cabeca-falante', alt: ''}), h('p', {}, h('b', {}, 'Caronte: '), troca(R.arquivo.intro))),
    h('div', {class: 'cartao envelope'}, img('envelope', {class: 'carta-arte'}), h('b', {}, `Envelope ${env.k + 1} · ${env.titulo}`),
      h('small', {}, `Custa ${env.preco} moedas. Você tem ${s.moedas}.`)),
    h('button', {class: 'btn grande', onclick: comprar}, img('moeda', {class: 'ico'}), ` Abrir por ${env.preco} moedas`),
    h('button', {class: 'btn sec grande', onclick: seguir}, 'Guardar as moedas')));
  som.tocar('gaveta', .5); som.tocar('caronte', .4);
}

// ---------- derrota ----------
function derrota(causa) {
  // 1.6 · C26: “Mais uma volta.” A unha risca a madeira sob o tampo.
  if (!S.viuDerrota && temCena('derrota')) { S.viuDerrota = true; salvar(); const f = falasDe('derrota', {repetir: true}); if (f.length) { f[0].som = 'risco'; return dialogo(f, () => derrota(causa), 'o-nada'); } }
  S.fase = 'fim'; salvar(); contarFim(); contarVolta(); musica.querer(null);
  const f = R.derrota[causa], s = estado(), P = R.passados[S.passado.prof];
  const pista = h('div', {class: 'cartao pista'}, img('caco-azul', {class: 'ico-pista', alt: ''}),
    h('p', {}, h('b', {}, `Uma frase dele, em vida: `), `“${P.frase}” `, [].concat(R.derrotaPista).at(Math.min(S.dia ?? 0, [].concat(R.derrotaPista).length - 1))));
  const botoes = [
    h('p', {class: 'creditos'}, `Você julgou ${s.livro.length} de ${S.total} almas.`),
    h('button', {class: 'btn grande', disabled: true, onclick: () => { apagar(); novaPartida(); salvar(); comecar(); }}, 'Tentar de novo'),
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
  // 1.5.2 (Designer B7): o corredor das portas fechadas, a vela que apaga e o contorno de quem esperava.
  const vela = img('vela-acesa', {class: 'vela-lotacao', alt: ''});
  tela('corredor-nada', h('div', {class: 'conteudo final lotacao'}, vela, corredor, img(f.quem, {class: 'falante pequeno-falante'}), balao, pista, botoes));
  setTimeout(() => { vela.src = 'arte/vela-apagada.webp'; vela.classList.add('apagou'); }, calmo ? 200 : 700 + figs.length * 500);
  som.tocar('desaparecimento');
  figs.forEach((fg, k) => {
    fg.rosto('triste');
    setTimeout(() => fg.el.classList.add('apagando'), 300 + k * 500);
    setTimeout(() => fg.el.classList.add('sumida'), (calmo ? 300 : 1000) + k * 500);
  });
  const t = calmo ? 400 : 1000 + figs.length * 500;
  setTimeout(() => balao.classList.remove('esconde'), t);
  liberar(t + 300);
}

// ---------- epílogo ----------
function epilogo() {
  precarregar(['avenida-noite', 'bicicleta', 'cadeira-alma', 'cozinha', 'caco-azul', 'prato-azul', 'ampulheta', 'final-cozinha', 'final-mesa-longa', 'final-porta', 'o-nada', 'arcanjo', 'caronte-anjo', 'caronte-sem-bone', 'quintal-menino', ...(S.recusadas && S.recusadas.length ? ['julgador-desce'] : []), 'morte-' + faceDe(), ...Object.values(QUADRO_ARTE), 'final-q-aceitar-inferno']);
  const s = estado(), cat = mesa.final();
  musica.querer('epilogo');
  if (cat !== 'Nova Vida' && cat !== 'A sentença') return derrota(cat);
  const P = R.passados[S.passado.prof], E = R.epilogo;
  const infernais = s.livro.filter(r => r.lado === 'Inferno').map(r => ({r, a: ALMAS.find(x => x.id === r.id)}))
    .filter(x => x.a.tipo !== 'memória');   // um desconhecido, não alguém que ele conhecia
  const alvo = {Rigidez: ['Fornalha dos Gritos', 'Torre dos Espelhos'], Vaidade: ['Torre dos Espelhos', 'Salão dos Desejos'],
    Indiferença: ['Cofre sem Fundo', 'Pântano do Amanhã']}[S.passado.falha];
  // 1.6: a mesma alma que C23 cita ({alma_parecida}), para o argumento não trocar de pessoa.
  const ap = almaParecida();
  const cond = (ap && infernais.find(x => x.a.id === ap.id)) || infernais.find(x => alvo.includes(x.r.destino)) || infernais[0];
  const media = s.livro.reduce((t, r) => t + r.pontos, 0) / s.livro.length;
  const mae = s.livro.find(r => r.id === '08.02');
  const conta = {ceu: s.livro.filter(r => r.lado === 'Céu').length, inferno: s.livro.filter(r => r.lado === 'Inferno').length,
    nada: s.livro.filter(r => r.destino === 'Extermínio').length, vida: s.livro.filter(r => r.destino === 'Reencarnação').length};
  const contagem = E.contagem.replace('{ceu}', conta.ceu).replace('{inferno}', conta.inferno).replace('{vida}', conta.vida).replace('{nada}', conta.nada);
  // 1.6: o epílogo segue o roteiro novo: C21b (a morte dele), C22 (o anjo da guarda),
  // C23 (a última folha e o Arcanjo), a troca de cadeira da 1.5.2, C24 (a escolha) e C25 (a porta).
  dialogo([{quem: 'caronte', objeto: 'livro', fala: contagem}], caderno, 'sala-noite');
  // Caderno dos onze segundos: uma pergunta, nenhum ponto. A resposta vira uma linha da folha.
  // Partidas salvas antes da 1.3 ainda não viram o caderno: ele vem aqui.
  function caderno() { return S.caderno ? bicicleta() : cadernoBia(bicicleta); }
  function bicicleta() {
    const f21 = falasDe('c21b', {repetir: true});
    if (f21[0]) f21[0].som = {pastor: 'pisca', juiz: 'martelo', arbitro: 'apito'}[faceDe()];
    const f23 = falasDe('c23', {repetir: true});
    if (f23[0]) f23[0].som = faceDe() === 'juiz' ? 'martelo' : faceDe() === 'arbitro' ? 'apito' : null;
    return dialogo([...f21, ...falasDe('c22', {repetir: true})], () => obolo(() => dialogo(f23, () => {
      S.arcanjo = true; salvar();
      dialogo([...falasDe('c24', {repetir: true}), {quem: 'senhor', objeto: 'ampulheta', fundo: 'cadeira-alma', fala: E.relogioArcanjo}],
        () => autoJulgamento(depoisDoCarimbo), 'cadeira-alma');
    }, 'sala-noite')), 'sala-noite');
  }
  // 1.6.14 · o óbolo. Depois de C22, Caronte já não cobra: quem dá é o Julgador. Por alma exterminada, 6 moedas (ou o que
  // sobrar) devolvem o nome à lembrança dele. O que restar pode ficar na mesa, para quem sentar depois.
  function obolo(seguir) {
    const O = R.obolo; if (!O || S.oboloFeito) return seguir();
    const st_ = estado(), apagadas = st_.livro.filter(r => r.destino === 'Extermínio' && !(S.lembrados || []).includes(r.id));
    if (!st_.moedas) { S.oboloFeito = true; salvar(); return seguir(); }
    const car = {quem: 'caronte', fundo: 'cozinha'};
    const fim = () => {
      const m = estado().moedas;
      if (!m) { S.oboloFeito = true; salvar(); return seguir(); }
      tela('cozinha', h('div', {class: 'conteudo final'},
        img(formaDe({quem: 'caronte'}), {class: 'falante'}),
        h('div', {class: 'balao obolo'}, h('span', {class: 'nome'}, 'Caronte'), O.nada),
        h('button', {class: 'btn grande ouro deixar-obolo', onclick: () => { mesa.gastar(m); S.acoes.push({t: 'o', n: m}); S.mesaDeixada = m; S.oboloFeito = true; salvar(); som.tocar('moeda', .7); seguir(); }},
          O.deixar.replace('{moedas}', plural(m, 'moeda', 'moedas'))),
        h('button', {class: 'btn sec grande guardar-obolo', onclick: () => { S.oboloFeito = true; salvar(); seguir(); }}, O.guardar)));
    };
    if (!apagadas.length) return dialogo([{...car, fala: O.ninguem}, {quem: 'demiurgo', fundo: 'cozinha', fala: O.paraQue}], fim, 'cozinha');
    const escolha = () => {
      const resta = estado().livro.filter(r => r.destino === 'Extermínio' && !(S.lembrados || []).includes(r.id)), m = estado().moedas;
      if (!resta.length || !m) return fim();
      const n = Math.min(6, m);
      tela('cozinha', h('div', {class: 'conteudo final'},
        img(formaDe({quem: 'caronte'}), {class: 'falante'}),
        h('div', {class: 'balao obolo'}, h('span', {class: 'nome'}, 'Caronte'), O.pergunta),
        resta.slice(0, 4).map(r => h('button', {class: 'btn grande ouro dar-obolo', onclick: () => {
          const a = almaPorId(r.id);
          mesa.gastar(n); S.acoes.push({t: 'o', n, id: r.id}); S.lembrados = [...(S.lembrados || []), r.id]; salvar(); som.tocar('pena', .7);
          const frase = a.historia.split(/(?<=[.!?”])\s+/)[0];
          dialogo([{quem: 'demiurgo', fundo: 'cozinha', fala: O.lembra.replace('{nome}', a.nome).replace('{frase}', frase)}, {...car, fala: O.aceita}], escolha, 'cozinha');
        }}, img('moeda', {class: 'ico'}), ' ' + O.dar.replace('{n}', n))),
        h('small', {class: 'legenda'}, `Você tem ${plural(m, 'moeda', 'moedas')}.`),
        h('button', {class: 'btn sec grande guardar-obolo', onclick: fim}, O.guardar)));
    };
    dialogo([{...car, fala: O.abre.replace('{moedas}', plural(st_.moedas, 'moeda', 'moedas'))}], escolha, 'cozinha');
  }
  // 1.6: depois do próprio carimbo, a reação dele e a epifania. O caco e a mãe já vieram em C21 e C22.
  function depoisDoCarimbo(meu) {
    S.meuCarimbo = meu; salvar();
    if (meu.destino === 'Extermínio') return dialogo([{quem: 'senhor', fundo: 'o-nada', fala: R.autoJulgamento.nada}], () => fim('nada'), 'o-nada');
    // 1.6.15 (pedido do autor): quem deixou uma alma no inferno quando ela podia subir é medido pela mesma régua.
    // Desce para a Torre dos Espelhos, a casa da Soberba. Não é final novo: a escolha da folha continua.
    const recusada = (S.recusadas || []).filter(id => (estado().livro.find(r => r.id === id) || {}).lado === 'Inferno').pop();
    if (recusada && R.recusa && !S.desceu) {
      const a = almaPorId(recusada), ond = (S.recusaCasa || {})[recusada] || (estado().livro.find(r => r.id === recusada) || {}).destino;
      S.desceu = true; S.meuCarimboAntes = meu; S.meuCarimbo = {...meu, destino: 'Torre dos Espelhos', lado: 'Inferno'}; salvar();
      const falas = R.recusa.map((f, k) => ({quem: f.rubrica ? '' : f.quem, rubrica: !!f.rubrica, fundo: k >= 3 ? 'julgador-desce' : 'cadeira-alma',
        som: k === 3 ? 'inferno' : undefined,
        fala: f.fala.replace('{nome}', a.nome.split(' ')[0]).replace('{no_casa}', no(ond))}));
      return dialogo(falas, () => depoisDoCarimbo(S.meuCarimbo), 'cadeira-alma');
    }
    const ceu = meu.lado === 'Céu';
    const linha = !cond ? (ceu ? E.semCondenacaoCeu : E.semCondenacao)
      : (!alvo.includes(cond.r.destino) ? (ceu ? 'Eu me carimbei no céu. ' : '') + E.comCondenacaoOutra : ceu ? E.comCondenacaoCeu : E.comCondenacao)
        .replace('{nome}', cond.a.nome.split(' ')[0]).replace('{para_casa}', para(cond.r.destino));
    dialogo([
      ...(meu.seg < 4 ? [{quem: 'senhor', fundo: 'cadeira-alma', fala: R.carimboRapido}] : []),
      {quem: 'demiurgo', fundo: 'cadeira-alma', fala: linha},
      // 1.6.12: o resultado do livro (e o que ficou de tudo) vem depois do próprio carimbo (gatilho "apos_meu_carimbo").
      ...falasDe('apos_meu_carimbo', {repetir: true}),
      ...(cat === 'Nova Vida' && E.porque ? [{quem: 'senhor', objeto: 'prato-azul', fundo: 'cozinha', fala: E.porque}] : []),
      {quem: 'demiurgo', fundo: 'cozinha', fala: cat !== 'Nova Vida' ? E.epifaniaMediano : S.caderno && (S.caderno !== R.caderno.certa || S.cadernoTentou) ? E.epifaniaSemCaderno : E.epifania},
      ...(cat === 'Nova Vida' && E.esquecimento ? [{quem: 'senhor', fundo: 'cozinha', fala: E.esquecimento}] : []),
    ], folhaFinal, 'cadeira-alma');
  }
  // 1.6 · C24: aceitar, nova chance, justiça para todos (só no bom final) e, depois da justiça, misericórdia.
  function escolhaNova() {
    const ops = [['aceitar', 'Aceitar o julgamento', 'sec'], ['nova_chance', 'Nova chance', 'esc']];
    if (cat === 'Nova Vida') ops.push(['justica', 'Pedir justiça para todos', 'vinho']);
    tela('cadeira-alma', h('div', {class: 'conteudo final'},
      img(formaDe({quem: 'senhor'}), {class: 'falante', style: 'width:min(46vw,210px)'}),
      h('div', {class: 'balao'}, h('span', {class: 'nome'}, 'A última folha'), E.escolha),
      ops.map(([k, txt, c]) => h('button', {class: 'btn grande ' + c, onclick: () => escolher(k)}, txt))));
    function escolher(k) {
      S.escolha = k; salvar();
      if (k !== 'justica') return dialogo(falasDe('c24', {repetir: true}), () => porta(k), 'cadeira-alma');
      som.tocar('passos');
      dialogo(falasDe('c24', {repetir: true}), () => tela('cadeira-alma', h('div', {class: 'conteudo final'},
        img(formaDe({quem: 'senhor'}), {class: 'falante', style: 'width:min(46vw,210px)'}),
        h('div', {class: 'balao'}, h('span', {class: 'nome'}, 'Arcanjo'), 'Todos, incluindo você?'),
        h('button', {class: 'btn grande vinho', onclick: () => porta('justica')}, 'Manter: justiça para todos'),
        h('button', {class: 'btn grande ouro', onclick: () => { S.escolha = 'misericordia'; salvar(); dialogo(falasDe('c24', {repetir: true}), () => porta('misericordia'), 'cadeira-alma'); }}, 'Pedir misericórdia'))), 'cadeira-alma');
    }
  }
  function porta(e) {
    const k = {aceitar: 'aceitar', nova_chance: 'reencarnar', justica: 'todos', misericordia: 'misericordia'}[e];
    S.fase = 'fim'; S.escolhaFinal = k; salvar(); contarFim();
    som.tocar('lacre', .7); musica.querer('final');
    dialogo(falasDe('c25', {repetir: true}), () => quadroFinal(k, () => creditos(k)), 'final-porta');
  }
  // 1.5: a mesma régua nas moedas (Editor, rodada 6). Uma linha seca, sem acusar.
  const recibo = () => {
    const linhas = [], m = estado().moedas;
    // 1.6.14: o que ele deu antes do que guardou.
    for (const k of S.pagas || []) if (R.contas?.itens[k]) linhas.push(R.contas.itens[k].folha);
    if ((S.lembrados || []).length && R.obolo) linhas.push(R.obolo.lembrou.replace('{nomes}', S.lembrados.map(id => almaPorId(id).nome.split(' ')[0]).join(' e ')));
    if (S.mesaDeixada && R.obolo) linhas.push(R.obolo.deixou.replace('{moedas}', plural(S.mesaDeixada, 'moeda', 'moedas')));
    if (S.economia && m >= 10 && R.reciboMoedas) linhas.push(R.reciboMoedas.replace('{n}', m));
    if (S.economia && !Object.hasOwn(s.vagas, 'Jardim dos Pequenos') && R.humildesNoPapel) linhas.push(R.humildesNoPapel);
    return linhas.length ? [h('dt', {}, 'As contas'), ...linhas.map(l => h('dd', {}, l))] : [];
  };
  const folha = () => h('dl', {class: 'folha'},
    h('h3', {}, 'Ficha do julgador'),
    h('dt', {}, 'Profissão'), h('dd', {}, S.passado.prof),
    h('dt', {}, 'O que dizia em vida'), h('dd', {}, `“${P.frase}”`),
    h('dt', {}, 'Uma escolha'), h('dd', {}, P[S.passado.falha]),
    h('dt', {}, 'A mãe'), h('dd', {}, E.mae),
    mae ? h('dt', {}, 'O carimbo na mãe') : null,
    mae ? h('dd', {}, mae.destino === 'Reencarnação' ? E.maeNaFolha.reencarnacao : mae.destino === 'Extermínio'
      ? E.maeNaFolha.exterminio : E.maeNaFolha.casa.replace('{para_casa}', para(mae.destino))) : null,
    h('dt', {}, 'Como morreu'), h('dd', {}, P.morte),
    S.caderno ? h('dt', {}, 'Os onze segundos') : null,
    S.caderno ? h('dd', {}, S.caderno === R.caderno.certa ? (S.cadernoTentou ? 'Acreditou numa versão, conferiu as fichas e juntou as peças: semáforo apagado, pressa e uma mentira contada por muitos.' : 'Juntou as peças: semáforo apagado, pressa e uma mentira contada por muitos.') : 'Acreditou na primeira versão.') : null,
    S.desceu && R.recusaNaFolha ? h('dt', {}, 'A mesma medida') : null,
    S.desceu && R.recusaNaFolha ? h('dd', {}, R.recusaNaFolha.replace('{nome}', almaPorId((S.recusadas || []).filter(id => (estado().livro.find(r => r.id === id) || {}).lado === 'Inferno').pop() || '01.01').nome.split(' ')[0])) : null,
    S.meuCarimbo ? h('dt', {}, 'O próprio carimbo') : null,
    S.meuCarimbo ? h('dd', {}, `${oa(S.meuCarimbo.destino)}, ${S.meuCarimbo.pontos} pontos, em ${Math.max(1, Math.round(S.meuCarimbo.seg))} ${Math.round(S.meuCarimbo.seg) > 1 ? 'segundos' : 'segundo'}.`) : null,
    ...recibo());
  function folhaFinal() {
    tela('cozinha', h('div', {class: 'conteudo final'},
      folha(),
      h('p', {class: 'creditos'}, `Média do livro: ${virgula(Math.round(media * 10) / 10)} · ${s.livro.length} almas`),
      h('button', {class: 'btn grande', onclick: () => { som.tocar('folha', .8); escolhaNova(); }}, 'Virar a folha')));
  }
  // O final é encenado em quadros e termina nos créditos com o rol das almas julgadas.
  function fim(k) {
    S.fase = 'fim'; S.escolhaFinal = k; salvar(); contarFim();
    musica.querer(null);
    const casaMinha = S.meuCarimbo && S.meuCarimbo.lado ? S.meuCarimbo.destino : null;
    const quadros = R.quadros[k].map(q => ({...q, fala: q.fala.replace('{da_casa}', casaMinha ? (FEMININAS.includes(casaMinha) ? 'da ' : 'do ') + casaMinha : 'da casa')}));
    dialogo(quadros, () => quadroFinal(k, () => creditos(k)), quadros[0].fundo);
  }
  function creditos(k) {
    const f = textoFinal(k);
    const rol = s.livro.map(r => {
      const a = ALMAS.find(x => x.id === r.id);
      return h('li', {}, r.lado ? img(`mini-${slug(r.destino)}`, {class: 'ico'}) : img(r.destino === 'Reencarnação' ? 'portal-mini' : 'vela-apagada', {class: 'ico'}),
        // 1.6.14: a exterminada sumiu da lembrança dele. Só volta o nome de quem ele lembrou com o óbolo.
        h('span', {class: r.destino === 'Extermínio' && !(S.lembrados || []).includes(r.id) ? 'apagado' : ''}, r.destino === 'Extermínio' && !(S.lembrados || []).includes(r.id) ? 'Um nome apagado' : a.nome),
        h('small', {}, r.lado ? nomeCurto(r.destino) : r.destino === 'Reencarnação' ? 'Nova chance' : (S.lembrados || []).includes(r.id) ? 'Lembrado' : r.destino));
    });
    const fundo = arteFinal(k) || 'final-porta';
    tela(fundo, h('div', {class: 'conteudo final creditos-final'},
      // 1.6: o texto já veio no quadro final; aqui fica só o título.
      h('div', {class: 'balao'}, h('span', {class: 'nome'}, 'Fim'), f.titulo),
      // 1.5.1: o mediano sai com um convite (Editor, próxima melhoria 6).
      cat !== 'Nova Vida' && k !== 'nada' && R.convite ? h('p', {class: 'convite'}, R.convite) : null,
      cenaAlmas(s.livro, {max: 18}),
      h('div', {class: 'rol'}, h('h3', {}, `As ${s.livro.length} almas que passaram pela sua mesa`), h('ol', {}, rol)),
      h('p', {class: 'creditos'}, 'Nova Vida · um jogo do portal Noriah Works. Obrigado por jogar.'),
      h('button', {class: 'btn grande', onclick: () => { apagar(); menu(); }}, 'Jogar de novo'),
      h('a', {class: 'btn sec grande', href: '../', style: 'text-decoration:none;text-align:center;display:grid;place-items:center'}, 'Voltar ao portal')));
  }
}

// ---------- 1.6 · quadro final ----------
// Cada final fecha com uma ilustração própria (lote 6). A imagem aproxima devagar, a luz e as partículas mudam
// de final para final, e o texto entra frase por frase. Só depois vêm os créditos.
const QUADRO_ARTE = {aceitar: 'final-q-aceitar', reencarnar: 'final-q-nova-chance', todos: 'final-q-justica', misericordia: 'final-q-misericordia', nada: 'final-q-nada'};
// 1.6.18: quem aceita o julgamento vai para onde o próprio carimbo mandou. Carimbo no inferno: o quadro desce.
const desceNoFim = k => k === 'aceitar' && S && S.meuCarimbo && S.meuCarimbo.lado === 'Inferno';
const arteFinal = k => desceNoFim(k) ? 'final-q-aceitar-inferno' : QUADRO_ARTE[k];
const textoFinal = k => {
  const f = R.finais[k]; if (!f || !desceNoFim(k) || !R.finais.aceitarInferno) return f;
  const g = R.finais.aceitarInferno;
  return {...f, ...g, texto: g.texto.replace('{a_casa}', oa(S.meuCarimbo.destino).replace(/^./, c => c.toLowerCase())).replace('{para_casa}', para(S.meuCarimbo.destino))};
};
const QUADRO_SOM = {aceitar: 'final-aceitar', reencarnar: 'final-nova', todos: 'final-justica', misericordia: 'misericordia', nada: 'final-nada'};
function quadroFinal(k, depois) {
  const f = textoFinal(k);
  if (!f || !QUADRO_ARTE[k]) return depois();
  const frases = f.texto.match(/[^.!?…]+[.!?…]+[”"]?|[^.!?…]+$/g).map(x => x.trim()).filter(Boolean);
  const linhas = frases.map(x => h('span', {class: 'qf-frase'}, x + ' '));
  const toque = h('p', {class: 'qf-toque'}, 'Toque para seguir ▸');
  let pronto = false;
  const seguir = () => { if (pronto) depois(); };
  app.replaceChildren(h('section', {class: `tela quadro-final qf-${k}${desceNoFim(k) ? ' qf-desce' : ''}`, onclick: seguir, role: 'button', tabindex: '0',
      'aria-label': f.titulo + '. ' + f.texto, onkeydown: e => (e.key === 'Enter' || e.key === ' ') && seguir()},
    h('div', {class: 'qf-img', style: `background-image:url(arte/${arteFinal(k)}.webp)`}),
    h('div', {class: 'qf-luz'}),
    h('div', {class: 'qf-particulas'}, Array.from({length: 18}, (_, i) => h('i', {style: `--x:${(i * 37) % 100}%;--d:${6 + (i * 7) % 9}s;--a:${(i * 0.73) % 6}s;--s:${3 + (i % 4) * 2}px`}))),
    h('div', {class: 'qf-texto'}, h('h2', {}, f.titulo), h('p', {}, linhas), toque)));
  som.tocar(QUADRO_SOM[k], .8);
  const passo = calmo ? 0 : 2300;
  setTimeout(() => app.querySelector('.qf-texto h2')?.classList.add('ve'), calmo ? 0 : 900);
  linhas.forEach((l, i) => setTimeout(() => l.classList.add('ve'), (calmo ? 0 : 1900) + i * passo));
  setTimeout(() => { pronto = true; toque.classList.add('ve'); }, (calmo ? 300 : 1900) + linhas.length * passo + 600);
}

// ---------- troca de cadeira: o demiurgo se julga com a mesma régua ----------
// As barras partem da falha sorteada e mudam ±1 pelo jeito de jogar. A fórmula é a mesma das almas.
function fichaDemiurgo() {
  const s = estado(), P = R.passados[S.passado.prof];
  const a = Object.fromEntries(pares.flatMap(([v, p]) => [[v, 3], [p, 2]]));
  const muda = (t, d) => { a[t] = Math.max(1, Math.min(5, a[t] + d)); };
  ({Rigidez: () => { muda('Ira', 2); muda('Paciência', -1); }, Vaidade: () => { muda('Soberba', 2); muda('Humildade', -1); },
    Indiferença: () => { muda('Preguiça', 2); muda('Bondade', -1); }})[S.passado.falha]();
  muda('Soberba', 1);                                             // achou-se melhor que os outros
  const decisoes = S.acoes.filter(x => x.t === 'd'), seg = decisoes.reduce((t, x) => t + x.seg + (x.ler || 0), 0) / Math.max(1, decisoes.length);
  if (seg < 8) { muda('Ira', 1); muda('Paciência', -1); } else if (seg > 18) muda('Paciência', 1);
  if (s.livro.filter(r => r.destino === 'Extermínio').length >= 2) muda('Preguiça', 1);
  if (s.livro.reduce((t, r) => t + r.pontos, 0) / Math.max(1, s.livro.length) >= 88) muda('Diligência', 1);
  const grupos = S.acoes.filter(x => x.t === 'k' && x.op === 'acolher').length;
  if (grupos) muda('Generosidade', 1);
  const mae = s.livro.find(r => r.id === '08.02');
  if (mae && (mae.lado === 'Inferno' || mae.destino === 'Extermínio')) { muda('Bondade', -1); muda('Ira', 1); }
  const historia = `Fui ${R.monologoMarcadores.um_prof[S.passado.prof]}. Eu dizia: “${P.frase}” ${P.eu[S.passado.falha]} ${P.morri}`;
  return {id: '00.00', nome: 'Julgador', idade: null, grupo: S.passado.prof, tipo: 'demiurgo', historia, atributos: a, rapido: seg};
}
function autoJulgamento(fim) {
  const alma = fichaDemiurgo(), PRAZO = mesa.economia.prazo;
  let selecionado = null, inicio = 0, encerrado = false, rel = null, correndo = false;
  musica.querer(null);
  // 1.3.1: o relógio da própria ficha também para quando o celular bloqueia ou o jogador troca de app (Nerd).
  let gastoPausa = 0;
  const aoOcultar = (forcar) => {
    if ((!document.hidden && forcar !== true) || encerrado) return;
    // 1.6.16: o relógio corre desde que a ficha abre; a pausa para o relógio e a espera de leitura juntos.
    const lia = lendo && timerLer, corria = correndo;
    if (!lia && !corria) return;
    if (lia) lerPara();
    if (corria) { gastoPausa = performance.now() - inicio; correndo = false; cancelAnimationFrame(rel); }
    app.append(h('div', {class: 'pausado'}, h('h2', {}, 'Pausa'), h('p', {}, 'A sua ficha espera. O relógio está parado.'),
      h('button', {class: 'btn grande', onclick: e => { e.target.parentElement.remove();
        if (lia && lendo) lerComeca();
        if (corria) { inicio = performance.now() - gastoPausa; correndo = true; tique(); } }}, 'Voltar à mesa')));
  };
  document.addEventListener('visibilitychange', aoOcultar);
  const tempo = h('div', {class: 'relogio', role: 'timer'}, String(PRAZO));
  const palco = h('div', {class: 'palco', style: 'background-image:url(arte/cadeira-alma.webp)'},
    h('div', {class: 'alma-grupo demiurgo-alma', style: 'aspect-ratio:1/1.3'}, img('demiurgo', {class: 'corpo', alt: 'Julgador'})), tempo);
  // 1.5.2: a própria ficha também fica sozinha de 5 a 8 segundos antes das barras, como todas as outras.
  const atraso = tempoLeitura(alma);
  const ficha = fichaAlma(alma, true, atraso);
  let lendo = false, timerLer = null, lerResta = atraso, lerIni = 0;
  const lerComeca = () => { lendo = true; lerIni = performance.now(); ficha.classList.add('lendo'); ficha.classList.remove('pausada'); timerLer = setTimeout(revelar, lerResta); };
  const lerPara = () => { if (!timerLer) return; clearTimeout(timerLer); timerLer = null; lerResta = Math.max(0, lerResta - (performance.now() - lerIni)); ficha.classList.add('pausada'); };
  function revelar() {
    if (!lendo || encerrado) return;
    clearTimeout(timerLer); timerLer = null; lendo = false;
    ficha.classList.remove('lendo', 'pausada'); ficha.classList.add('revela'); tempo.classList.remove('espera');
    anunciar(`Barras visíveis. ${Math.ceil(PRAZO - (performance.now() - inicio) / 1000)} segundos.`);
  }
  ficha.addEventListener('click', () => lendo && revelar());
  const leitura = h('p', {class: 'leitura'}, R.autoJulgamento.ajuda);
  const faixas = h('div', {class: 'faixas'}, ['Céu', 'Inferno'].map(l => h('div', {class: 'faixa ' + (l === 'Céu' ? 'ceu' : 'inf')},
    h('span', {class: 'rotulo'}, h('b', {}, l), h('small', {}, '7 casas')),
    h('div', {class: 'casas'}, casas.filter(c => c.lado === l).map(c => h('button', {class: 'casa', 'data-casa': c.nome,
      onclick: () => selecionado === c.nome ? decidir(c.nome) : escolher(c.nome)}, img(`mini-${slug(c.nome)}`), h('b', {}, nomeCurto(c.nome))))))));
  function escolher(n) {
    if (lendo) { revelar(); return; }   // 1.5.2: o primeiro toque só mostra as barras
    selecionado = n; som.tocar('papel', .35);
    faixas.querySelectorAll('.casa').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.casa === n)));
    const c = casa(n);
    leitura.textContent = `Esta casa olha ${c.principal} (dobro: ${(R.glossa || {})[c.principal] || ''}), ${c.afinidades.join(' e ')}. Toque de novo para carimbar.`;
    ficha.querySelectorAll('.lida,.dobro').forEach(e => e.classList.remove('lida', 'dobro'));
    [c.principal, ...c.afinidades].forEach(t => ficha.querySelectorAll(`[data-t="${t}"]`).forEach(e => e.classList.add('lida')));
    ficha.querySelectorAll(`[data-t="${c.principal}"]`).forEach(e => e.classList.add('dobro'));
  }
  function tique() {
    if (encerrado || !correndo) return;
    const resta = Math.max(0, PRAZO - (performance.now() - inicio) / 1000), n = Math.ceil(resta);
    if (tempo.textContent !== String(n)) { tempo.textContent = n; if (n <= 5 && n > 0) som.tocar('relogio', .5); }
    tempo.classList.toggle('urgente', resta <= 10);
    if (resta <= 0) return decidir(null);
    rel = requestAnimationFrame(tique);
  }
  async function decidir(n) {
    if (encerrado) return;
    encerrado = true; correndo = false; cancelAnimationFrame(rel); document.removeEventListener('visibilitychange', aoOcultar);
    const seg = Math.min(PRAZO, (performance.now() - inicio) / 1000);
    if (!n) {
      const fig = {el: palco.querySelector('.alma-grupo'), rosto: () => {}};
      await cenaNada(fig, palco);
      return setTimeout(() => fim({destino: 'Extermínio', pontos: 0, seg}), 600);
    }
    const r = julgar(alma, n);
    som.tocar('carimbo');
    palco.append(h('div', {class: 'carimbo-marca'}, nomeCurto(n)));
    setTimeout(() => partir({el: palco.querySelector('.alma-grupo'), rosto: () => {}}, palco, r), 500);
    const destinos = app.querySelector('.destinos');
    destinos.classList.add('com-resultado');
    destinos.replaceChildren(h('div', {class: 'cartao res-cartao'},
      h('div', {class: 'res-topo'}, img(`emblema-${slug(n)}`, {class: 'emblema'}),
        h('div', {}, h('h3', {}, n), h('p', {class: 'frase'}, R.autoJulgamento.resultado.replace('{af}', virgula(r.afinidade)).replace('{pontos}', r.pontos))),
        h('span', {class: 'selo f' + r.moedas + (r.faltas ? ' ruim' : '')}, h('b', {}, r.pontos ? `+${r.pontos}` : '0'), h('small', {}, 'pontos'))),
      h('div', {class: 'reacoes'}, h('div', {class: 'reacao q-caronte'}, img('busto-caronte', {class: 'cabeca-falante', alt: ''}),
        h('p', {}, h('b', {}, 'Caronte: '), r.moedas ? R.autoJulgamento.moedas.replace('{n} moedas', r.moedas === 1 ? '1 moeda' : r.moedas + ' moedas') : 'Nenhuma moeda. Nenhum recibo.'))),
      h('div', {class: 'linha'}, h('button', {class: 'btn', id: 'continuar-eu', onclick: () => fim({...r, seg})}, 'Continuar'))));
    segurar(app.querySelector('#continuar-eu'), 700);   // 1.5.1: um toque triplo não pula o próprio resultado (UX C5)
  }
  app.replaceChildren(h('section', {class: 'tela entra troca-cadeira'},
    h('header', {class: 'topo'}, h('span', {class: 'dia-alma'}, h('small', {}, 'Última ficha'), 'Julgador'),
      h('button', {class: 'pausa', onclick: () => aoOcultar(true), 'aria-label': 'Pausar'}, 'II')),
    palco, ficha, h('div', {class: 'destinos'}, faixas, leitura)));
  app.querySelector('.tela').append(h('div', {class: 'guia q-caronte', style: 'top:8px'}, img('busto-caronte', {class: 'cabeca-falante', alt: ''}),
    h('p', {}, h('b', {}, 'Caronte: '), R.autoJulgamento.caronte),
    h('div', {class: 'guia-pe'}, h('span', {class: 'pequeno'}, 'Trinta segundos, como todos.'),
      h('button', {class: 'btn', onclick: e => { e.target.closest('.guia').remove(); lerComeca(); inicio = performance.now(); correndo = true; tique(); }}, 'Abrir a ficha ▸'))));
}

// Ganchos para testes automatizados (não afetam o jogo).
window.__novaVida = {estado: () => mesa && estado(), partida: () => S, fila: () => fila, julgar, preco: () => mesa && mesa.economia.preco, arquivo: d => arquivo(d), contas: d => contas(d, () => {}), figura: figuraAlma, cena: cenaAlmas, derrota};
menu();
})();
