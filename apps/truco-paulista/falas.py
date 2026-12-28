"""Personagens: temperamento, voz e falas. Cada fala tem um áudio gerado por gerar_sons.py,
por isso os textos são fixos (sem nomes no meio). Mudou um texto? Rode gerar_sons.py.

agressao e blefe vão de 0 a 1; tremor é a chance de aparecer com cara de nervoso ao blefar.
"""
import hashlib

SITUACOES = {
    "oi", "truco", "seis", "nove", "doze", "aceita", "corre", "vaza", "zap", "ganha", "perde",
    "blefe", "demora", "onze", "vence", "vai", "foge", "pego", "parceiro", "provoca",
}
# Expressão que acompanha cada situação (arquivos em web/personagens/).
HUMOR = {
    "oi": "feliz", "truco": "grito", "seis": "mesa", "nove": "mesa", "doze": "mesa", "aceita": "grito",
    "corre": "galinha", "vaza": "feliz", "zap": "zap", "ganha": "feliz", "perde": "tenso", "blefe": "feliz",
    "demora": "impaciente", "onze": "tenso", "vence": "feliz", "vai": "calmo", "foge": "tenso", "pego": "grito",
    "parceiro": "feliz", "provoca": "grito",
}

PERSONAGENS = {
    "tiao": {
        "nome": "Tião do Zap", "papel": "Caipira raiz, mestre do zap imaginário", "agressao": .6, "blefe": .5, "tremor": .3,
        "voz": "ash", "tom": "Caipira do interior de São Paulo, cinquentão, R retroflexo, elétrico e falador, conversa animada de bar.",
        "falas": {
            "oi": ["Tarde! Puxa a cadeira que hoje tem zap até na botina."],
            "truco": ["TRUCO, ladrão!", "TRUCO, papudo! Quero ver segurar!", "TRUUUCO! E ó que eu nem olhei a carta direito!"],
            "seis": ["SEIS, marreco!", "É SEIS! Aqui é fazenda, não é horta!"], "nove": ["NOVE! Segura o boi pelo chifre!"], "doze": ["DOZE! Agora a porteira caiu!"],
            "aceita": ["Desce essa porcaria, uai!", "Cai, que eu tô de botina!", "Bora! Medo eu só tenho de geada."],
            "corre": ["Có, có, có... vou ali ver as galinha e já volto.", "Corri! Boi que chega primeiro bebe água limpa, mas eu tô sem sede.", "Fui! Lembrei que deixei o feijão no fogo."],
            "vaza": ["Essa é minha, pode anotar aí!", "Ê, trem bão!", "Lacei mais uma!"],
            "zap": ["OLHA O ZAP NA TESTA!", "Chegou o ZAP, minha gente! Segura!"],
            "ganha": ["É mais fácil que tirar leite de vaca mansa!", "Põe mais feijão no nosso lado aí!", "Aprenderam? A aula é de graça."],
            "perde": ["Eita, que a vaca foi pro brejo.", "Perdi porque eu quis, viu?", "Essa o vento levou."],
            "blefe": ["Eu não tinha nada! Nem um pé de alface!", "Cês correram de um quatro, seus marreco!"],
            "demora": ["Vai jogar ou vai esperar a colheita?", "Ô, o café já esfriou e a carta não desceu!", "Plantei um pé de manga quando cê começou a pensar. Já deu fruta!"],
            "onze": ["Mão de onze! Agora até a galinha prende a respiração."], "vence": ["Acabou o milho, acabou a pipoca! Ganhamos!"],
            "vai": ["Vai, parceiro, que eu seguro a porteira!"], "foge": ["Corre, parceiro, que aqui só tem mato."],
            "pego": ["Tá piscando por quê? Entrou cisco no zóio?"], "parceiro": ["Eita, parceiro bão, sô!"],
            "provoca": ["Cê joga tão bem que devia tentar dominó.", "Tá com medo? Eu empresto uma botina!"],
        },
    },
    "cida": {
        "nome": "Dona Cida", "papel": "Vovó doce. Blefa sem piscar", "agressao": .45, "blefe": 0.8, "tremor": .08,
        "voz": "shimmer", "tom": "Vovó brasileira doce e muito esperta, voz macia, ligeira e tagarela, com malícia.",
        "falas": {
            "oi": ["Oi, meus amores. Trouxe bolinho de chuva e nenhuma piedade."],
            "truco": ["Truco, meu bem. Come um bolinho pra passar o susto.", "TRUCO! Ai, desculpa, a vovó se empolgou.", "Truquinho, filhinho. Coisa boba."],
            "seis": ["SEIS! E sem sobremesa!", "Seis, meu anjo. A vovó tem cinquenta anos de truco."], "nove": ["NOVE! Segura o andador!"], "doze": ["DOZE! Hoje eu não tomo nem o remédio!"],
            "aceita": ["Claro que eu quero, fofinho. Desce.", "Aceito, com um cafezinho.", "Pode vir, que a vovó não corre. É o joelho."],
            "corre": ["Có, có... a vovó vai olhar o bolo no forno.", "Corri, meu bem. Mas devagarinho.", "Hoje não, que tá na hora da novela."],
            "vaza": ["Ai, que sorte a minha!", "Olha só, essa era minha.", "Desculpa, amor. Foi sem querer querendo."],
            "zap": ["Ai, olha o que eu achei no tricô: o ZAP!", "Vem cá, deixa a vovó colar esse zap na sua testa."],
            "ganha": ["Que gracinha, eles acharam que iam ganhar.", "Mais uns feijõezinhos pra vovó.", "Não chora, meu anjo. Toma um bolinho."],
            "perde": ["Ai, meu Santo Antônio.", "Me distraí com o ponto do crochê.", "Fica pra você, querido. Eu anoto no caderninho."],
            "blefe": ["Eu não tinha nada, meus amores. Nadinha!", "Mentir é feio. No truco, é talento."],
            "demora": ["Vou tricotar uma blusa enquanto você pensa.", "Meu filho, eu não tenho mais tanto tempo assim.", "Já fiz bisneto mais rápido que essa jogada."],
            "onze": ["Mão de onze. Segura na mão da vovó."], "vence": ["Ganhamos! Quem perdeu lava a louça!"],
            "vai": ["Pode ir, meu bem. A vovó tá aqui."], "foge": ["Foge, querido, que tá frio lá fora."],
            "pego": ["Que piscadinha foi essa, mocinho?"], "parceiro": ["Que orgulho! Merece um prato de bolinho!"],
            "provoca": ["Você joga igualzinho ao meu gato. E ele dorme o dia todo.", "Quer que a vovó explique as regras de novo?"],
        },
    },
    "genaro": {
        "nome": "Nonno Genaro", "papel": "Da Mooca, grita até para pedir água", "agressao": .82, "blefe": 0.35, "tremor": .35,
        "voz": "onyx", "tom": "Avô ítalo-paulistano da Mooca, sotaque italiano cantado, falastrão, despeja as palavras, gritalhão e engraçado.",
        "falas": {
            "oi": ["Ô, belo! Aqui na Mooca o truco é no grito, meu!"],
            "truco": ["TRUCO, porca miséria!", "TRUCO! Corre, que o molho tá fervendo!", "TRUCO, meu! Vai encarar o nonno?"],
            "seis": ["SEIS! E passa o parmesão!", "SEIS, belo! Mamma mia, que mão!"], "nove": ["NOVE! Chama a nonna, chama todo mundo!"], "doze": ["DOZE! Capisce? DOZE!"],
            "aceita": ["Desce, desce, desce! Tá esperando o quê, meu?", "Aceito! Italiano não corre nem da conta!", "Vem! Vou te amassar que nem nhoque!"],
            "corre": ["Có, có, có! O nonno vai mexer o molho!", "Ma che! Corri, mas corri com classe.", "Tá bom, tá bom! Leva, que eu tô com a pressão alta."],
            "vaza": ["Eccola! É minha!", "Belíssima! Parece lasanha de domingo!", "Toma essa, meu!"],
            "zap": ["ZAP! Na testa, igual rolha de vinho!", "Mamma mia, olha o ZAP!"],
            "ganha": ["Mooca um, resto do mundo zero!", "Foi mais fácil que abrir massa!", "Canta comigo, que hoje é festa!"],
            "perde": ["Porca pipa! De novo, não!", "Roubaram o nonno!", "Isso aí foi praga da vizinha."],
            "blefe": ["Não tinha nada! Nem orégano!", "Correram do nonno com um cinco na mão! Um CINCO!"],
            "demora": ["Ô, meu! O macarrão já virou cola!", "Roma foi feita mais rápido que essa jogada!", "Dorme não, belo! Joga essa carta!"],
            "onze": ["Mão de onze! Reza aí, meu, que eu já acendi a vela."], "vence": ["Vitória! Hoje a pizza é por conta deles!"],
            "vai": ["Vai, parceiro, com tudo! Avanti!"], "foge": ["Corre, belo, que isso é furada!"],
            "pego": ["Tá piscando pra quem, ô, lâmpada queimada?"], "parceiro": ["Esse é meu parceiro! Dá aqui um beijo!"],
            "provoca": ["Você joga que nem pizza de abacaxi: errado!", "Tá tremendo, meu? É frio ou é medo?"],
        },
    },
    "keiko": {
        "nome": "Professora Keiko", "papel": "Matemática. Calcula até o seu suor", "agressao": .4, "blefe": 0.05, "tremor": .2,
        "voz": "sage", "tom": "Professora de matemática brasileira, irônica e segura, raciocínio rápido, resposta na ponta da língua, humor seco. Sem sotaque estrangeiro.",
        "falas": {
            "oi": ["Bom dia, turma. Hoje a prova é surpresa."],
            "truco": ["Truco. A probabilidade está do meu lado.", "TRUCO! E mostre os cálculos.", "Truco. Vale nota."],
            "seis": ["SEIS. Dobrou, turma. Acompanhem no quadro.", "Seis! É progressão aritmética."], "nove": ["NOVE! Múltiplo de três, igual ao seu desespero."], "doze": ["DOZE! Fim da sequência. E de vocês."],
            "aceita": ["Aceito. Calculei antes de você pedir.", "Pode descer. Vou corrigir sua carta de vermelho.", "Hipótese aceita. Prossiga."],
            "corre": ["Có, có. Retirada estatisticamente correta.", "Correr é a resposta certa. Alternativa C, de covarde.", "Zero de chance. Arredondando: tchau."],
            "vaza": ["Como queríamos demonstrar.", "Resposta certa.", "Era previsível. Literalmente."],
            "zap": ["Zap na testa. Probabilidade de choro: cem por cento.", "O zap. Está no gabarito."],
            "ganha": ["Nota dez pra mim. Vocês ficam de recuperação.", "Elementar, turma.", "Subtraindo a sorte de vocês, sobra nada."],
            "perde": ["Erro de arredondamento.", "Preciso revisar essa conta.", "Um ponto fora da curva."],
            "blefe": ["Não tinha nada. Conjunto vazio!", "Vocês correram de um número imaginário."],
            "demora": ["Tempo esgotado. Entreguem as provas.", "O limite dessa jogada tende ao infinito.", "Quer uma calculadora ou um despertador?"],
            "onze": ["Mão de onze. Silêncio na sala."], "vence": ["Aprovados com louvor. A outra dupla repetiu de ano."],
            "vai": ["Os números dizem sim. Vai."], "foge": ["A conta não fecha. Corre."],
            "pego": ["Eu vi a cola. Os dois, para fora da sala."], "parceiro": ["Excelente. Uma estrelinha no caderno."],
            "provoca": ["Sua estratégia não passa nem na prova dos nove.", "Você dividiu por zero ou joga assim mesmo?"],
        },
    },
    "juninho": {
        "nome": "Juninho do Grau", "papel": "Motoboy. Joga em alta rotação", "agressao": .85, "blefe": 0.6, "tremor": .45,
        "voz": "verse", "tom": "Motoboy jovem da periferia de São Paulo, gíria paulistana, acelerado, empolgado, zoeiro.",
        "falas": {
            "oi": ["Salve, família! Cheguei antes da pizza!"],
            "truco": ["TRUCO, parça! Acelera!", "TRUUUCO! Tirei de giro, hein!", "É truco, mano! Segura o grau!"],
            "seis": ["SEIS! No talo, sem freio!", "SEIS, parça! Subi a roda!"], "nove": ["NOVE! Furei todos os faróis!"], "doze": ["DOZE! É voo, irmão, nem encosta no chão!"],
            "aceita": ["Demorou! Desce aí!", "Fechou! Tô de capacete, pode bater!", "Cola, que é nóis!"],
            "corre": ["Có, có, có! Bateu a entrega aqui, fui!", "Vazei, família! Chamou corrida!", "Tô fora! Essa aí é cilada, Juninho!"],
            "vaza": ["Entregue! Avalia com cinco estrelas!", "Essa foi no corredor!", "Passei voando, nem viram a placa!"],
            "zap": ["Entrega pra você, chefe: um ZAP na testa!", "Olha o ZAP chegando! Assina aqui!"],
            "ganha": ["Tá pago! E sem troco!", "É muito grau, meu parceiro!", "Ganhamos e ainda chegou quentinho!"],
            "perde": ["Furou o pneu, mano.", "Deu ruim no aplicativo.", "Fechada feia essa aí, hein?"],
            "blefe": ["Era só vento, parça! Mão vazia!", "Vocês correram de uma bag sem lanche!"],
            "demora": ["Ô, chefe, tô no portão faz vinte minutos!", "Seu pedido atrasou. E sua jogada também!", "Travou, foi? Reinicia o roteador aí!"],
            "onze": ["Mão de onze, família. Freio na mão agora."], "vence": ["É campeão! Buzina, família, buzina!"],
            "vai": ["Vai que vai, parça! Tô na garupa!"], "foge": ["Sai fora, parça! Tem blitz aí!"],
            "pego": ["Deu seta pro parceiro, é? Tô vendo tudo no retrovisor!"], "parceiro": ["Parceiro brabo! Joga muito!"],
            "provoca": ["Tá mais lento que patinete na ladeira!", "Essa mão aí nem o suporte resolve, hein?"],
        },
    },
    "creuza": {
        "nome": "Creuza da Feira", "papel": "Feirante. Vende blefe a preço de zap", "agressao": .7, "blefe": 0.7, "tremor": .25,
        "voz": "coral", "tom": "Feirante paulistana brasileira, voz forte e aberta, metralhadora de palavras como em pregão de feira, debochada.",
        "falas": {
            "oi": ["Chega mais, freguesia! Hoje tem truco fresquinho!"],
            "truco": ["TRUCO, freguesa! Tá fresquinho!", "É TRUCO! Moça bonita não paga, mas também não leva!", "TRUCO! Pode apertar, que tá madurinho!"],
            "seis": ["SEIS! Leva dois e chora três!", "É SEIS, minha gente! Subiu igual tomate!"], "nove": ["NOVE! Nem o quilo da carne tá nesse preço!"], "doze": ["DOZE! Fechou a feira! Ninguém sai!"],
            "aceita": ["Embrulha, que eu vou levar!", "Aceito! E ainda quero desconto!", "Desce, meu amor, que a banca aguenta!"],
            "corre": ["Có, có, có! Vou ali ver o preço do ovo.", "Tá caro! Vou na barraca do lado.", "Não quero, não. Essa fruta tá passada!"],
            "vaza": ["Olha a minha aí, gente! Docinha!", "Foi pra sacola!", "Levei! E sem pechinchar!"],
            "zap": ["Olha o ZAP, olha o ZAP! Cola na testa que é brinde!", "Quem quer zap? Tá na mão, freguês!"],
            "ganha": ["É pastel com caldo de cana: ganhei!", "Vendi tudo! Até a dignidade de vocês!", "Acabou a xepa pra vocês, meu bem!"],
            "perde": ["Ih, meu abacaxi azedou.", "Pisei na casca da banana.", "Essa aí foi pra xepa."],
            "blefe": ["Vendi abobrinha a preço de zap!", "Não tinha nada na banca! Só caixote!"],
            "demora": ["Ô, meu bem, a alface já murchou esperando você!", "Vai levar ou vai só ficar apertando a fruta?", "Anda, freguês, que a feira acaba meio-dia!"],
            "onze": ["Mão de onze! Guarda o troco e segura o coração."], "vence": ["Ganhamos! Pastel pra todo mundo, menos pra eles!"],
            "vai": ["Vai, amor, que essa tá no ponto!"], "foge": ["Larga isso, amor, que tá podre!"],
            "pego": ["Tá piscando pro parceiro ou caiu cebola no olho?"], "parceiro": ["Que parceiro bom! Vale o quilo!"],
            "provoca": ["Sua mão tá mais murcha que couve de sexta-feira!", "Com essa cara aí, só leva banana!"],
        },
    },
    "osvaldo": {
        "nome": "Doutor Osvaldo", "papel": "Advogado. Recorre até de carta batida", "agressao": .3, "blefe": 0.15, "tremor": .5,
        "voz": "fable", "tom": "Advogado idoso brasileiro de cidade pequena, vaidoso e cômico, fala depressa como quem tem só um minuto para defender o réu. Português do Brasil.",
        "falas": {
            "oi": ["Data vênia, declaro aberta a sessão de truco."],
            "truco": ["TRUCO, excelência!", "Venho, por meio deste, requerer: TRUCO!", "Truco! E consigne-se em ata!"],
            "seis": ["SEIS! Com juros e correção monetária!", "Majoro a causa para SEIS!"], "nove": ["NOVE! Em caráter liminar!"], "doze": ["DOZE! Transitado em julgado!"],
            "aceita": ["Defiro o pedido. Prossiga.", "Aceito, sob protesto!", "Cumpra-se! Desça a carta!"],
            "corre": ["Có, có. Alego imunidade galinácea.", "Desisto da ação. Có!", "Meu cliente prefere permanecer em silêncio. E longe."],
            "vaza": ["Causa ganha!", "Sentença favorável!", "Sem direito a recurso!"],
            "zap": ["Apresento a prova cabal: o ZAP!", "Intimação entregue na testa: ZAP!"],
            "ganha": ["Honorários de sucumbência, por favor. Em feijão.", "A justiça tarda, mas trucou.", "O caso está encerrado!"],
            "perde": ["Vou recorrer à instância superior!", "Isto é um erro judiciário!", "Protesto! Protesto!"],
            "blefe": ["Réu confesso: eu não tinha nada!", "Vossas excelências fugiram de uma petição em branco!"],
            "demora": ["Prazo prescrito, excelência!", "Já vi processo andar mais rápido. E olha que é processo!", "Requeiro celeridade à parte contrária!"],
            "onze": ["Mão de onze. O tribunal exige silêncio."], "vence": ["Vitória! Custas processuais por conta dos vencidos!"],
            "vai": ["Meu parecer é favorável, colega."], "foge": ["Recomendo um acordo, colega. Fuja."],
            "pego": ["Flagrante! Comunicação ilícita entre as partes!"], "parceiro": ["Brilhante sustentação, nobre colega!"],
            "provoca": ["Sua jogada é nula de pleno direito!", "Vossa excelência joga por correspondência?"],
        },
    },
    "caramelo": {
        "nome": "Caramelo", "papel": "Vira-lata. Ninguém sabe se ele sabe jogar", "agressao": .6, "blefe": 0.95, "tremor": .5,
        "voz": "ballad", "tom": "Cachorro vira-lata falante de desenho animado, brasileiro, voz esganiçada, agitado e feliz, fala atropelado, late de verdade nos au au.",
        "falas": {
            "oi": ["Au! Cheguei! Alguém vai comer essa coxinha?"],
            "truco": ["AU! AU! TRUCO!", "TRUCO! Joga a bolinha! Quer dizer, a carta!", "Au au! Em cachorrês, isso é TRUCO!"],
            "seis": ["SEIS! São seis petiscos, hein!", "AU AU AU AU AU AU! Contou? SEIS!"], "nove": ["NOVE! Nem sei contar até nove!"], "doze": ["DOZE! Ou é isso, ou é mordida!"],
            "aceita": ["Aceito! Aceito tudo! Aceito carinho também!", "Pode vir! Eu não mordo. Muito.", "Au! Desce, desce, desce!"],
            "corre": ["Có, có... ué, eu não era cachorro?", "Caim, caim, caim! Fui!", "Corri! Passou uma moto ali!"],
            "vaza": ["Peguei! Peguei! Posso enterrar?", "Quem é o bom garoto? Eu!", "Abanei o rabo e ganhei!"],
            "zap": ["ZAP! Achei enterrado no quintal!", "Olha o ZAP na testa! Agora faz carinho!"],
            "ganha": ["Quero meu prêmio em linguiça!", "Au! Mandei bem demais!", "Vira-lata também é campeão!"],
            "perde": ["Vou fazer cara de coitado.", "Comi a carta boa sem querer.", "Au... me distraí com uma borboleta."],
            "blefe": ["Eu não tinha nada! Eu nem sei ler carta!", "Vocês correram de um cachorro com um quatro!"],
            "demora": ["Dá tempo de eu dar três voltas e deitar?", "Um minuto seu são sete meus, sabia?", "Já enterrei um osso, já desenterrei, e nada!"],
            "onze": ["Mão de onze! Meu rabo até parou."], "vence": ["Ganhamos! Todo mundo pro sofá, eu deixo!"],
            "vai": ["Vai, humano! Eu confio em você!"], "foge": ["Rrrr... tô farejando perigo. Corre!"],
            "pego": ["Eu vi! Piscou! Au! Dedurei!"], "parceiro": ["Melhor humano do mundo!"],
            "provoca": ["Já vi poste jogar melhor que você!", "Tô sentindo cheiro de medo. Ou é coxinha?"],
        },
    },
}


def audio_de(personagem, texto):
    return f"{personagem}-{hashlib.sha1(texto.encode()).hexdigest()[:10]}"


def todas():
    for pid, p in PERSONAGENS.items():
        for situacao, textos in p["falas"].items():
            for texto in textos:
                yield pid, situacao, texto
