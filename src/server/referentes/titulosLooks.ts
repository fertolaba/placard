/**
 * De quién es una foto según su título: tiene que nombrar al artista y a nadie más. Sobran resultados, así que ante la duda
 * la foto queda afuera: es peor mostrar a otra persona que tener una foto menos.
 *
 * Todo se compara sobre el título ya simplificado: en minúsculas, sin tildes, con "|" donde había un signo ("Drake, en
 * Paris" → "drake | en paris") y con NOMBRE en el lugar del artista. Así "Lil Nas X" no confunde a la regla de la "x".
 */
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

const TITULOS_QUE_NO_VAN = [
  // Otras personas. Los que también son ropa ("mom jeans", "boyfriend blazer") pasan si lo que sigue es una prenda.
  'wife|wives|husbands?|girlfriends|boyfriends|daughters?|sisters?|brothers?|siblings?|mothers?|fathers?|kids|children|twins?|family|couples?|friends?|besties?',
  '(?:moms?|dads?|boyfriend|girlfriend|baby)(?! (?:jeans|shorts|hats?|caps?|shoes|sneakers|tees?|blazer|shirt|sweater|blue|pink|fit) )',
  's sons?|(?:his|her|their|the|and|with) sons?|sons? of|(?:s|his|her) ex|ex (?:de|wife|husband|novi[oa]|espos[oa]|pareja)|dating',
  'novi[oa]s?|espos[oa]s?|marido|mujer de|parejas?|hij[oa]s?|herman[oa]s?|madre|padre|mama|papa|familia|amig[oa]s?|gemel[oa]s?|sobrin[oa]s?',
  'stylists?|estilistas?|bodyguards?|guardaespaldas|dancers?|bailarin\\w*|assistants?',
  'alongside|next to|beside|together|juntos|juntas|junto (?:a|al|con)|accompan\\w*|acompan\\w*|vs|versus|ft|feat|featuring|x',
  'celebrities|celebs|famos[oa]s|rappers|raperos|singers|cantantes|artists|artistas|actors|actresses|actores',
  '(?:by|like|como|for|para|por|tipo|in|than|sin) NOMBRE',
  // "Fulana wears Kanye West's…", "una fan con remera de Bad Bunny".
  '(?:wears?|wearing|wore|rocks|rocking|sports|sporting|dons|models|modeling|modelling|dressed)(?: [^ |]+){0,6} NOMBRE',
  `(?:${PRENDAS_EN_TITULOS.join('|')})(?: (?!(?:${PALABRAS_DE_LOOK.join('|')}) )[^ |]+){0,2} de NOMBRE`,
  // Fans, imitaciones y qué ponerse para ir a verlo.
  'fans?|fanpages?|fanclubs?|fandom|fanmade|fanarts?|updates?|seguidor(?:a|as|es)?|hinchas?|inspire[ds]?|inspirad\\w*|theme|themed|tematic[oa]s?',
  'look ?alikes?|doppelgangers?|clon|clones|doble de|imitador\\w*|impersonators?|tribut[eo]s?|cosplay\\w*|costumes?|disfra(?:z|ces)|halloween',
  'dress(?:ed|ing)? (?:up|as|like)|recreat\\w*|recrea\\w*|steal (?:his|her|the|their)|get (?:the|his|her) (?:look|style)|dupes?|how to|what to wear|que ponerse',
  '(?:concert|concierto|recital) (?:outfits?|fits?|looks?)|NOMBRE concert|(?:para|a|al) (?:(?:el|un|ir|al) )*(?:concierto|recital|show)',
  '(?:concierto|recital|show|gira)s? de NOMBRE|(?:outfits?|looks?|ropa) (?:de |del )?(?:concierto|recital)',
  // Dibujos, juegos y muñecos.
  'drawings?|dibuj\\w*|illustrat\\w*|ilustra\\w*|sketch\\w*|paintings?|pinturas?|cartoons?|caricatur\\w*|anime|vectors?|clip ?art|png|svg|coloring|colorear',
  'artworks?|(?:fan|wall|digital|ai|pop|line|pixel) art|art prints?|stickers?|midjourney|ai generated|deepfakes?|3d|roblox|sims|fortnite|gta|imvu|zepeto',
  'dolls?|munec[oa]s?|funkos?|figurines?|action figures?|figuras? de|wax|estatuas?|statues?|tussauds|legos?|toys?|juguetes?|mannequins?|maniqui\\w*',
  // Tapas, afiches y capturas.
  'covers?|albums?|discos?|vinyls?|vinilos?|cds?|lps?|mixtapes?|tapas?|portadas?|caratulas?|tracklists?|lyrics',
  'posters?|afiches?|wallpapers?|fondos? de pantalla|backgrounds?|flyers?|memes?|collages?|mood ?boards?|screenshots?|capturas?|templates?|plantillas?|phone cases?|fundas?',
  // En venta.
  '(?:for|on) sale|en venta|a la venta|buy|comprar|compr[ae] (?:ya|ahora|online|aca|aqui)|cheap|barat[oa]s?|discounts?|descuentos?|ofertas?|prices?|precios?|cuotas',
  'free shipping|envios? gratis|(?:add to|in) (?:cart|stock)|en stock|shop (?:the|now|online|all|his|her|men|mens|women|womens)|(?:online|official) (?:store|shop)',
  'tienda (?:online|oficial)|for (?:men|women|him|her)|para (?:hombres?|mujer(?:es)?)|unisex|size (?:s|m|l|xl|xxl)|replicas?|merch|merchandise',
  'NOMBRE (?:(?:graphic|vintage|tour) )*(?:t shirts?|tshirts?|tees?|shirts?|hoodies?|sweatshirts?)',
  'ebay|etsy|amazon|aliexpress|temu|shein|mercado ?libre|poshmark|depop|grailed|redbubble',
];
const NO_VA = new RegExp(` (?:${TITULOS_QUE_NO_VAN.join('|')})(?= )`);
/** "Kanye West outfit ideas": casi siempre es él, pero puede ser alguien que lo imita. */
const QUIZAS = / (?:ideas?|inspo|inspiration|inspiracion(?:es)?)(?= )/;

/** "$45", "€ 30", "120 USD". No es la "$" de A$AP: tiene que haber un número. */
const PRECIO = /[$€£]\s?\d|\d\s?(?:€|£|usd\b|eur\b|ars\b)/i;

/** Partes fijas de un título que se leerían mal: quién lo guardó en Pinterest, el final de los de Instagram, "E! News", la red X… */
const PARTES_QUE_SOBRAN: readonly RegExp[] = [
  /^\s*pin (?:by|de) .{1,60}? (?:on|en|em) (?=\S)/i,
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

/** 'quizas' = lo nombra solo a él, pero no es seguro que sea una foto suya: sirve si faltan otras. */
export type VeredictoDeTitulo = 'si' | 'quizas' | 'no';

/** `valeLaCuenta`: si alcanza con que nombre a su cuenta oficial. */
export type FiltroDeTitulos = (titulo: string, valeLaCuenta: boolean) => VeredictoDeTitulo;

/** Arma una sola vez lo que depende del artista: después se usa con cientos de títulos. */
export function createFiltroDeTitulos({ nombre, alias, instagram }: ArtistaDeLooks): FiltroDeTitulos {
  const principal = palabrasDelNombre(nombre);
  const esSuelto = principal.length === 1;
  const pegado = principal.join('');
  const esAmbiguo = esSuelto && (pegado.length <= 2 || NOMBRES_AMBIGUOS.has(pegado));
  const usuario = usuarioDeInstagram(instagram);

  // Los más largos primero: "Tyler, the Creator" antes que otro alias que empiece igual.
  const completos = [...(esSuelto || pegado === '' ? [] : [principal]), ...aliasSeguros(alias)].sort((a, b) => b.length - a.length);
  const nombreCompleto = enteras([...completos.map(patronDeNombre), CUENTA_OFICIAL]);
  const nombreSuelto = esSuelto ? enteras([pegado]) : null;
  const otrosSueltos = aliasSueltos(alias, principal);
  const aliasSuelto = otrosSueltos.length > 0 ? enteras(otrosSueltos) : null;
  // Sin "@", un usuario corto o igual al nombre se confunde con una palabra cualquiera.
  const pideArroba = usuario !== null && (usuario.length < 5 || usuario === pegado);
  const cuenta = usuario && new RegExp(`(?<![\\w.@])@${pideArroba ? '' : '?'}${usuario.replace(/\./g, '\\.')}(?![\\w]|\\.\\w)`, 'gi');

  return (titulo, valeLaCuenta) => {
    let crudo = titulo.slice(0, MAX_LARGO_TITULO_LEIDO);
    if (PRECIO.test(crudo)) return 'no';
    for (const parte of PARTES_QUE_SOBRAN) crudo = crudo.replace(parte, ' ');
    if (cuenta) crudo = crudo.replace(cuenta, valeLaCuenta ? ` ${CUENTA_OFICIAL} ` : ` ${CORTE} `);

    let texto = ` ${simplificarTitulo(crudo)} `.replace(nombreCompleto, NOMBRE);
    // "P!nk" escrito tal cual no se confunde con un color.
    const inconfundible = !esAmbiguo || PROFESIONES.test(texto) || (/[$!]/.test(nombre) && crudo.toLowerCase().includes(nombre.toLowerCase()));
    if (nombreSuelto && inconfundible) texto = texto.replace(nombreSuelto, NOMBRE_SUELTO);
    // Si ya está su nombre entero, "Kanye" a secas no dice nada nuevo.
    if (aliasSuelto && !texto.includes(` ${NOMBRE} `)) texto = texto.replace(aliasSuelto, NOMBRE_SUELTO);

    const palabras = texto.trim().split(' ');
    const lugares = palabras.flatMap((palabra, lugar) => (palabra === NOMBRE || palabra === NOMBRE_SUELTO ? [lugar] : []));
    if (lugares.length === 0) return 'no';
    if (!lugares.every((lugar) => vecinasSeguras(palabras, lugar, palabras[lugar] === NOMBRE_SUELTO))) return 'no';

    const unificadas = palabras.map((palabra) => (palabra === NOMBRE_SUELTO ? NOMBRE : palabra));
    const unido = ` ${unificadas.join(' ')} `;
    const hayOtra = unificadas.some((palabra, lugar) => CONECTORES.has(palabra) && !sigueRopa(unificadas, lugar));
    if (hayOtra || NO_VA.test(unido)) return 'no';
    return QUIZAS.test(unido) ? 'quizas' : 'si';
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
