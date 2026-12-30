/**
 * A qué se dedica una persona, por el nombre de sus ocupaciones en Wikidata y por la línea corta que la describe.
 *
 * Son dos preguntas distintas. Quién puede tener ficha es amplio (esOcupacionPublica): un futbolista que ya la tiene la
 * sigue abriendo. A quién muestra el buscador es más chico (rubroParaBuscar): solo música, modelos y actores.
 * Son funciones puras.
 */

/** Los tres rubros que muestra el buscador. */
export type Rubro = 'musica' | 'modelo' | 'actor';

/** El nombre de una ocupación; vacío si Wikidata no lo tiene en ese idioma. */
export interface NombresDeOcupacion {
  es: string;
  en: string;
}

/** 'cosa' = no describe a una persona: un disco, una ciudad, una banda. */
export type LoQueDice = Rubro | 'deporte' | 'otro' | 'cosa';

export const esRubro = (dice: LoQueDice | null): dice is Rubro => dice === 'musica' || dice === 'modelo' || dice === 'actor';

export const sinTildes = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

// Las palabras ----------------------------------------------------------------------------------------------------------

/**
 * 'afuera' = conductores, influencers y directores: como los deportistas, si es lo primero que se dice de alguien no aparece
 * al buscar, aunque además actúe o cante. 'otro' pesa menos: "escritora y actriz" es actriz.
 * 'indeciso' = es alguien público, pero con eso solo no se sabe si es de alguno de los tres rubros ("personalidad televisiva").
 */
type Grupo = Exclude<LoQueDice, 'cosa'> | 'afuera' | 'indeciso';

/**
 * Las ocupaciones que hacen pública a una persona, por su nombre en Wikidata (sin tildes y en minúscula). Se buscan por
 * nombre y no por id porque hay cientos ("jugador de hockey sobre hielo", "baloncestista"…). Van palabras completas:
 * "modelo" no tiene que traer a un modelador, ni "productor" a un productor agropecuario. En español están las que
 * Wikidata solo tiene en este idioma y las que en inglés son ambiguas.
 *
 * Cambiar de grupo una palabra cambia a quién muestra el buscador; sumar o sacar una, también quién puede tener ficha.
 */
const OCUPACIONES_PUBLICAS: Record<Grupo, { en: string[]; es: string[] }> = {
  musica: {
    en: [
      'singer|vocalist|rapper|musician|songwriter|lyricist|composer|beatmaker|disc jockey|dj|idol|bandleader|drummer|trumpeter',
      '(?:guitar|bass|pian|violin|cell|percussion|saxophon|keyboard|organ|flaut|flut|harp|accordion|instrumental)ist',
      '(?:record|music|hip hop) producer|music arranger|recording artist',
      // Sin esto, por "player" serían deportistas.
      '(?:guitar|bass|piano|keyboards?|drums?|percussion|violin|viola|cello|fiddle|harp|lute|banjo|mandolin|ukulele|sitar|tabla|koto|oud|saz) player',
      '(?:saxophone|trumpet|trombone|tuba|horn|clarinet|flute|oboe|bassoon|recorder|harmonica|accordion|bandoneon|bagpipes?) player',
    ],
    es: [
      'cantante|cantautora?|raper[oa]|musico|compositora?|letrista|disc-?jockey|dj|guitarrista|bajista|baterista|pianista|violinista',
      'productora? (?:discografic[oa]|musical)|artista discografic[oa]',
    ],
  },
  modelo: { en: ['model|supermodel|gravure idol'], es: ['modelo|fotomodelo|supermodelo'] },
  actor: { en: ['actor|actress|seiyu'], es: ['actor|actriz'] },
  deporte: {
    en: [
      'player|gamer|footballer|cricketer|golfer|athlete|athletics competitor|olympic competitor|sports(?:person|man|woman)',
      'swimmer|boxer|kickboxer|wrestler|martial artist|judoka|karateka|fencer|gymnast|weightlifter|powerlifter|bodybuilder|archer',
      'sprinter|hurdler|(?:distance|marathon|mountain|trail) runner|(?:long|high|triple|ski) jumper|pole vaulter|shot putter|(?:javelin|discus|hammer) thrower',
      'decathlete|heptathlete|pentathlete|triathlete|biathlete|cyclist|rower|canoeist|climber|surfer|skater|skateboarder|skier|snowboarder|equestrian',
      '(?:racing|race|rally|formula one)(?: automobile| car)? driver|(?:motorcycle|motocross) (?:racer|rider)|bmx rider',
      '(?:football|basketball|volleyball|handball|hockey|rugby|tennis|head) (?:coach|manager)',
    ],
    es: [
      'deportista|atleta|futbolista|baloncestista|voleibolista|tenista|golfista|nadadora?|boxeadora?|ciclista|gimnasta|surfista|esquiadora?|patinadora?|remer[oa]|yudoca|karateca',
      'jugadora? de|luchadora? profesional|piloto de (?:automovilismo|rally|carreras|motociclismo|formula 1)|entrenadora? de (?:futbol|baloncesto)',
    ],
  },
  afuera: {
    en: [
      '(?:film|television|theat(?:re|er)|stage|music video) director|(?:documentary )?film-?maker',
      'presenter|announcer|(?:television|tv|radio|media) host|(?:talk|game) show host',
      'influencer|youtuber|streamer|tiktoker|instagrammer|vlogger|podcaster|content creator',
    ],
    es: [
      'directora? de (?:orquesta|cine|teatro|television|escena|documentales|videos musicales)|cineasta',
      'presentadora?|locutora?|conductora? de (?:television|radio)',
      'influencer|youtuber|streamer|tiktoker|podcaster|creadora? de contenidos?',
    ],
  },
  otro: {
    en: ['comedian|humou?rist|dancer|ballerina|choreographer|magician|costume designer|stylist'],
    es: ['comediante|humorista|bailarina?|bailaora?|coreograf[oa]|ilusionista|disenadora? de (?:moda|vestuario)|estilista'],
  },
  indeciso: {
    en: [
      'entertainer|showgirl|vedette|drag (?:queen|king|artist)|performing artist|fashion|beauty pageant contestant',
      '(?:television|tv|radio|media|internet) personality|internet celebrity|reality television (?:participant|star)',
    ],
    es: ['vedette|artista escenic[oa]|personalidad (?:televisiva|de (?:la )?(?:television|radio|internet))|celebridad de internet'],
  },
};

/** Las que contienen una palabra de las de arriba pero son otra cosa, o no son para esta app. */
const NO_SON_MODELOS = 'model (?:maker|builder|engineer)';
const PARA_ADULTOS = 'porn|erotic|escort';
const OCUPACION_DESCARTADA = new RegExp(String.raw`\b(?:${PARA_ADULTOS}|${NO_SON_MODELOS}|freedom|libertad)`);

/**
 * Las que aparecen en las descripciones ("saxofonista cubano", "exarquero") y no alcanzan para ser una ocupación pública.
 * Sirven solo para el buscador: no cambian quién puede tener ficha.
 */
const SOLO_EN_DESCRIPCIONES: Record<Exclude<Grupo, 'indeciso'>, string[]> = {
  musica: [
    'vocalista|corista|cantaora?|traper[oa]|reguetoner[oa]|reggaetoner[oa]|rocker[oa]|salser[oa]|cumbier[oa]|pinchadiscos|arreglista',
    '(?:saxofon|trompet|trombon|clarinet|percusion|teclad|organ|flaut|violonchel|violoncel|chel|arp|acordeon|bandoneon|armonic|contrabaj|instrument|multiinstrument|concert)ista',
    'soprano|mezzo-?soprano|contralto|contratenor|tenor|baritono|baritone|countertenor|lider de (?:la )?banda',
    'productora? de (?:musica|discos)|artista (?:musical|de (?:musica|trap|rap|hip hop|regueton|reggaeton|r&b|k-?pop))',
    // La mujer que hace música; "crítico de música" y "empresaria de la música" son otra cosa.
    '(?<!\\b(?:de|la|en|a) )musica',
    '(?:trombon|clarinet|viol|obo|bassoon|harpsichord|harmonic|multi-?instrumental)ist|fiddler|songstress|frontman|frontwoman|pop ?star|rock ?star',
    '(?:hip[- ]hop|reggaeton|musical?|rap|trap|r&b) artist|disk[ -]?jockey',
  ],
  modelo: [],
  actor: ['dobladora?|artista de doblaje|voice artist'],
  deporte: [
    'jugadora?|entrenadora?|luchadora?|peleadora?|arbitr[oa]|arquer[oa]|delanter[oa]|mediocampista|centrocampista|guardameta|directora? tecnic[oa]',
    'basquetbolista|balonmanista|handbolista|beisbolista|pelotero|softbolista|rugbista|ajedrecista|judoca|taekwondista|esgrimista|artista marcial',
    'velocista|maratonista|corredora?|saltadora?|lanzadora?|marchista|triatleta|pentatleta|heptatleta|decatleta|clavadista|medallista',
    'halterofil[oa]|levantadora? de pesas|culturista|fisicoculturista|piraguista|regatista|montanista|alpinista|escaladora?|jinete|piloto|motociclista',
    '(?:sports?|soccer|baseball|softball|cricket|boxing|golf|swimming|track|athletics|gymnastics|wrestling) (?:coach|manager|executive|trainer)',
    'goalkeeper|striker|midfielder|quarterback|linebacker|pitcher|outfielder|infielder|referee|umpire|runner|mountaineer|fighter|(?<!(?:dis[ck]|video|radio)[ -])jockey',
    'olympian|paralympian|olympic medalist',
  ],
  afuera: ['directora?|realizadora?|conductora?|broadcaster|(?:co-?)?host'],
  otro: [
    // gobierno, justicia y fuerzas
    'politic[oa]|president[ea]|ministr[oa]|senadora?|diputad[oa]|gobernadora?|alcalde|alcaldesa|intendente|diplomatic[oa]|embajadora?|dictadora?',
    'politician|president|minister|senator|congress(?:man|woman)|governor|mayor|diplomat|ambassador|dictator|revolutionary|revolucionari[oa]',
    'abogad[oa]|jurista|juez|jueza|fiscal|lawyer|attorney|jurist|judge|militar|soldado|policia|guerriller[oa]|military|soldier|officer|admiral|colonel',
    // letras y periodismo
    'historiadora?|escritora?|novelista|poeta|poetisa|dramaturg[oa]|ensayista|periodista|reporter[oa]|guionista|editora?|traductora?|filolog[oa]|lingu?ista|bibliotecari[oa]',
    'historian|writer|author|novelist|poet|playwright|essayist|journalist|reporter|columnist|screenwriter|scriptwriter|editor|translator|linguist|blogger|bloguer[oa]',
    // ciencia y enseñanza
    'cientific[oa]|fisic[oa]|quimic[oa]|matematic[oa]|biolog[oa]|astronom[oa]|medic[oa]|cirujan[oa]|psicolog[oa]|ingenier[oa]|inventora?|filosof[oa]|sociolog[oa]|antropolog[oa]|economista|profesora?|academic[oa]',
    'scientist|physicist|chemist|mathematician|biologist|astronomer|physician|surgeon|psychologist|engineer|inventor|philosopher|sociologist|anthropologist|economist|professor|academic|scholar',
    // religión y delito
    'religios[oa]|sacerdote|obispo|arzobispo|cardenal|monja|teolog[oa]|martir|priest|bishop|archbishop|cardinal|pastor|theologian|missionary|martyr',
    'delincuente|criminal|asesin[oa]|homicida|narcotraficante|mafios[oa]|gangster|terrorista|murderer|killer|mobster|drug lord|terrorist',
    // artes plásticas, moda y cocina
    'pintora?|escultora?|arquitect[oa]|fotograf[oa]|ilustradora?|dibujante|historietista|disenadora?|modisto|modista|artista (?:plastic[oa]|visual|conceptual|grafic[oa])',
    'painter|sculptor|architect|photographer|illustrator|cartoonist|designer|(?:visual|comics?|graffiti) artist|chef|cociner[oa]',
    // pantalla, detrás de cámara
    'productora? (?:de (?:cine|television|teatro)|cinematografic[oa]|televisiv[oa]|ejecutiv[oa])',
    '(?:film|movie|television|tv|theat(?:er|re)|executive) producer',
    'astronauta?|aviadora?|exploradora?|conquistador|torer[oa]|aviator|explorer|bullfighter',
  ],
};

const palabraCompleta = (palabras: string[], prefijo = '') => new RegExp(String.raw`\b${prefijo}(?:${palabras.join('|')})\b`);

const GRUPOS = Object.values(OCUPACIONES_PUBLICAS);
const OCUPACION_PUBLICA_EN = palabraCompleta(GRUPOS.flatMap(({ en }) => en));
const OCUPACION_PUBLICA_ES = palabraCompleta(GRUPOS.flatMap(({ es }) => es));

/** Todas las palabras de un grupo, en los dos idiomas. Con "ex" adelante cuentan igual: "exfutbolista". */
const queNombra = (grupo: Exclude<Grupo, 'indeciso'>) =>
  palabraCompleta([...OCUPACIONES_PUBLICAS[grupo].es, ...OCUPACIONES_PUBLICAS[grupo].en, ...SOLO_EN_DESCRIPCIONES[grupo]], '(?:(?:ex|vice)-?)?');

const NOMBRA_OTRO = queNombra('otro');
/** Los que deciden por orden: lo primero que se dice de alguien es su oficio principal. */
const DECIDEN = [
  ['musica', queNombra('musica')],
  ['modelo', queNombra('modelo')],
  ['actor', queNombra('actor')],
  ['deporte', queNombra('deporte')],
  ['otro', queNombra('afuera')],
] as const;

/** Entre los tres rubros, el deporte y los de 'afuera', el que se nombra primero. El texto va sin tildes y en minúscula. */
function loPrimeroQueNombra(texto: string): Rubro | 'deporte' | 'otro' | null {
  let primero: Rubro | 'deporte' | 'otro' | null = null;
  let lugar = Infinity;
  for (const [grupo, palabras] of DECIDEN) {
    const donde = texto.search(palabras);
    if (donde !== -1 && donde < lugar) [primero, lugar] = [grupo, donde];
  }
  return primero;
}

// Las ocupaciones -------------------------------------------------------------------------------------------------------

/** Si alcanza para tener ficha. Es más amplio que lo que muestra el buscador: ver rubroParaBuscar. */
export function esOcupacionPublica({ es, en }: NombresDeOcupacion): boolean {
  const enEspanol = sinTildes(es);
  const enIngles = sinTildes(en);
  if (OCUPACION_DESCARTADA.test(enEspanol) || OCUPACION_DESCARTADA.test(enIngles)) return false;
  return OCUPACION_PUBLICA_EN.test(enIngles) || OCUPACION_PUBLICA_ES.test(enEspanol);
}

/** De qué rubro es una ocupación; 'otro' = conductor, influencer o director. null = no decide ("bailarín", "político"). */
export const rubroDeOcupacion = (nombres: NombresDeOcupacion): Rubro | 'deporte' | 'otro' | null =>
  esOcupacionPublica(nombres) ? (loPrimeroQueNombra(sinTildes(nombres.en)) ?? loPrimeroQueNombra(sinTildes(nombres.es))) : null;

/**
 * Las más comunes, para no pedirle sus nombres a Wikidata en cada búsqueda. Cada id se comprobó contra Wikidata el
 * 29/12/2026: para sumar uno hay que comprobarlo igual, uno equivocado le pone a la gente un oficio que no tiene.
 */
export const OCUPACIONES_CONOCIDAS: Record<string, NombresDeOcupacion> = {
  // música
  Q177220: { es: 'cantante', en: 'singer' },
  Q2252262: { es: 'rapero', en: 'rapper' },
  Q639669: { es: 'músico', en: 'musician' },
  Q753110: { es: 'compositor de canciones', en: 'songwriter' },
  Q36834: { es: 'compositor', en: 'composer' },
  Q183945: { es: 'productor discográfico', en: 'record producer' },
  Q130857: { es: 'disc-jockey', en: 'disc jockey' },
  Q10816969: { es: 'disc-jockey de club', en: 'club DJ' },
  Q488205: { es: 'cantautor', en: 'singer-songwriter' },
  Q2643890: { es: 'vocalista', en: 'vocalist' },
  Q55960555: { es: 'artista discográfico', en: 'recording artist' },
  Q822146: { es: 'letrista', en: 'lyricist' },
  Q806349: { es: 'líder de banda', en: 'bandleader' },
  Q15981151: { es: 'músico de jazz', en: 'jazz musician' },
  Q2865819: { es: 'cantante de ópera', en: 'opera singer' },
  Q1415090: { es: 'compositor de bandas sonoras', en: 'film score composer' },
  Q21680663: { es: 'compositor de música clásica', en: 'classical composer' },
  Q855091: { es: 'guitarrista', en: 'guitarist' },
  Q386854: { es: 'baterista', en: 'drummer' },
  Q486748: { es: 'pianista', en: 'pianist' },
  Q584301: { es: 'bajista', en: 'bassist' },
  Q1259917: { es: 'violinista', en: 'violinist' },
  Q1075651: { es: 'tecladista', en: 'keyboardist' },
  Q4351403: { es: 'percusionista', en: 'percussionist' },
  Q12800682: { es: 'saxofonista', en: 'saxophonist' },
  Q12377274: { es: 'trompetista', en: 'trumpeter' },
  // modelaje
  Q4610556: { es: 'modelo', en: 'model' },
  Q3357567: { es: 'fotomodelo', en: 'fashion model' },
  // actuación
  Q33999: { es: 'actor', en: 'actor' },
  Q10800557: { es: 'actor de cine', en: 'film actor' },
  Q10798782: { es: 'actor de televisión', en: 'television actor' },
  Q2259451: { es: 'actor de teatro', en: 'stage actor' },
  Q2405480: { es: 'actor de voz', en: 'voice actor' },
  Q11481802: { es: 'actor de doblaje', en: 'dub actor' },
  Q970153: { es: 'actor infantil', en: 'child actor' },
  Q622807: { es: 'seiyū', en: 'seiyū' },
};

// Las descripciones -----------------------------------------------------------------------------------------------------

const ORDINAL = String.raw`(?:\d+\.? ?(?:[ºª°]|er|do|to|mo|vo)?|primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|sext[oa]|septim[oa]|octav[oa]|noven[oa]|decim[oa]|ultim[oa])`;

/** En español lo que es va adelante: "sencillo de Bizarrap", "segundo álbum de estudio de…". */
const COSA_ES = new RegExp(
  String.raw`^(?:(?:el|la|los|las|un|una) )?(?:${ORDINAL} )?(?:(?:antigu[oa]|doble|popular|gran) )?(?:${[
    // música y pantalla
    'album|disco|ep|mixtape|sencillo|cancion|tema|himno|remix|banda sonora|recopilatorio|gira|concierto|discografia|filmografia|videoclip',
    'pelicula|filme?|cortometraje|documental|serie|miniserie|telenovela|programa|temporada|episodio|capitulo|podcast|musical|opera|obra',
    'banda|grupo|duo|trio|cuarteto|quinteto|orquesta|coro|compania|sello|festival|premio|galardon|concurso|personaje(?! (?:public|mediatic))',
    // lugares y construcciones
    'ciudad|municipio|comuna|localidad|pueblo|aldea|villa|barrio|distrito|departamento|provincia|region|estado|pais|capital|condado|parroquia|canton',
    'rio|lago|isla|archipielago|montana|monte|volcan|playa|parque|calle|avenida|plaza|puente|edificio|torre|estadio|teatro|museo|iglesia|estacion|aeropuerto',
    // organizaciones y deporte
    'empresa|marca|organizacion|asociacion|fundacion|universidad|escuela|colegio|canal|cadena|emisora|revista|periodico|diario|partido',
    'equipo|club|seleccion|torneo|campeonato|liga|copa|edicion',
    // libros, juegos y el resto
    'libro|novela|cuento|poema|comic|historieta|manga|anime|videojuego|juego|software|aplicacion|genero|estilo|especie|familia|planta|raza|idioma|lengua',
    'batalla|guerra|atentado|accidente|asesinato|huracan|terremoto|asteroide|crater|buque|barco|avion|automovil|coche|locomotora',
    'nombre|apellido|pagina|articulo|anexo|lista|categoria|plantilla|desambiguacion',
    'modelo (?:matematic[oa]|estadistic[oa]|economic[oa]|de (?:automovil|coche|auto|avion|telefono|motocicleta|guitarra|negocio|lenguaje))',
  ].join('|')})(?:e?s)?(?=[ ,.;:]|$)` +
    // En inglés esas palabras a veces solo acompañan: "opera singer", "disco musician", "club DJ".
    String.raw`(?! (?:(?:singer|musician|artist|producer|dj|actor|actress|rapper|performer|voice|composer|vocalist|director|designer|host|owner|player|model)\b|theat|comed))`,
);

/** En inglés va al final, antes de la primera preposición: "2021 concert tour by…", "Italian comune in…". */
const COSA_EN = new RegExp(
  String.raw`(?:^|[ -])(?:${[
    'album|ep|mixtape|single|song|remix|soundtrack|tour|concert|residency|discography|videography|filmography|cataloging|video',
    'film|movie|documentary|series|miniseries|sitcom|soap opera|telenovela|season|episode|show|programme|program|special|podcast|play|opera',
    '(?:\\d{4}|american|british|broadway|stage|rock|jukebox) musical',
    'band|group|duo|trio|quartet|quintet|ensemble|orchestra|choir|collective|label|festival|award|ceremony|character',
    'city|town|village|municipality|comune|commune|hamlet|borough|district|county|province|region|state|country|capital|settlement|neighbou?rhood|suburb|parish',
    'river|lake|island|mountain|volcano|beach|park|street|building|stadium|arena|theat(?:er|re)|museum|church|station|airport|bridge|school|university|college',
    'company|brand|organi[sz]ation|corporation|chain|network|channel|magazine|newspaper|website|team|club|league|championship|tournament|competition|cup|event',
    'book|novel|poem|comic|manga|anime|game|software|app|genre|genus|species|plant|language|people|horse|racehorse|war|battle|ship|aircraft|car|vehicle|asteroid|crater',
    'murder|killing|assassination|accident|attack|name|surname|page|list|index',
    '(?:car|automobile|aircraft|phone|smartphone|motorcycle|guitar|scale|mathematical|statistical|language) model',
  ].join('|')})s?$`,
);
/** "Wikimedia disambiguation page", "cantante ficticia": no hace falta mirar más. */
const COSA_SEGURA = /\bwikimedia\b|\bfict(?:ional|ici[oa])\b|^topics referred to\b/;

/** Los títulos van adelante en español y al final en inglés. En otro lugar pueden ser parte de un nombre: "Lana del Rey". */
const TITULO_ES = new RegExp(
  String.raw`^(?:${ORDINAL} )?(?:rey|reina(?! de(?:l| la)? (?:belleza|pop|carnaval))|principe|princesa|emperadora?|emperatriz|duque|duquesa|conde|condesa|marques|marquesa|noble|aristocrata|faraon|papa|sant[oa]|beat[oa]|general|almirante|coronel)\b`,
);
const TITULO_EN =
  /(?:^| )(?:king|(?<!(?:beauty|drag|dancehall|pageant) )queen|prince|princess|emperor|empress|duke|duchess|count|countess|earl|baron|baroness|noble(?:man|woman)?|aristocrat|pharaoh|sultan|monarch|pope|saint|nun|monk|general)$/;

const CORTE_EN = /[(,;:]| (?:by|of|in|from|on|at|for|to|with|based|directed|written|released|performed|recorded|starring|featuring|located|who|which|that)\b/;
/** "American film, stage and television actor": esa coma no termina nada. */
const COMA_DE_LISTA = /\b(film|movie|stage|television|tv|radio|theat(?:er|re)|voice),/g;
/** Con una de estas palabras el comienzo está en español: la regla del inglés no va. */
const EN_ESPANOL = /\b(?:de|del|y|e|en|el|la|los|las)\b/;

/** Lo que sigue es otra persona: "hija del actor…", "wife of the footballer…". */
const DE_OTRA_PERSONA =
  /\b(?:(?:ex-?)?(?:hij|hijastr|espos|viud|herman|prim|niet|abuel|sobrin|novi|amig)[oa]s?|madre|padre|pareja|mujer(?! de negocios)|marido) del?\b.*|\b(?:son|daughter|child|children|(?:ex-)?wife|(?:ex-)?husband|widow|brother|sister|mother|father|partner|girlfriend|boyfriend|cousin|nephew|niece|friend) (?:of|to)\b.*/;

const CONTENIDO_ADULTO = new RegExp(String.raw`\b(?:${PARA_ADULTOS}|para adultos|adult (?:film|movie|video|model))`);
const NO_ES_MODELO = new RegExp(String.raw`\b${NO_SON_MODELOS}\w*`, 'g');

/**
 * Qué dice la línea corta que describe un artículo, en español o en inglés: "cantante puertorriqueño", "sencillo de
 * Bizarrap", "American film actress". null = no alcanza para saberlo: ante la duda, no se descarta a nadie.
 */
export function leerDescripcion(descripcion: string): LoQueDice | null {
  const entera = sinTildes(descripcion).replace(/\s+/g, ' ').trim();
  if (entera === '') return null;
  if (CONTENIDO_ADULTO.test(entera)) return 'otro';
  if (COSA_SEGURA.test(entera)) return 'cosa';

  const texto = entera.replace(DE_OTRA_PERSONA, '').replace(NO_ES_MODELO, '').trim();
  const [comienzo] = texto.replace(COMA_DE_LISTA, '$1').split(CORTE_EN);
  if (COSA_ES.test(texto) || (!EN_ESPANOL.test(comienzo) && COSA_EN.test(comienzo.trim()))) return 'cosa';
  return loPrimeroQueNombra(texto) ?? (NOMBRA_OTRO.test(texto) || TITULO_ES.test(texto) || TITULO_EN.test(comienzo.trim()) ? 'otro' : null);
}

/**
 * Lo que dice de una persona la primera de sus dos descripciones que alcanza para decidir. Acá ya se sabe que es una
 * persona: si una parece describir una cosa, es que no se entendió.
 */
export function loQueLaDescribe(es: string, en: string): Exclude<LoQueDice, 'cosa'> | null {
  for (const descripcion of [es, en]) {
    const dice = leerDescripcion(descripcion);
    if (dice !== null && dice !== 'cosa') return dice;
  }
  return null;
}

/**
 * Por qué rubro aparece alguien en el buscador; null = no aparece. Hace falta una ocupación de los tres rubros, y si
 * además tiene otras decide su descripción: un futbolista que hizo de modelo sigue siendo futbolista, y un director que actúa,
 * director. Si las descripciones no dicen nada, decide la primera de sus ocupaciones que alcance para saberlo.
 */
export function rubroParaBuscar(ocupaciones: readonly NombresDeOcupacion[], es: string, en: string): Rubro | null {
  const suyos = ocupaciones.map(rubroDeOcupacion).filter((rubro) => rubro !== null);
  if (!suyos.some(esRubro)) return null;
  const principal = loQueLaDescribe(es, en) ?? suyos[0];
  return esRubro(principal) ? principal : null;
}
