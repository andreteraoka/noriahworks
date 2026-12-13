// Nova Vida 0.4 · regras do julgamento, sem dependências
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

// As duas tramas têm posições próprias. A sequência recebida é reproduzível
// quando o chamador fornece uma fonte aleatória com semente.
function campanha(almas,total=45,aleatorio=Math.random){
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
  principal.forEach((a,i)=>{fila[1+Math.round(i*(total-5)/13)]=a});
  fila[total-1]=mae;
  for(const fracao of [0.48,0.76]){
    let k=Math.floor(total*fracao);
    while(fila[k]) k++;
    fila[k]=memoria.pop();
  }
  return fila.map(a=>a||avulsas.pop());
}

function criarMesa(iniciais, total=45) {
  if (!Number.isInteger(total) || (total!==15 && (total<40 || total>45))) throw Error('Duração inválida');
  if (iniciais.length!==2 || new Set(iniciais).size!==2 ||
      iniciais.some(n=>!casas.some(c=>c.nome===n)) ||
      new Set(iniciais.map(n=>casas.find(c=>c.nome===n).lado)).size!==2) throw Error('Escolha uma casa celestial e uma infernal');
  const vagas = Object.fromEntries(iniciais.map(n=>[n,4]));
  const livro = [];
  // Quem mora onde (id → {id,destino,lado}). Só a interface consulta; não entra na pontuação.
  const casa = new Map();
  const movidas = new Set();
  let moedas=0, vidas=3, faltas=0;
  const estado=()=>({
    vagas:{...vagas}, moedas, vidas, faltas, avisos:Math.floor(faltas/3),
    derrota:faltas>=9 ? 'Terceiro aviso' :
      livro.length<total && !Object.values(vagas).some(Boolean) && !vidas && (moedas<8 || Object.keys(vagas).length===14) ? 'Lotação' : null,
    livro:livro.slice()
  });
  function comprar(nome) {
    if (livro.length>=total || estado().derrota || moedas<8 || Object.hasOwn(vagas,nome) || !casas.some(c=>c.nome===nome))
      throw Error('Compra indisponível');
    moedas-=8;
    vagas[nome]=4;
  }
  function decidir(alma, destino, segundos=0) {
    if (livro.length>=total || estado().derrota || livro.some(r=>r.id===alma.id)) throw Error('Julgamento indisponível');
    if (!Number.isFinite(segundos) || segundos<0) throw Error('Tempo inválido');
    if (segundos>=30) destino='Extermínio';
    else if (destino==='Extermínio') throw Error('Ainda há tempo');
    else if (destino==='Reencarnação' ? !vidas : !Object.hasOwn(vagas,destino) || !vagas[destino])
      throw Error('Sem vaga ou reencarnação');
    const r=Object.freeze(julgar(alma,destino));
    if (r.lado) { vagas[destino]--; casa.set(r.id,{id:r.id,destino,lado:r.lado}); }
    if (destino==='Reencarnação') vidas--;
    moedas+=r.moedas;
    faltas+=r.faltas;
    livro.push(r);
    return r;
  }
  function final() {
    if (estado().derrota) return estado().derrota;
    if (livro.length<total) return 'Em curso';
    const media=k=>livro.reduce((s,r)=>s+r[k],0)/livro.length;
    const mediaFit=media('pontos');
    if (mediaFit>=88 && livro.every(r=>r.pontos>=50)) return 'Nova Vida';
    return 'A sentença';
  }
  function moradores() {
    return [...casa.values()].map(m=>({...m, movida:movidas.has(m.id)}));
  }
  // Correção (decisões 6, 21–23 e 29): do inferno para o céu, uma vez por alma.
  // Desconta `custo` moedas (0 no Ato IV, informado pela interface), move a vaga
  // e não altera o livro, os pontos, as faltas nem a média.
  function corrigir(id, destino, custo=8) {
    if (estado().derrota) throw Error('Correção indisponível');
    if (!Number.isFinite(custo) || custo<0) throw Error('Custo inválido');
    const m=casa.get(id);
    if (!m) throw Error('Essa alma não mora em nenhuma casa');
    if (movidas.has(id)) throw Error('Isso não se compra. Essa alma já foi movida');
    const alvo=casas.find(c=>c.nome===destino);
    if (!alvo) throw Error('Destino desconhecido');
    if (alvo.lado===m.lado) throw Error('Trocar de quarto não muda a viagem');
    if (alvo.lado!=='Céu') throw Error('Isso não se compra. Só se move do inferno para o céu');
    if (!Object.hasOwn(vagas,destino) || !vagas[destino]) throw Error('Sem vaga nessa casa');
    if (moedas<custo) throw Error('Moedas insuficientes');
    moedas-=custo;
    vagas[m.destino]++;
    vagas[destino]--;
    casa.set(id,{id,destino,lado:alvo.lado});
    movidas.add(id);
    return {id,de:m.destino,para:destino,custo};
  }
  // Evento de grupo (proposta de docs/preproducao.md, versão simples): ocupa vagas do céu
  // sem entrar no livro. O vale só paga obra (uma casa do céu, 8) e a sobra se perde.
  function acolher(ids, destinos, obra=null, vale=0) {
    if (livro.length>=total || estado().derrota) throw Error('Acolhida indisponível');
    if (!ids.length || ids.length!==destinos.length || new Set(ids).size!==ids.length || ids.some(i=>casa.has(i)))
      throw Error('Grupo inválido');
    const novas={...vagas};
    if (obra) {
      const c=casas.find(x=>x.nome===obra);
      if (!c || c.lado!=='Céu' || Object.hasOwn(vagas,obra)) throw Error('Obra indisponível');
      if (vale<8) throw Error('Vale insuficiente');
      novas[obra]=4;
    }
    for (const d of destinos) {
      const c=casas.find(x=>x.nome===d);
      if (!c || c.lado!=='Céu') throw Error('Só casas do céu');
      if (!novas[d]) throw Error('Sem vaga para todos');
      novas[d]--;
    }
    Object.assign(vagas,novas);
    ids.forEach((id,i)=>casa.set(id,{id,destino:destinos[i],lado:'Céu',grupo:true}));
    return {obra, sobra:vale-(obra?8:0)};
  }
  return {estado,comprar,decidir,final,ficha,moradores,corrigir,acolher};
}
if(typeof module!=='undefined')module.exports={casas,pares,ficha,julgar,criarMesa,campanha};
