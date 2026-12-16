// Nova Vida · textos de cena da versão 0.8 (revisões editoriais de 11/12/2026).
// Fonte: docs/narrativa.md e docs/almas/campanha.md. Frases marcadas com "proposta"
// foram escritas para a v1 e devem ser revistas pelo autor.
window.ROTEIRO = {
  aviso: 'Esta história fala de morte, perda e escolhas difíceis. Você pode fazer uma pausa entre os casos.',

  // 1.2 · Agente Escritor (aprovado pelo autor em 11/12/2026)
  abertura: [
    {
      "quem": "",
      "fundo": "cozinha",
      "fala": "Escuro. Cheiro de feijão no fogo. Uma voz de mulher, de longe: “O prato está na mesa. Você vem?”"
    },
    {
      "quem": "marechal",
      "fundo": "sala",
      "fala": "Finalmente acordou. O senhor vai cuidar das almas da Terceira Pedra."
    },
    {
      "quem": "demiurgo",
      "fala": "Alguém estava me chamando. Uma mulher. Quem era?"
    },
    {
      "quem": "marechal",
      "fala": "Aqui, ninguém chama o senhor. O senhor é que chama. Uma alma por vez, trinta segundos cada."
    },
    {
      "quem": "marechal",
      "objeto": "caco-azul",
      "fala": "A mesa balança. Calce o pé com isto. Chegou junto com o senhor. De onde, não me pergunte."
    },
    {
      "quem": "demiurgo",
      "objeto": "caco-azul",
      "fala": "Um caco de louça azul. Quem guardaria um prato quebrado?"
    },
    {
      "quem": "marechal",
      "objeto": "livro",
      "fala": "Na gaveta há uma ficha com o seu nome. Ela abre depois da última alma. A régua que o senhor usar nesta mesa vai medir o senhor."
    },
    {
      "quem": "demiurgo",
      "fala": "E se eu errar?"
    },
    {
      "quem": "marechal",
      "fala": "Vamos contar. É para isso que serve o livro."
    },
    {
      "quem": "caronte",
      "fala": "Carta para o senhor! Duas chaves: uma casa no céu e uma no inferno. O senhor escolhe. Eu só entrego."
    }
  ],

  tutorial: [
    { quem: 'marechal', fala: 'Leia o relato e as barras. Toque numa casa com vaga e carimbe. Cada casa recebe {vagas} almas.' },
    { quem: 'marechal', objeto: 'ampulheta', fala: 'O senhor tem 30 segundos. Se o tempo acabar, a alma sai da sua lembrança e eu anoto duas faltas. Nove faltas e o senhor sai da mesa.' },
    { quem: 'caronte', fala: 'Cada casa lê três barras. A principal vale o dobro. Combinou, rende moedas. Não combinou, é falta.' },
    { quem: 'caronte', objeto: 'chave', fala: 'Na dúvida, “Nova chance” manda a alma tentar de novo. Três por partida. Com {preco} moedas, eu trago a chave de outra casa.' },
  ],

  avisos: {
    1: 'Primeiro aviso. Três faltas. O senhor esquece. O livro, não.',
    2: 'Segundo aviso. Mais três faltas e o livro fecha.',
    3: 'Nove faltas. Pode soltar o carimbo.',
  },

  derrota: {
    'Terceiro aviso': { quem: 'marechal', fala: 'A cadeira fica vazia. Até o senhor acordar de novo.' },
    'Lotação': { quem: 'caronte', fala: 'Sem vaga e sem chave, a fila parou. Sinto muito. Recolho o carimbo, sem taxa.' },
  },

  memorias: {
    '08.01': 'Um dos meninos no quintal era eu. Vi o flash pela janela.',
    '08.03': 'Ela errava sempre a mesma nota. Eu marcava o compasso com a colher.',
    '08.04': 'Ele levou dois guarda-chuvas quando foi me buscar.',
    '08.05': 'Todo mundo riu. Eu também. Na mesa da família, uma cadeira ficou vazia. Eu não mandei o convite.',
    '08.06': 'Ela pôs duas passagens no bolso da mala. Eu não perguntei pela segunda.',
    '08.07': 'Meu primo ainda guarda uma cama livre na pensão.',
    '08.08': 'Aquela mala era minha. A costura torta no forro fui eu que fiz, na primeira noite fora de casa.',
    '08.09': 'A enfermeira me ligou naquela noite. Eu vi o nome na tela e não atendi.',
    '08.10': 'Ele levou a mesa que eu queria. Eu nunca pedi. Fiquei anos com raiva dele por causa de uma mesa que balança.',
  },

  // proposta: profissão, frase dita em vida, morte. Ver docs/almas/campanha.md
  passados: {
    Pastor: { frase: 'Quem quer perdão pede em voz alta.', morte: 'Morreu na estrada, depois de adiar uma visita. A última mensagem no telefone começava com “Se der tempo”.',
      Rigidez: 'Recusou uma visita porque a pessoa não pediu desculpas em público.',
      Vaidade: 'Cortou da fita a confissão de um fiel para o sermão ficar mais bonito.',
      Indiferença: 'Mandou retirar da lista de alimentos quem não contribuía.',
      // 1.2.1: a mesma escolha em primeira pessoa, só para a ficha da troca de cadeira (Escritor).
      eu: {Rigidez: 'Recusei uma visita porque a pessoa não me pediu desculpas em público.', Vaidade: 'Cortei da fita a confissão de um fiel para o sermão ficar mais bonito.', Indiferença: 'Tirei da lista de alimentos quem não contribuía.'},
      morri: 'Morri na estrada, com pressa, a caminho de uma visita que adiei demais.' },
    Juiz: { frase: 'Prazo é prazo.', morte: 'Sofreu um infarto numa homenagem. Quem pediu ajuda foi alguém que ele nunca quis ouvir no tribunal.',
      Rigidez: 'Recusou um documento recebido doze minutos depois do prazo.',
      Vaidade: 'Leu a sentença para a imprensa antes de ouvir a defesa.',
      Indiferença: 'Mandou famílias saírem de casa sem perguntar se tinham para onde ir.',
      eu: {Rigidez: 'Recusei um documento que chegou doze minutos depois do prazo.', Vaidade: 'Li a sentença para a imprensa antes de ouvir a defesa.', Indiferença: 'Mandei famílias saírem de casa sem perguntar se tinham para onde ir.'},
      morri: 'Tive um infarto numa festa em minha homenagem.' },
    Árbitro: { frase: 'Apito dado não volta.', morte: 'Passou mal numa partida beneficente. Um antigo reserva parou o jogo para chamar ajuda.',
      Rigidez: 'Expulsou o garoto que saiu do campo para abraçar o pai.',
      Vaidade: 'Pediu ao telão que repetisse seu gesto enquanto um atleta chorava.',
      Indiferença: 'Deixou o reserva fora da foto oficial e pediu que ele tirasse a foto.',
      eu: {Rigidez: 'Expulsei o garoto que saiu do campo para abraçar o pai.', Vaidade: 'Pedi ao telão que repetisse meu gesto enquanto um atleta chorava.', Indiferença: 'Deixei o reserva fora da foto oficial. E pedi que ele tirasse a foto.'},
      morri: 'Passei mal num jogo beneficente.' },
  },

  // 1.2 · Agente Escritor (aprovado pelo autor em 11/12/2026)
  epilogo: {
    "contagem": "Para o registro: {ceu} no céu, {inferno} no inferno, {vida} com nova chance, {nada} no nada. Os carimbos foram seus. O silêncio também. Nenhum recurso: não havia formulário.",
    "relogioArcanjo": "Três barras, e a principal vale o dobro. Foi com ela que você carimbou. Quando a ficha abrir, o relógio começa.",
    "comCondenacao": "Mandei {nome} {para_casa} com esta régua. Hoje a mesma régua desceu em mim.",
    "comCondenacaoOutra": "Mandei {nome} {para_casa} sem perguntar nada. Hoje pus a minha ficha no mesmo relógio. Foi a primeira vez.",
    "semCondenacao": "Não mandei nenhum desconhecido para o inferno. Mesmo assim, passei a vida achando que só os outros falhavam.",
    "comCondenacaoCeu": "Eu me carimbei no céu. Mandei {nome} {para_casa} com esta régua. A régua lê barras. Não pergunta nada.",
    "semCondenacaoCeu": "Eu me carimbei no céu. Mas passei a vida achando que só os outros falhavam.",
    "porque": "Sabe por que ela disse que a casa estava cheia? Para ouvir você pedir para ficar. O prato continuou na mesa.",
    "esquecimento": "Você esqueceu quem era para se ler como leu os outros. Por isso, gente da sua rua. E a mesa dela.",
    "epifania": "A cidade julgou Bia por uma foto. Eu julguei minha mãe por uma frase. Passei a vida julgando do lado de fora da porta.",
    "epifaniaSemCaderno": "A cidade julgou Bia por uma foto. Eu também. E julguei minha mãe por uma frase. Passei a vida julgando do lado de fora da porta.",
    "epifaniaMediano": "Por que a cozinha dela veio parar nesta mesa? Tem uma peça que eu ainda não sei ler.",
    "escolha": "Não há verso. O carimbo está na sua mão. O que você escolhe?",
    "maeNaFolha": {
      "casa": "Mandou a própria mãe {para_casa} em menos de trinta segundos. Ela esperou por ele muito mais que isso.",
      "reencarnacao": "Deu à própria mãe uma nova chance. Nessa, ninguém fica esperando por ele.",
      "exterminio": "Deixou a própria mãe esperar até o relógio acabar. De novo."
    },
    "mae": "Deixou a mãe esperar com um prato na mesa, noite após noite. Bateu uma vez, com a mala, e foi embora no primeiro não."
  },

  // 1.2 · Agente Escritor (aprovado pelo autor em 11/12/2026)
  finais: {
    "aceitar": {
      "titulo": "O julgamento",
      "texto": "O Arcanjo fecha o livro com uma ficha a mais. O carimbo na ficha é o dele. Para onde a porta leva, o livro não diz. Na sala vazia, a mesa da cozinha balança sem calço. Desta vez, ele não foi embora em um segundo. Ficou até o fim."
    },
    // 1.6.18: aceitar com o próprio carimbo no inferno. O quadro desce; o texto diz para onde.
    "aceitarInferno": {
      "titulo": "O julgamento",
      "texto": "O Arcanjo fecha o livro com uma ficha a mais. O carimbo na ficha é o dele: {a_casa}. Ele desce sem pedir exceção, com a mesma medida que usou nos outros. Se a porta lá de baixo abre um dia, o livro não diz. Na sala vazia, a mesa da cozinha balança sem calço."
    },
    "reencarnar": {
      "titulo": "Nova chance",
      "texto": "Ninguém nessa casa sabe quem ele foi. Nem ele. Da cozinha, uma voz chama: “O prato está na mesa. Você vem?” Desta vez, ele vem na primeira chamada."
    },
    "todos": {
      "titulo": "Justiça para todos",
      "texto": "Do outro lado da porta, uma mesa comprida. Cabem todos. Ele puxa uma cadeira e, antes de sentar, pergunta: “Me conte o que aconteceu.” Foi a primeira vez que perguntou antes. Só um lugar ficou sem nome: o dele."
    },
    "misericordia": {
      "titulo": "Misericórdia",
      "texto": "O carimbo ficou na mesa, sem tinta. Ele não pediu nada para si que não tivesse pedido para os outros. Atrás da porta, uma luz de outra cor. Na cozinha de alguém, um prato está posto."
    },
    "nada": {
      "titulo": "O nada",
      "texto": "Ele esperou uma palavra que não veio. Era a vez dele de falar. Na cozinha, o prato continua na mesa."
    }
  },

  // Frases do resultado (revisão editorial 0.6). {nome}, {no_casa} = "no Pomar da Aurora", {a_casa} = "O Pomar da Aurora".
  resultados: {
    100: ['{nome} nem precisou perguntar onde ficava o quarto.', 'Carimbo limpo. {nome} entrou sem bater.', '{nome} parecia ter a chave desde sempre.',
          '{nome} entrou {no_casa} como quem volta para casa.', '{a_casa} parecia esperar por {nome} havia muito tempo.',
          '{nome} reconheceu o caminho antes de ver a porta.', 'Encaixe perfeito. {a_casa} abriu espaço sem ninguém pedir.'],
    85: ['Não é perfeito, mas {nome} já arrumou a cama.', '{nome} levou um tempo, mas se ajeitou {no_casa}.',
         '{nome} hesitou na porta, mas ficou {no_casa}.', 'Bom lugar. {nome} desfez a mala devagar.',
         '{nome} achou um canto seu {no_casa}.', 'Combina bem. {nome} ainda olha para trás, às vezes.'],
    50: ['{nome} ficou {no_casa}, mas não desfez a mala.', 'Serve. {nome} e a casa ainda não se entendem.',
         '{a_casa} aceitou {nome}. Os vizinhos estranharam.', 'Coube por pouco. {nome} dorme perto da porta.'],
    0: ['{nome} bateu na porta errada.', 'Ninguém {no_casa} entendeu por que {nome} chegou.',
        'Carimbo torto. {nome} não combina com esta casa.', '{a_casa} recebeu {nome} de má vontade.'],
    reencarnacao: ['{nome} passou pela porta a lápis sem olhar para trás.', 'Nova chance para {nome}. Sem lembrança, sem ficha.',
                   'A porta a lápis piscou. Em algum lugar, alguém começou de novo.', '{nome} ganhou uma página em branco.'],
    exterminio: ['O relógio bateu. O nome de {nome} se apagou antes do carimbo.', 'Ninguém escolheu. {nome} sumiu da sua lembrança. O livro anotou.',
                 '{nome} esperou uma palavra que não veio. A cadeira ficou vazia.', 'O relógio não esperou. Um nome a menos no livro.'],
    semVaga: ['Não havia porta aberta. {nome} foi sumindo no corredor.', 'Todas as casas cheias. {nome} se apagou na fila.'],
  },
  // 0.8 · reação logo depois do carimbo: quem fala diz a qualidade da decisão e o ganho em moedas.
  // 1.6 · antes de C07 o Velho ainda não apareceu: Caronte comenta as decisões de 50 pontos (Editor, revisão 1.6).
  reacoesAntesDoVelho: {50: ['Uma moeda. Coube, mas apertado.', 'Uma moeda. A barra que vale o dobro estava baixa.', 'Uma moeda só. Esta casa combinou pouco.', 'Passou raspando. Uma moeda.']},
  // 1.6.5: reação à ficha de Alzira. Caronte sabe de quem é; o jogador ainda não.
  reacaoAlzira: {100: 'Três moedas. Desta vez, sem piada.', 85: 'Duas moedas. Desta vez, sem piada.', 50: 'Uma moeda. Desta vez, sem piada.', 0: 'Nenhuma moeda, uma falta. Desta vez, sem piada.', reencarnacao: 'Nova chance. Desta vez, sem piada.'},
  reacoes: {
    // 1.6.13 (jogador indie): as piadas de papelada de Caronte ficam raras. Cada uma sai no máximo uma vez por
    // partida e, entre duas piadas, passam pelo menos quatro reações (`piadas`, ver reacao() em jogo.js).
    100: { quem: 'caronte', falas: ['Três moedas! Isso é que é encaixe.', 'Na mosca. Três moedas para a bolsa.', 'Casa certa, três moedas.', 'Três moedas. Combinou de verdade.'],
      piadas: ['Três moedas. Vou ter que fazer o recibo em três cópias.', 'Três moedas. Essa alma achou a porta sem pedir informação.', 'Três moedas. Se continuar assim, vou pedir aumento.'] },
    85: { quem: 'caronte', falas: ['Duas moedas. Bom encaixe.', 'Duas moedas para a bolsa. Combinou bem.', 'Duas moedas. Para três, a casa precisava combinar mais.'],
      piadas: ['Duas moedas. Hoje ninguém pede formulário de reclamação.', 'Duas moedas. Carimbo limpo, nenhuma rasura.'] },
    // 1.6.2: o Velho não conta moedas. Ele pergunta.
    50: { quem: 'senhor', falas: ['Coube. Mas caber é o mesmo que combinar?', 'Coube por pouco. O que dizia a barra que vale o dobro?', 'Não havia casa melhor? Ou não havia tempo?', 'Passou raspando. Qual barra pesou nessa conta?'] },
    0: { quem: 'marechal', falas: ['Erro. Nenhuma moeda e uma falta.', 'Casa errada para esta alma. Falta anotada.', 'Falta. Olhe a barra que vale o dobro antes de carimbar.', 'Carimbo errado. Uma falta no livro.'] },
    reencarnacao: { quem: 'caronte', falas: ['Nova chance dada. Nenhuma moeda, nenhuma falta.', 'Mais uma nova chance. Não rende moeda, mas não gasta vaga.', 'Nova chance usada. Sem moeda, sem falta. Agora sobra uma a menos.'] },
    exterminio: { quem: 'marechal', falas: ['Tempo esgotado. Duas faltas.', 'O relógio decidiu pelo senhor. Duas faltas.', 'Trinta segundos não esperam. Duas faltas.'] },
  },
  // Uma vez por partida cada, no lugar da reação comum (nunca depois de erro). No máximo uma a cada cinco almas.
  especiais: {
    primeiraCheia: { quem: 'caronte', fala: 'Esta casa encheu. Tenho chaves de outras casas, a {preco} moedas cada.' },
    tresSeguidas: { quem: 'marechal', fala: 'Três carimbos perfeitos seguidos. Não se acostume.' },
    rapida: { quem: 'senhor', fala: 'Menos de quatro segundos. Deu tempo de ler o nome?' },
    ultimoSegundo: { quem: 'marechal', fala: 'No limite. A ampulheta reparou.' },
    metade: { quem: 'caronte', fala: 'Metade da fila. O correio do além não fecha para almoço.' },
    mesmoGrupo: { quem: 'caronte', fala: 'Outra alma da mesma profissão. Vou abrir uma pasta só para eles.' },
  },
  // Quando as moedas chegam ao preço de uma casa.
  compra: ['Uma casa nova custa {preco} moedas, e o senhor já tem. Toque em “Comprar”, aqui no cartão.', 'Moedas suficientes para uma chave nova. Quer mais uma casa?', 'Já dá para outra casa: {preco} moedas. O recibo é por minha conta.'],
  // Caronte abre a gaveta da loja.
  loja: ['Chaves novas, recém-polidas. Escolha com calma.', 'Céu ou inferno? Para o recibo, tanto faz.', 'Cada chave abre uma casa com {vagas} vagas. Os vizinhos vêm de brinde.', 'O relógio espera aqui fora. Pode olhar à vontade.'],
  // 1.5 · trilhas de chaves, ampulheta, Arquivo de Caronte e as contas da folha (Editor, rodada 6; envelopes são proposta).
  lojaTrilhas: 'Duas filas de chaves: uma do céu, uma do inferno. O senhor escolhe o lado. A ordem vem de cima. Eu só cobro.',
  lojaSemChaves: 'As catorze chaves já são suas. As moedas ainda pagam a ampulheta e a mudança de casa de uma alma.',
  trilhaCompleta: {
    'Céu': 'As sete casas do céu já são suas. Só sobram chaves do inferno. Ou guarde as moedas, como fazem no Cofre sem Fundo.',
    'Inferno': 'As sete casas do inferno já são suas. Só sobram chaves do céu. Ou guarde as moedas. Lá embaixo, ninguém reclama.',
  },
  ampulhetaUsada: 'Caronte: “Areia do Vale do Silêncio. Lá, o tempo sobra. Aqui, eu cobro.” Mais {extra} segundos para esta alma.',
  // 1.5 · Editor, rodada 7 (docs/qa/editor-7-envelopes.md): barca, pressa do senhor, avenida e relógio. Nada entrega o caco, Alzira ou quem gritou.
  // 1.6.15 · Caronte claro: cada envelope conta um fato que se entende na primeira leitura. Saiu a bolsa (pista do caco).
  arquivo: {
    intro: 'Meu arquivo: coisas que eu vi e ouvi, lacradas e numeradas. Não mudam ponto nem casa. Só contam o que eu sei.',
    envelopes: [
      {titulo: 'Na travessia', texto: 'Antes de ser carteiro, eu levava almas de barca até aqui. Na travessia, ninguém dizia “eu errei”. Todos diziam “ele não me entendeu”. Em séculos de barca, ouvi um pedido de desculpa só. Foi para mim, por causa do troco.'},
      {titulo: 'A pressa do senhor', texto: 'O senhor também atravessou na minha barca. Perguntou três vezes quanto faltava. Olhava o relógio de pulso, de pulseira vinho. Não olhou o rio nenhuma vez. Bagagem, nenhuma. Pressa não paga taxa. Se pagasse, o senhor ficava devendo.'},
      {titulo: 'A pasta do acidente', texto: 'Com os anos, a barca levou muita gente da avenida do acidente, a dos onze segundos. Cada um contou a noite da batida de um jeito, e todos tinham certeza. Guardo as versões numa pasta só. Em várias, alguém grita “Parem!” antes da freada. Em nenhuma, essa pessoa tem nome.'},
      {titulo: 'O recibo do relógio', texto: 'Aqui, todo objeto tem recibo: a mesa, a cadeira, até a lâmpada que pisca. O relógio da parede, não. Alguém pediu esse relógio de trinta segundos. O Marechal diz que não é assunto meu. O Velho diz que é assunto de todos. Continuo procurando.'},
    ],
  },
  reciboMoedas: 'Guardou {n} moedas sem usar. Dava para morar no Cofre sem Fundo.',
  // 1.6.15 · cartão da mudança de casa sugerida por Caronte (antes montado em jogo.js). {nome}, {no_de}, {a_para}, {preco}.
  correcao: {
    fala: '{nome} está {no_de}, no inferno. {a_para}, no céu, tem vaga e combina mais com a ficha. Quer que eu leve para cima?',
    preco: 'A mudança custa {preco} moedas.',
    gratis: 'Desta vez, não cobro nada.',
    nota: 'A ficha e os pontos não mudam. Cada alma só muda uma vez.',
    mudar: 'Deixar subir',
    deixar: 'Manter no inferno',
  },
  // 1.6.15 · quem recusou uma mudança é medido pela mesma régua no fim (pedido do autor, 16/12): desce para a Torre dos
  // Espelhos, a casa da Soberba. Toca depois do próprio carimbo. {nome} = a última alma que ele deixou no inferno.
  // Fala o Arcanjo (já revelado), que trata o Julgador por “você”. É o fim de todos, medido pela mesma régua, não um final novo.
  recusa: [
    { quem: 'senhor', fala: 'Antes de fechar o livro, mais uma conta. Você deixou {nome} {no_casa}. Havia lugar no céu.' },
    { quem: 'demiurgo', fala: 'Eu podia. Só não quis.' },
    { quem: 'senhor', fala: 'Prender alguém lá embaixo, podendo soltar, foi soberba. Você se pôs acima de quem julgava.' },
    { rubrica: true, fala: 'O chão da sala vira escada. O Julgador desce até a Torre dos Espelhos, a casa de quem se achou melhor que os outros.' },
    { quem: 'senhor', fala: 'Você também é pecador, como todos. Foi medido como mediu. Nem mais, nem menos.' },
  ],
  recusaNaFolha: 'Podia deixar {nome} subir ao céu e não deixou. Por soberba, desceu para a Torre dos Espelhos.',
  // 1.6.15 · Caronte fala da vida quando as moedas sobram (todas as casas compradas). Uma por patamar, em ordem:
  // das moedas às barras, do carimbo à soberba de condenar, do esquecimento ao perdão, e por fim uma pista do anjo
  // da guarda, sem revelar. A 5ª toca no tema do autor (16/12): ele esqueceu quase tudo para aprender a perdoar.
  sabedoria: [
    'Já levei muita alma. Nenhuma chegou contando o que juntou. Todas contavam quem esperou por elas.',
    'As barras dizem quanto. Não dizem por quê. O porquê só aparece para quem pergunta.',
    'O carimbo diz onde a alma vai morar. Não diz quem ela foi.',
    'Quem condena depressa esquece que também erra. Aqui, todo mundo chegou devendo alguma coisa.',
    'Tem gente que precisa esquecer quase tudo para aprender a perdoar. Cobrar, qualquer um sabe.',
    'Quem cuida de verdade quase não aparece. Igual carteiro: a pessoa vê a carta, não quem trouxe.',
  ],
  sabedoriaPatamares: [10, 15, 20, 25, 30, 40],
  // 1.6.14 · destinos das moedas que sobram (pedido do autor, 15/12). Nas noites dos dias 3 e 4, Caronte mostra contas em
  // aberto de quem já passou pela mesa. A entrega é na casa onde o Julgador pôs a alma. Não rende ponto.
  contas: {
    intro: 'Gente que já passou pela mesa deixou contas sem pagar. Pagar não rende ponto. Mas eu sei o caminho até cada casa.',
    itens: {
      pizza: { alma: '01.01', preco: 6, titulo: 'A pizza de Davi', nota: 'Pela regra da pizzaria, se a entrega atrasasse, Davi pagava a pizza do próprio bolso.',
        entrega: 'Levei o recibo da pizza {ao_casa}, carimbado: “pago”. Davi ficou olhando o papel um tempão.', folha: 'Pagou a pizza de Davi.' },
      bicicleta: { alma: '01.09', preco: 10, titulo: 'A bicicleta de Rosa', nota: 'Ela vendeu a bicicleta amassada para pagar a fisioterapia da filha.',
        entrega: 'Deixei uma bicicleta nova na porta {da_casa}. Rosa não perguntou quem mandou. Disse só: “Desta vez, sem caixa na cesta.”', folha: 'Deu uma bicicleta a Rosa.' },
      prato: { alma: null, preco: 8, titulo: 'Um prato para a senhora do fim da fila', nota: 'Espera sentada, com as mãos no colo. Faz tempo que ninguém põe a mesa para ela.',
        entrega: 'Levei o prato até o fim da fila. A senhora segurou no colo. Disse que já tem um prato dela, colado. Este novo, ela guarda para visita.', folha: 'Mandou um prato novo para a senhora do fim da fila.' },
    },
    paga: 'Pagar',
    sair: 'Guardar as moedas',
    reserva: 'Se pagar, não sobra para a próxima chave.',
  },
  // 1.6.14 · o óbolo: depois da revelação, Caronte não cobra. É o Julgador quem dá. Com uma alma exterminada, o nome volta.
  obolo: {
    abre: 'Quando eu levava almas de barca, cada uma pagava uma moeda. Hoje não cobro nada. O senhor ainda tem {moedas}.',
    pergunta: 'Quem se apagou na fila não sumiu. Só sumiu da lembrança do senhor. Quer dar moedas para lembrar um nome?',
    dar: 'Dar {n} para lembrar um nome',
    lembra: '{nome}. Agora eu lembro: “{frase}”',
    aceita: 'Isso não foi pagamento. Foi um presente do senhor.',
    ninguem: 'Quando eu levava almas de barca, cada uma pagava uma moeda. A travessia do senhor está paga faz cem anos.',
    paraQue: 'E estas que sobraram? Servem para quê?',
    nada: 'Aqui, moeda não compra mais nada. Por isso agora ela serve para dar.',
    deixar: 'Deixar {moedas} na mesa, para quem sentar aqui depois',
    guardar: 'Guardar as moedas',
    deixou: 'Deixou {moedas} na mesa, para quem sentar ali depois.',
    lembrou: 'Deu moedas para lembrar {nomes}.',
  },
  humildesNoPapel: 'O Jardim dos Pequenos, a casa dos humildes, ficou no papel.',

  // 0.9 · o Senhor comenta quando a casa combina, mas a história pesa no outro lado (proposta).
  moral: {
    ceu: ['{nome} tinha {traco} em 5 e foi para o céu. A casa combinou. E a história?', '{traco} em 5, e a porta do céu abriu. A conta fecha. Você fecharia?', 'O carimbo diz céu. A barra de {traco} diz outra coisa. Quem você ouviu?'],
    inferno: ['{nome} tinha {traco} em 5 e foi para o inferno. O carimbo não pergunta. E você?', '{traco} em 5, e mesmo assim, inferno. Foi pela história ou pela barra?', 'Inferno com {traco} em 5. A casa combinou. Que parte da história ficou do lado de fora?'],
  },
  // 0.9 · para quem já terminou uma partida (proposta)
  aberturaDeNovo: [
    { quem: '', fundo: 'cozinha', fala: 'Escuro. Cheiro de feijão. A mesma voz, um pouco mais perto: “O prato está na mesa. Você vem?”' },
    { quem: 'marechal', fundo: 'sala', fala: 'De volta. O senhor não lembra. O livro lembra.' },
    { quem: 'demiurgo', fala: 'Eu já estive aqui? Essa voz… eu já ouvi antes.' },
    { quem: 'marechal', objeto: 'caco-azul', fala: 'A mesa balança, como da outra vez. O caco está no mesmo pé, como da outra vez. Desta vez, repare na cor.' },
    { quem: 'marechal', objeto: 'livro', fala: 'A gaveta continua trancada até a última alma. A régua também não mudou.' },
    { quem: 'caronte', fala: 'Carta para o senhor! Duas chaves de novo, uma de cada lado. Pode escolher outras desta vez. Eu só entrego.' },
  ],
  // 0.9 · o que fica na tela de derrota: um pedaço do passado e o caco (proposta)
  // 1.3.1 · Escritor: ponte entre o caderno e Alzira; segunda memória; carimbo de si mesmo rápido demais (Nerd).
  depoisDoCaderno: { quem: 'marechal', objeto: 'livro', fala: 'Caso do acidente encerrado. Faltam poucas almas. No fim da fila, a senhora ainda não tirou as mãos do colo.' },
  segundaMemoria: 'Outra história da minha vida. Esta eu não queria ouvir de novo.',
  primeiraMemoria: 'Essa história... eu conheço.',
  carimboRapido: 'Menos de quatro segundos para a própria ficha. Com os outros, você demorava mais?',
  // 1.4 · Escritor: a pista muda conforme o dia da derrota (uma peça do acidente e uma do protagonista).
  derrotaPista: [
    'Alguém pôs uma caixa na cesta de uma bicicleta. Debaixo da mesa, um caco azul calça o pé. Nenhum dos dois chegou aqui por acaso.',
    'Um semáforo estava apagado naquela noite. O caco azul é de um prato de jantar. Alguém pôs esse prato na mesa por muitos anos.',
    'Antes da freada, alguém gritou “Parem!”. Numa pensão da Rua das Louças, uma mesa balança do mesmo jeito que esta.',
    'Uma moto ficou parada nove minutos para ajudar alguém. No fim da fila, uma senhora esperava com um prato a mais.',
    'Bia voltou para contar a verdade. No fim da fila, a senhora ainda esperava, com as mãos no colo. Da próxima vez, chegue até ela com tempo.',
  ],
  // 1.4 · Escritor: o fio do protagonista cruza o do acidente no meio da fila (depois das partes 2, 5 e 11 e do caderno).
  ecos: {
    2: 'Uma foto na mesa, e todo mundo já sabe o fim. Por que isso me parece tão conhecido?',
    5: 'Ela viu uma bicicleta num portão e contou uma vida inteira. Eu já contei a vida de alguém com menos que isso.',
    11: 'Alguém gritou, e ninguém parou. Eu também já ouvi um pedido para ficar. E segui andando.',
  },
  ecoCaderno: 'Bia levou uma bicicleta até a porta de quem a derrubou. Eu levei uma mala até uma porta e fui embora no primeiro não.',
  // 1.4 · dia 4, quando Renato (a mesa) já passou na fila: a dúvida vira outra.
  monologoMesaConhecida: 'Esta mesa balança do mesmo jeito. Agora eu sei de onde ela veio. Não sei por que veio comigo.',
  // 0.9 · caderno dos onze segundos: uma pergunta antes da folha final. Não rende ponto (proposta).
  caderno: {
    pergunta: 'Antes de arquivar o caso: o que derrubou Bia naquela noite?',
    opcoes: [
      ['contramao', 'Ela vinha na contramão.'],
      ['semaforo', 'Um semáforo apagado e um entregador com pressa.'],
      ['entrega', 'Ela fazia entregas escondida e se distraiu.'],
    ],
    certa: 'semaforo',
    perguntaDeNovo: 'Mais uma tentativa: o que derrubou Bia naquela noite?',
    // 1.6.13: cada resposta errada aponta a ficha que a desmente.
    reacoes: {
      contramao: { caronte: 'Foi o que Davi disse à polícia. Mas depois Bia levou Davi à delegacia para corrigir essa parte. Por quê?' },
      entrega: { caronte: 'Foi o que a cidade acreditou. Mas quem pôs a caixa de pizza na cesta foi o soldado Celso. Bia jogava futebol.',
        julgador: '“A menina trabalhava escondida.” Eu pensei isso na primeira foto. Igual a todo mundo.' },
    },
    deNovo: 'Risquei essa resposta. Pode tentar outra.',
    acertou: 'Arquivado. Davi não mentiu sozinho: muita gente contou a versão errada. O rapaz dos fios tentava acender o semáforo.',
    acertouSegunda: 'Agora, sim. Arquivado. A primeira versão era a da cidade. O rapaz dos fios tentava acender o semáforo.',
    errou: 'A ocorrência corrigida diz outra coisa. Bia vinha na mão certa. O semáforo estava apagado, e o rapaz dos fios tentava acender.',
  },

  // 1.6.13 · o que cada barra quer dizer, em palavras de 14 anos. Aparece ao tocar no nome da barra e na leitura da casa.
  glossa: {
    Humildade: 'não se achar melhor que os outros', Soberba: 'se achar melhor que os outros',
    Generosidade: 'dividir o que tem', Avareza: 'agarrar o que tem e não dividir',
    Castidade: 'respeitar o próprio corpo e o dos outros', Luxúria: 'desejo sem limite, que trai e usa os outros',
    Bondade: 'querer o bem dos outros', Inveja: 'sofrer com o bem dos outros',
    Temperança: 'não exagerar', Gula: 'exagerar: comida, bebida, compras',
    Paciência: 'esperar sem explodir', Ira: 'raiva que explode',
    Diligência: 'fazer com cuidado o que precisa ser feito', Preguiça: 'deixar para depois o que importa',
  },

  // 1.0 · tutorial dentro da mesa: cada passo aponta uma parte da tela. O relógio só começa no fim (proposta).
  guia: [
    { quem: 'marechal', alvo: '.historia', fala: 'Cada alma conta um pedaço da vida. Leia primeiro. Depois desta, o relógio corre assim que a ficha vira.' },
    { quem: 'caronte', alvo: '.barras', fala: 'Verde é virtude, vermelho é pecado, de 1 a 5. É isso que as casas leem. Palavra difícil? Toque nela.' },
    { quem: 'marechal', alvo: '.faixas', fala: 'Céu em cima, inferno embaixo. Toque numa casa para ver o que ela lê.', espera: 'casa' },
    { quem: 'caronte', alvo: '.ficha', fala: 'As barras douradas são as que essa casa lê. A do ×2 vale o dobro. Combinou, rende moedas. Não combinou, é falta.' },
    { quem: 'marechal', alvo: '.acoes', fala: 'Carimbe antes dos 30 segundos. Sem carimbo, a alma sai da sua lembrança e eu anoto duas faltas. Na dúvida, “Nova chance”: três por partida. O relógio começa agora.' },
  ],

  // 1.0 · a partida tem cinco dias. Entre eles, o Boletim do Além e uma carta surpresa (proposta).
  // 1.2 · Agente Escritor (aprovado pelo autor em 11/12/2026)
  dias: {
    "titulos": [
      "A bicicleta",
      "A caixa na cesta",
      "O semáforo apagado",
      "Nove minutos",
      "Um prato a mais"
    ],
    "aberturas": [
      "A fila começa na porta e some na neblina. Muita gente desta fila passou pela mesma avenida da cidade, na noite em que uma menina de bicicleta foi atropelada. A bicicleta amassada ainda espera alguém contar a verdade.",
      "Ontem, Caronte trouxe uma foto molhada de chuva. Todo mundo que olhou essa foto achou que entendeu. Hoje, alguém que estava lá vai contar.",
      "A lâmpada da mesa pisca como um semáforo com defeito. O Marechal diz que é coincidência. O Marechal não acredita em coincidência.",
      "Hoje a fila tem cheiro de pizza fria. Em algum lugar, um mapa guardou o caminho de uma moto. Ninguém olhou.",
      "Último dia. A mesa rangeu a noite toda. No fim da fila, uma senhora espera sentada, com as mãos no colo."
    ],
    "boletins": [
      {
        "manchete": "FOTO DA BICICLETA RODA A CIDADE",
        "texto": "Na cesta, uma caixa de pizza. A cidade já decidiu: a menina trabalhava escondida. Ninguém perguntou quem passou pela avenida do acidente antes da ambulância.",
        "nota": "Classificados · Pensão na Rua das Louças tem dois quartos vagos. Jantar às sete. Tratar com dona Alzira."
      },
      {
        "manchete": "SOLDADO CONFESSA: A CAIXA NÃO ERA DA MENINA",
        "texto": "Ele achou a caixa no chão e pôs na cesta. No depoimento, contou também que o semáforo estava apagado. Essa parte sumiu antes do julgamento.",
        "nota": "Achados e perdidos · Procura-se um pedaço de prato azul, da borda. O resto do prato foi colado com cuidado. Devolver na Rua das Louças."
      },
      {
        "manchete": "FITA MOSTRA RAPAZ MEXENDO NO SEMÁFORO",
        "texto": "A fita inteira passou anos numa gaveta. Agora o culpado tem rosto: um estudante nos fios, na noite da batida. Ninguém perguntou o que ele gritou.",
        "nota": "Plantão · Na Rua das Louças, uma senhora passou a noite chamando um dos filhos. A enfermeira ligou para ele. Ninguém atendeu."
      },
      {
        "manchete": "QUEM GRITOU “PAREM!”?",
        "texto": "Na fita do músico, alguém grita antes da freada. Naquela noite, um estagiário esperava na avenida da batida com uma peça que não servia. Falta explicar os nove minutos em que a moto ficou parada.",
        "nota": "Imóveis · Pensão da Rua das Louças muda de dono. Na lista dos móveis falta uma peça: a mesa da cozinha, a que balança."
      }
    ]
  },
  cartas: {
    galochas: { titulo: 'Quatro pares de galochas', quem: 'caronte', grupo: 4, lado: 'Céu', vale: 8,
      texto: 'Quatro crianças chegaram de mãos dadas, cada uma calçando a galocha de outra. Querem ficar na mesma casa do céu.' },
    foto: { titulo: 'A fotografia dobrada', quem: 'caronte', grupo: 3, lado: null, vale: 8,
      texto: 'Três soldados trazem uma foto dobrada ao meio. Na dobra, um deles ficou de fora. Pedem para ficar juntos. Desta vez, os três inteiros.' },
    chave: { titulo: 'A chave reserva', quem: 'caronte', grupo: 5, lado: 'Céu', vale: 13,
      texto: 'Cinco vizinhas cuidavam juntas das crianças do prédio. Todas tinham a mesma chave. Querem continuar no mesmo endereço.' },
    obra: { titulo: 'Obra no fim de semana', quem: 'caronte',
      texto: 'Sobrou tijolo da última reforma. Escolha uma casa sua para ganhar duas vagas. Uma obra por casa.' },
    senhor: { titulo: 'Visita do Velho', quem: 'senhor',
      texto: 'O Velho sentou na beira da mesa. Não perguntou do livro. “Do que você precisa hoje? Só uma coisa.”' },
    bolso: { titulo: 'O bolso do casaco', quem: 'caronte',
      texto: 'Caronte achou moedas no forro do casaco de uma alma. “Achado não é roubado. É arquivado.”', moedas: 3 },
  },
  grupoAcolhido: 'O grupo ficou junto. As famílias mandaram um agradecimento: +2 moedas.',
  grupoAcolhidoVale: 'O grupo ficou junto. As famílias mandaram um agradecimento: +2 moedas. O que sobrou do vale voltou para o arquivo.',
  grupoAdiado: 'O grupo vai esperar no corredor de cima. Nenhuma falta. Mas não volta nesta partida.',

  // 1.2 · abertura fria, monólogos de cada dia, ganchos do fim do dia e cenas do final
  prologo: {
    "texto": "Onze segundos. Catorze pessoas. Nenhuma contou a verdade inteira."
  },
  monologos: [
    [
      {
        "quem": "demiurgo",
        "fala": "Quem sou eu? Não lembro meu nome. Mas lembro como se segura um carimbo. Isso é estranho."
      },
      {
        "quem": "demiurgo",
        "fala": "De onde eu vim? Fecho os olhos e só vejo uma cozinha. E alguém dizendo que o prato está na mesa."
      },
      {
        "quem": "demiurgo",
        "fala": "Trinta segundos por alma. Dá e sobra. Parece que eu já fiz isso antes."
      }
    ],
    [
      {
        "quem": "demiurgo",
        "fala": "Sonhei com muita gente em silêncio, esperando o meu sinal. Eu gostava daquele silêncio."
      },
      {
        "quem": "demiurgo",
        "fala": "Acordei com uma frase na boca: “{frase}” Não sei de quem é. Tenho medo de que seja minha."
      }
    ],
    [
      {
        "quem": "demiurgo",
        "fala": "Minha mão procura {instrumento}, que não está aqui. A mão lembra antes da cabeça."
      },
      {
        "quem": "demiurgo",
        "fala": "Eu decidia pelos outros, e chamavam isso de trabalho. Aqui também chamam. Só não lembro o nome do cargo."
      },
      {
        "quem": "demiurgo",
        "objeto": "caco-azul",
        "fala": "O caco azul está frio. Toda vez que encosto nele, sinto cheiro de feijão."
      }
    ],
    [
      {
        "quem": "demiurgo",
        "fala": "{eco_falha}"
      },
      {
        "quem": "demiurgo",
        "fala": "Lembrei de uma pensão. Corredor comprido, dois quartos vazios. Uma mesa de cozinha com um pé mais curto."
      },
      {
        "quem": "demiurgo",
        "fala": "Esta mesa balança do mesmo jeito. Eu trouxe a mesa até aqui, ou foi ela que me trouxe?"
      }
    ],
    [
      {
        "quem": "demiurgo",
        "fala": "Lembrei de uma mala. Bati numa porta com ela. Não lembro o que me disseram. Lembro que fui embora rápido."
      },
      {
        "quem": "demiurgo",
        "fala": "Decidir rápido sempre foi o meu talento."
      },
      {
        "quem": "demiurgo",
        "fala": "Desde o primeiro dia, uma voz me chama para jantar. Hoje eu quase sei o nome dela. Quase."
      }
    ]
  ],
  monologoMarcadores: {
    "instrumento": {
      "Pastor": "uma Bíblia cheia de fitas",
      "Juiz": "o martelo",
      "Árbitro": "o apito"
    },
    "um_prof": {
      "Pastor": "pastor",
      "Juiz": "juiz",
      "Árbitro": "árbitro"
    },
    "eco_falha": {
      "Rigidez": "Alguém me pediu uma exceção. Só uma. Eu disse não: regra é regra. Por que isso dói agora?",
      "Vaidade": "Lembrei de uma plateia. Alguém precisava de mim, e eu pensei em como ia parecer. Eu gostava quando olhavam para mim.",
      "Indiferença": "Lembrei de gente que ficava de fora: da lista, da casa, da foto. Eu nunca olhei para o lado de fora."
    }
  },
  ganchosDia: [
    {
      "quem": "caronte",
      "fala": "Resumo do dia: uma mentira, uma foto e um pedido rasgado. Quem pôs a caixa na cesta? Amanhã, a fila conta."
    },
    {
      "quem": "marechal",
      "objeto": "caco-azul",
      "fala": "O caco escorregou hoje. O senhor calçou de novo sem olhar. Louça de prato de jantar. Fica anotado."
    },
    {
      "quem": "senhor",
      "fala": "Uma fita escondida e um rapaz nos fios. Você já escolheu o culpado, como a cidade fez com a foto?"
    },
    {
      "quem": "demiurgo",
      "fala": "Já reconheci duas histórias na fila. Gente da minha vida, não do acidente. Amanhã a fila acaba. E eu sei, sem saber como, quem está esperando no fim."
    }
  ],
  autoJulgamento: {
    "caronte": "Hoje nenhuma casa está cheia. As catorze portas estão abertas para o senhor. Cortesia da casa.",
    "ajuda": "Leia a sua ficha como leu as outras. As catorze casas estão na tela. Toque numa casa para ver o que ela lê e toque de novo para carimbar.",
    "resultado": "Combinou {af} de 5. Pela sua régua, {pontos} pontos.",
    "moedas": "A ficha do senhor rendeu {n} moedas. Aqui elas já não compram nada. Guardo sem recibo.",
    "nada": "Trinta segundos, e nenhuma palavra. Nem para você mesmo."
  },
  quadros: {
    "nada": [
      {
        "quem": "",
        "fundo": "o-nada",
        "fala": "A cadeira fica vazia. Ninguém carimba. Ninguém chama."
      }
    ]
  },
  // proposta: dita uma única vez, no primeiro extermínio da partida
  primeiroExterminio: { quem: 'marechal', objeto: 'vela-apagada', fala: 'Sem carimbo, sem casa. A pessoa não acabou. O nome sai do livro e da sua lembrança. A perda é do senhor.' },
  // Frase de traço sob as barras (revisão editorial 0.7): só para a barra principal da casa que mais combina, quando vale 5.
  tracos: {"Humildade": ["Nunca contou o que fez de bom.", "Pedia ajuda sem se envergonhar."], "Generosidade": ["Dava antes de pedirem.", "Dividia até o que faltava."], "Castidade": ["Guardou a promessa que fez.", "Fiel mesmo quando ninguém via."], "Bondade": ["Cuidava de quem ninguém via.", "Não deixava ninguém chorar sozinho."], "Temperança": ["Sabia a hora de parar.", "Nunca pediu mais que o bastante."], "Paciência": ["Esperava sem brigar com o relógio.", "Ouvia até o fim."], "Diligência": ["Terminava tudo o que começava.", "Trabalhava até a última luz."], "Soberba": ["Queria sempre a última palavra.", "Pedia aplausos para os próprios gestos."], "Avareza": ["Cobrava até o troco do favor.", "Contava o lucro antes da pessoa."], "Luxúria": ["Queria sempre quem não podia ter.", "Confundia insistência com carinho."], "Inveja": ["Doía ver alguém chegar antes.", "Contava os sucessos dos outros."], "Gula": ["Sempre cabia mais um copo.", "Comia primeiro, dividia depois."], "Ira": ["Gritava antes de perguntar.", "Explodia por pouco, pedia desculpa tarde."], "Preguiça": ["Sempre deixava para segunda-feira.", "Esperava que outro resolvesse."]},
};
