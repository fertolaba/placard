/**
 * De quién es una foto según lo que dicen de ella. Hay dos reglas:
 * - Las de Google tienen que nombrar al artista y a nadie más (createFiltroDeTitulos). Sobran resultados, así que ante la
 *   duda la foto queda afuera: es peor mostrar a otra persona que tener una foto menos.
 * - A los pines de Pinterest no se les pide que lo nombren: muchos no dicen nada y son suyos igual (createFiltroDePines).
 *   Quedan afuera si algún texto dice que son otra cosa. Cuánto pesa cada texto depende de quién lo escribe: el título habla de
 *   la foto; la descripción puede hablar de cualquier cosa; el alternativo es de una máquina, y el tablero, de quien la guardó.
 *
 * Todo se compara sobre el título ya simplificado: en minúsculas, sin tildes, con "|" donde había un signo ("Drake, en
 * Paris" → "drake | en paris") y con NOMBRE en el lugar del artista. Así "Lil Nas X" no confunde a la regla de la "x".
 */
import type { FotoEncontrada } from './buscadorDeFotos';
import type { PersonaPublica } from './contract';

export type ArtistaDeLooks = Pick<PersonaPublica, 'nombre' | 'alias' | 'instagram'>;

const CORTE = '|';
const NOMBRE = 'NOMBRE';
/** El artista cuando se llama con una sola palabra: "Drake" también está en "Nick Drake", y "Selena" en "Selena Gomez". */
const NOMBRE_SUELTO = 'SUELTO';
/** Lo que queda en el lugar de su cuenta oficial. Una palabra que nadie escribe en un título. */
const CUENTA_OFICIAL = 'cuentaoficialdelartista';

const MAX_LARGO_TITULO_LEIDO = 400;

const listaDePalabras = (texto: string) => texto.trim().split(/\s+/);

// Vocabulario ------------------------------------------------------------------------------------------------------
// En inglés y en español, sin tildes. No hace falta que esté todo: una palabra que falta solo deja afuera una foto.

const PALABRAS_DE_LOOK = listaDePalabras(`
  outfit outfits look looks style styles fit fits clothes clothing fashion wardrobe ensemble streetwear aesthetic drip swag
  estilo estilos ropa moda vestuario vestimenta conjunto conjuntos atuendo atuendos`);

const PRENDAS_EN_TITULOS = listaDePalabras(`
  suit suits tuxedo jacket jackets coat coats trench blazer blazers hoodie hoodies sweater sweaters sweatshirt cardigan vest shirt
  shirts tshirt tshirts tee tees top tops jersey polo dress dresses gown skirt skirts jeans denim pants trousers shorts sweatpants
  joggers leggings cargos tracksuit jumpsuit overalls corset bomber puffer parka poncho sneakers sneaker shoes boots heels loafers
  sandals trainers hat hats cap beanie scarf sunglasses glasses shades bag bags handbag purse backpack belt jewelry chain chains
  necklace earrings watch tie gloves socks set accessories
  traje trajes campera camperas chaqueta chaquetas abrigo abrigos tapado saco sacos buzo buzos sudadera sudaderas sueter chaleco
  camisa camisas remera remeras camiseta camisetas playera playeras musculosa chomba vestido vestidos pollera polleras falda faldas
  jean vaqueros pantalon pantalones short bermuda bermudas jogger zapatillas zapatilla tenis zapatos botas botines mocasines tacos
  tacones sandalias gorra gorras gorro sombrero boina bufanda anteojos lentes gafas cartera bolso mochila cinturon joyas cadena
  cadenas collar aros reloj corbata guantes medias accesorios`);

/** Lo que puede ir entre "con" y la prenda: "con una gran campera negra de cuero". Solo, no alcanza: "with Blue Ivy". */
const DETALLES_DE_ROPA = listaDePalabras(`
  black white red blue green yellow orange pink purple brown beige cream grey gray navy khaki camel burgundy gold golden silver neon
  nude tan olive neutral monochrome colorful
  negro negra negros negras blanco blanca blancos blancas rojo roja azul celeste verde amarillo amarilla naranja rosa violeta marron
  gris crudo bordo dorado dorada plateado plateada
  a an the his her their matching all total full big oversized oversize baggy loose wide leg long short cropped leather wool fur faux
  knit knitted silk satin lace velvet mesh plaid striped checkered leopard animal print printed graphic logo vintage retro classic
  casual formal sporty chic edgy cool simple minimal street designer tailored double breasted high low rise waist ripped distressed
  washed dark light bright bold new best iconic favorite signature layered chunky platform bucket baseball cowboy combat ankle knee
  button zip red carpet crop cargo biker mini maxi midi pleated linen cotton tweed varsity track trucker boxy heeled
  un una unos unas el la los las su sus de del en mejor mejores ancho ancha anchos anchas largo larga corto corta grande grandes
  cuero tela lana seda rayas cuadros estampado estampada deportivo deportiva clasico clasica urbano urbana callejero callejeros
  holgado holgada amplio amplia oscuro oscura claro clara gran enorme huge massive giant super nuevo nueva nuevos nuevas`);

/** Lo demás que suele ir pegado a un nombre sin ser un apellido: "Rihanna steps out", "la cantante Rosalía". */
const VECINAS_DE_UN_NOMBRE = listaDePalabras(`
  on in at for of to from during after before out around while as is was are has had seen wears wore rocks stuns steps leaves left
  arrives attends walks goes looking poses keeps kept takes took makes made serves shows brings sports dons shines turns street
  candid photo photos picture pictures pics pic images image photoshoot met gala week paris milan york nyc london los angeles tokyo
  miami coachella grammys grammy oscars vmas premiere airport event awards summer winter spring fall autumn today every most top
  evolution ultimate latest greatest ideas idea inspo inspiration why how when what rapper singer star actress actor pop icon hip hop music model vogue gq
  instagram pinterest
  al a que es fue asi cuando lleva usa luce viste uso llego llega sale posa camina deslumbro deslumbra sorprendio brillo arraso
  alfombra semana madrid barcelona buenos aires mexico nueva calle verano invierno otono primavera foto fotos imagen imagenes todos
  evolucion iconico iconicos ultimo ultimos cantante rapero rapera trapero trapera actriz artista estrella trap argentino argentina`);

const LOOKS_Y_PRENDAS = new Set([...PALABRAS_DE_LOOK, ...PRENDAS_EN_TITULOS]);
const DETALLES = new Set(DETALLES_DE_ROPA);
const CONECTORES = new Set(['with', 'and', 'con', 'y', 'e']);
const VECINAS = new Set([...LOOKS_Y_PRENDAS, ...DETALLES, ...VECINAS_DE_UN_NOMBRE, ...CONECTORES]);

/** Nombres artísticos que en un título de moda son otra cosa: "pink outfit". Hace falta otra pista de que es la persona. */
const NOMBRES_AMBIGUOS = new Set(
  listaDePalabras('pink red blue black white grey gray rose rosa gold angel love queen king prince star sky sun moon ice snow future common seal'),
);
const PROFESIONES = / (?:rapper|singer|musician|actor|actress|cantante|rapero|rapera|trapero|trapera|musico|actriz) /;

// Lo que deja afuera un título -------------------------------------------------------------------------------------

// Son partes de una expresión regular. Las que comparten las dos reglas están una sola vez.

/** Gente suya. Los que también son ropa ("mom jeans", "boyfriend blazer") pasan si lo que sigue es una prenda. */
const GENTE_SUYA = [
  'wife|wives|husbands?|girlfriends|boyfriends|daughters?|sisters?|brothers?|siblings?|mothers?|fathers?|kids|children|twins?|family|couples?|friends?|besties?',
  '(?:moms?|dads?|boyfriend|girlfriend|baby)(?! (?:jeans|shorts|hats?|caps?|shoes|sneakers|tees?|blazer|shirt|sweater|blue|pink|fit) )',
  's sons?|(?:his|her|their|the|and|with) sons?|sons? of|(?:s|his|her) ex|ex (?:de|wife|husband|novi[oa]|espos[oa]|pareja)|dating',
  'novi[oa]s?|espos[oa]s?|marido|mujer de|parejas?|hij[oa]s?|herman[oa]s?|madre|padre|mama|papa|familia|amig[oa]s?|gemel[oa]s?|sobrin[oa]s?',
  'stylists?|estilistas?|bodyguards?|guardaespaldas|dancers?|bailarin\\w*|assistants?',
];
/** "Fulana wears Kanye West's…", "una fan con remera de Bad Bunny", "outfits como Bad Bunny". */
const LO_USA_OTRO = [
  '(?:by|like|como|for|para|por|tipo|in|than|sin) NOMBRE',
  '(?:wears?|wearing|wore|rocks|rocking|sports|sporting|dons|models|modeling|modelling|dressed)(?: [^ |]+){0,6} NOMBRE',
];
/** Imitaciones, y qué ponerse para ir a verlo. */
const IMITACIONES = [
  'look ?alikes?|doppelgangers?|clon|clones|doble de|imitador\\w*|impersonators?|tribut[eo]s?|cosplay\\w*|costumes?|disfra(?:z|ces)|halloween',
  'dress(?:ed|ing)? (?:up|as|like)|recreat\\w*|recrea\\w*|steal (?:his|her|the|their)|get (?:the|his|her) (?:look|style)|dupes?|how to|what to wear|que ponerse',
  '(?:concert|concierto|recital) (?:outfits?|fits?|looks?)|NOMBRE concert|(?:para|a|al) (?:(?:el|un|ir|al) )*(?:concierto|recital)',
  '(?:concierto|recital)s? de NOMBRE|(?:outfits?|looks?|ropa) (?:de |del )?(?:concierto|recital)',
];
const DIBUJOS_Y_MUNIECOS = [
  'drawings?|dibuj\\w*|illustrat\\w*|ilustra\\w*|sketch\\w*|paintings?|pinturas?|cartoons?|caricatur\\w*|anime|vectors?|clip ?art|png|svg|coloring|colorear',
  'artworks?|(?:fan|wall|digital|ai|pop|line|pixel) art|art prints?|stickers?|midjourney|ai generated|deepfakes?|3d|roblox|sims|fortnite|gta|imvu|zepeto',
  'dolls?|munec[oa]s?|funkos?|figurines?|action figures?|figuras? de|wax|estatuas?|statues?|tussauds|legos?|toys?|juguetes?|mannequins?|maniqui\\w*',
];
const EN_VENTA = [
  '(?:for|on) sale|en venta|a la venta|buy|comprar|compr[ae] (?:ya|ahora|online|aca|aqui)|cheap|barat[oa]s?|discounts?|descuentos?|ofertas?|prices?|precios?|cuotas',
  'free shipping|envios? gratis|(?:add to|in) (?:cart|stock)|en stock|shop (?:the|now|online|all|his|her|men|mens|women|womens)|(?:online|official) (?:store|shop)',
  'tienda (?:online|oficial)|size (?:s|m|l|xl|xxl)|replicas?|merch|merchandise',
  'NOMBRE (?:(?:graphic|vintage|tour) )*(?:t shirts?|tshirts?|tees?|shirts?|hoodies?|sweatshirts?)',
  'ebay|etsy|amazon|aliexpress|temu|shein|mercado ?libre|poshmark|depop|grailed|redbubble',
];

const TITULOS_QUE_NO_VAN = [
  ...GENTE_SUYA,
  'alongside|next to|beside|together|juntos|juntas|junto (?:a|al|con)|accompan\\w*|acompan\\w*|vs|versus|ft|feat|featuring|x',
  'celebrities|celebs|famos[oa]s|rappers|raperos|singers|cantantes|artists|artistas|actors|actresses|actores',
  ...LO_USA_OTRO,
  `(?:${PRENDAS_EN_TITULOS.join('|')})(?: (?!(?:${PALABRAS_DE_LOOK.join('|')}) )[^ |]+){0,2} de NOMBRE`,
  'fans?|fanpages?|fanclubs?|fandom|fanmade|fanarts?|updates?|seguidor(?:a|as|es)?|hinchas?|inspire[ds]?|inspirad\\w*|theme|themed|tematic[oa]s?',
  ...IMITACIONES,
  '(?:para|a|al) (?:(?:el|un|ir|al) )*show|(?:show|gira)s? de NOMBRE',
  ...DIBUJOS_Y_MUNIECOS,
  // Tapas, afiches y capturas.
  'covers?|albums?|discos?|vinyls?|vinilos?|cds?|lps?|mixtapes?|tapas?|portadas?|caratulas?|tracklists?|lyrics',
  'posters?|afiches?|wallpapers?|fondos? de pantalla|backgrounds?|flyers?|memes?|collages?|mood ?boards?|screenshots?|capturas?|templates?|plantillas?|phone cases?|fundas?',
  ...EN_VENTA,
  'for (?:men|women|him|her)|para (?:hombres?|mujer(?:es)?)|unisex',
];
/** Si un texto ya simplificado tiene alguna de esas partes, con palabras enteras. */
const conAlguna = (partes: readonly string[]) => new RegExp(` (?:${partes.join('|')})(?= )`);
const NO_VA = conAlguna(TITULOS_QUE_NO_VAN);
/** "Kanye West outfit ideas": casi siempre es él, pero puede ser alguien que lo imita. */
const QUIZAS = / (?:ideas?|inspo|inspiration|inspiracion(?:es)?)(?= )/;

/** "$45", "€ 30", "120 USD". No es la "$" de A$AP: tiene que haber un número. */
const PRECIO = /[$€£]\s?\d|\d\s?(?:€|£|usd\b|eur\b|ars\b)/i;

/** "Pin by Fulana on Bad Bunny": quién lo guardó no importa. */
const PIN_DE_ALGUIEN = /^\s*pin (?:by|de) .{1,60}? (?:on|en|em) (?=\S)/i;
/** Partes fijas de un título que se leerían mal: quién lo guardó en Pinterest, el final de los de Instagram, "E! News", la red X… */
const PARTES_QUE_SOBRAN: readonly RegExp[] = [
  PIN_DE_ALGUIEN,
  /\b(?:photos? and videos?|fotos y v[ií]deos)\b/gi,
  /\be! ?(?:news|online|entertainment)?/gi,
  /(?:\b(?:on|en)|\/)\s+x(?=\s*(?::|$))/gi,
  /\bout and about\b|\bdolce\s*(?:&|and)\s*gabbana\b/gi,
];

// Lectura del título -----------------------------------------------------------------------------------------------

/** En minúsculas, sin tildes y con "|" en el lugar de los signos. "A$AP" es "asap", "P!nk" es "pink" y "Jay-Z" es "jay z". */
function simplificarTitulo(titulo: string): string {
  return titulo
    .replace(/&amp;/gi, '&')
    .replace(/&(?:#39|quot|apos);/gi, "'")
    .normalize('NFD')
    .replace(/\p{M}|\p{Cf}/gu, '')
    .replace(/\$(?=\p{L})/gu, 's')
    .replace(/(\p{L})!(?=\p{L})/gu, '$1i')
    .toLowerCase()
    .replace(/([\p{L}\p{N}])&(?=[\p{L}\p{N}])/gu, '$1') // H&M, R&B
    .replace(/&|\s\+\s/g, ' and ')
    .replace(/\bw\/\s?/g, ' with ')
    .replace(/['’‘`´]/g, ' ')
    .replace(/([\p{L}\p{N}])-(?=[\p{L}\p{N}])/gu, '$1 ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ` ${CORTE} `)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Las palabras de un nombre, sin los signos: "J. Balvin" → ["j", "balvin"]. */
const palabrasDelNombre = (nombre: string) => simplificarTitulo(nombre).split(' ').filter((palabra) => palabra !== '' && palabra !== CORTE);

const ARTICULOS_DE_ALIAS = new Set(['the', 'el', 'la', 'los', 'las', 'a', 'an', 'un', 'una', 'il', 'le']);
const MIN_LETRAS_ALIAS = 7;

function esAliasSeguro(palabras: readonly string[]): boolean {
  const propias = palabras.filter((palabra) => !ARTICULOS_DE_ALIAS.has(palabra));
  return propias.length >= 2 && propias.join('').length >= MIN_LETRAS_ALIAS;
}

/** Los alias que alcanzan para reconocerlo en cualquier título: dos palabras o más, sin contar artículos. */
const aliasSeguros = (alias: readonly string[]): string[][] => alias.map(palabrasDelNombre).filter(esAliasSeguro);

const MIN_LETRAS_ALIAS_SUELTO = 5;

/**
 * Los alias de una sola palabra que son parte de su nombre: "Messi", "Kanye". Los demás casi siempre son otra cosa en un
 * título de moda: "Yeezy" es una marca; "Leo", un nombre; "The Artist", cualquiera.
 */
function aliasSueltos(alias: readonly string[], principal: readonly string[]): string[] {
  if (principal.length < 2) return [];
  return alias.map(palabrasDelNombre).flatMap(([palabra, ...resto]) => {
    const esSuya = resto.length === 0 && palabra?.length >= MIN_LETRAS_ALIAS_SUELTO && principal.includes(palabra);
    return esSuya && !VECINAS.has(palabra) && !NOMBRES_AMBIGUOS.has(palabra) ? [palabra] : [];
  });
}

/** Con qué nombre se lo busca: con uno de una o dos letras ("Ye") saldría cualquier cosa, y ahí va su primer alias seguro. */
export function nombreParaBuscar({ nombre, alias }: Pick<ArtistaDeLooks, 'nombre' | 'alias'>): string {
  if (palabrasDelNombre(nombre).join('').length > 2) return nombre;
  return alias.find((uno) => esAliasSeguro(palabrasDelNombre(uno))) ?? nombre;
}

/** Si buscar ese nombre trae cualquier otra cosa: "Pink outfits". */
const esNombreAmbiguo = (palabras: readonly string[]) =>
  palabras.length === 1 && (palabras[0].length <= 2 || NOMBRES_AMBIGUOS.has(palabras[0]));

const MIN_LETRAS_NOMBRE_PEGADO = 4;

/** Un nombre entero, con o sin signos en el medio, o todo pegado como en un hashtag ("#badbunny"). */
function patronDeNombre(palabras: readonly string[]): string {
  const pegado = palabras.join('');
  const separado = palabras.join(`(?: \\${CORTE})? `);
  return palabras.length > 1 && pegado.length >= MIN_LETRAS_NOMBRE_PEGADO ? `${separado}|${pegado}` : separado;
}

const enteras = (patrones: readonly string[]) => new RegExp(`(?<= )(?:${patrones.join('|')})(?= )`, 'g');

/** Un usuario de Instagram, sin "@" ni espacios; null si no tiene forma de usuario. */
export function usuarioDeInstagram(valor: string | null): string | null {
  const usuario = (valor ?? '').trim().replace(/^@/, '').toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(usuario) ? usuario : null;
}

// Las reglas -------------------------------------------------------------------------------------------------------

const esNumero = (palabra: string) => /^\d/.test(palabra);
const esDetalle = (palabra: string) => DETALLES.has(palabra) || esNumero(palabra);

/** Lo que viene después de "with", "and", "con" o "y" es ropa y no una persona: "with black hoodie", "black and white". */
function sigueRopa(palabras: readonly string[], conector: number): boolean {
  let hayDetalle = false;
  for (const palabra of palabras.slice(conector + 1)) {
    if (LOOKS_Y_PRENDAS.has(palabra)) return true;
    if (palabra === CORTE || palabra === NOMBRE || CONECTORES.has(palabra)) break;
    if (!esDetalle(palabra)) return false;
    hayDetalle = true;
  }
  const anterior = palabras[conector - 1] ?? '';
  return hayDetalle && (LOOKS_Y_PRENDAS.has(anterior) || esDetalle(anterior));
}

/** Si la palabra pegada al nombre no puede ser un apellido, un nombre de pila ni alguien suyo. */
const esVecinaSegura = (palabra: string | undefined) =>
  palabra === undefined || palabra === CORTE || palabra === NOMBRE || VECINAS.has(palabra) || esNumero(palabra) || /^\w{3,}(?:ing|ed)$/.test(palabra);

function vecinasSeguras(palabras: readonly string[], lugar: number, esSuelto: boolean): boolean {
  const esPosesivo = palabras[lugar + 1] === 's'; // "Drake's…"
  if (esPosesivo) return esVecinaSegura(palabras[lugar + 2]) && (!esSuelto || esVecinaSegura(palabras[lugar - 1]));
  return !esSuelto || (esVecinaSegura(palabras[lugar - 1]) && esVecinaSegura(palabras[lugar + 1]));
}

interface TituloLeido {
  palabras: string[]; // con NOMBRE (o NOMBRE_SUELTO) en el lugar del artista
  enteros: string[]; // las mismas, pero con cada nombre suelto como estaba escrito: "emilia"
}

/** `valeLaCuenta`: si alcanza con su cuenta oficial. */
type LectorDeTitulos = (texto: string, valeLaCuenta: boolean) => TituloLeido;

/** Arma una sola vez lo que depende del artista: después se usa con cientos de textos. `masSueltos`: otras palabras que son solo suyas. */
function createLector({ nombre, alias, instagram }: ArtistaDeLooks, masSueltos: readonly string[] = []): LectorDeTitulos {
  const principal = palabrasDelNombre(nombre);
  const esSuelto = principal.length === 1;
  const pegado = principal.join('');
  const usuario = usuarioDeInstagram(instagram);

  // Los más largos primero: "Tyler, the Creator" antes que otro alias que empiece igual.
  const completos = [...(esSuelto || pegado === '' ? [] : [principal]), ...aliasSeguros(alias)].sort((a, b) => b.length - a.length);
  const nombreCompleto = enteras([...completos.map(patronDeNombre), CUENTA_OFICIAL]);
  const nombreSuelto = esSuelto ? enteras([pegado]) : null;
  const otrosSueltos = [...aliasSueltos(alias, principal), ...masSueltos];
  const aliasSuelto = otrosSueltos.length > 0 ? enteras(otrosSueltos) : null;
  // Sin "@", un usuario corto o igual al nombre se confunde con una palabra cualquiera.
  const pideArroba = usuario !== null && (usuario.length < 5 || usuario === pegado);
  const cuenta = usuario && new RegExp(`(?<![\\w.@])@${pideArroba ? '' : '?'}${usuario.replace(/\./g, '\\.')}(?![\\w]|\\.\\w)`, 'gi');

  return (titulo, valeLaCuenta) => {
    let crudo = titulo;
    for (const parte of PARTES_QUE_SOBRAN) crudo = crudo.replace(parte, ' ');
    if (cuenta) crudo = crudo.replace(cuenta, valeLaCuenta ? ` ${CUENTA_OFICIAL} ` : ` ${CORTE} `);

    const entero = ` ${simplificarTitulo(crudo)} `.replace(nombreCompleto, NOMBRE);
    let texto = entero;
    // "P!nk" escrito tal cual no se confunde con un color.
    const inconfundible = !esNombreAmbiguo(principal) || PROFESIONES.test(texto) || (/[$!]/.test(nombre) && crudo.toLowerCase().includes(nombre.toLowerCase()));
    if (nombreSuelto && inconfundible) texto = texto.replace(nombreSuelto, NOMBRE_SUELTO);
    // Si ya está su nombre entero, "Kanye" a secas no dice nada nuevo.
    if (aliasSuelto && !texto.includes(` ${NOMBRE} `)) texto = texto.replace(aliasSuelto, NOMBRE_SUELTO);
    return { palabras: texto.trim().split(' '), enteros: entero.trim().split(' ') };
  };
}

const esElArtista = (palabra: string | undefined) => palabra === NOMBRE || palabra === NOMBRE_SUELTO;
const unificarNombres = (palabras: readonly string[]) => palabras.map((palabra) => (esElArtista(palabra) ? NOMBRE : palabra));

/** 'quizas' = lo nombra solo a él, pero no es seguro que sea una foto suya: sirve si faltan otras. */
export type VeredictoDeTitulo = 'si' | 'quizas' | 'no';

/** `valeLaCuenta`: si alcanza con que nombre a su cuenta oficial. */
export type FiltroDeTitulos = (titulo: string, valeLaCuenta: boolean) => VeredictoDeTitulo;

/** La regla de Google. */
export function createFiltroDeTitulos(artista: ArtistaDeLooks): FiltroDeTitulos {
  const leer = createLector(artista);
  return (titulo, valeLaCuenta) => {
    const crudo = titulo.slice(0, MAX_LARGO_TITULO_LEIDO);
    if (PRECIO.test(crudo)) return 'no';
    const { palabras } = leer(crudo, valeLaCuenta);
    const lugares = palabras.flatMap((palabra, lugar) => (esElArtista(palabra) ? [lugar] : []));
    if (lugares.length === 0) return 'no';
    if (!lugares.every((lugar) => vecinasSeguras(palabras, lugar, palabras[lugar] === NOMBRE_SUELTO))) return 'no';

    const unificadas = unificarNombres(palabras);
    const unido = ` ${unificadas.join(' ')} `;
    const hayOtra = unificadas.some((palabra, lugar) => CONECTORES.has(palabra) && !sigueRopa(unificadas, lugar));
    if (hayOtra || NO_VA.test(unido)) return 'no';
    return QUIZAS.test(unido) ? 'quizas' : 'si';
  };
}

// Los pines de Pinterest: palabras y nombres -----------------------------------------------------------------------

/** Más palabras que no son el nombre de nadie. Ninguna descarta: solo evitan leer "Cozy Fall Vibes" como una persona. */
const PALABRAS_COMUNES = new Set(
  listaDePalabras(`
  vibe vibes core era tour live stage show shows festival concert backstage game nba party wedding birthday work office school gym beach
  church travel vacation trip airport city town club night day date dinner brunch weekend season seasonal weather cold warm rainy sunny
  man men mens woman women womens girl girls boy boys guy guys male female ladies teen adult people couple friends
  hair haircut hairstyle beard mustache nails tattoo tattoos makeup face eyes smile body height dog cat car truck motorcycle bike guitar
  mic microphone phone flowers trophy award music musician video song album new old young og art artist design designer photography
  photographer photoshoots editorial campaign magazine cover interview press collection collab runway show front row moment moments
  bad cute hot handsome beautiful pretty perfect nice amazing awesome great good money rich quiet luxury academia grunge goth punk rock
  y2k opium gorpcore blokecore acubi boho preppy skater hippie western cowboycore urban trendy trend trends modern european american
  korean japanese italian french latin latino latina puerto rican rico colombian spanish stylish swaggy cozy comfy comfortable clean
  fresh fire lit goals minimalist basic basics essentials essential staple staples favorites faves save saved follow click link bio more
  other others everything everyone nothing something me you him them it us my your our this that these those here there who be been do does
  did can will would should could make get got go see watch love loves like likes want need know think say says just really also always
  never only every each some any no not but or so if then than too very about into over under up down off out by be one two three
  daily details detail color colors colour colours palette combo combos combination mix match matching layers layering texture fabric
  silhouette tone tones wash size sizes piece pieces item items closet lookbook board feed grid page part vol edition version style
  masculino masculina femenino femenina hombre hombres mujer mujeres chico chicos chica chicas pelo cabello barba bigote auto moto perro
  gato flores premio musica cancion noche dia fiesta boda cumple trabajo oficina escuela playa ciudad viaje frio calor lluvia
  mas menos muy bien todo toda nada algo este esta estos estas ese esa eso aqui aca ahi ser estar tener hacer ver mira guarda sigue
  tendencia tendencias moderno moderna basico basicos comodo comodos lindo linda lindos bonito bonita hermoso facha fachero facheros pinta
  detalles combinacion combinaciones combinar tonos parte
  tank tanks bikini swimsuit underwear slides clogs knitwear outerwear tailoring footwear kicks bandana durag ring rings bracelet brooch
  jewels bow bowtie camo tights kilt kimono pava
  adidas nike puma reebok jordan jordans converse vans yeezy yeezys asics salomon crocs ugg birkenstock timberland balenciaga gucci prada
  dior chanel fendi versace givenchy loewe jacquemus bottega celine burberry moncler valentino hermes balmain supreme stussy bape
  carhartt levi levis dickies wrangler zara bershka uniqlo asos diesel lacoste oakley cartier rolex fenty skims nocta marni amiri kenzo
  moschino lemaire coperni courreges schiaparelli mugler alaia ferragamo etro missoni cavalli blumarine ganni sandro mango stradivarius
  gap hollister abercrombie champion fila umbro kappa hoka corteiz rhude sacai undercover visvim kapital acne swarovski bulgari rimowa
  pepsi spotify apple barbie bunny west coast rubia rubio morocha morocho pelirroja pelirrojo blonde blond brunette ginger redhead`),
);

/**
 * Nombres de pila. Faltan a propósito los que también son una ciudad, una prenda o una palabra de todos los días ("Paris",
 * "Jordan", "Jean", "Summer", "Clara"): con ellos quedarían afuera fotos que no nombran a nadie.
 */
const NOMBRES_DE_PILA = new Set(
  listaDePalabras(`
  aaron adam adrian agustin agustina aitana alan albert alejandro alejandra alessandro alex alexa alexandra alexis alice alicia allison
  alvaro amanda amelia amy ana andrea andres andrew angela angelina anna anne anthony antonela antonella antonio ariana arthur ashley barbara
  benito benjamin beth bianca billie bradley brandon brenda brian bruno bryan caitlin camila candela carla carlos carmen caroline catherine
  cecilia charles charlie chiara chloe chris christina christopher cindy claire claudia cody colin connor courtney cristian cristina
  daniel daniela danielle david deborah denise dennis derek diana diego dominic donald dua dylan eduardo edward elena elijah elizabeth
  ellen elsa emilia emily emma enzo eric erica erika erin esteban ethan eva evan evelyn facundo federico felipe fernanda fernando
  florencia francisca francisco franco gabriel gabriela gabriella gary george georgina gigi gina giovanni gisele gonzalo guillermo
  gustavo hailey haley hannah harry hector helen henry hugo ian ignacio ines irina isaac isabel isabella ivan jacob jake james jamie
  jason javier jeff jeffrey jenna jennie jennifer jenny jeremy jessica jim jimmy joaquin joe joel john johnny jonathan jorge jose joseph
  joshua juan juana julia julian juliana julie julieta justin kaia karen karina karl kate katherine kathy katie keith kelly kendall
  kendra kendrick kevin khloe kim kimberly kourtney kristen kyle kylie laura lauren lautaro leah leo leonardo leslie lewis liam lionel lisa logan lorena
  lucas lucia luis luke madelyn malena manuel marcela marcelo marcus margaret margot maria mariana mariano mario martin martina mateo
  matias matilda matt matthew mauro maxim megan melissa micaela michael michelle miguel mike miley millie monica nahuel naomi natalia natalie
  nathan nicholas nick nicolas nicole noah nora oliver olivia omar oriana pablo pamela patricia patrick paul paula pedro penelope peter
  phoebe rachel rafael ramiro ramon raquel raul rebecca ricardo richard robert roberto rocio rodrigo roger ronald ryan sabrina samantha
  samuel sandra sara sarah sebastian selena sergio shawn simon sofia sofie sophia sophie stefan stephanie stephen steve steven susan
  taylor teresa thiago thomas tiffany tim timothee timothy tina tom tomas tony travis tyler ulises valentina valentin valeria vanessa
  veronica vicente victor vincent walter wanda wendy william yamila zachary zoe`),
);
/** "San Diego", "Santa Monica", "St James". */
const SANTOS = new Set(['san', 'santa', 'santo', 'st', 'saint']);

/** Los más fotografiados, para reconocerlos aunque el pin no diga nada más. Con "/", otros nombres del mismo. No hace falta que estén todos. */
const FAMOSOS = `
  kendall jenner, kylie jenner, kris jenner, kim kardashian, khloe kardashian, kourtney kardashian, hailey bieber / hailey baldwin,
  justin bieber, gigi hadid, bella hadid, kaia gerber, cindy crawford, kate moss, naomi campbell, irina shayk, cara delevingne,
  emily ratajkowski, rosie huntington whiteley, candice swanepoel, adriana lima, gisele bundchen, winnie harlow, emma chamberlain,
  matilda djerf, devon lee carlson, alexa chung, sofia richie, olivia palermo, iris law, luka sabbat, wisdom kaye, jacob rott,
  zendaya, tom holland, timothee chalamet, jacob elordi, austin butler, robert pattinson, brad pitt, ryan gosling, ryan reynolds,
  blake lively, leonardo dicaprio, johnny depp, keanu reeves, jeremy allen white, paul mescal, adam sandler, jonah hill, pete davidson,
  chris evans, chris hemsworth, pedro pascal, michael b jordan, margot robbie, sydney sweeney, jenna ortega, anya taylor joy,
  ana de armas, elle fanning, angelina jolie, jennifer aniston, jennifer lawrence, jennifer lopez / jlo, scarlett johansson,
  emma watson, emma stone, emilia clarke, emilia attias, nicole kidman, natalie portman, megan fox, dove cameron,
  sarah jessica parker, carrie bradshaw, blair waldorf, rachel green, harry potter, victoria beckham, david beckham,
  kate middleton, meghan markle, prince harry, princess diana / lady diana / lady di, carolyn bessette, jackie kennedy,
  taylor swift, travis kelce, travis scott, kanye west / kanye, bianca censori, julia fox, north west, rihanna, asap rocky, asap ferg,
  tyler the creator, frank ocean, omar apollo, playboi carti, ken carson, destroy lonely, lil uzi vert, lil yachty, lil baby, lil wayne,
  lil peep, lil nas x, lil durk, gunna, young thug, 21 savage, metro boomin, drake, drake bell, drake maye, drake london, nick drake,
  the weeknd, kendrick lamar, j cole, pharrell williams / pharrell, jay z, snoop dogg, eminem, 50 cent, tupac, notorious big, post malone,
  machine gun kelly, jack harlow, central cee, skepta, stormzy, beyonce, billie eilish, ariana grande, selena gomez, dua lipa,
  olivia rodrigo, sabrina carpenter, charli xcx, chappell roan, doja cat, sza, cardi b, nicki minaj, megan thee stallion, ice spice,
  tate mcrae, addison rae, lana del rey, kali uchis, lady gaga, madonna, miley cyrus, britney spears, paris hilton, nicole richie,
  camila cabello, shawn mendes, charlie puth, harry styles, niall horan, zayn malik, louis tomlinson, liam payne, one direction,
  bruno mars, usher, chris brown, michael jackson, freddie mercury, kurt cobain, elvis presley, david bowie, mick jagger, jim morrison,
  pink pantheress, blackpink, jennie kim, lalisa manoban, jungkook, taehyung, g dragon, stray kids, newjeans,
  bad bunny / conejo malo, omar courtz, karol g, karol sevilla, maluma, j balvin, rauw alejandro, myke towers, feid / ferxxo,
  jhayco / jhay cortez, anuel aa / anuel, ozuna, arcangel, daddy yankee, nicky jam, don omar, wisin, yandel, farruko, sech, lunay,
  bryant myers, eladio carrion, alvaro diaz, dei v, clarent, chris lebron, de la ghetto, nengo flow, lenny tavarez, justin quiles,
  jc reyes, tokischa, young miko, villano antillano, rainao, residente, becky g, natti natasha, anitta, el alfa, manuel turizo,
  sebastian yatra, ricky martin, marc anthony, romeo santos, enrique iglesias, alejandro sanz, alejandro fernandez, shakira, belinda,
  danna paola / danna, kenia os, thalia, angela aguilar, christian nodal, peso pluma, natanael cano, junior h, ivan cornejo,
  gabito ballesteros, tito double p, oscar maydon, luis r conriquez, fuerza regida, grupo frontera, rosalia, rosalia lombardo,
  rosalia de castro, c tangana, quevedo, aitana, bad gyal, rels b, saiko, morad, omar montes, nathy peluso, bizarrap, duki, ysy a, khea,
  nicki nicole, maria becerra, tini stoessel / tini, emilia mernes, cazzu, tiago pzk, lit killah, paulo londra, rusherking, neo pistea,
  la joaqui, milo j, wos, ca7riel, paco amoroso, lali esposito, china suarez, wanda nara, mauro icardi, antonela roccuzzo, lionel messi,
  mateo retegui, cristiano ronaldo, georgina rodriguez, neymar, kylian mbappe, jude bellingham, lewis hamilton, michael jordan,
  kobe bryant, lebron james, stephen curry, shai gilgeous alexander, kyle kuzma, jordan clarkson`
  .split(',')
  .map((grupo) => grupo.split('/').map((nombre) => listaDePalabras(nombre)));
/** Estos también son una palabra: "Mora outfits" habla de él; "vestido color mora", no. */
const FAMOSOS_QUE_SON_PALABRAS = ['mora', 'trueno'];

/** Diseñadores y modelos de calzado que se llaman como una persona. No son quien está en la foto: se sacan antes de leer. */
const MARCAS_CON_NOMBRE = new RegExp(
  `\\b(?:${[
    'air jordans?|stan smiths?|chuck taylors?|mary janes?|do?c(?:tor)?\\.? martens?|dr\\.? martens?|calvin klein|tommy hilfiger|tommy jeans|ralph lauren|marc jacobs',
    'michael kors|tom ford|alexander (?:mcqueen|wang)|stella mccartney|vivienne westwood|louis vuitton|(?:yves )?saint laurent|christian (?:dior|louboutin)',
    'rick owens|raf simons|helmut lang|giorgio armani|hugo boss|ed hardy|fred perry|paul smith|martine rose|(?:maison )?martin margiela|karl lagerfeld',
    'kate spade|tory burch|jimmy choo|steve madden|sam edelman|carolina herrera|oscar de la renta|jean paul gaultier|thom browne|jonathan anderson|daniel wellington',
    'isabel marant|eric emanuel|heron preston|junya watanabe|richard mille|tiffany (?:&|and) co',
  ].join('|')})\\b`,
  'gi',
);

// Los pines de Pinterest: qué los deja afuera ----------------------------------------------------------------------

/** Qué ponerse para ir a verlo. Lo que usó el artista es otra cosa: "Karol G concert looks", "Bad Bunny's outfit for the concert". */
const PARA_IR_A_VERLO = [
  '(?:what|how) (?:\\S+ )?(?:people|everyone|everybody|fans|girls|guys|we|i) (?:wear|wore|wearing|are wearing|dressed)|people wore|what to wear',
  '(?:uso|llevo|se puso) la gente|la gente (?:uso|llevo|se puso|vestida)|(?:looks?|outfits?|fits?|ropa) (?:del publico|de la gente)|girls? night|noche de chicas|que (?:ponerse|ponerme|me pongo|me puse|llevar (?:a|al|para))|como ir vestid[oa]',
  '(?:para|pa) (?:ir )?(?:a )?ver a NOMBRE|to see NOMBRE|to (?:the |a |an )?NOMBRE (?:s )?(?:concert|show|tour|residency)|(?:para|al) (?:el |un |la |ir al |ir a la )?(?:concierto|recital|show|gira|tour|residencia) de NOMBRE|para ir a NOMBRE',
  '(?:concert|concierto|recital) (?:outfits?|fits?|attire|clothes|wear|inspo|ideas|ootd)|(?:concert|concierto|festival|tour|show) (?:outfits?|looks?|fits?) (?:ideas?|inspo|inspiration)',
  '(?:outfits?|fits?|fit check|ropa) (?:NOMBRE )?(?:de |del )?(?:concierto|recital)|(?:outfits?|fits?|fit check) NOMBRE concert|(?<!NOMBRE s )(?:outfits?|looks?|fits?|ropa) (?:\\S+ )?(?:for|to|para|al) (?!(?:his|her|su) )(?:\\S+ ){0,4}(?:concert|concierto|recital|festival)',
];
/** El que se saca la foto es otro. */
const FOTO_PROPIA = [
  '(?:get|getting) ready with me|(?:outfit|look|fit) (?:of the day|del dia|de hoy)|today s (?:outfit|look|fit)|my (?:outfit|look|fit)s?|mis? (?:outfit|look)s?',
  '(?:alistate|arreglate|preparate|vestite|vistete) conmigo',
];
/** Frases enteras sobre la foto: descartan en cualquier texto, aunque lo nombre. */
const FRASES_QUE_DESCARTAN = [
  ...PARA_IR_A_VERLO,
  '(?:outfits?|looks?|fits?) inspired|inspired (?:outfits?|looks?|fits?|style|fashion)|inspired by NOMBRE|(?:outfits?|looks?|fits?|ropa|conjuntos?) inspirad[oa]s?|inspirad[oa]s? en NOMBRE',
  'NOMBRE (?:inspired|themed?|costumes?|cosplay\\w*|look ?alikes?|impersonators?)|(?:disfra(?:z|ces)|cosplay|costumes?) (?:de|of) NOMBRE|al estilo (?:de )?NOMBRE',
  '(?:dress(?:ed|es|ing)?|vestid[oa]s?|vestir(?:se|te|me)?|vestite) (?:up )?(?:as|like|de|como) NOMBRE|recreat\\w* NOMBRE|recre\\w+ (?:el |un |los )?(?:looks?|outfits?) de NOMBRE',
  'fan ?(?:arts?|clubs?|pages?|made|edits?|fics?)|[^ ]+fans',
  '(?:drawing|sketch|illustration|cartoon|caricature|doll|figurine|screenshot|dibujo|ilustracion|caricatura|muneco)s? (?:of|de)|(?:digital|ai|pixel) art|collages? (?:of|de|con|with)|(?:outfits?|photo|image) collage',
  'ai (?:generated|fashion|models?|images?|photos?|edits?|outfits?|looks?)|(?:made|created|hech[oa]|cread[oa]|generad[oa]) (?:with|by|con|por) (?:ai|ia|chatgpt)',
  'inteligencia artificial|artificial intelligence|midjourney|prompts?',
  'shop (?:the|this|his|her) (?:look|outfit|style)|add to cart|free shipping|envios? gratis|(?:for|on) sale|en venta|(?:on|from|in|en) (?:my |mi )?(?:etsy|ebay|amazon|aliexpress|temu|shein|redbubble)',
  'NOMBRE (?:(?:graphic|vintage|tour) )*(?:t shirts?|tshirts?|tees?|shirts?|hoodies?|sweatshirts?|merch)|\\d+ (?:dollars?|bucks|euros?|dolares|pesos|soles)',
];
/** Lo mismo con una palabra sola. Alcanza en un título y en el nombre de un tablero; en una descripción, no: "greets his fans". */
const PALABRAS_QUE_DESCARTAN = [
  'fans?|fandom|seguidor(?:a|as|es)|hinchas?|inspired|inspirad[oa]s?|themed|theme party|cosplay\\w*|costumes?(?! institute)|disfra(?:z|ces)|halloween',
  'look ?alikes?|doppelgangers?|clon|clones|doble de|imitador\\w*|impersonators?|tribute (?:act|band|artist|show)|how to|como vestir\\w*|steal (?:his|her|the|their)|get (?:the|his|her) (?:look|style)|dupes?',
];
const FOTO_PROPIA_ABREVIADA = ['ootds?|grwm'];
const TAPAS_Y_MERCH = [
  '(?:album|magazine|cd|vinyl|book) covers?|cover art|(?:tapa|portada|caratula)s? de|posters?|afiches?|flyers?|lyrics|memes?|collages?|mood ?boards?',
  'screenshots?|capturas? de pantalla|templates?|plantillas?|phone cases?|fundas? (?:de|para)',
  '(?:remeras?|camisetas?|playeras?|poleras?|camisas?|buzos?|sudaderas?|hoodies?|gorras?|zapatillas?|tenis|medias|collar(?:es)?|cadenas?)(?: [^ |]+)? de NOMBRE',
];

const NO_VA_EN_EL_TITULO = conAlguna([
  ...FRASES_QUE_DESCARTAN,
  ...PALABRAS_QUE_DESCARTAN,
  ...FOTO_PROPIA,
  ...FOTO_PROPIA_ABREVIADA,
  ...LO_USA_OTRO,
  ...DIBUJOS_Y_MUNIECOS,
  ...TAPAS_Y_MERCH,
  ...EN_VENTA,
]);
/** Si el título ya lo nombra. Si no, la descripción es lo que dice de quién es la foto y se la mira como a un título. */
const NO_VA_EN_LA_DESCRIPCION = conAlguna([...FRASES_QUE_DESCARTAN, ...FOTO_PROPIA, ...FOTO_PROPIA_ABREVIADA]);
/** Una máquina cuenta todo lo que ve: "a man dressed up in a suit in front of a poster" no dice nada malo de la foto. */
const NO_VA_EN_EL_ALTERNATIVO = conAlguna([
  ...FRASES_QUE_DESCARTAN,
  ...FOTO_PROPIA,
  '(?:cartoon|animated|anime) (?:character|man|woman|boy|girl|image|picture)|(?:is|are) drawn|collages?|price tags?',
  '(?:wears?|wearing)(?: [^ |]+){0,6} NOMBRE', // "a t-shirt with bad bunny on it"
]);
/** Si el título no lo nombra. "Bad Bunny concert" es de quien junta ideas para ir. */
const NO_VA_EN_EL_TABLERO = conAlguna([
  ...FRASES_QUE_DESCARTAN,
  ...PALABRAS_QUE_DESCARTAN,
  ...DIBUJOS_Y_MUNIECOS,
  'collages?|merch|merchandise|NOMBRE (?:concert|concierto)|(?:concert|concierto|recital) (?:de )?NOMBRE',
]);
const TABLERO_DE_FOTOS_PROPIAS = conAlguna([...FOTO_PROPIA, ...FOTO_PROPIA_ABREVIADA]);

/** "Outfit ideas", "men outfit inspo": sin su nombre es ropa de cualquiera. */
const SON_IDEAS = conAlguna(['ideas?|inspos?|inspirations?|inspiracion(?:es)?|aesthetics?']);

const CON_GENTE_SUYA = conAlguna(GENTE_SUYA);
/** No hablan de otra persona: "Emilia con vestido de novia", "Maluma Baby". */
const PARECEN_GENTE_SUYA = / (?:vestidos?|trajes?|look) de novi[oa]s?(?= )|(?<=NOMBRE) baby(?= )| baby(?= NOMBRE)/g;

const MUJERES = 'wom[ae]ns?|girls?|females?|lady|ladies|mujer(?:es)?|chicas?|nenas?|femenin[oa]s?';
const HOMBRES = 'm[ae]ns?|guys?|boys?|males?|hombres?|chicos|masculin[oa]s?';
/** "Bad Bunny outfits mujer", "for women", "girls Bad Bunny outfit". Una mujer nombrada de otra forma no cuenta: "with a woman". */
const ropaPara = (quienes: string) =>
  conAlguna([
    `(?:outfits?|looks?|fits?|atuendos?) (?:(?:de|para|for|NOMBRE|casual|cute|inspo|ideas?|aesthetic|concert|concierto|festival|party|summer|winter|verano|invierno|street|style) )*(?:${quienes})`,
    `(?:for|para) (?:${quienes})(?! s )`, // "for Women's Wear Daily" es una revista
    `(?:${quienes}) (?:s )?(?:NOMBRE )?(?:outfits?|looks?|fits?)`,
  ]);
/** Del género del artista: qué lo menciona, y qué dice que la ropa o la foto son del otro. */
const SEGUN_EL_GENERO = {
  male: { suyo: conAlguna([HOMBRES]), otro: conAlguna([MUJERES]), ropaDelOtro: ropaPara(MUJERES) },
  female: { suyo: conAlguna([MUJERES]), otro: conAlguna([HOMBRES]), ropaDelOtro: ropaPara(HOMBRES) },
  unisex: null,
};
const DICE_CHICOS = conAlguna(['toddlers?|kids|(?:baby|little) (?:boy|girl)s?|nin[oa]s?|nen[ea]s?|bebes?']);

// Los pines de Pinterest: la lectura -------------------------------------------------------------------------------

/** Lo que Pinterest agrega solo, con el nombre de quien lo guardó. */
const QUIEN_LO_SUBIO: readonly RegExp[] = [
  PIN_DE_ALGUIEN,
  /^\s*pin by [^|·.]{1,60}$/i,
  /\b(?:this|este) pin (?:was|is|fue) (?:discovered|created|found|saved|descubierto|creado|guardado) (?:by|por) [^.]{1,60}\.?/gi,
  /\b(?:discover|descubre|descubrí) \([^)]{1,30}\)[^.]{0,60}pinterest\.?/gi,
];
/** Letras de adorno, que no son letras para una búsqueda: "𝖇𝖆𝖉 𝖇𝖚𝖓𝖓𝖞". */
const LETRAS_DE_ADORNO = /[\u{1D400}-\u{1D7FF}\uFF01-\uFF5E]+/gu;
/**
 * Un texto de un pin sin el nombre de quien lo subió: no hace falta para nada y es de un particular. Lo primero es recortarlo:
 * son textos de cualquiera, y uno larguísimo haría lenta toda la lectura.
 */
export function sinQuienLoSubio(texto: string): string {
  const corto = texto.trim().slice(0, MAX_LARGO_TITULO_LEIDO).replace(/\s+/g, ' ');
  const legible = corto.replace(LETRAS_DE_ADORNO, (letras) => letras.normalize('NFKC'));
  return QUIEN_LO_SUBIO.reduce((limpio, parte) => limpio.replace(parte, ' '), legible).trim();
}

/** De quién es la foto, no quién está en ella: "via @revista", "Photo by Ana Pérez". */
const CREDITOS: readonly RegExp[] = [
  /(?:\b(?:via|follow|credits?|source|fuente|cr[eé]ditos?|(?:photo|pic|foto)(?: by| por)?|ph)\b|📸|📷) ?(?:: ?)?@[\w.]+/giu,
  /\b(?:[Pp]hoto(?:graph(?:ed|y)|s)?|[Ss]hot|[Ff]otos?) (?:by|por) (?:\p{Lu}[\p{L}.]+ ?){1,3}/gu,
];

export type TextosDePin = Pick<FotoEncontrada, 'titulo' | 'descripcion' | 'alternativo' | 'tablero'>;

/** 'sin_nombre' = ningún texto dice de quién es, o no es seguro. */
export type VeredictoDePin = 'lo_nombra' | 'sin_nombre' | 'no';

/** Un texto de un pin, ya leído. */
interface TextoDePin {
  palabras: string[]; // con NOMBRE donde lo nombra
  unido: string; // las mismas, para buscar partes enteras
  original: string; // igual, pero con su nombre tal como estaba escrito
  conMayuscula: ReadonlySet<string>;
  loNombra: boolean;
  esDeUnTocayo: boolean; // "Nick Drake", "Emilia Clarke"
  mencionaUnaCuenta: boolean; // "@usuario", sin contar la suya ni los créditos
}

const esPalabraComun = (palabra: string | undefined) => esVecinaSegura(palabra) || (palabra !== undefined && PALABRAS_COMUNES.has(palabra));
const UNIONES_DE_PERSONAS = new Set([...CONECTORES, 'x', 'ft', 'feat', 'featuring', 'vs', 'versus', 'alongside', 'beside']);
const UNIONES_LARGAS = / (?:next to|junto al?|accompanied by|acompanad[oa] (?:de|por))(?= )/g;

const SOLO_LOOKS = new Set(PALABRAS_DE_LOOK);
const MAX_PALABRAS_HASTA_EL_LOOK = 4;
/** "Rosalía motomami era", "Zendaya Dune premiere": lo que está en el medio es una obra suya y no un apellido. */
const DESPUES_DE_UNA_OBRA = new Set(['era', 'tour', 'premiere', 'press', 'awards', 'campaign']);

/** Si enseguida viene "outfits" o "street style", con palabras comunes en el medio: "Zendaya's best street style". */
function sigueUnLook(palabras: readonly string[], desde: number): boolean {
  const tramo = palabras.slice(desde, desde + MAX_PALABRAS_HASTA_EL_LOOK);
  const look = tramo.findIndex((palabra) => SOLO_LOOKS.has(palabra));
  return look >= 0 && tramo.slice(0, look).every((palabra) => palabra !== CORTE && esPalabraComun(palabra));
}

const LETRAS_DE_UNA_MAL_ESCRITA = 4;
/** Una descripción más corta, en un pin sin título, se lee como si fuera el título. */
const PALABRAS_DE_UNA_ORACION = 7;

/** La regla de Pinterest. */
export function createFiltroDePines(artista: ArtistaDeLooks & Partial<Pick<PersonaPublica, 'genero'>>): (textos: TextosDePin) => VeredictoDePin {
  const oficial = usuarioDeInstagram(artista.instagram);
  const suyas = new Set([artista.nombre, ...artista.alias].flatMap(palabrasDelNombre));
  const esSuFila = (nombres: readonly string[][]) => nombres.some((nombre) => nombre.every((palabra) => suyas.has(palabra)));
  const otrosFamosos = FAMOSOS.filter((nombres) => !esSuFila(nombres)).flat();
  /** Los que no siempre están entre sus alias: "JLo", "Conejo Malo". */
  const apodos = FAMOSOS.filter(esSuFila).flat().map((nombre) => nombre.join(' ')).filter((apodo) => apodo !== palabrasDelNombre(artista.nombre).join(' '));
  const nombraAUnFamoso = enteras(otrosFamosos.map(patronDeNombre));
  const palabrasFamosas = FAMOSOS_QUE_SON_PALABRAS.filter((palabra) => !suyas.has(palabra)).join('|') || CUENTA_OFICIAL;
  const nombraAUnaPalabraFamosa = new RegExp(
    `(?:^|\\|) (?:${palabrasFamosas}) (?:s|en|${PALABRAS_DE_LOOK.join('|')}) | (?:outfits?|looks?|estilo) de (?:${palabrasFamosas}) (?:\\||$)`,
  );

  /** Las de su nombre que no son de nadie más: con "Carti" alcanza; con "Jenner", "Emilia" o "Bunny", no. */
  const soloSuyas = palabrasDelNombre(artista.nombre).filter(
    (palabra, _, { length }) =>
      length > 1 && palabra.length >= MIN_LETRAS_ALIAS_SUELTO && !esPalabraComun(palabra) && !NOMBRES_DE_PILA.has(palabra) && !otrosFamosos.some((nombre) => nombre.includes(palabra)),
  );
  const leerNombre = createLector({ ...artista, alias: [...artista.alias, ...apodos] }, [...soloSuyas, ...apodos.filter((apodo) => !apodo.includes(' '))]);

  /** Con "Pink outfits", Pinterest trae ropa rosa: ahí sí tienen que nombrar a la persona. */
  const hayQueNombrarlo = esNombreAmbiguo(palabrasDelNombre(nombreParaBuscar(artista)));
  const segunSuGenero = SEGUN_EL_GENERO[artista.genero ?? 'unisex'];

  /** "omar courts": se parece demasiado a una suya para ser el apellido de otro. */
  const estaMalEscrita = (palabra: string) =>
    [...suyas].some((suya) => suya.length > LETRAS_DE_UNA_MAL_ESCRITA && suya.slice(0, LETRAS_DE_UNA_MAL_ESCRITA) === palabra.slice(0, LETRAS_DE_UNA_MAL_ESCRITA));
  /** Lo que sigue a un nombre de pila y no es una palabra común ni suya: un apellido. */
  const esOtroApellido = (palabra: string | undefined) =>
    palabra !== undefined && palabra !== 's' && !esElArtista(palabra) && !esPalabraComun(palabra) && !suyas.has(palabra) && !estaMalEscrita(palabra);

  function leer(texto: string): TextoDePin {
    // "📸 @badbunnypr" sí dice de quién es: la subió él.
    const sinCredito = (credito: string) => (oficial !== null && credito.toLowerCase().replace(/\.+$/, '').endsWith(`@${oficial}`) ? credito : ' ');
    const crudo = CREDITOS.reduce((resto, parte) => resto.replace(parte, sinCredito), texto.replace(MARCAS_CON_NOMBRE, ' '));
    const { palabras, enteros } = leerNombre(crudo, true);
    const sueltos = palabras.flatMap((palabra, lugar) => (palabra === NOMBRE_SUELTO ? [lugar] : []));
    const seLeeBien = (palabra: string | undefined) => esElArtista(palabra) || esPalabraComun(palabra) || suyas.has(palabra!);
    const esUnTocayo = (lugar: number) =>
      (NOMBRES_DE_PILA.has(palabras[lugar - 1]) && !suyas.has(palabras[lugar - 1])) || (NOMBRES_DE_PILA.has(enteros[lugar]) && esOtroApellido(palabras[lugar + 1]));
    const unificadas = unificarNombres(palabras);
    return {
      palabras: unificadas,
      unido: ` ${unificadas.join(' ')} `,
      original: ` ${simplificarTitulo(crudo)} `,
      conMayuscula: new Set((crudo.match(/\p{Lu}[\p{L}\p{M}]*/gu) ?? []).flatMap(palabrasDelNombre)),
      // "Rosalía motomami" puede ser un disco o un apellido: no alcanza para decir que la nombra.
      loNombra:
        palabras.includes(NOMBRE) ||
        sueltos.some((lugar) => {
          const siguientes = palabras.slice(lugar + 1, lugar + 4);
          return seLeeBien(palabras[lugar - 1]) && (siguientes[0] === 's' || seLeeBien(siguientes[0]) || siguientes.some((palabra) => DESPUES_DE_UNA_OBRA.has(palabra)));
        }),
      esDeUnTocayo: sueltos.some(esUnTocayo),
      mencionaUnaCuenta: /(?<![\w.])@\w/.test(crudo),
    };
  }

  /** En una descripción o en un alternativo la mayúscula sola no alcanza: "Bad Bunny and Rimas Entertainment". */
  const pareceNombre = (palabra: string | undefined, { conMayuscula }: TextoDePin, valeLaMayuscula: boolean) =>
    palabra !== undefined && !esPalabraComun(palabra) && !suyas.has(palabra) && (NOMBRES_DE_PILA.has(palabra) || (valeLaMayuscula && conMayuscula.has(palabra)));

  /** "Bad Bunny and Kendall", "Bad Bunny's girlfriend". Solo en el tramo que lo nombra: una descripción sigue con cualquier cosa. */
  function loNombraConOtro(texto: TextoDePin, esElQueLoNombra: boolean): boolean {
    const tramos = texto.unido.split(CORTE).filter((tramo) => tramo.includes(NOMBRE));
    return tramos.some((tramo) => {
      if (esElQueLoNombra && CON_GENTE_SUYA.test(tramo.replace(PARECEN_GENTE_SUYA, ''))) return true;
      const palabras = tramo.replace(UNIONES_LARGAS, ' and').trim().split(' ');
      return palabras.some((palabra, lugar) => {
        if (!UNIONES_DE_PERSONAS.has(palabra) || sigueRopa(palabras, lugar)) return false;
        const siguiente = palabras.slice(lugar + 1).find((otra) => !esDetalle(otra));
        return siguiente === NOMBRE || pareceNombre(siguiente, texto, esElQueLoNombra);
      });
    });
  }

  /** `esElQueLoNombra`: false si el título ya lo nombra y este es otro texto, que entonces pesa menos. */
  const nombraAOtro = (texto: TextoDePin, esElQueLoNombra: boolean) =>
    texto.original.search(nombraAUnFamoso) >= 0 || nombraAUnaPalabraFamosa.test(texto.original) || texto.esDeUnTocayo || loNombraConOtro(texto, esElQueLoNombra);

  /** "Hailey Bieber", y si no es el nombre de un tablero también "Hailey's look" y "Hailey outfits": un tablero así es de quien lo armó. */
  function nombraAUnDesconocido(texto: TextoDePin, esTablero: boolean): boolean {
    const { palabras } = texto;
    return palabras.some((palabra, lugar) => {
      if (SANTOS.has(palabras[lugar - 1])) return false;
      const siguiente = palabras[lugar + 1];
      const esDePila = NOMBRES_DE_PILA.has(palabra);
      if (esDePila && esOtroApellido(siguiente)) return true;
      if (esTablero || suyas.has(palabra)) return false;
      return siguiente === 's' ? pareceNombre(palabra, texto, true) && sigueUnLook(palabras, lugar + 2) : esDePila && sigueUnLook(palabras, lugar + 1);
    });
  }

  return (textos) => {
    const [titulo, descripcion, alternativo, tablero] = [textos.titulo, textos.descripcion, textos.alternativo, textos.tablero].map(sinQuienLoSubio);
    if ([titulo, descripcion, alternativo].some((texto) => PRECIO.test(texto))) return 'no';
    const [delTitulo, deLaDescripcion, delAlternativo, delTablero] = [titulo, descripcion, alternativo, tablero].map(leer);
    const enElTitulo = delTitulo.loNombra;

    const esUnaOracionSuya = titulo === '' && deLaDescripcion.loNombra && deLaDescripcion.palabras.length >= PALABRAS_DE_UNA_ORACION;
    const noVaEnLaDescripcion = enElTitulo || esUnaOracionSuya ? NO_VA_EN_LA_DESCRIPCION : NO_VA_EN_EL_TITULO;
    if (NO_VA_EN_EL_TITULO.test(delTitulo.unido) || noVaEnLaDescripcion.test(deLaDescripcion.unido)) return 'no';
    if (NO_VA_EN_EL_ALTERNATIVO.test(delAlternativo.unido) || (!enElTitulo && NO_VA_EN_EL_TABLERO.test(delTablero.unido))) return 'no';
    // Si lo nombran, el género lo dice solo lo que escribió alguien: una máquina se equivoca seguido.
    const escritos = [delTitulo, deLaDescripcion].map(({ unido }) => unido).join(CORTE);
    if (segunSuGenero?.ropaDelOtro.test(escritos) && !segunSuGenero.suyo.test(escritos)) return 'no';
    if (nombraAOtro(delTitulo, true) || [deLaDescripcion, delAlternativo].some((texto) => nombraAOtro(texto, !enElTitulo))) return 'no';
    const suyos = [delTitulo, deLaDescripcion, delAlternativo];
    if (suyos.some(({ loNombra }) => loNombra)) return 'lo_nombra';

    // De acá en adelante, lo único que puede nombrarlo es el tablero.
    if (nombraAOtro(delTablero, true) || nombraAUnDesconocido(delTablero, true) || TABLERO_DE_FOTOS_PROPIAS.test(delTablero.unido)) return 'no';
    if (suyos.some((texto) => nombraAUnDesconocido(texto, false) || texto.mencionaUnaCuenta)) return 'no';
    if (DICE_CHICOS.test(escritos) || (segunSuGenero?.otro.test(escritos) && !segunSuGenero.suyo.test(escritos))) return 'no';
    if (delTablero.loNombra) return 'lo_nombra';
    // Nadie lo nombra y en la foto se ve solo a alguien del otro género: "a woman in a red dress".
    if (segunSuGenero?.otro.test(delAlternativo.unido) && ![escritos, delAlternativo.unido].some((texto) => segunSuGenero.suyo.test(texto))) return 'no';
    return hayQueNombrarlo || suyos.some(({ unido }) => SON_IDEAS.test(unido)) ? 'no' : 'sin_nombre';
  };
}

// Cuentas de fans --------------------------------------------------------------------------------------------------

const CUENTA_DE_FANS =
  /(?:^|[._\d])(?:fans?|fc)|(?:fans?|fanpage|fanclub|fc|stans?)(?:$|[._\d])|updates?|daily|archives?|closet|outfits?|fits(?:$|[._\d])|style|looks|wardrobe/;

/**
 * Si una foto viene de una cuenta de fans, por las cuentas que aparecen en el título ("(@usuario)", "usuario on Instagram")
 * y por la que la publicó. Es de fans si lleva el nombre del artista sin ser la oficial, o si se llama como una. Una
 * revista que lo nombra en el título pasa.
 */
export function createFiltroDeCuentas({ nombre, alias, instagram }: ArtistaDeLooks): (titulo: string, cuentaDeLaPagina: string | null) => boolean {
  const oficial = usuarioDeInstagram(instagram);
  const principal = palabrasDelNombre(nombre);
  // Con una parte del nombre alcanza ("kanyeworld"), si es larga: "bad" y "west" están en cualquier lado.
  const partes = [principal.join(''), ...aliasSeguros(alias).map((palabras) => palabras.join('')), (oficial ?? '').replace(/[._]/g, '')]
    .filter((parte) => parte.length >= 4)
    .concat(principal.filter((palabra) => palabra.length >= 5));

  const esDeFans = (usuario: string) => {
    const cuenta = usuario.toLowerCase();
    if (cuenta === oficial) return false;
    const junta = cuenta.replace(/[._]/g, '');
    return CUENTA_DE_FANS.test(cuenta) || partes.some((parte) => junta.includes(parte));
  };

  return (titulo, cuentaDeLaPagina) => {
    const cuentas = [...titulo.matchAll(/@([\w.]+)/g)].map(([, usuario]) => usuario.replace(/\.+$/, ''));
    if (cuentaDeLaPagina) cuentas.push(cuentaDeLaPagina);
    // Acá Google a veces pone el nombre para mostrar en vez del usuario: "Zendaya on Instagram".
    const autor = /^\s*([\w.]{3,30}) (?:on|en) Instagram\b/i.exec(titulo)?.[1];
    if (autor && autor.toLowerCase() !== principal.join('')) cuentas.push(autor);
    return cuentas.some(esDeFans);
  };
}
