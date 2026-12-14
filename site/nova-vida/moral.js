// Nova Vida 0.7 · regras do julgamento, sem dependências
const casas = [
  {
    "lado": "Céu",
    "nome": "Jardim dos Pequenos",
    "principal": "Humildade",
    "afinidades": [
      "Generosidade",
      "Paciência"
    ]
  },
  {
    "lado": "Céu",
    "nome": "Palácio das Mãos Abertas",
    "principal": "Generosidade",
    "afinidades": [
      "Humildade",
      "Bondade"
    ]
  },
  {
    "lado": "Céu",
    "nome": "Lago dos Cristais",
    "principal": "Castidade",
    "afinidades": [
      "Temperança",
      "Humildade"
    ]
  },
  {
    "lado": "Céu",
    "nome": "Pomar da Aurora",
    "principal": "Bondade",
    "afinidades": [
      "Generosidade",
      "Paciência"
    ]
  },
  {
    "lado": "Céu",
    "nome": "Mosteiro da Serenidade",
    "principal": "Temperança",
    "afinidades": [
      "Castidade",
      "Diligência"
    ]
  },
  {
    "lado": "Céu",
    "nome": "Vale do Silêncio",
    "principal": "Paciência",
    "afinidades": [
      "Temperança",
      "Bondade"
    ]
  },
  {
    "lado": "Céu",
    "nome": "Oficina das Estrelas",
    "principal": "Diligência",
    "afinidades": [
      "Paciência",
      "Generosidade"
    ]
  },
  {
    "lado": "Inferno",
    "nome": "Torre dos Espelhos",
    "principal": "Soberba",
    "afinidades": [
      "Inveja",
      "Ira"
    ]
  },
  {
    "lado": "Inferno",
    "nome": "Cofre sem Fundo",
    "principal": "Avareza",
    "afinidades": [
      "Soberba",
      "Inveja"
    ]
  },
  {
    "lado": "Inferno",
    "nome": "Salão dos Desejos",
    "principal": "Luxúria",
    "afinidades": [
      "Gula",
      "Soberba"
    ]
  },
  {
    "lado": "Inferno",
    "nome": "Jardim dos Olhos",
    "principal": "Inveja",
    "afinidades": [
      "Avareza",
      "Ira"
    ]
  },
  {
    "lado": "Inferno",
    "nome": "Banquete Eterno",
    "principal": "Gula",
    "afinidades": [
      "Luxúria",
      "Preguiça"
    ]
  },
  {
    "lado": "Inferno",
    "nome": "Fornalha dos Gritos",
    "principal": "Ira",
    "afinidades": [
      "Soberba",
      "Inveja"
    ]
  },
  {
    "lado": "Inferno",
    "nome": "Pântano do Amanhã",
    "principal": "Preguiça",
    "afinidades": [
      "Gula",
      "Avareza"
    ]
  }
];

const pares=casas.slice(0,7).map((c,i)=>[c.principal,casas[i+7].principal]);
function ficha({id,nome,idade,grupo,historia,atributos}) {
  return {id,nome,idade,grupo,historia,atributos:{...atributos}};
}
function julgar(alma,destino) {
  const base={id:alma.id,destino};
  if(destino==='Reencarnação')return {...base,moedas:0,faltas:0,pontos:80};
  if(destino==='Extermínio')return {...base,moedas:0,faltas:2,pontos:0};
  const casa=casas.find(c=>c.nome===destino);
  if(!casa)throw Error('Destino desconhecido');
  const a=alma.atributos;
  const [p,q]=casa.afinidades;
  const afinidade=(2*a[casa.principal]+a[p]+a[q])/4;
  const moedas=afinidade>=4?3:afinidade>=3?2:afinidade>=2.5?1:0;
  return {...base,lado:casa.lado,afinidade,moedas,faltas:moedas?0:1,pontos:[0,50,85,100][moedas]};
}

// Variação por partida (decisão do autor, 0.6): as avulsas mudam até três barras em ±1,
// sorteadas uma única vez ao montar a fila. Âncoras nunca mudam: valores 1 e 5 e as três
// barras mais distantes de 3. Nada vira 1 ou 5. Se a faixa de moedas da melhor casa mudar,
// a variação é desfeita. Principais e memórias ficam fixas (o mistério depende delas).
// 0.7 (revisão editorial): virtude e pecado do mesmo par nunca ficam ambos em 4 ou mais, e a
// variação também é desfeita se a melhor casa mudar de lado (céu ↔ inferno).
function melhorFaixa(alma){return Math.max(...casas.map(c=>julgar(alma,c.nome).moedas))}
function ladosMelhores(alma){
  const r=casas.map(c=>[c.lado,julgar(alma,c.nome).afinidade]),m=Math.max(...r.map(x=>x[1]));
  return new Set(r.filter(x=>x[1]===m).map(x=>x[0]));
}
function variar(alma,aleatorio=Math.random){
  if(alma.tipo!=='avulsa'||alma.dificil)return alma;   // 1.5.2: as almas difíceis ficam fixas (a virada vale 35 pontos)
  const at={...alma.atributos},ks=pares.flat();
  const ancoras=new Set([...ks.filter(k=>at[k]===1||at[k]===5),
    ...[...ks].sort((x,y)=>Math.abs(at[y]-3)-Math.abs(at[x]-3)).slice(0,3)]);
  const livres=ks.filter(k=>!ancoras.has(k));
  for(let i=livres.length-1;i>0;i--){const j=Math.floor(aleatorio()*(i+1));[livres[i],livres[j]]=[livres[j],livres[i]]}
  let n=0;
  for(const k of livres){
    if(n===3)break;
    const v=at[k]+(aleatorio()<.5?-1:1);
    const par=pares.find(q=>q.includes(k)),outro=par[0]===k?par[1]:par[0];
    if(v>=2&&v<=4&&!(v>=4&&at[outro]>=4)){at[k]=v;n++}
  }
  const nova={...alma,atributos:at,variada:n>0};
  const antes=ladosMelhores(alma);
  return melhorFaixa(nova)===melhorFaixa(alma)&&[...ladosMelhores(nova)].some(l=>antes.has(l))?nova:alma;
}

// As duas tramas têm posições próprias. A sequência recebida é reproduzível
// quando o chamador fornece uma fonte aleatória com semente.
function campanha(almas,total=45,aleatorio=Math.random,opcoes={}){
  if(!Number.isInteger(total)||total<40||total>45)throw Error('Duração inválida');
  const sortear=lista=>{
    const a=lista.slice();
    for(let i=a.length-1;i>0;i--){
      const j=Math.floor(aleatorio()*(i+1));
      [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  };
  const fila=Array(total).fill(null);
  const principal=almas.filter(a=>a.tipo==='principal').sort((a,b)=>a.parte-b.parte);
  const avulsas=sortear(almas.filter(a=>a.tipo==='avulsa'));
  const memoria=sortear(almas.filter(a=>a.tipo==='memória'&&a.id!=='08.02'));
  const mae=almas.find(a=>a.id==='08.02');
  if(principal.length!==14||avulsas.length<total-17||memoria.length<2||!mae)throw Error('Elenco incompleto');
  // 1.2: Davi (parte 1) abre a fila, e o guia da primeira alma acontece sobre "Faltavam onze segundos".
  principal.forEach((a,i)=>{fila[Math.round(i*(total-5)/13)]=a});
  fila[total-1]=mae;
  for(const fracao of [0.48,0.76]){
    let k=Math.floor(total*fracao);
    while(fila[k]) k++;
    fila[k]=memoria.pop();
  }
  const pronta=fila.map(a=>a||avulsas.pop()).map(a=>variar(a,aleatorio));
  // 1.5.2: quem joga de novo não começa sempre por Davi. Ele troca de lugar com uma avulsa do dia 1 (posição 1 a 4).
  const k=opcoes.daviEm;
  if(Number.isInteger(k)&&k>0&&k<5){
    const j=[k,1,2,3,4].find(i=>pronta[i].tipo==='avulsa');
    if(j)[pronta[0],pronta[j]]=[pronta[j],pronta[0]];
  }
  return pronta;
}

// Números da economia. Alterar aqui e registrar a mudança em docs/sistemas.md.
// 0.7: preço 8 → 6 depois das fichas revistas. 1.5: preço 7 com as trilhas, a ampulheta (+15 s por 8 moedas) e o Arquivo (docs/balanceamento.md).
// 1.6: o bom final pede média 84 e perdoa uma mancha (uma decisão abaixo de 50). Era 88 e nenhuma mancha até a 1.5.2.
const ECONOMIA=Object.freeze({vagas:7,preco:6,vidas:3,prazo:30,ampulheta:8,extra:15,correcao:8,meta:84,manchas:1});
// 1.5: as chaves vêm em duas trilhas, uma por lado, sempre na mesma ordem (Editor e Gamer, docs/qa/).
// A casa já comprada (ou escolhida no começo) sai da fila. A ordem não mexe na fórmula: só no que a loja oferece.
const TRILHAS=Object.freeze({
  'Céu':['Oficina das Estrelas','Pomar da Aurora','Vale do Silêncio','Mosteiro da Serenidade','Palácio das Mãos Abertas','Lago dos Cristais','Jardim dos Pequenos'],
  'Inferno':['Torre dos Espelhos','Cofre sem Fundo','Fornalha dos Gritos','Jardim dos Olhos','Pântano do Amanhã','Banquete Eterno','Salão dos Desejos'],
});
function criarMesa(iniciais, total=45, economia=ECONOMIA) {
  const E={...ECONOMIA,...economia};
  if (!Number.isInteger(total) || (total!==15 && (total<40 || total>45))) throw Error('Duração inválida');
  if (iniciais.length!==2 || new Set(iniciais).size!==2 ||
      iniciais.some(n=>!casas.some(c=>c.nome===n)) ||
      new Set(iniciais.map(n=>casas.find(c=>c.nome===n).lado)).size!==2) throw Error('Escolha uma casa celestial e uma infernal');
  const vagas = Object.fromEntries(iniciais.map(n=>[n,E.vagas]));
  const livro = [];
  // 1.6: quem mora onde (id → {id,destino,lado}). Só a interface consulta; não entra na pontuação.
  const moradia = new Map(), movidas = new Set();
  let moedas=0, vidas=E.vidas, faltas=0;
  const estado=()=>({
    vagas:{...vagas}, moedas, vidas, faltas, avisos:Math.floor(faltas/3),
    derrota:faltas>=9 ? 'Terceiro aviso' :
      livro.length<total && !Object.values(vagas).some(Boolean) && !vidas && (moedas<E.preco || Object.keys(vagas).length===14) ? 'Lotação' : null,
    livro:livro.slice()
  });
  function comprar(nome) {
    if (livro.length>=total || estado().derrota || moedas<E.preco || Object.hasOwn(vagas,nome) || !casas.some(c=>c.nome===nome))
      throw Error('Compra indisponível');
    moedas-=E.preco;
    vagas[nome]=E.vagas;
  }
  // 1.5: a ampulheta de Caronte compra mais tempo para a alma da vez. Quem decide passa 'extra' (segundos a mais).
  function ampulheta() {
    if (livro.length>=total || estado().derrota || moedas<E.ampulheta) throw Error('Ampulheta indisponível');
    moedas-=E.ampulheta;
  }
  // 1.5: as moedas que sobram podem pagar envelopes do Arquivo de Caronte. Só texto: nada muda no livro.
  function gastar(n) {
    if (!(n>0) || moedas<n) throw Error('Moedas insuficientes');
    moedas-=n;
  }
  const proxima=(lado)=>TRILHAS[lado].find(n=>!Object.hasOwn(vagas,n))||null;
  function decidir(alma, destino, segundos=0, extra=0) {
    if (livro.length>=total || estado().derrota || livro.some(r=>r.id===alma.id)) throw Error('Julgamento indisponível');
    if (!Number.isFinite(segundos) || segundos<0) throw Error('Tempo inválido');
    if (segundos>=E.prazo+extra) destino='Extermínio';
    else if (destino==='Extermínio') throw Error('Ainda há tempo');
    else if (destino==='Reencarnação' ? !vidas : !Object.hasOwn(vagas,destino) || !vagas[destino])
      throw Error('Sem vaga ou reencarnação');
    const r=Object.freeze(julgar(alma,destino));
    if (r.lado) { vagas[destino]--; moradia.set(r.id,{id:r.id,destino,lado:r.lado}); }
    if (destino==='Reencarnação') vidas--;
    moedas+=r.moedas;
    faltas+=r.faltas;
    livro.push(r);
    return r;
  }
  // 1.0 · cartas surpresa entre os dias. Nenhuma mexe na fórmula da afinidade nem nas faixas de moedas.
  const ampliadas=new Set();
  function carta(op, arg={}) {
    if (livro.length>=total || estado().derrota) throw Error('Carta indisponível');
    if (op==='moedas') { moedas+=arg.n; return; }
    if (op==='vida') { vidas+=1; return; }
    if (op==='perdao') { if (!faltas) throw Error('Sem faltas'); faltas-=1; return; }
    if (op==='ampliar') {          // +2 vagas, uma vez por casa
      if (!Object.hasOwn(vagas,arg.casa) || ampliadas.has(arg.casa)) throw Error('Obra indisponível');
      ampliadas.add(arg.casa); vagas[arg.casa]+=2; return;
    }
    if (op==='casa') {             // casa paga pelo vale do grupo (o vale não entra no saldo)
      if (Object.hasOwn(vagas,arg.casa) || !casas.some(c=>c.nome===arg.casa)) throw Error('Casa indisponível');
      vagas[arg.casa]=E.vagas; return;
    }
    if (op==='acolher') {          // um grupo ocupa vagas sem passar pelo livro: sem pontos, moedas ou faltas
      if (!Object.hasOwn(vagas,arg.casa) || vagas[arg.casa]<arg.n) throw Error('Sem vagas para o grupo');
      vagas[arg.casa]-=arg.n; return;
    }
    throw Error('Carta desconhecida');
  }
  const foiAmpliada=nome=>ampliadas.has(nome);
  // 1.6 · correção com Caronte (cânone, decisões 6, 21–23 e 29): do inferno para o céu, uma vez por alma.
  // Desconta `custo` moedas (a interface passa 0 no fim da fila), move a vaga e não muda o livro,
  // os pontos, as faltas nem a média.
  const moradores=()=>[...moradia.values()].map(m=>({...m,movida:movidas.has(m.id)}));
  function corrigir(id, destino, custo=E.correcao) {
    if (estado().derrota) throw Error('Correção indisponível');
    if (!Number.isFinite(custo) || custo<0) throw Error('Custo inválido');
    const m=moradia.get(id);
    if (!m) throw Error('Essa alma não mora em nenhuma casa');
    if (movidas.has(id)) throw Error('Isso não se compra. Essa alma já foi movida');
    const alvo=casas.find(c=>c.nome===destino);
    if (!alvo) throw Error('Destino desconhecido');
    if (alvo.lado===m.lado) throw Error('Trocar de quarto não muda a viagem');
    if (alvo.lado!=='Céu') throw Error('Isso não se compra. Só se move do inferno para o céu');
    if (!Object.hasOwn(vagas,destino) || !vagas[destino]) throw Error('Sem vaga nessa casa');
    if (moedas<custo) throw Error('Moedas insuficientes');
    moedas-=custo; vagas[m.destino]++; vagas[destino]--;
    moradia.set(id,{id,destino,lado:alvo.lado}); movidas.add(id);
    return {id,de:m.destino,para:destino,custo};
  }
  function final() {
    if (estado().derrota) return estado().derrota;
    if (livro.length<total) return 'Em curso';
    const media=k=>livro.reduce((s,r)=>s+r[k],0)/livro.length;
    const mediaFit=media('pontos');
    if (mediaFit>=E.meta && livro.filter(r=>r.pontos<50).length<=E.manchas) return 'Nova Vida';
    return 'A sentença';
  }
  return {estado,comprar,decidir,final,ficha,carta,foiAmpliada,ampulheta,gastar,proxima,moradores,corrigir,economia:E};
}
if(typeof module!=='undefined')module.exports={casas,pares,ficha,julgar,criarMesa,campanha,variar,ECONOMIA,TRILHAS};
if(typeof window!=='undefined')window.Moral={casas,pares,ficha,julgar,criarMesa,campanha,variar,ECONOMIA,TRILHAS};
