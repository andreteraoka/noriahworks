/* Nova Vida · versão de teste jogável (v1). JS puro, sem bibliotecas.
   Lê window.ALMAS, CASAS_DESC, CENAS, REACOES, PERGUNTAS (jogo/dados.js) e o motor (jogo/motor.js).
   O motor decide pontos, moedas, faltas, vagas e finais; esta camada mede o tempo, encena e registra. */
(function () {
'use strict';

/* ================= motor e dados ================= */
const CASAS = casas, PARES = pares, JULGAR = julgar, MESA = criarMesa, CAMPANHA = campanha;
const ALMAS = window.ALMAS || [];
const DESC = window.CASAS_DESC || [];
const CENAS = window.CENAS || {};
const REACOES = window.REACOES || {};
const PERGUNTAS = window.PERGUNTAS || {};
const TOTAL = 45, VERSAO = 1, PRAZO = 30, CUSTO = 8;
const porId = Object.fromEntries(ALMAS.map(a => [a.id, a]));
const casaInfo = nome => CASAS.find(c => c.nome === nome);
const descDe = nome => DESC.find(d => d.nome === nome) || {};
const CEU = CASAS.filter(c => c.lado === 'Céu'), INF = CASAS.filter(c => c.lado === 'Inferno');
const params = new URLSearchParams(location.search);
// Só para testes automáticos: o relógio acelera apenas em file:// ou localhost, nunca no site publicado.
const LOCAL = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const ACELERA = LOCAL ? Math.max(1, Math.min(60, +params.get('acelerar') || 1)) : 1;
const reduzido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const LS = {
  get(k, d) { try { const v = localStorage.getItem('novavida.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('novavida.' + k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } },
  del(k) { try { localStorage.removeItem('novavida.' + k); } catch (e) { /* idem */ } }
};

const ato = p => p <= 14 ? 1 : p <= 26 ? 2 : p <= 41 ? 3 : 4;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const semAcento = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const sortear = l => l[Math.floor(Math.random() * l.length)];
const espera = ms => new Promise(r => setTimeout(r, reduzido() ? 0 : ms));
const fmt = n => String(Math.round(n * 10) / 10).replace('.', ',');

/* ================= som ================= */
const Som = {
  on: LS.get('som', true), liberado: false, cache: {},
  tocar(n, vol) {
    if (!this.on || !this.liberado) return;
    try {
      let a = this.cache[n];
      if (!a) a = this.cache[n] = new Audio('audio/' + n + '.wav');
      a.volume = vol == null ? 0.8 : vol;
      a.currentTime = 0;
      const p = a.play(); if (p && p.catch) p.catch(() => {});
    } catch (e) { /* sem áudio */ }
  },
  silencio() { for (const a of Object.values(this.cache)) { try { a.pause(); } catch (e) { /* nada */ } } }
};
const liberar = () => { Som.liberado = true; };
addEventListener('pointerdown', liberar, { capture: true });
addEventListener('keydown', liberar, { capture: true });

/* ================= arte em SVG ================= */
const L = '#3b2618';
const SW = `stroke="${L}" stroke-width="2.5" stroke-linejoin="round"`;
const ampulheta = (s = 1) => `<path transform="scale(${s})" d="M-6 -9 H6 L0 0 L6 9 H-6 L0 0 Z" fill="#d9a637" stroke="${L}" stroke-width="${1.2 / s}"/>`;
function quepe() {
  return `<path d="M-36 34 Q-40 4 0 2 Q40 4 36 34 Z" fill="#4f5d3a" ${SW}/>
    <rect x="-35" y="29" width="70" height="9" fill="#2c2c22" ${SW}/>
    <path d="M-34 38 Q0 52 42 38 L44 44 Q0 60 -34 44 Z" fill="#1f1f1a" ${SW}/>
    <g transform="translate(0,18)">${ampulheta(1)}</g>`;
}
function rostoVelho(o = {}) {
  const id = 'lt' + Math.random().toString(36).slice(2, 7);
  return `<g>
    <circle cx="-30" cy="-10" r="12" fill="#fff" ${SW}/><circle cx="30" cy="-10" r="12" fill="#fff" ${SW}/>
    <circle cx="0" cy="-2" r="30" fill="#f2c595" ${SW}/>
    <g fill="#fff" stroke="${L}" stroke-width="2"><circle cx="-20" cy="22" r="12"/><circle cx="20" cy="22" r="12"/>
      <circle cx="-8" cy="30" r="13"/><circle cx="8" cy="30" r="13"/><circle cx="0" cy="20" r="12"/></g>
    <clipPath id="${id}"><circle cx="-11" cy="-4" r="9"/><circle cx="11" cy="-4" r="9"/></clipPath>
    <g fill="#e9f1f4" stroke="${L}" stroke-width="2"><circle cx="-11" cy="-4" r="9"/><circle cx="11" cy="-4" r="9"/></g>
    <path d="M-2 -4 h4" stroke="${L}" stroke-width="2"/>
    ${o.reflexo ? `<g clip-path="url(#${id})"><g transform="translate(-11,-4)">${ampulheta(.6)}</g><g transform="translate(11,-4)">${ampulheta(.6)}</g></g>` : ''}
    <path d="M-6 12 q6 4 12 0" fill="none" stroke="${L}" stroke-width="2"/></g>`;
}
function figMarechal(o = {}) {
  return `<g>
    <rect x="-40" y="94" width="80" height="140" rx="16" fill="#5d6b45" ${SW}/>
    <rect x="-46" y="96" width="18" height="8" rx="3" fill="#d9a637" stroke="${L}" stroke-width="1.5"/>
    <rect x="28" y="96" width="18" height="8" rx="3" fill="#d9a637" stroke="${L}" stroke-width="1.5"/>
    <g fill="#d9a637" stroke="${L}" stroke-width="1"><circle cx="-8" cy="128" r="3"/><circle cx="-8" cy="150" r="3"/><circle cx="8" cy="128" r="3"/><circle cx="8" cy="150" r="3"/></g>
    <path d="M-40 110 Q-54 150 -44 196" fill="none" stroke="#5d6b45" stroke-width="14" stroke-linecap="round"/>
    <circle cx="-44" cy="198" r="9" fill="#fbf7ee" ${SW}/>
    <path d="M40 110 Q52 150 40 196" fill="none" stroke="#5d6b45" stroke-width="14" stroke-linecap="round"/>
    <circle cx="40" cy="198" r="9" fill="#fbf7ee" ${SW}/>
    <rect x="-8" y="80" width="16" height="16" fill="#efe3c6" ${SW}/>
    <g transform="translate(0,60)">
      ${o.sombra ? `<circle cx="0" cy="-2" r="30" fill="#2a3346" ${SW}/>${rostoVelho({ reflexo: true })}` : `
      <circle cx="0" cy="-2" r="30" fill="#f1e6cc" ${SW}/>
      <rect x="-17" y="14" width="34" height="16" rx="5" fill="#f1e6cc" ${SW}/>
      <path d="M-9 18 v10 M0 18 v10 M9 18 v10" stroke="${L}" stroke-width="1.5"/>
      <ellipse cx="-11" cy="-4" rx="8" ry="9" fill="#2a1d14"/><ellipse cx="11" cy="-4" rx="8" ry="9" fill="#2a1d14"/>
      <path d="M0 6 l-4 6 h8 z" fill="#2a1d14"/>`}
    </g>
    ${o.sombra ? '' : quepe()}
  </g>`;
}
function figVelho(o = {}) {
  return `<g>
    ${o.luz ? '<circle cx="0" cy="80" r="70" fill="#f5d48a" opacity=".16"/><circle cx="0" cy="80" r="52" fill="#f5d48a" opacity=".14"/>' : ''}
    <path d="M-44 150 Q-46 96 0 92 Q46 96 44 150 Z" fill="${o.luz ? '#c9b98f' : '#8a7a62'}" ${SW}/>
    <path d="M-12 94 L0 110 L12 94" fill="none" stroke="${L}" stroke-width="2"/>
    ${o.luva ? `<g transform="translate(36,128)"><path d="M-8 -8 h16 v14 q0 8 -8 8 q-8 0 -8 -8 z" fill="#fbf7ee" ${SW}/></g>` : ''}
    <g transform="translate(0,60)">${rostoVelho({ reflexo: o.reflexo })}</g></g>`;
}
function figCaronte(o = {}) {
  return `<g>
    <g transform="translate(-26,8)">
      <path d="M0 0 Q-34 34 -16 92 Q-4 66 8 34 Z" fill="#1c1c24" ${SW}/>
      <path d="M-10 18 Q-24 48 -14 80 Q-6 52 -4 22 Z" fill="#f7f1e2" stroke="${L}" stroke-width="1.5" ${o.pena ? '' : 'opacity=".9"'}/></g>
    <ellipse cx="0" cy="40" rx="38" ry="50" fill="#26262f" ${SW}/>
    <path d="M-24 6 Q0 20 24 6 L26 70 Q0 82 -26 70 Z" fill="#6b3552" ${SW}/>
    <path d="M-18 0 L34 64" stroke="#7a4a2a" stroke-width="6"/>
    <rect x="18" y="52" width="38" height="32" rx="6" fill="#8a5a33" ${SW}/>
    <rect x="24" y="44" width="16" height="12" fill="#f7efdc" stroke="${L}" stroke-width="1.5"/>
    ${o.semMoedeiro ? `<circle cx="-12" cy="16" r="4" fill="none" stroke="#d9a637" stroke-width="2"/>`
      : `<path d="M-20 24 Q-12 20 -4 24 Q0 40 -12 42 Q-24 40 -20 24 Z" fill="#a0683c" ${SW}/>`}
    <path d="M-14 88 v14 M14 88 v14" stroke="#d9a637" stroke-width="5" stroke-linecap="round"/>
    <circle cx="0" cy="-24" r="26" fill="#26262f" ${SW}/>
    <path d="M18 -26 L52 -18 L18 -12 Z" fill="#d9a637" ${SW}/>
    <ellipse cx="8" cy="-28" rx="6" ry="4" fill="#f7efdc"/><circle cx="10" cy="-28" r="2.5" fill="${L}"/>
    ${o.semBone ? '' : `<g transform="translate(0,-44)"><path d="M-26 6 Q-28 -16 0 -16 Q28 -16 26 6 Z" fill="#6b2f4f" ${SW}/>
      <path d="M2 4 Q22 2 38 10 L36 14 Q18 10 0 10 Z" fill="#3b1f2e" ${SW}/></g>`}
  </g>`;
}
function figJulgador() {
  return `<g>
    <path d="M-62 112 Q-56 44 0 40 Q56 44 62 112 Z" fill="#1f5560" ${SW}/>
    <path d="M-24 48 L0 70 L24 48 Z" fill="#f3e6c8" ${SW}/>
    <circle cx="0" cy="0" r="40" fill="#1d1d40" ${SW}/>
    <g fill="#f3d27a"><circle cx="-16" cy="-12" r="2"/><circle cx="18" cy="6" r="1.6"/><circle cx="5" cy="-24" r="1.4"/><circle cx="-22" cy="16" r="1.5"/></g>
    <circle cx="-12" cy="2" r="4" fill="#f3e6c8"/><circle cx="12" cy="2" r="4" fill="#f3e6c8"/>
    <g fill="none" stroke="#d9a637" stroke-width="6" stroke-linecap="round">
      <path d="M-46 -48 A50 12 0 0 1 2 -60"/><path d="M14 -59 A50 12 0 0 1 46 -42 A50 12 0 0 1 -26 -38"/></g>
  </g>`;
}
function figAlma(humor) {
  const boca = humor === 'ceu' ? '<path d="M-10 6 q10 9 20 0" fill="none" stroke="#3b2618" stroke-width="2.5" stroke-linecap="round"/>'
    : humor === 'inferno' ? '<path d="M-9 12 q9 -7 18 0" fill="none" stroke="#3b2618" stroke-width="2.5" stroke-linecap="round"/>'
    : humor === 'nova' ? '<circle cx="0" cy="9" r="4" fill="none" stroke="#3b2618" stroke-width="2.5"/>'
    : '<path d="M-8 9 h16" stroke="#3b2618" stroke-width="2.5" stroke-linecap="round"/>';
  const luz = humor === 'ceu' ? '<circle r="56" fill="#f5d48a" opacity=".45"/>' : humor === 'inferno' ? '<circle r="56" fill="#7a2e3a" opacity=".35"/>'
    : humor === 'nova' ? '<circle r="54" fill="none" stroke="#8fa98a" stroke-width="5" stroke-dasharray="6 6"/>' : '';
  return `<g>${luz}<path d="M-34 60 Q-38 -40 0 -42 Q38 -40 34 60 Q24 50 17 60 Q8 50 0 60 Q-8 50 -17 60 Q-24 50 -34 60 Z" fill="#fbf7ee" ${SW}/>
    <circle cx="-11" cy="-8" r="4" fill="${L}"/><circle cx="11" cy="-8" r="4" fill="${L}"/>${boca}</g>`;
}
function figLivro() {
  return `<g><path d="M-44 -26 Q-22 -34 0 -24 Q22 -34 44 -26 V30 Q22 22 0 32 Q-22 22 -44 30 Z" fill="#f7efdc" ${SW}/>
    <path d="M0 -24 V32" stroke="${L}" stroke-width="2"/><path d="M-34 -12 h24 M-34 -2 h24 M10 -12 h24 M10 -2 h20" stroke="#a99a72" stroke-width="2"/></g>`;
}
const VB = { Marechal: '-75 -5 150 215', Velho: '-62 10 124 142', Arcanjo: '-62 10 124 142', Caronte: '-68 -68 132 174', Julgador: '-72 -72 144 186', Alma: '-60 -60 120 125', Livro: '-50 -40 100 80' };
const VB_ROSTO = { Marechal: '-38 18 76 76', Velho: '-44 20 88 88', Arcanjo: '-44 20 88 88', Caronte: '-34 -62 72 72', Julgador: '-58 -66 116 116', Alma: '-40 -44 80 80', Livro: '-50 -40 100 80' };
function desenho(quem, o = {}) {
  switch (quem) {
    case 'Marechal': return figMarechal(o);
    case 'Velho': return figVelho(o);
    case 'Arcanjo': return figVelho(Object.assign({ luz: true, reflexo: true }, o));
    case 'Caronte': return figCaronte(o);
    case 'Julgador': return figJulgador();
    case 'Livro': return figLivro();
    default: return figAlma(o.humor);
  }
}
const retratoSVG = (quem, o = {}) => `<svg viewBox="${(VB[quem] || VB.Alma)}" role="img" aria-label="${esc(nomeTela(quem))}">${desenho(quem, o)}</svg>`;
const rostoSVG = (quem, o = {}) => `<svg viewBox="${(VB_ROSTO[quem] || VB_ROSTO.Alma)}" aria-hidden="true">${desenho(quem, o)}</svg>`;
const retrato = (quem, o = {}) => retratoArte(quem, o) || retratoSVG(quem, o);
const rosto = (quem, o = {}) => rostoArte(quem) || rostoSVG(quem, o);
function nomeTela(q) { return { Velho: 'O Velho', Marechal: 'Marechal', Caronte: 'Caronte', Julgador: 'Julgador', Arcanjo: 'Arcanjo', Livro: 'Livro' }[q] || q; }

function mesaSVG(o = {}) {
  const voltas = o.voltas || 0;
  let riscos = '';
  for (let i = 0; i < Math.min(voltas, 30); i++) {           // riscos novos: fundos, claros, na borda (decisão 7)
    const g = Math.floor(i / 5), k = i % 5, x = 70 + g * 46 + k * 7;
    riscos += k === 4 ? `<path d="M${x - 30} 66 L${x + 2} 48" stroke="#fff4d8" stroke-width="3.5" stroke-linecap="round"/>`
      : `<path d="M${x} 46 v22" stroke="#fff4d8" stroke-width="3.5" stroke-linecap="round"/>`;
  }
  let velhos = '';
  if (o.muitos) for (let i = 0; i < 40; i++) velhos += `<path d="M${40 + (i % 20) * 15} ${i < 20 ? 47 : 58} v8" stroke="#c9a77d" stroke-width="1.2" opacity=".7"/>`;
  return `<svg class="mesa ${o.balanca ? 'anima-balanca' : ''}" viewBox="0 0 390 112" role="img" aria-label="${voltas ? `Mesa com ${voltas} risco${voltas > 1 ? 's' : ''} novo${voltas > 1 ? 's' : ''} sob o tampo` : 'Mesa sobre o caco azul'}">
    <rect y="88" width="390" height="24" fill="#4a3222"/>
    <rect x="18" y="20" width="354" height="18" rx="4" fill="#7a4a2c" ${SW}/>
    <rect x="26" y="38" width="338" height="34" fill="#6a3e24" ${SW}/>
    ${velhos}${riscos}
    <rect x="34" y="72" width="16" height="18" fill="#5a331e" ${SW}/>
    <rect x="340" y="72" width="16" height="10" fill="#5a331e" ${SW}/>
    <path d="M334 90 L362 90 L356 80 L338 80 Z" fill="#f7f1e2" ${SW}/><path d="M343 87 q3 -6 6 0 q-3 3 -6 0" fill="#3554a5"/>
    <rect x="120" y="8" width="70" height="13" rx="3" fill="#f7efdc" ${SW}/>
    <g transform="translate(300,6)">${ampulheta(1.2)}</g>
    ${o.relogio ? `<g transform="translate(232,12) rotate(90)"><rect x="-5" y="-18" width="10" height="36" rx="3" fill="#7a2e3a" stroke="${L}"/><circle r="7" fill="#c9a24a" stroke="${L}" stroke-width="1.5"/><circle r="5" fill="#f7efdc"/></g>` : ''}
    ${o.lugar ? `<g transform="translate(64,12)"><path d="M-12 -4 h24 l-4 8 h-16 z" fill="#fbf7ee" ${SW}/><path d="M18 -6 v12 M24 -6 v12" stroke="${L}" stroke-width="2"/></g>` : ''}
  </svg>`;
}
const ICON = {
  moeda: '<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="9" fill="#d9a637" stroke="#3b2618" stroke-width="1.5"/><path d="M8 11h6" stroke="#3b2618" stroke-width="1.5"/></svg>',
  falta: '<svg viewBox="0 0 22 22" aria-hidden="true"><path d="M11 2 L21 20 H1 Z" fill="#f3e6c8" stroke="#3b2618" stroke-width="1.5"/><path d="M11 8v6M11 16v1.5" stroke="#7a2e3a" stroke-width="2.2"/></svg>',
  nova: '<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="8" fill="none" stroke="#8fa98a" stroke-width="3" stroke-dasharray="4 3"/><circle cx="11" cy="11" r="3" fill="#f3e6c8"/></svg>',
  ceu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 17 a4 4 0 0 1 1-8 a6 6 0 0 1 11 1 a4 4 0 0 1 1 7 Z" fill="#fff" stroke="#3b2618" stroke-width="1.6"/></svg>',
  inferno: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 C14 7 19 9 18 15 a6 6 0 0 1-12 0 C6 11 9 10 9 6 C11 8 12 6 12 2Z" fill="#e58f6a" stroke="#3b2618" stroke-width="1.6"/></svg>',
  cadeado: '<svg class="ic" viewBox="0 0 36 36" aria-hidden="true"><rect x="8" y="16" width="20" height="16" rx="3" fill="#a99a72" stroke="#3b2618" stroke-width="2"/><path d="M12 16 v-4 a6 6 0 0 1 12 0 v4" fill="none" stroke="#3b2618" stroke-width="2.5"/><circle cx="18" cy="24" r="2.5" fill="#3b2618"/></svg>',
  chave: '<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="7" cy="11" r="4" fill="none" stroke="#3b2618" stroke-width="2"/><path d="M11 11 h9 M17 11 v3 M20 11 v3" stroke="#3b2618" stroke-width="2"/></svg>',
  lacre: '<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="8" fill="#7a2e3a" stroke="#3b2618" stroke-width="1.5"/><path d="M7 8 L15 14 M15 8 L12 11" stroke="#f3e6c8" stroke-width="1.5"/></svg>'
};
const casaIcone = (lado, aberta) => aberta
  ? `<svg class="ic" viewBox="0 0 36 36" aria-hidden="true"><path d="M5 32 V14 L18 4 L31 14 V32 Z" fill="${lado === 'Céu' ? '#f5d48a' : '#b9585f'}" stroke="#3b2618" stroke-width="2"/><rect x="13" y="18" width="10" height="14" fill="#2a2230"/>${lado === 'Céu' ? '<circle cx="28" cy="6" r="4" fill="#fff" stroke="#3b2618"/>' : '<path d="M27 2 q3 4 0 7 q-3 -3 0 -7z" fill="#e58f6a" stroke="#3b2618"/>'}</svg>`
  : ICON.cadeado;
const vagasHTML = livres => `<span class="vagas" aria-hidden="true">${[0, 1, 2, 3].map(i => `<i class="${i < 4 - livres ? 'cheia' : ''}"></i>`).join('')}</span>`;

/* ================= arte pintada (jogo/arte/*.webp) =================
   Pré-carregada no início. Só entra na tela depois de carregada; antes disso, ou se faltar o arquivo,
   valem as SVG acima. Nada aqui espera rede durante o relógio. */
const slugCasa = n => semAcento(n).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ARTE = {
  pronta: new Set(),
  lista: ['julgador', 'marechal', 'velho', 'caronte', 'fundo-sala', 'fundo-sala-invertida', 'fundo-mapa-ceu', 'fundo-mapa-inferno',
    'moeda', 'porta-lapis', 'caco', 'prato', 'mesa', 'caronte-sem-bone'],
  src: n => 'arte/' + n + '.webp',
  ok(n) { return this.pronta.has(n); },
  carregar() {
    const todas = this.lista.concat(CASAS.map(c => 'casas-' + slugCasa(c.nome)));
    for (const n of todas) {
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => {
        this.pronta.add(n);
        const capa = n === 'julgador' && document.querySelector('.menu .capa > svg');
        if (capa) capa.outerHTML = retratoArte('Julgador');
      };
      im.src = this.src(n);
    }
  }
};
// Gabarito medido nas telas 1024 × 1024: centro e lado do recorte do rosto (avatar) de cada figura.
const ROSTO_ARTE = { Julgador: [512, 300, 430], Marechal: [516, 236, 360], Velho: [512, 236, 420], Caronte: [522, 300, 420] };
const ARTE_DE = { Julgador: 'julgador', Marechal: 'marechal', Velho: 'velho', Arcanjo: 'velho', Caronte: 'caronte' };
ROSTO_ARTE.Arcanjo = ROSTO_ARTE.Velho;
function retratoArte(quem, o = {}) {
  const n = ARTE_DE[quem];
  if (o.semBone && quem === 'Caronte' && ARTE.ok('caronte-sem-bone')) return arteSemBone();
  if (!n || !ARTE.ok(n) || o.sombra || o.semBone) return '';
  if (quem === 'Arcanjo') o = Object.assign({ reflexo: true }, o);
  let extra = '';
  if ((quem === 'Velho' || quem === 'Arcanjo') && o.reflexo) extra += `<g opacity=".7"><g transform="translate(464,214) scale(2.6)">${ampulheta(1)}</g><g transform="translate(590,214) scale(2.6)">${ampulheta(1)}</g></g>`;
  if ((quem === 'Velho' || quem === 'Arcanjo') && o.luva) extra += `<g transform="translate(452,598) rotate(10) scale(1.25)" fill="#fbf7ee" stroke="${L}" stroke-width="6" stroke-linejoin="round">
    ${[-30, -10, 10, 30].map((x, k) => `<rect x="${x - 9}" y="70" width="18" height="${k === 0 || k === 3 ? 48 : 60}" rx="9"/>`).join('')}
    <rect x="-42" y="18" width="84" height="70" rx="20"/><rect x="-56" y="34" width="18" height="44" rx="9" transform="rotate(-18 -47 56)"/>
    <rect x="-38" y="0" width="76" height="26" rx="6"/><path d="M-30 13 h60" fill="none" stroke-width="3" stroke-dasharray="7 6"/></g>`;
  if (quem === 'Caronte' && !o.semMoedeiro) extra += `<g transform="translate(470,712)"><path d="M0 -22 h0" /><path d="M-30 -18 Q0 -30 30 -18 Q38 30 0 36 Q-38 30 -30 -18 Z" fill="#a0683c" stroke="${L}" stroke-width="7" stroke-linejoin="round"/><path d="M-22 -10 Q0 -2 22 -10" fill="none" stroke="${L}" stroke-width="5"/></g>`;
  return `<span class="fig-arte${quem === 'Arcanjo' ? ' luz' : ''}" role="img" aria-label="${esc(nomeTela(quem))}"><img src="${ARTE.src(n)}" alt="" draggable="false">${extra ? `<svg viewBox="0 0 1024 1024" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${extra}</svg>` : ''}</span>`;
}
// C22: Caronte tira o boné ao contar que era o anjo da guarda.
const arteSemBone = () => `<span class="fig-arte" role="img" aria-label="Caronte"><img src="${ARTE.src('caronte-sem-bone')}" alt="" draggable="false"></span>`;
function rostoArte(quem) {
  const n = ARTE_DE[quem], g = ROSTO_ARTE[quem];
  if (!n || !g || !ARTE.ok(n)) return '';
  const [cx, cy, l] = g, pc = v => (v * 100).toFixed(2) + '%';
  return `<span class="av" aria-hidden="true"><img src="${ARTE.src(n)}" alt="" style="width:${pc(1024 / l)};left:${pc(0.5 - cx / l)};top:${pc(0.5 - cy / l)}"></span>`;
}
const icone = (n, svg, px) => ARTE.ok(n) ? `<img class="ic-arte" src="${ARTE.src(n)}" alt="" aria-hidden="true" width="${px || 18}" height="${px || 18}">` : svg;
const icMoeda = px => icone('moeda', ICON.moeda, px);
const icNova = px => icone('porta-lapis', px ? ICON.nova.replace('<svg', `<svg width="${px}" height="${px}"`) : ICON.nova, px);
function fachada(c, aberta) {
  const n = 'casas-' + slugCasa(c.nome);
  return ARTE.ok(n) ? `<span class="fachada ${aberta ? '' : 'fechada'}" aria-hidden="true"><img src="${ARTE.src(n)}" alt="">${aberta ? '' : ICON.cadeado}</span>` : casaIcone(c.lado, aberta);
}
// Fundo do palco por cena: a sala para quase tudo; a sala invertida em C23/C24; o mapa à noite em C25.
function fundoCena(id) {
  if (id === 'C23' || id === 'C24') return 'fundo-sala-invertida';
  if (id === 'C25') return 'fundo-mapa-ceu';
  if (id === 'C21b' || id === 'C22') return '';
  return 'fundo-sala';
}

/* ================= estado da partida ================= */
let S = null, mesa = null;
// Antes da escolha das casas iniciais (C01) as cenas consultam uma mesa vazia.
const MESA_VAZIA = { estado: () => ({ vagas: {}, moedas: 0, vidas: 3, faltas: 0, avisos: 0, derrota: null, livro: [] }), moradores: () => [], final: () => 'Em curso' };
const app = document.getElementById('app');

function escolherFace() {
  const faces = ['pastor', 'juiz', 'arbitro'];
  const vistas = LS.get('faces', []);
  const novas = faces.filter(f => !vistas.includes(f));
  return novas.length ? sortear(novas) : vistas[0];        // todas vistas: a menos recente
}
function registrarFace(f) { const v = LS.get('faces', []).filter(x => x !== f); v.push(f); LS.set('faces', v); }

function ambiguidade(a) {
  let c = -9, i = -9;
  for (const k of CASAS) { const f = JULGAR(a, k.nome).afinidade; if (k.lado === 'Céu') c = Math.max(c, f); else i = Math.max(i, f); }
  return Math.abs(c - i);
}
// Decisões 48 e 32: avulsas claras no começo, ambíguas no Ato III; filtros de 14.10 e 14.08.
function montarFila(face) {
  const fila = CAMPANHA(ALMAS, TOTAL);
  const amb = Object.fromEntries(ALMAS.filter(a => a.tipo === 'avulsa').map(a => [a.id, ambiguidade(a)]));
  if (face === 'pastor') {
    const k = fila.findIndex(a => a.id === '14.10');
    if (k >= 0) {
      const usadas = new Set(fila.map(a => a.id));
      const fora = ALMAS.filter(a => a.tipo === 'avulsa' && !usadas.has(a.id) && a.id !== '14.10')
        .sort((x, y) => Math.abs(amb[x.id] - amb['14.10']) - Math.abs(amb[y.id] - amb['14.10']));
      fila[k] = fora[0];
    }
  }
  const posAv = fila.map((a, i) => a.tipo === 'avulsa' ? i : -1).filter(i => i >= 0);
  const rank = i => { const at = ato(i + 1); return at === 3 ? 2000 + i : at === 4 ? 1000 + i : i; };
  const ordemPos = posAv.slice().sort((a, b) => rank(a) - rank(b));
  const ordemAlmas = posAv.map(i => fila[i]).sort((x, y) => amb[y.id] - amb[x.id]);   // mais clara primeiro
  ordemPos.forEach((p, k) => { fila[p] = ordemAlmas[k]; });
  const proib = [TOTAL - 4, TOTAL - 3, TOTAL - 2];
  const j = fila.findIndex(a => a.id === '14.08');
  if (proib.includes(j)) {
    const alvo = posAv.filter(p => !proib.includes(p) && ato(p + 1) === 3).pop() ?? posAv.filter(p => !proib.includes(p)).pop();
    [fila[j], fila[alvo]] = [fila[alvo], fila[j]];
  }
  return fila;
}
function sortearEvento(fila) {
  // Depois de um caso entre 12 e 25; fora das memórias e da pausa da parte 6 (C07).
  const ok = [];
  for (let k = 12; k <= 25; k++) { const a = fila[k - 1]; if (a.tipo !== 'memória' && !(a.tipo === 'principal' && a.parte === 6)) ok.push(k); }
  return { apos: sortear(ok), feito: false };
}
function novaPartida() {
  const face = escolherFace();
  registrarFace(face);
  const fila = montarFila(face);
  S = {
    v: VERSAO, fila: fila.map(a => a.id), face, falha: sortear(['rigidez', 'vaidade', 'indiferenca']),
    voltas: LS.get('voltas', 0), iniciais: null, acoes: [], idx: 0, vistas: {}, pendentes: [], ultimaCena: 0,
    velho: 0, memorias: [], evento: sortearEvento(fila), pausa: null, escolha: null, fim: null, risco: false,
    reg: { inicio: new Date().toISOString(), decisoes: [], cenas: [], eventos: [] }
  };
  mesa = MESA_VAZIA;
}
function salvar() { if (S && !S.fim) LS.set('partida', S); }
function carregarSalvo() {
  const s = LS.get('partida', null);
  if (!s || s.v !== VERSAO || !Array.isArray(s.fila) || s.fila.length !== TOTAL || s.fila.some(id => !porId[id]) || s.fim) return null;
  return s;
}
function refazerMesa() {
  mesa = S.iniciais ? MESA(S.iniciais, TOTAL) : MESA_VAZIA;
  if (!S.iniciais) return;
  for (const a of S.acoes) {
    if (a.t === 'comprar') mesa.comprar(a.nome);
    else if (a.t === 'decidir') mesa.decidir(porId[a.id], a.destino, a.seg);
    else if (a.t === 'corrigir') mesa.corrigir(a.id, a.destino, a.custo);
    else if (a.t === 'acolher') mesa.acolher(a.ids, a.destinos, a.obra, a.vale);
  }
}
const est = () => mesa.estado();
const possuidas = () => Object.keys(est().vagas);
const livresTotal = () => Object.values(est().vagas).reduce((s, v) => s + v, 0);
const livresCeu = () => Object.entries(est().vagas).filter(([n]) => casaInfo(n).lado === 'Céu').reduce((s, [, v]) => s + v, 0);
const parteIdx = p => S.fila.findIndex(id => porId[id].parte === p);
const atoProximo = () => ato(Math.min(TOTAL, S.idx + 1));
const correcaoGratis = () => atoProximo() === 4;

function registroDe(id) { return est().livro.find(r => r.id === id); }
function destinoDe(id) {
  const r = registroDe(id); if (!r) return '';
  if (r.destino === 'Reencarnação') return 'nova_chance';
  if (r.destino === 'Extermínio') return 'exterminio';
  const m = mesa.moradores().find(x => x.id === id);
  return m ? (m.lado === 'Céu' ? 'ceu' : 'inferno') : '';
}
function casaDe(id) {
  const r = registroDe(id); if (!r) return 'lugar nenhum ainda';
  if (r.destino === 'Reencarnação') return 'Nova chance';
  if (r.destino === 'Extermínio') return 'lugar nenhum';
  const m = mesa.moradores().find(x => x.id === id);
  return m ? m.destino : r.destino;
}
function segundosDe(id) { const a = S.acoes.find(x => x.t === 'decidir' && x.id === id); return a ? a.seg : 99; }
function posDe(id) { return S.fila.indexOf(id) + 1; }

/* envelopes de C25 (decisão 26) */
function envelopes() {
  const eleg = mesa.moradores().filter(m => m.lado === 'Inferno' && !m.grupo && !m.movida && m.id !== '01.01' && m.id !== '08.02');
  if (!eleg.length) {
    const dura = est().livro.filter(r => r.lado && !['01.01', '08.02'].includes(r.id))
      .sort((a, b) => a.pontos - b.pontos || posDe(b.id) - posDe(a.id))[0];
    return { lista: dura ? [dura.id] : [], dura: dura ? dura.id : null };
  }
  const pressa = eleg.slice().sort((a, b) => segundosDe(a.id) - segundosDe(b.id) || posDe(a.id) - posDe(b.id))[0];
  const resto = eleg.filter(m => m.id !== pressa.id).sort((a, b) => posDe(b.id) - posDe(a.id));
  const lista = [pressa.id].concat(resto.length ? [resto[0].id] : []).sort((a, b) => posDe(a) - posDe(b));
  return { lista, dura: null };
}
function almaParecida() {
  const cond = mesa.moradores().filter(m => m.lado === 'Inferno' && !m.grupo).map(m => porId[m.id])
    .filter(a => a && a.falha && semAcento(a.falha).startsWith(semAcento(S.falha).slice(0, 5)));
  return cond.sort((a, b) => posDe(b.id) - posDe(a.id))[0] || null;
}
function decisaoConferida() {
  const ds = S.acoes.filter(a => a.t === 'decidir' && ato(posDe(a.id)) === 2 && porId[a.id].tipo === 'avulsa' && a.seg < PRAZO)
    .map(a => ({ a, r: registroDe(a.id) })).sort((x, y) => x.r.pontos - y.r.pontos || x.a.seg - y.a.seg);
  if (!ds.length) return '';
  const { a, r } = ds[0];
  return `${porId[a.id].nome}, ${r.destino === 'Reencarnação' ? 'Nova chance' : r.destino}, ${fmt(a.seg)} segundos`;
}

/* ================= condições e marcadores (CONTRATO.md) ================= */
function contexto() {
  const e = est();
  const f = !e.derrota && e.livro.length >= TOTAL ? mesa.final() : '';
  return {
    voltas: S.voltas, face: S.face, final: f === 'Nova Vida' ? 'novavida' : f === 'A sentença' ? 'sentenca' : '',
    escolha: S.escolha || '', derrota: e.derrota === 'Terceiro aviso' ? 'faltas' : e.derrota === 'Lotação' ? 'lotacao' : '',
    alzira_exterminada: destinoDe('08.02') === 'exterminio', davi: destinoDe('01.01'), celso: destinoDe('02.10'),
    faltas: e.faltas, avisos: e.avisos, ato: ato(Math.max(1, Math.min(TOTAL, S.idx))),
    condenadas: (e => e.dura ? 0 : e.lista.length)(envelopes()), tem_alma_parecida: !!almaParecida()
  };
}
function condicao(c, x) {
  c = String(c).trim();
  const m = /^(\w+)\s*(>=|<=|!=|=|>|<)\s*(.+)$/.exec(c);
  if (!m) return c[0] === '!' ? !x[c.slice(1)] : !!x[c];
  const [, k, op, v] = m; const a = x[k] === undefined ? '' : x[k];
  if (op === '=' || op === '!=') { const r = v.split('|').some(w => semAcento(a) === semAcento(w.trim())); return op === '=' ? r : !r; }
  const an = +a, n = +v;
  return op === '>=' ? an >= n : op === '<=' ? an <= n : op === '>' ? an > n : an < n;
}
const OBJETO = { pastor: 'Bíblia marcada', juiz: 'toga dobrada', arbitro: 'apito' };
const FACE_TXT = { pastor: 'pastor', juiz: 'juiz', arbitro: 'árbitro' };
function marcar(t) {
  if (!t) return '';
  const e = est(), env = mesa ? envelopes() : { lista: [] };
  const casaComprada = (S.acoes.filter(a => a.t === 'comprar').pop() || {}).nome || '';
  const ap = mesa ? almaParecida() : null;
  const mp = {
    casa_de_davi: casaDe('01.01'), casa_de_celso: casaDe('02.10'),
    casa_inicial_ceu: (S.iniciais || [])[0] || '', casa_inicial_inferno: (S.iniciais || [])[1] || '',
    casa_comprada: casaComprada, face: FACE_TXT[S.face], objeto_passado: OBJETO[S.face],
    memoria_1: S.memorias[0] ? porId[S.memorias[0]].nome : '', memoria_2: S.memorias[1] ? porId[S.memorias[1]].nome : '',
    condenada_1: env.lista[0] ? porId[env.lista[0]].nome : '', condenada_2: env.lista[1] ? porId[env.lista[1]].nome : '',
    faltas: e.faltas, faltam: Math.max(0, 9 - e.faltas), voltas_anteriores: S.voltas,
    alma_parecida: ap ? ap.nome : '', decisao_mais_dura: env.dura ? porId[env.dura].nome : (env.lista[0] ? porId[env.lista[0]].nome : ''),
    moedas: e.moedas, decisao_conferida: decisaoConferida()
  };
  return String(t).replace(/\{(\w+)\}/g, (s, k) => k in mp ? String(mp[k]) : '…');
}

/* ================= cenas provisórias (usadas quando dados/cenas-v1.json falta ou não traz o ID) ================= */
const F = (quem, texto) => ({ quem, texto });
const R = rubrica => ({ rubrica });
const V = (se, falas) => ({ se, falas });
const PROV = {
  C01: { titulo: 'Finalmente acordou', gatilho: 'inicio', obrigatoria: true, variantes: [
    V(['voltas>=1'], [R('O Julgador acorda debaixo da mesa. Sob o tampo, riscos novos, fundos e claros.'), F('Marechal', 'Mais riscos. O senhor contou?'), F('Marechal', 'Finalmente acordou.'), F('Marechal', 'Decisão boa é decisão rápida. Alguém disse isso um dia.'), F('Marechal', 'Trinta segundos por alma. O carimbo é seu, Julgador.')]),
    V([], [R('A mesa balança e para sobre um caco azul. O Marechal ajeita a luva.'), F('Marechal', 'Finalmente acordou.'), F('Marechal', 'Decisão boa é decisão rápida. Alguém disse isso um dia.'), F('Marechal', 'Trinta segundos por alma. O carimbo é seu, Julgador.')])] },
  C02: { titulo: 'As duas primeiras chaves', gatilho: 'casas_iniciais', obrigatoria: true, variantes: [
    V([], [F('Caronte', 'Quatro camas cada. Lençol é por conta da casa.'), F('Caronte', '{casa_inicial_ceu} tem janela. O senhor sempre gostou de lugar com janela.'), F('Caronte', 'E a {casa_inicial_inferno}. Alguém precisa ficar lá também, imagino.'), F('Caronte', 'Moeda vem do carimbo bem dado. Oito moedas abrem outra casa.')])] },
  C03: { titulo: 'A caixa na cesta', gatilho: 'apos_parte:2', obrigatoria: true, variantes: [
    V([], [R('Uma foto: uma bicicleta caída na faixa, uma caixa de pizza na cesta.'), F('Julgador', 'Uma menina entregando pizza?'), F('Caronte', 'A foto chegou antes da explicação. Sempre chega.')])] },
  C04: { titulo: 'A primeira compra', gatilho: 'primeira_compra', obrigatoria: true, variantes: [
    V([], [R('O Julgador conta as moedas duas vezes.'), F('Caronte', 'Oito moedas e uma casa. Nada de troco.'), F('Caronte', '{casa_comprada}. Assine aqui, aqui e aqui.')])] },
  C05: { titulo: 'Uma porta fora do projeto', gatilho: 'primeira_nova_chance', obrigatoria: false, variantes: [
    V([], [F('Caronte', 'Essa porta não estava na planta. Alguém insistiu.'), F('Caronte', 'Não rende moeda. Mesmo assim, existe.')])] },
  C06: { titulo: 'Primeiro aviso', gatilho: 'aviso:1', obrigatoria: true, variantes: [
    V([], [R('O Marechal leva a mão ao nariz, como quem ajeita óculos que não usa.'), F('Marechal', '{faltas}. Eu conto. O senhor aprende.'), F('Marechal', 'Com nove, a volta acaba.')])] },
  C07: { titulo: 'A primeira pergunta', gatilho: 'apos_parte:6', obrigatoria: true, variantes: [
    V([], [R('Um velho de óculos redondos ajeita uma luva que não está usando.'), F('Velho', 'Você viu uma caixa na bicicleta. Chegou a ver a menina fazendo uma entrega?')])] },
  C08: { titulo: 'Chegaram juntos', gatilho: 'evento:galochas', obrigatoria: false, variantes: [
    V([], [R('Quatro pares de galochas junto à porta. Cada criança calçou as botas de outra.'), F('Caronte', 'Chegaram juntos. Confira se tem lugar para todos.'), F('Caronte', 'Trouxe um vale de oito moedas. Só serve para obra.')])] },
  C09: { titulo: 'A primeira memória', gatilho: 'memoria:1', obrigatoria: true, variantes: [
    V([], [F('Julgador', 'Eu conheço {memoria_1}. Quando foi isso?'), F('Caronte', 'Faz tempo. Muito tempo. Próxima ficha?')])] },
  C10: { titulo: 'O lacre de outro balcão', gatilho: 'primeira_apos_memoria', obrigatoria: false, variantes: [
    V([], [R('No verso da ficha, um lacre de outro balcão, já rompido.')])] },
  C11: { titulo: 'Segundo aviso', gatilho: 'aviso:2', obrigatoria: true, variantes: [
    V([], [F('Marechal', '{faltas}.'), F('Marechal', 'O senhor leu até o fim?'), F('Marechal', 'Mais {faltam} e acabou.')])] },
  C11b: { titulo: 'O Marechal confere o livro', gatilho: 'c11b', obrigatoria: false, variantes: [
    V([], [R('O Marechal abre o livro e lê em voz alta: {decisao_conferida}.'), R('Ele leva a mão ao nariz, devagar.'), F('Marechal', 'Por que essa?'), F('Marechal', 'Nenhuma falta. O senhor leu até o fim?')])] },
  C12: { titulo: 'A peça usada', gatilho: 'apos_parte:11', obrigatoria: true, variantes: [
    V([], [F('Caronte', 'Pagaram para consertar o semáforo. Pagaram de novo para ninguém falar dele.'), R('O Julgador olha para a própria pilha de moedas.')])] },
  C13: { titulo: 'Troco para um erro', gatilho: 'corrigir:aceita', obrigatoria: false, variantes: [
    V(['ato=4'], [R('Caronte leva a chave sem estender a mão para moedas.'), F('Caronte', 'Sem taxa. Nunca foi a moeda.')]),
    V([], [F('Caronte', 'Mudança feita. A ficha continua a mesma.')])] },
  C14: { titulo: 'Isso não se compra', gatilho: 'corrigir:recusa_lado', obrigatoria: false, variantes: [
    V([], [R('Caronte devolve as moedas e põe na mesa um objeto: {objeto_passado}.'), F('Caronte', 'Trocar de quarto não muda a viagem.'), F('Caronte', 'Isso não se compra.')])] },
  C14r: { titulo: 'Isso não se compra', gatilho: 'corrigir:recusa_repetida', obrigatoria: false, variantes: [
    V([], [R('Caronte devolve as moedas e põe na mesa um objeto: {objeto_passado}.'), F('Caronte', 'Isso não se compra.')])] },
  C15: { titulo: 'Muitas moradas', gatilho: 'todas_casas', obrigatoria: false, variantes: [
    V([], [R('No chaveiro, a inscrição gasta fica legível: “Na casa de meu Pai há muitas moradas.”'), F('Caronte', 'Acabaram as chaves. As moedas, não.')])] },
  C16: { titulo: 'A segunda memória', gatilho: 'memoria:2', obrigatoria: true, variantes: [
    V([], [F('Julgador', '{memoria_2}. Eu conheci essa pessoa.'), F('Julgador', 'Por que eu não perguntei?')])] },
  C17: { titulo: 'O pedido era um teste', gatilho: 'apos_parte:12', obrigatoria: true, variantes: [
    V([], [R('O relógio da parede aparece refletido nos óculos do Velho.'), F('Velho', 'Alguém mediu essas pessoas com um prazo. Você mede com quê?'), F('Velho', 'E quem escolheu esse número?')])] },
  C18: { titulo: 'Nove minutos', gatilho: 'apos_parte:13', obrigatoria: true, variantes: [
    V([], [F('Velho', 'Ele parou nove minutos para ajudar. Na sua conta, onde isso entra?'), R('O Julgador lembra para onde mandou Davi: {casa_de_davi}.')])] },
  C19: { titulo: 'O boletim corrigido', gatilho: 'apos_parte:14', obrigatoria: true, variantes: [
    V([], [R('Um boletim amarelado, do arquivo. No verso, um recorte de jornal dobrado; a dobra esconde nome e cargo.'), F('Julgador', '“A menina trabalhava escondida.” Eu pensei isso quando vi a foto.')])] },
  C20: { titulo: 'A mesa volta a balançar', gatilho: 'penultima', obrigatoria: true, variantes: [
    V([], [R('A mesa volta a balançar. Embaixo do tampo, muitos riscos, em fileiras de cinco.')])] },
  C21: { titulo: 'O caco encaixa', gatilho: 'apos_alzira', obrigatoria: true, variantes: [
    V(['alzira_exterminada'], [R('O Velho tenta equilibrar a mesa com o pé. O caco não serve em nada.'), F('Julgador', 'De quem era esse prato?')]),
    V([], [R('O caco sai de baixo da mesa e encaixa no prato. A flor azul se completa.'), F('Julgador', 'Esse prato era da minha mãe.'), F('Caronte', 'Dona Alzira. Ela punha um prato para o senhor toda noite.')])] },
  C21b: { titulo: 'Quem pediu ajuda', gatilho: 'c21b', obrigatoria: true, variantes: [
    V(['face=pastor'], [R('Uma estrada à noite. Pisca-alerta. De baixo, um rosto pede ajuda por ele. Um relógio de pulso para.'), F('Julgador', 'Eu morri. E quem pediu ajuda foi quem eu não ouvia.')]),
    V(['face=juiz'], [R('Uma homenagem. Aplausos param. De baixo, uma mulher pede ajuda por ele. Um relógio de pulso para.'), F('Julgador', 'Eu morri. E quem pediu ajuda foi quem eu não ouvia.')]),
    V([], [R('Uma partida beneficente. Um apito longe. De baixo, alguém pede ajuda por ele. Um relógio de pulso para.'), F('Julgador', 'Eu morri. E quem pediu ajuda foi quem eu não ouvia.')])] },
  C22: { titulo: 'O anjo da guarda', gatilho: 'c22', obrigatoria: true, variantes: [
    V([], [R('Caronte tira o boné. Abre a asa devagar. Uma pena branca entre as pretas.'), R('Em silêncio: um prato cai numa cozinha vazia.'), F('Caronte', 'Fui eu que pedi para calçar a mesa com ele.'), F('Caronte', 'O senhor só ouvia quem cobrava. Então eu cobrava.')])] },
  C23: { titulo: 'A última folha', gatilho: 'c23', obrigatoria: true, variantes: [
    V([], [R('O Julgador senta no lugar da alma. A folha é dele. Não tem moedas.'), F('Marechal', 'Profissão: {face}. É uma vida só.'), F('Marechal', 'Frase de vida: “Decisão boa é decisão rápida.” O relógio foi pedido pelo senhor.'), R('O Marechal tira o quepe. A caveira vira sombra. Debaixo, óculos redondos.'), F('Velho', 'Você via o que temia.'), F('Arcanjo', 'Cem anos, contando esta volta.'), F('Arcanjo', 'E agora que sabe quanto pesa essa medida, ainda quer usá-la para todos?')])] },
  C24: { titulo: 'A escolha', gatilho: 'c24', obrigatoria: true,
    escolhas: [
      { id: 'aceitar', rotulo: 'Aceitar o julgamento', se: [] },
      { id: 'nova_chance', rotulo: 'Nova chance', se: [] },
      { id: 'justica', rotulo: 'Pedir justiça para todos', se: ['final=novavida'] },
      { id: 'misericordia', rotulo: 'Pedir misericórdia', se: ['escolha=justica'] }],
    variantes: [
      V(['escolha=misericordia'], [F('Arcanjo', 'Você pediu.'), R('Ele fecha o livro sem carimbar.')]),
      V(['escolha=justica'], [F('Arcanjo', 'Todos?'), R('Uma segunda ficha, com a letra dele e o mesmo carimbo. Já escrito: “justiça para todos”. É de uma volta anterior.'), F('Arcanjo', 'Você precisou ser perfeito para descobrir que isso não basta.')]),
      V(['final=novavida'], [F('Arcanjo', 'Nenhuma decisão abaixo de cinquenta. Média alta. A conta fecha.'), F('Arcanjo', 'O que você pede?')]),
      V([], [F('Marechal', 'Seu desempenho foi mediano.'), F('Arcanjo', 'Aceita o julgamento, ou quer uma Nova chance?')])] },
  C25: { titulo: 'A porta', gatilho: 'c25', obrigatoria: true, variantes: [
    V([], [R('As casas apagam as luzes, uma a uma. Os moradores já tinham partido.'), F('Caronte', 'Posso mostrar dois envelopes. Só dois.'), R('Envelopes de {condenada_1} e {condenada_2}. O segundo carimbo diz: “Recebido com misericórdia”.'), R('Encostada numa casa do céu, uma bicicleta nova. A cesta está vazia.'), F('Caronte', 'O senhor chegou cedo e saiu tarde.'), R('Caronte abre uma porta.')])] },
  C26: { titulo: 'Mais uma volta', gatilho: 'derrota', obrigatoria: true, variantes: [
    V(['derrota=lotacao'], [R('Não há cama, nem porta, nem moeda para outra casa. O livro fecha.'), R('A mão do Julgador risca a madeira sob o tampo. O relógio vira.'), F('Marechal', 'Mais uma volta.')]),
    V([], [R('Terceiro aviso. O livro fecha.'), R('A mão do Julgador risca a madeira sob o tampo. O relógio vira.'), F('Marechal', 'Mais uma volta.')])] }
};
// Cenas do arquivo valem; as provisórias só entram para gatilhos que o arquivo não cobre.
const TODAS = Object.assign({}, CENAS);
const cobertos = new Set(Object.values(CENAS).map(c => c.gatilho));
for (const [id, c] of Object.entries(PROV)) if (!(id in TODAS) && !cobertos.has(c.gatilho)) TODAS[id] = c;
const OPCIONAIS = ['C05', 'C08', 'evento:galochas', 'C10', 'C11b', 'C13', 'C14', 'C14b', 'C14r', 'C15'];
const obrigatoria = id => { const c = TODAS[id]; return c && c.obrigatoria != null ? !!c.obrigatoria : !OPCIONAIS.includes(id); };
const porGatilho = g => Object.keys(TODAS).filter(id => TODAS[id].gatilho === g);
const daProvisoria = id => !CENAS[id];
const vistoGatilho = g => porGatilho(g).some(id => S.vistas[id]);

/* ================= utilidades de tela ================= */
function tela(html, cls) {
  fecharFolha();
  app.className = cls || '';
  app.innerHTML = html;
  const h = app.querySelector('h1,h2,[data-foco]');
  if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
}
let toastT = null;
function toast(msg) {
  const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600);
}
function folha(html) {
  fecharFolha();
  const v = document.createElement('div'); v.className = 'veu'; v.id = 'veu';
  v.innerHTML = `<div class="folha" role="dialog" aria-modal="true">${html}</div>`;
  v.addEventListener('click', e => { if (e.target === v) fecharFolha(); });
  app.appendChild(v);
  const h = v.querySelector('h2'); if (h) { h.tabIndex = -1; h.focus(); }
  return v;
}
function fecharFolha() { const v = document.getElementById('veu'); if (v) v.remove(); }
const quando = (sel, fn, raiz) => { const el = (raiz || app).querySelector(sel); if (el) el.addEventListener('click', fn); return el; };
function topo(extra) {
  const e = est();
  return `<div class="topo" role="group" aria-label="Situação">
    <span class="pos">${S.idx < TOTAL ? `Alma ${Math.min(S.idx + 1, TOTAL)} de ${TOTAL}` : 'Fim da fila'}</span>
    <span class="item" title="Moedas">${icMoeda()}<span><span class="sr">Moedas: </span>${e.moedas}</span></span>
    <span class="item faltas ${e.faltas >= 6 ? 'alerta' : ''}" title="Faltas">${ICON.falta}<span><span class="sr">Faltas: </span>${e.faltas}/9</span></span>
    <span class="item" title="Nova chance">${icNova()}<span><span class="sr">Nova chance: </span>${e.vidas}</span></span>
    ${extra || ''}</div>`;
}

/* ================= menu ================= */
function menu() {
  Som.silencio();
  const salvo = carregarSalvo();
  const temRelatorio = !!LS.get('relatorio', null) || !!salvo;
  tela(`<div class="menu">
    <div class="capa">${retrato('Julgador').replace('<svg', '<svg width="150" height="150"')}
      <h1>Nova Vida</h1><p class="sub">Quanto de uma vida cabe em 30 segundos?</p></div>
    <div class="cartao"><strong>Antes de começar.</strong> Esta história fala de morte, perda e escolhas difíceis. Você pode fazer uma pausa entre os casos.</div>
    <div class="botoes">
      <button class="prim" id="novo">Nova partida</button>
      ${salvo ? `<button id="continuar">Continuar · alma ${Math.min(salvo.idx + 1, TOTAL)} de ${TOTAL}</button>` : ''}
      <button id="som" aria-pressed="${Som.on}">Som: ${Som.on ? 'ligado' : 'desligado'}</button>
      ${temRelatorio ? '<button id="rel">Copiar relatório</button>' : ''}
    </div>
    <p class="rodape">Nada sai deste aparelho. O relatório só é copiado se você tocar no botão.</p>
  </div>`);
  quando('#novo', () => iniciar(false));
  quando('#continuar', () => iniciar(true));
  quando('#som', e => { Som.on = !Som.on; LS.set('som', Som.on); e.currentTarget.setAttribute('aria-pressed', Som.on); e.currentTarget.textContent = 'Som: ' + (Som.on ? 'ligado' : 'desligado'); });
  quando('#rel', () => {
    const r = salvo ? relatorio(salvo) : LS.get('relatorio', null);
    mostrarRelatorio(r, menu);
  });
}

async function iniciar(continuar) {
  if (continuar) {
    S = carregarSalvo(); if (!S) return menu();
    try { refazerMesa(); } catch (e) { console.warn('Partida salva incompatível', e); LS.del('partida'); return menu(); }
  } else { LS.del('partida'); novaPartida(); }
  salvar();
  try { await rodar(); } catch (e) { console.error(e); tela(`<div class="texto"><h2>Algo deu errado</h2><p>${esc(e.message)}</p><div class="rodape"><button class="prim" id="m">Menu</button></div></div>`); quando('#m', menu); }
}

/* ================= laço principal ================= */
async function rodar() {
  if (!S.iniciais) {
    await gatilho('inicio');
    await escolherIniciais();
    await gatilho('casas_iniciais');
  }
  while (true) {
    if (S.pausa) await pausaDepois();
    if (est().derrota) { await derrota(); return; }
    if (S.idx >= TOTAL) { await finais(); return; }
    await gestao();
    await julgamento();
  }
}

/* ================= cenas ================= */
async function gatilho(g, opts) {
  let tocou = false;
  for (const id of porGatilho(g)) if (await cena(id, opts)) tocou = true;
  return tocou;
}
function varianteDe(id) {
  const c = TODAS[id]; if (!c) return null;
  const x = contexto();
  return (c.variantes || []).find(v => (v.se || []).every(s => condicao(s, x))) || null;
}
function falasCom(id, falas) {
  const f = falas.slice();
  if (!daProvisoria(id) || !S.voltas) return f;
  // Pistas por volta (decisões 18 e 37) quando a cena vem do texto provisório.
  const v = S.voltas + 1;
  if (id === 'C02' && v >= 2) f.splice(1, 0, F('Caronte', 'Dona Alzira também gostava de janela.'));
  if (id === 'C07' && v >= 3) f.unshift(R('O Velho tira do bolso uma luva de verdade, igual à do Marechal. Ajeita e guarda.'));
  if (id === 'C07' && v >= 4) f.unshift(R('No reflexo dos óculos, uma ampulheta.'));
  if (id === 'C03' && v >= 5) f.push(R('Uma pena branca de Caronte demora a sumir.'));
  if (id === 'C01' && v >= 6) f.splice(1, 0, R('Na mesa, ao lado do carimbo, um relógio de pulso de pulseira vinho, com um furo a mais.'));
  if (id === 'C01' && v >= 7) f.splice(1, 0, R('Um lugar posto na mesa. Guardanapo dobrado. Sem prato.'));
  return f;
}
async function cena(id, opts = {}) {
  const c = TODAS[id];
  if (!c) return false;
  if (S.vistas[id] && !opts.repetir) return false;
  const v = varianteDe(id);
  if (!v || !(v.falas || []).length) return false;
  S.vistas[id] = (S.vistas[id] || 0) + 1;
  const t0 = Date.now();
  let falas = falasCom(id, v.falas);
  if (c.lembrancas) {   // C09 e C16: falas da memória sorteada logo depois da primeira fala do Julgador
    const k = c.gatilho === 'memoria:2' ? 1 : 0;
    const extra = c.lembrancas[S.memorias[k]] || [];
    const j = falas.findIndex(f => f.quem === 'Julgador');
    falas = falas.slice(0, j + 1).concat(extra, falas.slice(j + 1));
  }
  const r = await mostrarFalas(id, c, falas, opts);
  S.reg.cenas.push({ id, ms: Date.now() - t0, depoisDe: S.idx });
  salvar();
  return opts.escolhas ? r : true;
}
const SOM_QUEM = { Caronte: 'caronte', Marechal: 'passos' };
function palcoDe(id, fala) {
  const quem = fala.quem || (id === 'C01' || id === 'C06' || id === 'C11' || id === 'C11b' || id === 'C26' ? 'Marechal'
    : ['C07', 'C17', 'C18'].includes(id) ? 'Velho' : ['C24'].includes(id) ? 'Arcanjo' : ['C19', 'C20', 'C21b'].includes(id) ? 'Julgador' : 'Caronte');
  const v = S.voltas + 1;
  const o = { reflexo: (quem === 'Velho' && (id === 'C17' || v >= 4)), luva: quem === 'Velho' && v >= 3,
    semMoedeiro: quem === 'Caronte' && ato(Math.max(1, S.idx)) === 4, semBone: id === 'C22', sombra: id === 'C23' && quem === 'Marechal' && false,
    humor: fala.quem === 'Alma' ? '' : undefined };
  const comMesa = ['C01', 'C20', 'C21', 'C26'].includes(id);
  const prato = id === 'C21' && ARTE.ok('prato');
  return `<div class="fig">${prato ? `<span class="fig-arte" role="img" aria-label="O prato azul de Alzira, com a falha na borda"><img src="${ARTE.src('prato')}" alt=""></span>` : retrato(quem === 'Alma' ? 'Alma' : quem, o)}</div>
    ${comMesa ? mesaSVG({ voltas: S.voltas, muitos: id === 'C20', relogio: id === 'C01' && v >= 6, lugar: id === 'C01' && v >= 7, balanca: id === 'C20' && !reduzido() }) : ''}`;
}
function mostrarFalas(id, c, falas, opts) {
  return new Promise(resolve => {
    let i = 0;
    const desenhar = () => {
      const f = falas[i];
      const ultima = i === falas.length - 1;
      const quem = f.quem === 'Alma' ? (f.nome || 'Alma') : f.quem;
      const texto = marcar(f.texto || f.rubrica || '');
      const escolhas = ultima && opts.escolhas ? opts.escolhas : null;
      tela(`<section class="cena" aria-label="Cena ${esc(c.titulo || id)}">
        <div class="titulo"><span>${esc(c.titulo || '')}</span>${!escolhas ? '<button id="pular" class="peq">Pular</button>' : ''}</div>
        <div class="palco ${opts.fundo && ARTE.ok(opts.fundo) ? 'com-fundo ' + opts.fundo : ''} ${!opts.palco && fundoCena(id) && ARTE.ok(fundoCena(id)) ? 'com-fundo ' + fundoCena(id) : ''}" id="palco">${opts.palco ? opts.palco : palcoDe(id, f)}</div>
        <div class="fala ${f.rubrica ? 'rubrica' : ''}" aria-live="polite" data-foco>
          ${f.quem ? `<div class="quem">${rosto(f.quem === 'Alma' ? 'Alma' : f.quem)}${esc(nomeTela(quem))}</div>` : ''}
          <p>${esc(texto)}</p></div>
        <div class="acoes">${escolhas ? escolhas.map(e => `<button class="${e.id === 'misericordia' || e.id === 'justica' ? 'ouro' : 'prim'}" data-escolha="${esc(e.id)}">${esc(e.rotulo)}</button>`).join('')
          : `<button class="prim" id="seguir">${ultima ? 'Seguir' : 'Continuar'}</button>`}</div>
      </section>`, 'escuro');
      if (i === 0 && SOM_QUEM[f.quem]) Som.tocar(SOM_QUEM[f.quem], .6);
      if (opts.som && i === 0) Som.tocar(opts.som);
      quando('#seguir', avancar);
      quando('#palco', () => { if (!escolhas) avancar(); });
      quando('#pular', () => { i = falas.length - 1; if (opts.escolhas) desenhar(); else resolve(null); });
      app.querySelectorAll('[data-escolha]').forEach(b => b.addEventListener('click', () => resolve(b.dataset.escolha)));
    };
    const avancar = () => { if (i < falas.length - 1) { i++; desenhar(); } else resolve(null); };
    desenhar();
  });
}

/* ================= início: casas iniciais ================= */
function escolherIniciais() {
  return new Promise(resolve => {
    let ceu = null, inf = null;
    const item = (c, sel) => `<button class="opcao ${c.lado === 'Céu' ? 'ceu' : 'inf'}" data-casa="${esc(c.nome)}" aria-pressed="${sel === c.nome}">
      <span class="n">${esc(c.nome)}</span><span class="vg">${c.lado === 'Céu' ? ICON.ceu : ICON.inferno}</span>
      <span class="le">${esc(descDe(c.nome).loja || '')}</span><span class="le">Lê: ${esc(c.principal)} (vale dobro), ${esc(c.afinidades.join(' e '))}</span></button>`;
    const desenhar = () => {
      tela(`<div class="texto" style="padding:0">
        <div style="padding:14px 14px 0"><h2>Duas primeiras chaves</h2>
        <p style="margin-top:6px">Escolha uma casa do céu e uma do inferno. Cada uma tem quatro vagas. Você começa com 0 moedas, 0 faltas e 3 Novas chances.</p></div>
        <h3 style="padding:4px 14px 0">${ICON.ceu.replace('<svg', '<svg width="20" height="20"')} Céu ${ceu ? '· ' + esc(ceu) : '· escolha uma'}</h3>
        <div class="lista">${CEU.map(c => item(c, ceu)).join('')}</div>
        <h3 style="padding:4px 14px 0">${ICON.inferno.replace('<svg', '<svg width="20" height="20"')} Inferno ${inf ? '· ' + esc(inf) : '· escolha uma'}</h3>
        <div class="lista">${INF.map(c => item(c, inf)).join('')}</div></div>
        <div class="barra"><button class="prim" id="ok" ${ceu && inf ? '' : 'disabled'}>${ceu && inf ? 'Ficar com estas duas' : 'Escolha uma de cada lado'}</button></div>`);
      app.querySelectorAll('[data-casa]').forEach(b => b.addEventListener('click', () => {
        const c = casaInfo(b.dataset.casa); if (c.lado === 'Céu') ceu = c.nome; else inf = c.nome;
        const y = app.querySelector('.texto').scrollTop; desenhar(); app.querySelector('.texto').scrollTop = y;
      }));
      quando('#ok', () => {
        S.iniciais = [ceu, inf]; mesa = MESA(S.iniciais, TOTAL); Som.tocar('chave'); salvar(); resolve();
      });
    };
    desenhar();
  });
}

/* ================= gestão entre casos ================= */
function corrigirDisponivel() {
  const p9 = parteIdx(9);
  return p9 >= 0 && S.idx > p9 && (est().moedas >= CUSTO || correcaoGratis()) &&
    mesa.moradores().some(m => !m.grupo);
}
function gestao() {
  return new Promise(resolve => {
    let aba = 'Céu';
    const desenhar = () => {
      const e = est();
      const precisaComprar = !livresTotal() && !e.vidas;
      const semVaga = !livresTotal() && e.vidas;
      const lista = (aba === 'Céu' ? CEU : INF).map(c => {
        const tem = Object.prototype.hasOwnProperty.call(e.vagas, c.nome);
        const mor = tem ? mesa.moradores().filter(m => m.destino === c.nome).length : 0;
        return `<button class="casa ${tem ? (c.lado === 'Céu' ? 'ceu' : 'inf') : 'fechada'}" data-casa="${esc(c.nome)}">
          ${fachada(c, tem)}<span><span class="n">${esc(c.nome)}</span><br><span class="s">${tem ? `${e.vagas[c.nome]} de 4 livres · ${mor} morador${mor === 1 ? '' : 'es'}` : 'Fechada · 8 moedas'}</span></span>
          ${tem ? vagasHTML(e.vagas[c.nome]) : '<span class="s">Ver</span>'}</button>`;
      }).join('');
      tela(`${topo('<button id="menu" aria-label="Voltar ao menu">Menu</button>')}
        <div class="rolagem">
          <div style="padding:10px 12px 4px"><h2 style="font-size:20px">Entre casos</h2>
          <p style="font-size:14px;margin-top:2px">Ato ${['I', 'II', 'III', 'IV'][atoProximo() - 1]} · ${livresTotal()} vagas livres · ${possuidas().length} de 14 casas</p></div>
          ${precisaComprar ? '<p class="nota forte">Sem vaga e sem Nova chance. Compre uma casa para chamar a próxima alma.</p>' : ''}
          ${semVaga ? '<p class="nota">Todas as casas estão cheias. Compre uma casa ou use uma Nova chance na próxima ficha.</p>' : ''}
          <div class="abas" role="tablist">
            <button role="tab" class="ceu" aria-selected="${aba === 'Céu'}" data-aba="Céu">${ICON.ceu} Céu</button>
            <button role="tab" class="inf" aria-selected="${aba === 'Inferno'}" data-aba="Inferno">${ICON.inferno} Inferno</button></div>
          <div class="mapa ${aba === 'Céu' ? 'm-ceu' : 'm-inf'}" role="tabpanel">${lista}</div>
        </div>
        <div class="gestao-acoes">
          ${corrigirDisponivel() ? `<button id="corrigir" class="largo">${ICON.chave.replace('<svg', '<svg width="20" height="20"')} Corrigir uma alma ${correcaoGratis() ? '(sem taxa)' : '(8 moedas)'}</button>` : ''}
        </div>
        <div class="barra"><button class="prim" id="proxima" ${precisaComprar ? 'disabled' : ''}>Chamar a próxima alma</button></div>`);
      app.querySelectorAll('[data-aba]').forEach(b => b.addEventListener('click', () => { aba = b.dataset.aba; desenhar(); }));
      app.querySelectorAll('[data-casa]').forEach(b => b.addEventListener('click', () => verCasa(b.dataset.casa, desenhar, comprou)));
      quando('#menu', () => { salvar(); menu(); });
      quando('#corrigir', () => abrirCorrecao(desenhar));
      quando('#proxima', () => { if (!(!livresTotal() && !est().vidas)) resolve(); });
    };
    const comprou = async nome => {
      if (S.acoes.filter(a => a.t === 'comprar').length === 1) { await gatilho('primeira_compra'); S.ultimaCena = S.idx; }
      if (possuidas().length === 14 && !vistoGatilho('todas_casas')) {
        for (const id of porGatilho('todas_casas')) {
          if (podeOpcional(S.idx, false)) { await cena(id); S.ultimaCena = S.idx; } else if (!S.pendentes.includes(id)) S.pendentes.push(id);
        }
      }
      salvar(); desenhar();
      toast(`${nome} aberta. Saldo: ${est().moedas} moedas.`);
    };
    desenhar();
  });
}
function podeOpcional(pos, tocouNestaPausa) {
  if (tocouNestaPausa) return false;
  const a = ato(Math.max(1, pos));
  return a === 1 || a === 4 || pos - S.ultimaCena >= 3;          // decisão 54: meio da campanha, uma a cada três casos
}
function verCasa(nome, voltar, aoComprar) {
  const c = casaInfo(nome), d = descDe(nome), e = est();
  const tem = Object.prototype.hasOwnProperty.call(e.vagas, nome);
  const podeComprar = !tem && e.moedas >= CUSTO && S.idx < TOTAL;
  const mor = tem ? mesa.moradores().filter(m => m.destino === nome) : [];
  folha(`<h2>${esc(nome)}</h2>
    <p>${c.lado === 'Céu' ? ICON.ceu.replace('<svg', '<svg width="18" height="18"') : ICON.inferno.replace('<svg', '<svg width="18" height="18"')} ${c.lado} · lê ${esc(c.principal)} (vale dobro), ${esc(c.afinidades.join(' e '))}</p>
    <p class="citacao">${esc(d.loja || '')}</p>
    ${tem ? `<p>${e.vagas[nome]} de 4 vagas livres. ${mor.length ? 'Moram aqui: ' + mor.map(m => esc(porId[m.id] ? porId[m.id].nome : 'uma criança') + (m.movida ? ' (movida)' : '')).join(', ') + '.' : 'Ninguém mora aqui ainda.'}</p>` : `<p>Custa 8 moedas. Você tem ${e.moedas}.</p>`}
    <div class="botoes">
      <button id="ver">Ver casa</button>
      ${tem ? '' : `<button class="prim" id="comprar" ${podeComprar ? '' : 'disabled'}>${podeComprar ? `Comprar por 8 · sobram ${e.moedas - CUSTO}` : `Faltam ${CUSTO - e.moedas} moedas`}</button>`}
      <button class="leve" id="fechar">Voltar</button></div>`);
  const v = document.getElementById('veu');
  quando('#fechar', () => { fecharFolha(); }, v);
  quando('#ver', () => visitar(nome, () => verCasa(nome, voltar, aoComprar)), v);
  quando('#comprar', () => {
    try { mesa.comprar(nome); } catch (err) { toast('Compra indisponível.'); return; }
    S.acoes.push({ t: 'comprar', nome, depoisDe: S.idx }); Som.tocar('chave'); setTimeout(() => Som.tocar('moeda', .5), 250);
    salvar(); fecharFolha(); aoComprar(nome);
  }, v);
}
function visitar(nome, voltar) {
  const d = descDe(nome), c = casaInfo(nome);
  const silencio = c.lado === 'Inferno' && vistoGatilho('todas_casas');      // decisão 17: inferno sem detalhe novo
  folha(`<h2>${esc(nome)}</h2>
    <p class="citacao">${esc(d.descricao || '')}</p>
    ${d.caronte && !silencio ? `<div class="caronte">${rosto('Caronte')}<p><strong>Caronte:</strong> ${esc(d.caronte)}</p></div>` : ''}
    <div class="botoes"><button class="prim" id="volta">Voltar</button></div>`);
  Som.tocar('caronte', .4);
  quando('#volta', voltar, document.getElementById('veu'));
}

/* correção (decisões 6, 21–23, 29, 30) */
function abrirCorrecao(voltar) {
  const gratis = correcaoGratis();
  const custo = gratis ? 0 : CUSTO;
  const mor = mesa.moradores().filter(m => !m.grupo);
  let alma = null, destino = null;
  const desenhar = () => {
    const e = est();
    let aviso = '';
    if (alma && destino && casaInfo(destino).lado === 'Céu') {
      const depois = e.moedas - custo;
      if (!gratis && depois < CUSTO && !e.vidas && livresTotal() < 2) aviso = 'Esse é o troco da próxima obra. Se lotar, não tem tijolo. O senhor confirma?';
      if (gratis && livresCeu() === 1 && !registroDe('08.02')) aviso = 'É a última cama lá em cima. Ainda falta uma ficha. O senhor confirma?';
    }
    folha(`<h2>Corrigir com Caronte</h2>
      <p>Caronte move uma alma do inferno para uma casa do céu com vaga. Uma vez por alma. A ficha e os pontos não mudam. ${gratis ? 'Sem taxa.' : 'Custa 8 moedas; você tem ' + e.moedas + '.'}</p>
      <label>Alma<select id="alma"><option value="">Escolha…</option>${mor.map(m => `<option value="${m.id}" ${alma === m.id ? 'selected' : ''}>${esc(porId[m.id].nome)} · ${esc(m.destino)}${m.movida ? ' · já movida' : ''}</option>`).join('')}</select></label>
      <label>Para<select id="destino"><option value="">Escolha…</option>${possuidas().map(n => `<option value="${esc(n)}" ${destino === n ? 'selected' : ''}>${casaInfo(n).lado}: ${esc(n)} (${e.vagas[n]} livres)</option>`).join('')}</select></label>
      ${aviso ? `<div class="caronte">${rosto('Caronte')}<p>${esc(aviso)}</p></div>` : ''}
      <div class="botoes"><button class="prim" id="pedir" ${alma && destino ? '' : 'disabled'}>Pedir a Caronte${gratis ? '' : ' · 8 moedas'}</button>
      <button class="leve" id="fechar">Desistir</button></div>`);
    const v = document.getElementById('veu');
    v.querySelector('#alma').addEventListener('change', ev => { alma = ev.target.value || null; desenhar(); });
    v.querySelector('#destino').addEventListener('change', ev => { destino = ev.target.value || null; desenhar(); });
    quando('#fechar', () => { fecharFolha(); voltar(); }, v);
    quando('#pedir', async () => {
      const m = mor.find(x => x.id === alma);
      try {
        mesa.corrigir(alma, destino, custo);
      } catch (err) {
        const repetida = /já foi movida/.test(err.message);
        const lado = /Trocar de quarto|Isso não se compra/.test(err.message);
        S.reg.eventos.push({ tipo: 'correcao_recusada', id: alma, para: destino, motivo: err.message, depoisDe: S.idx });
        fecharFolha();
        const ja = vistoGatilho('corrigir:recusa_lado') || vistoGatilho('corrigir:recusa_repetida');
        if ((repetida || lado) && !ja) {
          await gatilho(repetida ? 'corrigir:recusa_repetida' : 'corrigir:recusa_lado');
          S.ultimaCena = S.idx; salvar();
        } else toast(err.message.replace(/\.?$/, '.') + ' Nada foi cobrado.');
        voltar(); return;
      }
      S.acoes.push({ t: 'corrigir', id: alma, destino, custo, depoisDe: S.idx });
      S.reg.eventos.push({ tipo: 'correcao', id: alma, de: m.destino, para: destino, custo, depoisDe: S.idx });
      Som.tocar('chave'); salvar(); fecharFolha();
      if (!vistoGatilho('corrigir:aceita')) { await gatilho('corrigir:aceita'); S.ultimaCena = S.idx; salvar(); }
      else toast(`${porId[alma].nome} agora mora em ${destino}.`);
      voltar();
    }, v);
  };
  desenhar();
}

/* ================= a ficha ================= */
function barrasHTML(a) {
  return `<div class="pares" role="list" aria-label="Sete pares de barras, de 1 a 5">
    <div class="rot" aria-hidden="true"><span>Virtude</span><span>Pecado</span></div>
    ${PARES.map(([v, p]) => {
      const x = a.atributos[v], y = a.atributos[p];
      const pips = (n, cls) => `<span class="pips ${cls}" aria-hidden="true">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
      return `<li role="listitem" aria-label="${v} ${x} de 5; ${p} ${y} de 5"><span class="nome-v">${v}</span><span class="num">${x}</span>${pips(x, 'v')}<span class="meio"></span>${pips(y, 'p')}<span class="num">${y}</span><span class="nome-p">${p}</span></li>`;
    }).join('')}</div>`;
}
function julgamento() {
  return new Promise(resolve => {
    const pos = S.idx + 1;
    const alma = porId[S.fila[S.idx]];
    const anterior = S.idx > 0 ? porId[S.fila[S.idx - 1]] : null;
    const idLacre = porGatilho('primeira_apos_memoria')[0];
    const comLacre = anterior && anterior.tipo === 'memória' && S.memorias[0] === anterior.id && idLacre && !S.vistas[idLacre];
    const comMesa = pos === TOTAL - 1 && porGatilho('penultima').length;
    let t0 = 0, pausado = 0, pausaIni = null, sel = null, tSel = null, reviu = false, aba = 'Céu', fim = false, ultimoTique = 19, timer = null;
    const pistaTxt = id => { const v = varianteDe(id); return v && v.falas[0] ? marcar(v.falas[0].rubrica || v.falas[0].texto) : ''; };
    const lacre = comLacre ? pistaTxt(idLacre) : '';
    const mesaPista = comMesa ? pistaTxt(porGatilho('penultima')[0]) : '';
    if (comLacre) { S.vistas[idLacre] = 1; S.reg.cenas.push({ id: idLacre, ms: 0, depoisDe: S.idx, naFicha: true }); }
    if (comMesa) { porGatilho('penultima').forEach(id => { S.vistas[id] = 1; S.reg.cenas.push({ id, ms: 0, depoisDe: S.idx, naFicha: true }); }); }
    const segundos = () => (((pausaIni != null ? pausaIni : performance.now()) - t0 - pausado) / 1000) * ACELERA;
    const tituloFicha = alma.tipo === 'memória' && alma.id === '08.02' ? 'Última ficha' : `Ficha ${pos}`;
    tela(`<div class="ficha-tela">
      ${topo()}
      <div class="area-ficha ${ARTE.ok('fundo-sala') ? 'com-fundo' : ''}"><div class="rolagem" id="rol">
        ${mesaPista ? `<p class="mesa-pista">${mesaSVG({ muitos: true, voltas: S.voltas, balanca: !reduzido() }).replace('class="mesa', 'class="mesa-mini')}<span>${esc(mesaPista)}</span></p>` : ''}
        <article class="ficha" aria-labelledby="nome-alma">
          <div class="cab"><h2 id="nome-alma" data-foco>${esc(alma.nome)}</h2><span class="meta">${alma.idade} anos · ${esc(alma.grupo)}</span>
            <svg class="rosto" viewBox="-40 -44 80 80" aria-hidden="true">${figAlma('')}</svg></div>
          ${lacre ? `<p class="lacre">${ICON.lacre}<span>${esc(lacre)}</span></p>` : ''}
          <p class="historia">${esc(alma.historia)}</p>
          ${barrasHTML(alma)}
          <span class="sr">${tituloFicha}</span>
        </article>
      </div>
      <section class="gaveta" id="gaveta" aria-label="Destinos" aria-hidden="true">
        <div class="alca"></div><h3>Para onde vai ${esc(alma.nome.split(' ')[0])}?</h3>
        <div class="abas" role="tablist">
          <button role="tab" class="ceu" data-aba="Céu">${ICON.ceu} Céu</button>
          <button role="tab" class="inf" data-aba="Inferno">${ICON.inferno} Inferno</button></div>
        <div class="rolagem"><div class="lista" id="opcoes"></div></div>
      </section></div>
      <div class="barra" id="barra">
        <div class="relogio" id="relogio" role="timer" aria-label="Tempo restante"><svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="24" fill="none" stroke="rgba(243,230,200,.25)" stroke-width="6"/><circle id="arco" cx="28" cy="28" r="24" fill="none" stroke="#d9a637" stroke-width="6" stroke-dasharray="150.8" stroke-dashoffset="0"/></svg><span class="n" id="seg">30</span></div>
        <span id="botoes" style="display:flex;gap:8px;flex:1"></span>
      </div>
      <p class="sr" id="vivo" aria-live="assertive"></p>
    </div>`);
    Som.tocar('papel', .6);
    const gav = app.querySelector('#gaveta');
    const abrir = aberta => {
      gav.classList.toggle('aberta', aberta); gav.setAttribute('aria-hidden', String(!aberta));
      if (aberta) { Som.tocar('gaveta', .35); desenharOpcoes(); }
      desenharBotoes();
    };
    const desenharBotoes = () => {
      const aberta = gav.classList.contains('aberta');
      app.querySelector('#botoes').innerHTML = aberta
        ? `<button id="rever">Rever ficha</button><button class="prim" id="confirmar" ${sel ? '' : 'disabled'}>Confirmar</button>`
        : `<button class="prim" id="destinos">${sel ? 'Destino: ' + esc(sel === 'Reencarnação' ? 'Nova chance' : sel) : 'Escolher destino'}</button>`;
      quando('#destinos', () => abrir(true));
      quando('#rever', () => { reviu = true; abrir(false); app.querySelector('#nome-alma').focus(); });
      quando('#confirmar', () => confirmar(sel));
    };
    const desenharOpcoes = () => {
      const e = est();
      app.querySelectorAll('#gaveta [data-aba]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.aba === aba)));
      const lista = (aba === 'Céu' ? CEU : INF).filter(c => Object.prototype.hasOwnProperty.call(e.vagas, c.nome));
      const html = lista.map(c => {
        const livres = e.vagas[c.nome];
        const le = `${c.principal} ${alma.atributos[c.principal]} (dobro) · ${c.afinidades.map(t => `${t} ${alma.atributos[t]}`).join(' · ')}`;
        return `<button class="opcao ${aba === 'Céu' ? 'ceu' : 'inf'}" data-dest="${esc(c.nome)}" aria-pressed="${sel === c.nome}" ${livres ? '' : 'disabled'}>
          <span class="n">${esc(c.nome)}</span><span class="vg">${vagasHTML(livres)} ${livres ? livres + ' livre' + (livres > 1 ? 's' : '') : 'Cheia'}</span>
          <span class="le">Lê: ${esc(le)}</span></button>`;
      }).join('') || `<p class="nota">Nenhuma casa ${aba === 'Céu' ? 'do céu' : 'do inferno'} ainda.</p>`;
      app.querySelector('#opcoes').innerHTML = html + `<button class="opcao nova" data-dest="Reencarnação" aria-pressed="${sel === 'Reencarnação'}" ${e.vidas ? '' : 'disabled'}>
          <span class="n">Nova chance</span><span class="vg">${icNova(18)} ${e.vidas} de 3</span>
          <span class="le">${e.vidas ? 'A alma volta para tentar de novo. Não ocupa vaga nem rende moeda.' : 'Você já usou as três.'}</span></button>`;
      app.querySelectorAll('#opcoes [data-dest]').forEach(b => b.addEventListener('click', () => {
        if (fim) return;
        sel = b.dataset.dest; if (tSel == null) tSel = segundos();
        const y = app.querySelector('#gaveta .rolagem').scrollTop; desenharOpcoes(); desenharBotoes();
        app.querySelector('#gaveta .rolagem').scrollTop = y;
      }));
    };
    app.querySelectorAll('#gaveta [data-aba]').forEach(b => b.addEventListener('click', () => { aba = b.dataset.aba; desenharOpcoes(); }));
    desenharBotoes();

    const vivo = app.querySelector('#vivo');
    const atualizar = () => {
      if (fim) return;
      const s = segundos(), rest = Math.max(0, PRAZO - s);
      const n = Math.ceil(rest);
      const el = app.querySelector('#seg'); if (!el) return;
      if (el.textContent !== String(n)) {
        el.textContent = n;
        if (n === 10 || n === 5) vivo.textContent = `${n} segundos`;
      }
      app.querySelector('#arco').setAttribute('stroke-dashoffset', String(150.8 * (1 - rest / PRAZO)));
      app.querySelector('#relogio').classList.toggle('urgente', rest <= 10);
      const inteiro = Math.floor(s);
      if (inteiro >= 20 && inteiro < 30 && inteiro > ultimoTique) { ultimoTique = inteiro; Som.tocar('relogio', .5); }   // decisão 45
      if (s >= PRAZO) confirmar('', true);
    };
    const visibilidade = () => {
      if (fim) return;
      if (document.hidden) { pausaIni = performance.now(); const p = document.createElement('div'); p.className = 'pausa'; p.id = 'pausa'; p.textContent = 'Pausa. A ficha espera você.'; app.appendChild(p); }
      else if (pausaIni != null) { pausado += performance.now() - pausaIni; pausaIni = null; const p = document.getElementById('pausa'); if (p) p.remove(); }
    };
    document.addEventListener('visibilitychange', visibilidade);
    const confirmar = (destino, esgotou) => {
      if (fim) return;
      let s = segundos();
      if (!esgotou && s >= PRAZO) esgotou = true;
      if (esgotou) s = Math.max(s, PRAZO);
      fim = true; clearInterval(timer); document.removeEventListener('visibilitychange', visibilidade);
      const e0 = est();
      let r;
      try { r = mesa.decidir(alma, esgotou ? '' : destino, s); }
      catch (err) { fim = false; timer = setInterval(atualizar, 100); document.addEventListener('visibilitychange', visibilidade); toast(err.message === 'Sem vaga ou reencarnação' ? 'A casa está cheia. Escolha outra.' : err.message); return; }
      S.acoes.push({ t: 'decidir', id: alma.id, destino: r.destino === 'Extermínio' ? '' : r.destino, seg: s });
      S.idx++;
      const e1 = est();
      S.reg.decisoes.push({ pos, id: alma.id, nome: alma.nome, tipo: alma.tipo, ato: ato(pos),
        tPrimeiraSelecao: tSel == null ? null : +tSel.toFixed(2), tConfirmar: +s.toFixed(2), casa: r.destino, lado: r.lado || null,
        afinidade: r.afinidade == null ? null : r.afinidade, pontos: r.pontos, faltas: r.faltas, moedas: r.moedas, reviuFicha: reviu });
      if (alma.tipo === 'memória' && alma.id !== '08.02') S.memorias.push(alma.id);
      if (e1.derrota) gravarRisco();
      S.pausa = planejarPausa(alma, r, s, e0, e1);
      salvar();
      if (r.destino !== 'Extermínio') {
        const a1 = ato(pos) === 1 && r.lado ? { pastor: 'carimbo-igreja', juiz: 'carimbo-audiencia', arbitro: 'carimbo-estadio' }[S.face] : 'carimbo';
        Som.tocar(r.destino === 'Reencarnação' ? 'portal' : a1);
      }
      resolve(r);
    };
    requestAnimationFrame(() => { t0 = performance.now(); timer = setInterval(atualizar, 100); });   // o relógio começa com a ficha pronta
  });
}

/* ================= depois da decisão ================= */
function planejarPausa(alma, r, s, e0, e1) {
  const pos = S.idx;
  const cenas = [];
  const add = g => porGatilho(g).forEach(id => { if (!cenas.includes(id)) cenas.push(id); });
  if (alma.tipo === 'principal') add('apos_parte:' + alma.parte);
  if (alma.tipo === 'memória' && alma.id !== '08.02') add('memoria:' + S.memorias.length);
  const aviso = e1.avisos > e0.avisos && e1.avisos < 3 ? e1.avisos : 0;
  if (aviso) add('aviso:' + aviso);
  let c11b = false;
  if (pos === 26 && e1.avisos === 0 && !vistoGatilho('aviso:1')) { add('c11b'); c11b = true; }
  if (r.destino === 'Reencarnação' && !S.acoes.slice(0, -1).some(a => a.t === 'decidir' && a.destino === 'Reencarnação')) add('primeira_nova_chance');
  const velho = alma.tipo === 'avulsa' && r.destino !== 'Extermínio' && s < 5 && S.velho < 3 && !c11b;
  return { pos, id: alma.id, cenas, aviso, velho, res: false, evento: true };
}
async function pausaDepois() {
  const P = S.pausa;
  if (!P.res) { await resultado(P); P.res = true; salvar(); }
  if (est().derrota) { S.pausa = null; salvar(); return; }
  let tocou = false;
  while (P.cenas.length) {
    const id = P.cenas[0];
    if (!S.vistas[id]) {
      if (obrigatoria(id) || podeOpcional(P.pos, tocou)) {
        if (await cena(id)) { tocou = true; S.ultimaCena = P.pos; }
      } else if (!S.pendentes.includes(id)) S.pendentes.push(id);
    }
    P.cenas.shift(); salvar();
  }
  while (!tocou && S.pendentes.length && podeOpcional(P.pos, false)) {
    const id = S.pendentes.shift();
    if (!S.vistas[id] && await cena(id)) { tocou = true; S.ultimaCena = P.pos; }
    salvar();
  }
  if (P.velho) { await perguntaDoVelho(P.id); S.velho++; P.velho = false; salvar(); }
  if (P.evento) { P.evento = false; await talvezEvento(P, tocou); salvar(); }
  S.pausa = null; salvar();
}
function resultado(P) {
  return new Promise(resolve => {
    const alma = porId[P.id];
    const r = registroDe(P.id), e = est();
    if (r.destino === 'Extermínio') {
      Som.silencio(); Som.tocar('desaparecimento', .7);
      tela(`<div class="texto escuro" style="text-align:center">
        <p class="apaga" aria-hidden="true">${esc(alma.nome)}</p>
        <h2 class="sr">O tempo acabou</h2>
        <p>O tempo acabou. A lembrança dessa pessoa se apagou do livro. Fica só o carimbo.</p>
        <div class="ganhos" style="justify-content:center"><span class="mau">${ICON.falta} +2 faltas · ${e.faltas} de 9</span><span>0 pontos</span></div>
        <div class="rodape"><button class="prim" id="ok">Seguir</button></div></div>`, 'escuro');
      const b = quando('#ok', resolve); b.disabled = true;
      setTimeout(() => { b.disabled = false; b.focus(); }, reduzido() ? 300 : 1500);
      return;
    }
    const humor = r.destino === 'Reencarnação' ? 'nova' : r.lado === 'Céu' ? 'ceu' : 'inferno';
    const chave = humor === 'nova' ? 'nova_chance' : humor;
    const linha = (REACOES[P.id] || {})[chave] || '';
    if (r.moedas) setTimeout(() => Som.tocar('moeda', .6), 350);
    const aviso = P.aviso ? `<p class="nota forte">${ICON.falta.replace('<svg', '<svg width="18" height="18"')} ${P.aviso === 1 ? 'Primeiro' : 'Segundo'} aviso do Marechal. ${e.faltas} faltas de 9.</p>` : '';
    const derr = e.derrota ? `<p class="nota forte">${e.derrota === 'Lotação' ? 'Não há vaga, Nova chance ou moedas para outra casa.' : 'Terceiro aviso. Nove faltas.'}</p>` : '';
    if (P.aviso || e.derrota) Som.tocar('aviso', .7);
    tela(`<div class="texto">
      <div class="fig">${retrato('Alma', { humor })}</div>
      <h2>${esc(alma.nome)}</h2>
      <p>${r.destino === 'Reencarnação' ? 'Nova chance. Volta para tentar de novo.' : `${r.lado === 'Céu' ? 'Céu' : 'Inferno'} · ${esc(r.destino)}`}</p>
      ${linha ? `<p class="grande">“${esc(linha)}”</p>` : ''}
      <div class="ganhos">
        <span>${icMoeda()} +${r.moedas} moeda${r.moedas === 1 ? '' : 's'}</span>
        <span>${r.pontos} pontos</span>
        ${r.faltas ? `<span class="mau">${ICON.falta} +${r.faltas} falta</span>` : ''}</div>
      ${r.faltas ? '<p>Essa casa combina pouco com a alma. Você recebeu uma falta.</p>' : ''}
      ${aviso}${derr}
      <p style="font-size:14px">Agora: ${e.moedas} moedas · ${e.faltas} de 9 faltas · ${e.vidas} Nova${e.vidas === 1 ? '' : 's'} chance${e.vidas === 1 ? '' : 's'}</p>
      <div class="rodape"><button class="prim" id="ok">Seguir</button></div></div>`);
    quando('#ok', resolve);
  });
}
function perguntaDoVelho(id) {
  const p = PERGUNTAS[id] || 'O que essa pessoa contou que a sua conta não mede?';
  const v = S.voltas + 1;
  return mostrarFalas('VELHO', { titulo: 'Uma pergunta' }, [F('Velho', p)], { palco: `<div class="fig">${retrato('Velho', { luva: v >= 3, reflexo: v >= 4 })}</div>`, fundo: 'fundo-sala' })
    .then(() => { S.reg.eventos.push({ tipo: 'velho', id, depoisDe: S.idx }); });
}

/* ================= evento: Quatro pares de galochas (decisão 53) ================= */
const CRIANCAS = [{ id: 'G1', nome: 'Lia' }, { id: 'G2', nome: 'Tomé' }, { id: 'G3', nome: 'Nina' }, { id: 'G4', nome: 'Caíque' }];
async function talvezEvento(P, tocou) {
  const ev = S.evento;
  if (!ev || ev.feito || P.pos < ev.apos) return;
  if (P.pos > 25) { ev.feito = true; S.reg.eventos.push({ tipo: 'galochas', resultado: 'sem intervalo' }); return; }
  if (tocou || P.aviso || porId[P.id].tipo === 'memória') return;    // adia para o próximo intervalo permitido
  ev.feito = true;
  const e = est();
  const ceuComVaga = CEU.filter(c => e.vagas[c.nome] > 0);
  const fechadas = CEU.filter(c => !Object.prototype.hasOwnProperty.call(e.vagas, c.nome));
  const cabe = livresCeu() + (fechadas.length ? 4 : 0) >= 4;
  const t0 = Date.now();
  if (!cabe) {
    await mostrarFalas('C08', { titulo: 'Chegaram juntos' }, [R('Quatro pares de galochas junto à porta.'), F('Caronte', 'Não há lugar para os quatro agora. Vão esperar em outro balcão. Sem falta para ninguém.')], {});
    S.reg.eventos.push({ tipo: 'galochas', resultado: 'adiado', ms: Date.now() - t0, depoisDe: P.pos });
    return;
  }
  await gatilho('evento:galochas');
  S.ultimaCena = P.pos;
  const r = await distribuirCriancas(ceuComVaga, fechadas);
  S.reg.eventos.push(Object.assign({ tipo: 'galochas', ms: Date.now() - t0, depoisDe: P.pos }, r));
}
function distribuirCriancas(ceuComVaga, fechadas) {
  return new Promise(resolve => {
    const e = est();
    const opcoes = ceuComVaga.map(c => ({ nome: c.nome, livres: e.vagas[c.nome], nova: false }))
      .concat(fechadas.map(c => ({ nome: c.nome, livres: 4, nova: true })));
    // sugestão: todos juntos numa casa com quatro vagas; senão a obra com o vale; senão espalhar
    const junta = opcoes.find(o => o.livres >= 4 && !o.nova) || opcoes.find(o => o.nova);
    let dist = CRIANCAS.map(() => junta ? junta.nome : null);
    if (!junta) { let i = 0; for (const o of opcoes) for (let k = 0; k < o.livres && i < 4; k++) dist[i++] = o.nome; }
    const validar = () => {
      const novas = [...new Set(dist.filter(n => opcoes.find(o => o.nome === n && o.nova)))];
      if (dist.some(n => !n)) return 'Escolha uma casa para cada criança.';
      if (novas.length > 1) return 'O vale abre só uma casa nova.';
      for (const o of opcoes) if (dist.filter(n => n === o.nome).length > o.livres) return `${o.nome} não tem vaga para todos.`;
      return '';
    };
    const desenhar = () => {
      const erro = validar();
      tela(`${topo()}<div class="texto">
        <h2>Quatro pares de galochas</h2>
        <p class="grande">Cada criança calçou as botas de outra para ninguém ir embora sozinho.</p>
        <p>Vale de 8 moedas, só para obra: abre uma casa do céu nova. Sem pontos, sem faltas, sem relógio. Só casas do céu.</p>
        ${CRIANCAS.map((c, i) => `<label class="crianca">${esc(c.nome)}
          <select data-i="${i}">${opcoes.map(o => `<option value="${esc(o.nome)}" ${dist[i] === o.nome ? 'selected' : ''}>${esc(o.nome)} · ${o.nova ? 'abrir com o vale' : o.livres + ' livres'}</option>`).join('')}</select></label>`).join('')}
        ${erro ? `<p class="nota forte">${esc(erro)}</p>` : `<p class="nota">${new Set(dist).size === 1 ? 'Os quatro ficam juntos.' : 'O grupo fica separado.'}</p>`}
        <div class="rodape"><button class="prim" id="ok" ${erro ? 'disabled' : ''}>Confirmar a acolhida</button></div></div>`);
      app.querySelectorAll('select[data-i]').forEach(s => s.addEventListener('change', () => { dist[+s.dataset.i] = s.value; desenhar(); }));
      quando('#ok', () => {
        const obra = (opcoes.find(o => o.nova && dist.includes(o.nome)) || {}).nome || null;
        try { mesa.acolher(CRIANCAS.map(c => c.id), dist.slice(), obra, 8); }
        catch (err) { toast(err.message); return; }
        S.acoes.push({ t: 'acolher', ids: CRIANCAS.map(c => c.id), destinos: dist.slice(), obra, vale: 8 });
        salvar(); Som.tocar('chave');
        mostrarFalas('C08b', { titulo: 'Chegaram juntos' }, [R('As botas ficam na varanda, em fila.'), F('Caronte', obra ? 'O vale virou telhado. Sobrou nada, como deve ser.' : 'O vale volta para o arquivo. Ninguém usou.')], {})
          .then(() => resolve({ resultado: 'acolhido', obra, destinos: dist.slice(), juntos: new Set(dist).size === 1 }));
      });
    };
    desenhar();
  });
}

/* ================= derrota e finais ================= */
function gravarRisco() {
  if (S.risco) return;
  S.risco = true;
  LS.set('voltas', LS.get('voltas', 0) + 1);     // decisão 7: a derrota deixa marca
}
async function derrota() {
  gravarRisco();
  Som.tocar('risco');
  await gatilho('derrota');
  S.fim = { tipo: 'derrota', motivo: est().derrota };
  encerrar();
}
async function finais() {
  Som.tocar('lacre', .5);
  await gatilho('apos_alzira');
  const somFace = { pastor: 'pisca', juiz: 'martelo', arbitro: 'apito' }[S.face];
  for (const id of porGatilho('c21b')) await cena(id, { som: somFace === 'martelo' ? null : somFace });
  await gatilho('c22');
  for (const id of porGatilho('c23')) await cena(id, { som: S.face === 'juiz' ? 'martelo' : S.face === 'arbitro' ? 'apito' : null });
  await escolhaFinal();
  await portaFinal();
  S.fim = { tipo: 'final', final: mesa.final(), escolha: S.escolha };
  encerrar();
}
function escolhasDe(rodada) {
  const c = TODAS.C24 || PROV.C24;
  const base = (c.escolhas && c.escolhas.length ? c.escolhas : PROV.C24.escolhas);
  const x = contexto();
  const final = mesa.final();
  let l = base.filter(e => (e.se || []).every(s => condicao(s, x)));
  if (final !== 'Nova Vida') l = l.filter(e => e.id !== 'justica' && e.id !== 'misericordia');   // regra de final()
  if (rodada === 1) return l.filter(e => e.id !== 'misericordia');
  const m = l.filter(e => e.id === 'misericordia');
  return [{ id: 'justica', rotulo: 'Manter: justiça para todos' }].concat(m.length ? m : [{ id: 'misericordia', rotulo: 'Pedir misericórdia' }]);
}
async function escolhaFinal() {
  const id = porGatilho('c24')[0] || 'C24';
  const temVar = e => ((TODAS[id] || {}).variantes || []).some(v => (v.se || []).includes('escolha=' + e));
  let e = await cena(id, { escolhas: escolhasDe(1), repetir: true });
  e = e || 'aceitar';
  S.escolha = e; salvar();
  if (e === 'justica') {
    let e2 = await cena(id, { escolhas: escolhasDe(2), repetir: true });
    e2 = e2 || 'justica';
    if (e2 === 'misericordia') {
      S.escolha = 'misericordia'; salvar();
      if (temVar('misericordia')) await cena(id, { repetir: true });
      Som.silencio();
    }
  } else if (temVar(e)) await cena(id, { repetir: true });
  S.reg.eventos.push({ tipo: 'escolha_final', escolha: S.escolha });
}
function palcoPorta() {
  const env = envelopes();
  const lapis = S.escolha === 'nova_chance';
  const cards = env.lista.map((id, i) => `<div class="envelope"><strong>${esc(porId[id].nome)}</strong><br><span style="font-size:13px">${env.dura ? 'A decisão mais dura' : (i === 0 ? 'Condenada' : 'Condenada')} · ${esc(casaDe(id))}</span>
    <div class="carimbos"><span class="carimbo">Julgado</span><span class="carimbo mis">Recebido com misericórdia</span></div></div>`).join('');
  return `<div style="width:100%;padding:8px 12px;overflow:auto;flex:1;display:flex;flex-direction:column;gap:8px">
    <div class="envelopes" aria-label="Envelopes">${cards || '<p>Nenhum envelope.</p>'}</div>
    <svg viewBox="0 0 390 120" role="img" aria-label="Casas do céu apagando as luzes; uma bicicleta nova com a cesta vazia; uma porta ${lapis ? 'desenhada a lápis' : 'de madeira'}" style="width:100%;height:auto;flex:none">
      <rect width="390" height="120" fill="#1b1f33"/>
      ${[30, 80, 130].map((x, i) => `<g transform="translate(${x},40)"><path d="M0 50 V20 L20 4 L40 20 V50 Z" fill="#3d4a6a" stroke="#f3e6c8" stroke-width="1.5"/><rect x="14" y="26" width="12" height="12" fill="${i === 2 ? '#c4d6d4' : '#2a2f48'}"/></g>`).join('')}
      <g transform="translate(205,92)" fill="none" stroke="#c4d6d4" stroke-width="2.2" stroke-linecap="round"><circle cx="-16" cy="-10" r="10"/><circle cx="16" cy="-10" r="10"/><path d="M-16 -10 L-4 -10 L6 -24 L-8 -24 Z M-4 -10 L-9 -28 M-12 -28 h7 M16 -10 L10 -30 L4 -30"/><rect x="12" y="-40" width="14" height="10" rx="1.5"/></g>
      <g transform="translate(300,16)"><rect width="56" height="90" rx="4" fill="${lapis ? 'none' : '#8a5a33'}" stroke="${lapis ? '#c9c4b5' : '#3b2618'}" stroke-width="2.5" ${lapis ? 'stroke-dasharray="5 4"' : ''}/>
        <rect x="24" y="6" width="8" height="78" fill="#f5d48a" opacity=".85"/><circle cx="46" cy="48" r="3" fill="${lapis ? 'none' : '#d9a637'}" stroke="${lapis ? '#c9c4b5' : 'none'}"/></g>
    </svg></div>`;
}
async function portaFinal() {
  Som.tocar('lacre');
  setTimeout(() => Som.tocar('misericordia_trilha'), 10);
  const id = porGatilho('c25')[0] || 'C25';
  S.reg.eventos.push({ tipo: 'envelopes', ...envelopes() });
  await cena(id, { palco: palcoPorta(), fundo: 'fundo-mapa-ceu' });
}
Som.tocar = (function (orig) { return function (n, v) { return orig.call(Som, n === 'misericordia_trilha' ? 'trilha/misericordia' : n, v); }; })(Som.tocar);

function relatorio(s) {
  s = s || S;
  const d = s.reg.decisoes;
  const media = k => d.length ? d.reduce((a, x) => a + (x[k] || 0), 0) / d.length : 0;
  const json = { versao: 'v1', face: s.face, voltasAntes: s.voltas, iniciais: s.iniciais, fim: s.fim, escolha: s.escolha,
    compras: (s.acoes || []).filter(a => a.t === 'comprar'), decisoes: d, cenas: s.reg.cenas, eventos: s.reg.eventos, inicio: s.reg.inicio, gerado: new Date().toISOString() };
  const linhas = [
    'Nova Vida · relatório local (nada foi enviado)',
    `Fim: ${s.fim ? (s.fim.tipo === 'derrota' ? 'derrota · ' + s.fim.motivo : s.fim.final + ' · ' + (s.escolha || '')) : 'partida em curso'}`,
    `Face: ${FACE_TXT[s.face]} · voltas anteriores: ${s.voltas}`,
    `Decisões: ${d.length} · média ${fmt(media('pontos'))} pontos · faltas ${d.reduce((a, x) => a + x.faltas, 0)}`,
    `Tempo médio até a 1ª seleção: ${fmt(d.filter(x => x.tPrimeiraSelecao != null).reduce((a, x) => a + x.tPrimeiraSelecao, 0) / Math.max(1, d.filter(x => x.tPrimeiraSelecao != null).length))} s · até confirmar: ${fmt(media('tConfirmar'))} s`,
    `Reviu a ficha: ${d.filter(x => x.reviuFicha).length} vezes · tempo esgotado: ${d.filter(x => x.casa === 'Extermínio').length}`,
    `Cenas vistas: ${s.reg.cenas.map(c => `${c.id} (${fmt(c.ms / 1000)} s)`).join(', ')}`,
    '', 'JSON:', JSON.stringify(json)
  ];
  return linhas.join('\n');
}
function mostrarRelatorio(txt, voltar) {
  if (!txt) { toast('Ainda não há relatório.'); return; }
  folha(`<h2>Relatório</h2><p>Copie e envie para quem está testando. Nada sai do aparelho sozinho.</p>
    <textarea class="relatorio" id="txt" readonly>${esc(txt)}</textarea>
    <div class="botoes"><button class="prim" id="copiar">Copiar relatório</button><button class="leve" id="fechar">Fechar</button></div>`);
  const v = document.getElementById('veu');
  quando('#copiar', () => {
    const ta = v.querySelector('#txt');
    const ok = () => toast('Relatório copiado.');
    const manual = () => { ta.focus(); ta.select(); try { document.execCommand('copy') ? ok() : toast('Selecione o texto e copie.'); } catch (e) { toast('Selecione o texto e copie.'); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, manual); else manual();
  }, v);
  quando('#fechar', () => { fecharFolha(); if (voltar) voltar(); }, v);
}
function encerrar() {
  const txt = relatorio(S);
  LS.set('relatorio', txt);
  LS.del('partida');
  const e = est();
  const media = e.livro.length ? e.livro.reduce((s, r) => s + r.pontos, 0) / e.livro.length : 0;
  const derrota = S.fim.tipo === 'derrota';
  tela(`<div class="texto ${derrota ? 'escuro' : ''}">
    <h2>${derrota ? 'Mais uma volta' : 'Fim da versão de teste'}</h2>
    ${derrota ? `<p>${e.derrota === 'Lotação' ? 'Não havia vaga, Nova chance nem moeda para outra casa.' : 'Nove faltas. Terceiro aviso.'} A mesa ganhou um risco. Na próxima partida ele estará lá.</p>`
      : `<p>Resultado: ${esc(mesa.final())}. Escolha: ${esc({ aceitar: 'aceitar o julgamento', nova_chance: 'Nova chance', justica: 'justiça para todos', misericordia: 'misericórdia' }[S.escolha] || '')}.</p>`}
    <div class="cartao">Decisões: ${e.livro.length} de ${TOTAL}<br>Média: ${fmt(media)} pontos<br>Faltas: ${e.faltas} de 9<br>Casas: ${possuidas().length} de 14</div>
    <div class="rodape"><button class="prim" id="rel">Copiar relatório</button><button id="menu">Voltar ao menu</button></div></div>`, derrota ? 'escuro' : '');
  quando('#rel', () => mostrarRelatorio(txt));
  quando('#menu', menu);
}

/* ganchos para o teste automático (somente leitura) */
window.__nv = {
  estado: () => mesa ? est() : null, almaAtual: () => S && S.idx < TOTAL ? S.fila[S.idx] : null,
  fila: () => S ? S.fila.slice() : [], face: () => S && S.face, moradores: () => mesa ? mesa.moradores() : [],
  vistas: () => S ? Object.assign({}, S.vistas) : {}, final: () => mesa ? mesa.final() : null,
  retrato: (q, o) => retrato(q, o), arte: () => [...ARTE.pronta]
};

ARTE.carregar();
menu();
})();
