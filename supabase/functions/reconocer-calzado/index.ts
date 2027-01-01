// Generado por scripts/build-calzado-function.js: no editar a mano.
// Para cambiarlo, editá supabase/functions/reconocer-calzado/entry.ts o src/server/calzado/ y volvé a correr el script.
// @ts-nocheck
import { createClient } from 'npm:@supabase/supabase-js@2';

// src/domain/services/CopiaParaBuscar.ts ------------------------------------------------------------------------------

/** Cómo empieza el nombre de una copia. El de una foto empieza con la fecha y termina con su extensión: nunca se confunden. */
const PREFIJO_DE_COPIA = 'buscar-';

/** El nombre de la copia es siempre el mismo para esa prenda: si una quedó suelta, la próxima la reemplaza. */
const rutaDeLaCopia = (userId, garmentId) => `${userId}/${PREFIJO_DE_COPIA}${garmentId}`;

// src/domain/services/fotoEspejada.ts ---------------------------------------------------------------------------------

/** Si esa foto se guardó al revés de como se sacó. Las guardadas antes de tener la marca cuentan como en su sentido original. */
const esEspejada = (photoRef) => photoRef !== null && /-espejada\.[a-z0-9]+$/i.test(photoRef);

// src/server/referentes/store.ts --------------------------------------------------------------------------------------

/**
 * Las tablas del buscador vistas desde la Edge Function (ver supabase/migrations/20261228000000_referentes.sql y, para los
 * looks, 20261228020000_referentes_looks_web.sql). Las versiones personales son de otra migración más nueva
 * (20261229000000_referentes_versiones.sql) y las prendas de cada foto, de otra (20261230000000_referentes_prendas_de_fotos.sql):
 * nada de lo anterior nombra sus tablas ni sus columnas.
 */

class StoreError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.code = code;
        this.name = 'StoreError';
    }
}

/** Falta la tabla, una columna, la función SQL o un permiso: la migración no se corrió. 42xxx vienen de Postgres; PGRST20x, de la API. */
const CODIGOS_SIN_MIGRACION = ['42P01', '42703', '42883', '42501', 'PGRST202', 'PGRST204', 'PGRST205'];

const faltaLaMigracion = (error) => error instanceof StoreError && CODIGOS_SIN_MIGRACION.includes(error.code);

// src/server/referentes/tiempos.ts ------------------------------------------------------------------------------------

class TiempoAgotado extends Error {
    code = 'tiempo';
}

/** Lo que dure `tarea`, pero no más de `ms`. La tarea sigue sola: por eso cada una cierra lo que abrió. */
async function conTope(tarea, ms) {
    let reloj;
    const tope = new Promise((_, rechazar) => {
        reloj = setTimeout(() => rechazar(new TiempoAgotado('Se acabó el tiempo del pedido.')), Math.max(0, ms));
    });
    try {
        return await Promise.race([tarea, tope]);
    }
    finally {
        clearTimeout(reloj);
    }
}

/** Las cuentas de tiempo de un pedido que llegó en `inicio`. */
function crearReloj(now) {
    const pasaron = (inicio) => now().getTime() - inicio;
    return {
        pasaron,
        quedan: (inicio, hasta) => hasta - pasaron(inicio),
        /** La fecha de dentro de `ms`; con un número negativo, la de antes. */
        fechaA: (ms) => new Date(now().getTime() + ms),
    };
}

// src/domain/entities/ModeloDeCalzado.ts ------------------------------------------------------------------------------

/** Un nombre de prenda entra hasta acá, también en la base. */
const MAX_NOMBRE_DE_MODELO = 40;

/** 'segura' = muchas fotos iguales con el mismo nombre; 'dudosa' = hay un nombre, pero conviene preguntar; 'nada' = se buscó y no se encontró. */
const RESULTADOS_DE_MODELO = ['segura', 'dudosa', 'nada'];

/** Qué pasó con el nombre encontrado. 'puesto' = lo puso la app sola; 'no' = la persona no lo quiso o deshizo: no se pregunta más. */
const RESPUESTAS_AL_MODELO = ['puesto', 'si', 'no'];

// src/server/calzado/contract.ts --------------------------------------------------------------------------------------

/**
 * Lo que se dicen la app y la Edge Function `reconocer-calzado`. Este archivo termina adentro de la función publicada (ver
 * scripts/build-calzado-function.js): no puede importar nada de React Native ni de Expo.
 */

/** Búsquedas nuevas que puede gastar cada cuenta por día. Las prendas ya buscadas no cuentan. */
const LIMITE_CALZADO_POR_DIA = 5;

/** Con menos búsquedas que estas en SerpApi no se busca: las comparten todas las cuentas y también el buscador de referentes. */
const MINIMO_EN_SERPAPI = 50;

const esUnoDe = (lista, valor) => lista.includes(valor);

/** Lo que vino de la tabla o de la función, si está bien; si no, null. */
function leerModeloEncontrado(valor) {
    const { resultado, nombre, respuesta } = (valor ?? {});
    if (!esUnoDe(RESULTADOS_DE_MODELO, resultado) || (respuesta !== null && !esUnoDe(RESPUESTAS_AL_MODELO, respuesta)))
        return null;
    if (resultado === 'nada')
        return nombre === null ? { resultado, nombre, respuesta } : null;
    const entra = typeof nombre === 'string' && nombre.trim() !== '' && nombre.length <= MAX_NOMBRE_DE_MODELO;
    return entra ? { resultado, nombre, respuesta } : null;
}

// src/server/calzado/lens.ts ------------------------------------------------------------------------------------------

/**
 * Google Lens, por SerpApi. La clave y el link firmado de la foto viajan en la dirección del pedido, y el `fetch` de Deno escribe la
 * dirección entera en el mensaje de sus errores: acá ningún error original se deja pasar, se encadena ni se anota.
 */

const SERPAPI = 'https://serpapi.com';

/** Lo que dice una búsqueda que salió bien pero no encontró nada. */
const LENS_SIN_RESULTADOS = /hasn.t returned any results/i;

class LensError extends Error {
    code;
    pudoGastar;
    /** `pudoGastar`: si esa búsqueda puede haber contado en el cupo. SerpApi no cobra las que contesta con un error. */
    constructor(code, pudoGastar) {
        super(`No se pudo buscar en Lens: ${code}.`);
        this.code = code;
        this.pudoGastar = pudoGastar;
        this.name = 'LensError';
    }
}

const textoDeLens = (valor) => (typeof valor === 'string' ? valor.trim() : '');

/** El dominio de una página; vacío si no es una dirección. Que "es.tienda.com" y "tienda.com" son el mismo sitio lo sabe elegirNombre. */
function sitioDe(link) {
    try {
        return new URL(textoDeLens(link)).hostname;
    }
    catch {
        return '';
    }
}

function aCoincidencia(uno) {
    const { title, link } = (uno ?? {});
    const coincidencia = { titulo: textoDeLens(title), sitio: sitioDe(link) };
    return coincidencia.titulo !== '' && coincidencia.sitio !== '' ? [coincidencia] : [];
}

function fallaDeEstado(status) {
    if (status === 401)
        return new LensError('clave', false);
    if (status === 429)
        return new LensError('sin_cupo', false);
    return new LensError(status >= 500 ? 'servidor' : 'rechazada', false);
}

function createLens({ apiKey, fetchImpl = fetch }) {
    const clave = apiKey.trim();
    async function pedir(ruta, parametros, timeoutMs) {
        const corte = new AbortController();
        const reloj = setTimeout(() => corte.abort(), timeoutMs);
        let status = 0; // 0 = no hubo respuesta
        let texto = '';
        try {
            const direccion = `${SERPAPI}${ruta}?${new URLSearchParams({ ...parametros, api_key: clave })}`;
            const respuesta = await fetchImpl(direccion, { redirect: 'error', signal: corte.signal });
            if (!respuesta.ok)
                status = respuesta.status;
            else {
                texto = await respuesta.text();
                status = respuesta.status;
            }
        }
        catch {
            // Sin leer el error: su mensaje puede tener la dirección, con la clave y el link.
        }
        finally {
            clearTimeout(reloj);
        }
        if (status === 0)
            throw new LensError(corte.signal.aborted ? 'tiempo' : 'red', true); // pudo llegar a hacerla
        if (status < 200 || status > 299)
            throw fallaDeEstado(status);
        return leer(texto);
    }
    /** Si la respuesta cita la clave, se la saca antes de leerla: no puede llegar a un título. */
    function leer(texto) {
        try {
            return (JSON.parse(texto.replaceAll(clave, '')) ?? {});
        }
        catch {
            throw new LensError('ilegible', true);
        }
    }
    return {
        async quedan(timeoutMs) {
            // Trae también los datos de la cuenta y la clave: no se mira nada más que el número.
            const { total_searches_left: quedan } = await pedir('/account.json', {}, timeoutMs);
            if (typeof quedan !== 'number' || !Number.isFinite(quedan))
                throw new LensError('ilegible', false);
            return quedan;
        },
        async buscar(link, timeoutMs) {
            const parametros = { engine: 'google_lens', type: 'visual_matches', url: link, hl: 'en', country: 'us' };
            const { search_metadata, visual_matches: lista, error } = await pedir('/search', parametros, timeoutMs);
            if (Array.isArray(lista))
                return lista.flatMap(aCoincidencia);
            if (LENS_SIN_RESULTADOS.test(textoDeLens(error)))
                return [];
            const estado = search_metadata?.status;
            if (estado === 'Success' && !error)
                return [];
            throw estado === 'Error' ? new LensError('rechazada', false) : new LensError('ilegible', true);
        },
    };
}

// src/domain/services/modeloDeCalzado.ts ------------------------------------------------------------------------------

/** Junta palabras hasta donde entran en un nombre: nunca queda una por la mitad. */
function recortarPorPalabra(texto, max = MAX_NOMBRE_DE_MODELO) {
    let corto = '';
    for (const palabra of texto.split(/\s+/).filter((una) => una !== '')) {
        const siguiente = corto === '' ? palabra : `${corto} ${palabra}`;
        if (siguiente.length > max)
            break;
        corto = siguiente;
    }
    return corto;
}

// src/domain/services/nombreCoincide.ts -------------------------------------------------------------------------------

/**
 * Cuándo un nombre es el que se escribió. Lo usan la app (para lo que ya conoce) y la función del buscador (para lo que
 * encuentra en Wikipedia): con el mismo criterio, las dos listas nunca se contradicen.
 */
/** Las palabras de un texto, sin tildes, mayúsculas ni signos. El "$" es una "s": "A$AP Rocky" → ["asap", "rocky"]. */
const enPalabras = (texto) => texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\$/g, 's')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((palabra) => palabra !== '');

// src/server/calzado/palabrasDeTitulos.ts -----------------------------------------------------------------------------

/**
 * El vocabulario para leer el título de una publicación de calzado: qué es la marca y qué sobra. Todo va en minúsculas y sin tildes,
 * como lo deja `claveDeTitulo`. No hace falta que esté todo: lo que se escape no llega al nombre si no lo repiten varios sitios.
 */

/** Una palabra sin tildes, mayúsculas ni signos: "Levi's" → "levis", "Gel-1130" → "gel1130". */
const claveDeTitulo = (texto) => enPalabras(texto).join('');

const palabrasSueltas = (texto) => new Set(texto.trim().split(/\s+/));

// Marcas -----------------------------------------------------------------------------------------------------------
/** Como se escriben en el nombre. Faltan a propósito las que son una palabra común en un título ("Cat", "Element", "Off-White"). */
const MARCAS_DE_CALZADO = `
  Nike, Jordan, Adidas, Asics, New Balance, Converse, Vans, Puma, Reebok, Salomon, Timberland, Dr. Martens, Birkenstock, Crocs,
  Onitsuka Tiger, Saucony, Mizuno, Hoka, Fila, Skechers, Lacoste, Under Armour, Clarks, UGG, Diadora, Le Coq Sportif, K-Swiss, Kappa,
  Ellesse, Umbro, Champion, Brooks, Altra, Merrell, Columbia, The North Face, Keen, Teva, La Sportiva, Karhu, Hummel, Kelme, Joma, Gola,
  Superga, Novesta, Feiyue, Keds, Kickers, Pony, Li-Ning, Anta, Etnies, Emerica, Lakai, Osiris, Supra, DC Shoes, Globe, Palladium,
  Blundstone, Red Wing, Caterpillar, Sorel, Moon Boot, Sperry, Sebago, Cole Haan, Paraboot, Hush Puppies, Geox, Ecco, Camper, Havaianas,
  Ipanema, Rider, Veja, Autry, Golden Goose, Common Projects, Axel Arigato, Filling Pieces, Gucci, Balenciaga, Prada, Louis Vuitton, Dior,
  Alexander McQueen, Maison Margiela, Rick Owens, Saint Laurent, Givenchy, Versace, Valentino, Burberry, Fendi, Loewe, Miu Miu, Bottega Veneta,
  Acne Studios, Amiri, Bape, Tommy Hilfiger, Calvin Klein, Ralph Lauren, Levi's, Steve Madden, Diesel, Guess, Oakley, Quiksilver,
  Topper, Flecha, Pampero, Gaelle, John Foos, Jaguar, Atomik, Addnice, Montagne, Penalty, Athix, Olympikus, Spiral Shoes, Rusty, 47 Street,
  Boating, Grimoldi, Febo, Batistella, Paruolo, Viamo, Sarkany, Prüne, Lady Stork, Storkman, Vizzano, Piccadilly, Mishka`;

/** Otras formas de escribirlas. */
const APODOS_DE_MARCA = {
    'onrunning': 'On', // "on" sola es una palabra de cualquier título: ver VARIANTES en limpiarTitulo
    'air jordan': 'Jordan',
    'adidas originals': 'Adidas',
    'hoka one one': 'Hoka',
    'dc': 'DC Shoes',
    'bathing ape': 'Bape',
    'margiela': 'Maison Margiela',
    'polo ralph lauren': 'Polo Ralph Lauren',
    'lauren ralph lauren': 'Ralph Lauren',
    'ricky sarkany': 'Sarkany',
    'northface': 'The North Face',
    'north face': 'The North Face',
    'levi': "Levi's",
};

/** De cada forma de escribirla, en palabras separadas por un espacio, a cómo va en el nombre. */
const MARCA_ESCRITA = new Map([
    ...MARCAS_DE_CALZADO.split(',').map((marca) => [marca.trim().split(/[\s-]+/).map(claveDeTitulo).join(' '), marca.trim()]),
    ...Object.entries(APODOS_DE_MARCA),
]);

const MAX_PALABRAS_DE_MARCA = Math.max(...[...MARCA_ESCRITA.keys()].map((marca) => marca.split(' ').length));

/** Líneas que son de una sola marca: muchos sitios titulan "SB Dunk Low Rodeo", sin decir Nike. */
const MARCA_DE_LINEA = {
    'dunk': 'Nike',
    'air force 1': 'Nike',
    'air max': 'Nike',
    'yeezy': 'Adidas',
    'stan smith': 'Adidas',
    'chuck 70': 'Converse',
    'chuck taylor': 'Converse',
    'old skool': 'Vans',
};

// Lo que sobra -----------------------------------------------------------------------------------------------------
const QUE_ES = `
  shoe shoes sneaker sneakers trainer trainers footwear kicks boot boots bootie booties sandal sandals loafer loafers moccasin moccasins
  heel heels cleats pair pairs zapatilla zapatillas zapato zapatos tenis tennis calzado calzados bota botas botin botines botita botitas borcego
  borcegos sandalia sandalias ojota ojotas mocasin mocasines deportivas bambas championes par pares chaussure chaussures basket baskets
  botte bottes schuh schuhe turnschuh turnschuhe stiefel scarpa scarpe stivali sapato sapatos calcado bota sapatilha sapatilhas buty schoenen
  skate skateboard skateboarding running correr basketball basquet football futbol soccer training walking hiking trekking athletic casual urbano
  urbana urbanas urbanos lifestyle fashion moda sport sports deportivo deportiva deportivos streetwear`;

const PARA_QUIEN = `
  men mens man women womens woman wmns wmn ladies lady unisex kid kids boy boys girl girls youth junior juniors toddler infant infants baby
  gs ps td bg grade school preschool big little adult adults hombre hombres mujer mujeres dama damas caballero caballeros nino ninos nina
  ninas bebe juvenil infantil adulto adultos homme hommes femme femmes enfant enfants herren damen kinder uomo donna bambino masculino
  feminino feminina masculina`;

const VENTA_Y_ESTADO = `
  new brand used worn nuevo nueva nuevos nuevas usado usada usados usadas neu nuovo nuove neuf novo sale sales sell selling venta vendo oferta
  ofertas promo descuento descuentos discount off deal deals cheap barato baratos baratas wholesale authentic autentico autentica autenticos
  autenticas original originals originales deadstock ds vnds nib nwt nwb nwob bnib bnwt box boxed caja with without free shipping
  envio envios gratis gratuito fast ship ships same day review reviews release releases released date dates launch lanzamiento fecha drop
  drops restock raffle info information price prices precio precios retail resell resale value buy comprar compra shop shopping store
  tienda tiendas online outlet stock available disponible disponibles now soon coming official oficial oficiales image images photo photos
  picture pictures foto fotos detailed details detail look looks closer first feet foot video guide style styled styling outfit outfits ideas best mejor
  mejores real legit guaranteed verified condition great good excellent excelente estado impecable preowned owned pre second hand secondhand
  vintage retro rare raro raras limited edition editions edicion limitada special collection coleccion collab collaboration colaboracion exclusive
  exclusivo exclusiva imported importado importados importadas replica replicas cuotas cuota interes talle talles talla tallas size
  sizes sz numero color colors colour colours colorway colorways colores us usa uk eu eur ar arg br mx cm sku code cod codigo art
  articulo ref item model models modelo modelos product producto productos http https www com net org made hecho argentina chile colombia
  espana uruguay peru brasil europe`;

const DE_QUE_ES = `
  leather suede nubuck canvas mesh patent smooth lace laced up waterproof cuero gamuza lona ecocuero charol piel pelle cuir leder wildleder
  impermeable cordones`;

const NEXOS = `
  the a an and or of for in on by from to at is are this that my your y e o u de del la el los las en para por con sin un una al que como lo le les et
  du des und mit fur der die das di da il i do em no x w m s l xs xl xxl j n t q`;

const SITIOS_DE_VENTA = `
  ebay amazon stockx goat poshmark grailed depop vinted etsy mercari aliexpress alibaba dhgate temu shein walmart mercadolibre dafiti netshoes
  zalando farfetch ssense footlocker klekt novelship kickscrew pinterest instagram facebook tiktok youtube reddit hypebeast sneakernews`;

const PALABRAS_QUE_SOBRAN = palabrasSueltas([QUE_ES, PARA_QUIEN, VENTA_Y_ESTADO, DE_QUE_ES, NEXOS, SITIOS_DE_VENTA].join(' '));

/** Las que en esa marca son el nombre de una línea: Puma Suede, Vans Authentic, Reebok Classic Leather. */
const SOBRAN_SALVO_EN = {
    suede: ['Puma'],
    leather: ['Reebok'],
    authentic: ['Vans'],
    basket: ['Puma'],
};

// Colores ----------------------------------------------------------------------------------------------------------
/** La ficha ya tiene el suyo, y cada sitio los nombra a su manera: "White/Black", "Cloud White Core Black". */
const COLORES_DE_TITULO = palabrasSueltas(`
  black white grey gray red blue green yellow orange pink purple violet brown beige cream ivory navy gold golden silver bronze copper
  metallic multicolor multicolour multi tan khaki olive burgundy maroon teal turquoise mint lilac lavender coral gum sail bone sand wheat charcoal
  anthracite platinum volt crimson aqua cyan rust taupe
  negro negra negros negras blanco blanca blancos blancas gris grises rojo roja rojos rojas azul azules verde verdes amarillo amarilla naranja
  rosa violeta marron celeste dorado dorada plateado plateada crudo bordo camel
  noir blanc schwarz weiss nero bianco preto branco`);

/** Las que solo dicen de qué tono es el color que viene después: "Core Black", "University Blue". Con otra cosa al lado, quedan. */
const MATICES_DE_TITULO = palabrasSueltas(`
  core cloud ftwr footwear university triple wolf cool warm court light dark off pure deep pale royal bright team sport gym varsity midnight
  true neutral medium photon summit hyper game collegiate chalk crystal matte antique sea sky baby ice army forest pine hunter racer cherry
  college hot soft vivid electric dusty clear better cargo oil`);

/** Con otro color no son un tono, son la línea: unas "Court" blancas, pero el "Court Purple" de unas Jordan. */
const TONOS_DE_POCOS_COLORES = { court: ['purple', 'green', 'blue'] };

/** Las líneas que cada sitio titula con el color pegado: "Samba White", "Old Skool Black". */
const LINEAS_QUE_VAN_CON_COLOR = palabrasSueltas(`
  samba gazelle campus forum superstar smith spezial handball ultraboost boost slide foam ozweego grandcourt vlcourt dunk blazer cortez force max
  huarache presto vomero pegasus freerun vision legacy royale court jordan star taylor chuck skool era authentic sk8hi slipon knu suede basket
  speedcat palermo caven leather club kayano nimbus quantum mexico arizona boston madrid gizeh clog wallabee desertboot tasman track triples
  speed rebound cloud clifton bondi speedcross disruptor`);

/** Con una de estas atrás, el color es parte de una edición: "Black Cat", "White Cement", "Red October". */
const SIGUEN_A_UN_COLOR = palabrasSueltas('cat cement october toe lobster thunder bullet fog mountaineering ribbon');

// Cómo se escribe --------------------------------------------------------------------------------------------------
/** Solas no dicen qué modelo es: "Nike Air", "Nike SB Low". */
const ALTURAS_DE_CALZADO = palabrasSueltas('low mid high');

const NO_ALCANZAN_SOLAS = palabrasSueltas('air zoom og sb pro premium prm se lx qs sp nrg classic plus');

const VAN_EN_MAYUSCULAS = palabrasSueltas(`
  sb og gtx gt xt rs vl rn lx se lv8 nmd eqt zx sl ua hovr nyc cdg acg tn qs prm sp nrg ltr ii iii iv vi vii viii ix xi xii xiii xiv xx xxi`);

// src/server/calzado/limpiarTitulo.ts ---------------------------------------------------------------------------------

/**
 * Deja el título de una publicación en la marca y el modelo: "Zapatillas Nike Dunk Low SB 'Rodeo' HF3058-300 US 9 | Tienda" → "Nike SB
 * Dunk Low Rodeo". El título lo escribe un tercero: se lee como una lista de palabras, nunca como una frase con algo para hacer.
 */

const MAX_LETRAS_DE_TITULO = 200;

/** Una más larga no es una palabra. Con este tope y las marcas de la lista, la marca y una palabra más siempre entran en el nombre. */
const MAX_LETRAS_DE_PALABRA = 18;

const MAX_PALABRAS_DE_TITULO = 12;

/** Un título con tantas marcas es una lista para aparecer en cualquier búsqueda. */
const MARCAS_DE_UNA_LISTA = 3;

// Lo que se saca antes de separar en palabras ------------------------------------------------------------------------
const NUMERO = String.raw `\d{1,2}(?:[.,]\d{1,2})?(?!\d)`;

const PAIS_DEL_TALLE = '(?:us|usa|uk|eur?|arg?|br|fr|it|jp|mx|cm)';

const DE_QUIEN_ES_EL_TALLE = String.raw `(?:men'?s?|women'?s?|wmns|gs|ps|td|youth|kids?|hombre|mujer|[mwyc])`;

const PALABRA_TALLE = String.raw `(?:talles?|tallas?|sizes?|sz|taille|pointure|gr(?:ö|o)(?:ß|ss)e|taglia|numero|nro)`;

const MONEDA = String.raw `(?:us\$|u\$s|ar\$|r\$|mx\$|[$€£¥₩]|\b(?:usd|ars|gbp|mxn|clp|brl|cad|aud)\b)`;

const TIENDAS_DE_DOS_PALABRAS = /\b(?:mercado ?libre|foot ?locker|finish ?line|jd sports|flight ?club|kicks ?crew|sneaker ?news|nice ?kicks|stadium ?goods|stock x)\b/gi;

const CON_NUMEROS_QUE_SOBRAN = [
    new RegExp(String.raw `${MONEDA}\s*\d[\d.,]*`, 'gi'),
    new RegExp(String.raw `\b${PALABRA_TALLE}\b\.?\s*:?\s*(?:${PAIS_DEL_TALLE}\s*)?(?:${DE_QUIEN_ES_EL_TALLE}\s*)?${NUMERO}`, 'gi'),
    new RegExp(String.raw `\b${PAIS_DEL_TALLE}\s*(?:${DE_QUIEN_ES_EL_TALLE}\s*)?${NUMERO}(?:\s*[-/]\s*${NUMERO})?`, 'gi'),
    /\b\d[\d.,]*\s*(?:[€£¥₩]|円|元|(?:usd|ars|eur|gbp|pesos|dolares|dollars|euros?)\b)/gi, // después de "EUR 42", que es un talle
    /\b\d+\s*(?:%(?:\s*off)?|cuotas\b)/gi,
    new RegExp(String.raw `\b${NUMERO}\s*${PAIS_DEL_TALLE}\b`, 'gi'),
    // "Men's 10", "10.5M", "7Y". Del 3 al 18: "Women's 97" puede ser unas Air Max.
    new RegExp(String.raw `\b(?:men'?s?|women'?s?|wmns|gs|youth|kids?|hombre|mujer)\s*(?:[3-9]|1[0-8])(?:[.,]5)?(?![\d.]|[ -]?in)`, 'gi'),
    /\b\d{1,2}(?:[.,]5)?[mwyc]\b/gi,
    /\b\d{1,2}[.,]5\b/g,
    /\b\d{1,2}[ -]?(?:eye(?:let)?|ojal|ojale|hole)s?\b/gi, // "1460 8-Eye Boot"
];

/** Un guión que es parte del nombre. Los demás separan palabras. */
const GUION = '\u2011';

/** Lo mismo con un espacio: son dos palabras del nombre que sueltas no dicen nada, o sobran. */
const UNION = '\u2060';

/** El mismo modelo escrito de otra forma. */
const VARIANTES = [
    [/\bnew ?balance\b/gi, 'New Balance'],
    [/\bnb(?=[ -]?\d{3})/gi, 'New Balance '],
    [/\b(?:dr|doc)'?s?\.? ?marten'?s?\b/gi, 'Dr. Martens'],
    [/\bon running\b/gi, 'OnRunning'],
    [/\bon (?=cloud|the roger)/gi, 'OnRunning '],
    [/\b(?:air ?force ?(?:1|one)|af ?-?1)\b/gi, 'Air Force 1'],
    [/\bair[ -]?max\b/gi, 'Air Max'],
    [/\b(?:air jordan|jordan|aj)[ -]?(?=\d{1,2}\b)/gi, 'Jordan '],
    [/\bchuck ?70s?\b/gi, 'Chuck 70'],
    [/\bultra[ -]boost\b/gi, 'Ultraboost'],
    [/\b(dunk|samba|gazelle|jordan|chuck|superstar)s\b/gi, '$1'],
    [/\bhi(?:gh)?(?:[ -]?tops?)?\b/gi, 'High'],
    [/\b(low|mid)[ -]?tops?\b/gi, '$1'],
    [/\bsk8?[ -]?high\b/gi, `Sk8${GUION}Hi`],
    [/\bslip[ -]?on\b/gi, `Slip${GUION}On`],
    [/\b(\d{1,2})(?:[ -]?inch(?:es)?|-?in)\b/gi, `$1${GUION}Inch`],
    [/\bgel(?:[ -](?=[a-z\d])|(?=\d))/gi, `Gel${GUION}`],
    [/\b(gt|xt|mt)[ -]?(?=\d)/gi, `$1${GUION}`],
    [/\brs[ -]?x\b/gi, `RS${GUION}X`],
    [/\bgore[ -]?tex\b/gi, 'GTX'],
    [/\b(zx|sl|eqt)-?(?=\d)/gi, '$1 '],
    [/\bp[ -]?6000\b/gi, `P${GUION}6000`],
    [/\bfree (run|rn|\d\.0)\b/gi, `Free${UNION}$1`], // "free shipping" no
    [/\btriple[ -]?s\b/gi, `Triple${UNION}S`],
    [/\bdesert boots?\b/gi, `Desert${UNION}Boot`],
    [/\b(grand|vl) court\b/gi, `$1${UNION}Court`],
    [/\blost (?:and|&|n) found\b/gi, `Lost${UNION}and${UNION}Found`],
    [/\bwhat the\b/gi, `What${UNION}The`],
];

/** "990 v6" y "990v6" son lo mismo. Las Yeezy lo llevan separado. */
const unirVersion = (texto) => texto.replace(/\b(\d{3,4}) ?v ?(\d{1,2})\b/gi, /yeezy|adidas/i.test(texto) ? '$1 V$2' : '$1v$2');

/** "ebay.com.ar" y "ebay.co.uk" son "ebay". */
function nombreDelSitio(sitio) {
    const partes = sitio.toLowerCase().split('.');
    if (partes.length > 1)
        partes.pop();
    if (partes.length > 1 && /^(?:com?|net|org?|ne|gob|gov|edu|ac)$/.test(partes[partes.length - 1]))
        partes.pop();
    return partes[partes.length - 1];
}

const MARCAS_PEGADAS = new Set([...MARCA_ESCRITA.keys()].map((marca) => marca.replaceAll(' ', '')));

/** Saca lo que va después de "|", "–" o " - " cuando es el nombre de la tienda. En la web de una marca puede ser la marca: queda. */
function sinLaTienda(titulo, sitio) {
    const tienda = claveDeTitulo(nombreDelSitio(sitio));
    const tramos = titulo.split(/\s*[|•·»–—]\s*|\s+-\s+/);
    const esLaTienda = (tramo) => {
        const clave = claveDeTitulo(tramo);
        return clave.length > 2 && !MARCAS_PEGADAS.has(clave) && (tienda.startsWith(clave) || (tienda.length > 2 && clave.startsWith(tienda)));
    };
    return MARCAS_PEGADAS.has(tienda) || tramos.length === 1 ? tramos.join(' ') : tramos.filter((tramo) => !esLaTienda(tramo)).join(' ');
}

function prepararTitulo(titulo, sitio) {
    const legible = recortarPorPalabra(titulo, MAX_LETRAS_DE_TITULO)
        .replace(/&amp;/g, '&')
        .replace(/&(?:#\d+|\w+);|[™®©℠\u2060]/g, ' ')
        .replace(/½/g, '.5')
        .normalize('NFKC') // las letras anchas de los títulos japoneses
        .replace(/[‘’‛′´`]/g, "'")
        .replace(/\S*\.{3,}/g, ' '); // cortado por la mitad de una palabra: "Nike SB Dunk Low Rod..."
    const sinNumeros = CON_NUMEROS_QUE_SOBRAN.reduce((texto, patron) => texto.replace(patron, ' '), sinLaTienda(legible, sitio));
    const conVariantes = VARIANTES.reduce((texto, [patron, comoVa]) => texto.replace(patron, comoVa), sinNumeros.replace(TIENDAS_DE_DOS_PALABRAS, ' ').replace(/\s+/g, ' '));
    return unirVersion(conVariantes);
}

// Palabras ---------------------------------------------------------------------------------------------------------
/** Letras latinas y números. El apóstrofo, el punto y el guión solo si están adentro; el de un año, adelante: "'07". */
const PALABRA_DE_TITULO = /'\d{2}(?!\d)|[\p{Script=Latin}\d]+(?:['.\u2011\u2060][\p{Script=Latin}\d]+)*/gu;

/** "HF3058", "GW2871", "1201A255", "M990GL6", "VN0A38G1", "162050C", "555088". Un modelo tiene menos: "1130", "990v6", "2002R". */
function esCodigoDeProducto(palabra) {
    if (palabra.includes(GUION) || palabra.includes(UNION))
        return false;
    const clave = claveDeTitulo(palabra);
    const numeros = clave.replace(/\D/g, '').length;
    if (numeros === clave.length)
        return numeros >= 5;
    if (/^\d{3,4}(?:[a-z]|v\d{1,2})$/.test(clave))
        return false;
    return numeros >= 4 || /^[a-z]{1,3}\d{3,4}[a-z]/.test(clave) || /^vn\d\w{5,}$/.test(clave);
}

function sacarCodigos(texto) {
    const quedan = [];
    let codigo = ''; // el de recién: puede seguir con el color, "HF3058-300" o "DD1391 100"
    for (const encontrada of texto.matchAll(PALABRA_DE_TITULO)) {
        const [palabra] = encontrada;
        const pegada = texto[encontrada.index - 1] === '-';
        const esElColor = codigo !== '' && (pegada || (/^\d{3}$/.test(palabra) && /^(?:[a-z]{2}\d{4}|\d{5,})$/i.test(codigo)));
        codigo = !esElColor && esCodigoDeProducto(palabra) ? palabra : '';
        if (!esElColor && codigo === '' && palabra.length <= MAX_LETRAS_DE_PALABRA)
            quedan.push(palabra);
    }
    return quedan;
}

/** En los códigos cortos de New Balance está el modelo: "M990v6", "U9060", "BB550". */
const sinLetrasDeTalle = (palabra) => palabra.replace(/^(?:[muwbgp][a-z]?)(\d{3,4}(?:r|v\d{1,2})?)$/i, '$1');

function escribir(palabra) {
    if (palabra.includes(UNION))
        return palabra.split(UNION).map((parte) => (parte === 'and' ? parte : escribir(parte))).join(' ');
    if (palabra.includes(GUION))
        return palabra.split(GUION).map(escribir).join('-');
    const clave = claveDeTitulo(palabra);
    if (/^\d0s$/.test(clave))
        return clave; // "Campus 00s"
    if (VAN_EN_MAYUSCULAS.has(clave) || /^(?:v\d+|\d+[a-z]|[a-z]\d+|[a-z]{2}\.\d+)$/i.test(palabra))
        return palabra.toUpperCase();
    if (/^\d/.test(palabra))
        return palabra.toLowerCase();
    if (/\p{Ll}/u.test(palabra) && /.\p{Lu}/u.test(palabra))
        return palabra; // "adiFOM"
    return palabra.charAt(0).toUpperCase() + palabra.slice(1).toLowerCase();
}

/** Las marcas que nombra, en orden. Entre dos que empiezan igual, la más larga. */
function marcasDe(claves) {
    const marcas = [];
    for (let desde = 0; desde < claves.length; desde += 1) {
        for (let largo = Math.min(MAX_PALABRAS_DE_MARCA, claves.length - desde); largo > 0; largo -= 1) {
            const marca = MARCA_ESCRITA.get(claves.slice(desde, desde + largo).join(' '));
            if (!marca)
                continue;
            marcas.push({ marca, desde, largo });
            desde += largo - 1;
            break;
        }
    }
    return marcas;
}

/** La marca del calzado: la primera que se nombra, salvo que sea unas "Nike Air Jordan". Sin ninguna, la que delata la línea. */
function marcaDelCalzado(claves, marcas) {
    if (marcas.length > 0)
        return (marcas[0].marca === 'Nike' && marcas.find(({ marca }) => marca === 'Jordan')) || marcas[0];
    const todas = ` ${claves.join(' ')} `;
    const linea = Object.keys(MARCA_DE_LINEA).find((una) => todas.includes(` ${una} `));
    return linea ? { marca: MARCA_DE_LINEA[linea], desde: 0, largo: 0 } : null;
}

// Lectura ----------------------------------------------------------------------------------------------------------
/** Un año suelto es el de la salida. Son del modelo el de unas Air Max 2017 y el de unas New Balance 2002. */
const esAnioSuelto = (clave, anterior, marca) => /^(?:19[89]\d|20[0-3]\d)$/.test(clave) && anterior !== 'max' && !(marca === 'New Balance' && /^20(?:02|10)$/.test(clave));

/** Si es la primera mitad de una edición que termina en un color: "Fire" Red, "Lucky" Green. Después de una línea, es solo el color. */
const empiezaUnaEdicion = (clave) => clave.length > 2 &&
    !/\d/.test(clave) &&
    ![COLORES_DE_TITULO, MATICES_DE_TITULO, ALTURAS_DE_CALZADO, NO_ALCANZAN_SOLAS, LINEAS_QUE_VAN_CON_COLOR].some((lista) => lista.has(clave));

/** Lo que queda sin los colores ("Core Black", "White/Black"), que van con el tono que tienen adelante. */
function sinColores(palabras) {
    const quedan = [];
    let sigueUnColor = false;
    for (let i = palabras.length - 1; i >= 0; i -= 1) {
        const { clave } = palabras[i];
        const siguiente = palabras[i + 1]?.clave ?? '';
        const deUnaEdicion = SIGUEN_A_UN_COLOR.has(siguiente) || (i > 0 && empiezaUnaEdicion(palabras[i - 1].clave));
        const esUnTono = MATICES_DE_TITULO.has(clave) && (TONOS_DE_POCOS_COLORES[clave]?.includes(siguiente) ?? true);
        const esElTono = sigueUnColor && i > 0 && esUnTono; // la primera es la línea: "On Cloud White"
        sigueUnColor = esElTono || (COLORES_DE_TITULO.has(clave) && !deUnaEdicion);
        if (!sigueUnColor)
            quedan.unshift(palabras[i]);
    }
    return quedan;
}

/** Las palabras del modelo, con la marca primero. Vacía si no nombra una marca conocida, o si no dice nada más que la marca. */
function leerTitulo(titulo, sitio = '') {
    const texto = prepararTitulo(titulo, sitio);
    const palabras = sacarCodigos(/new balance/i.test(texto) ? texto.replace(/[a-z\d]+/gi, sinLetrasDeTalle) : texto);
    const claves = palabras.map(claveDeTitulo);
    const marcas = marcasDe(claves);
    const encontrada = marcaDelCalzado(claves, marcas);
    if (!encontrada || claves.includes('vs') || new Set(marcas.map(({ marca }) => marca)).size >= MARCAS_DE_UNA_LISTA)
        return [];
    const { marca, desde, largo } = encontrada;
    const deLaMarca = new Set([...marca.split(/[\s-]/).map(claveDeTitulo), ...(marca === 'Jordan' ? ['nike', 'air'] : [])]);
    const sobra = (clave, anterior) => deLaMarca.has(clave) ||
        (PALABRAS_QUE_SOBRAN.has(clave) && !SOBRAN_SALVO_EN[clave]?.includes(marca)) ||
        esAnioSuelto(clave, anterior, marca) ||
        (clave === 'pro' && claves.includes('sb')); // toda la línea SB es "Pro": unos lo dicen y otros no
    const utiles = (inicio, fin) => palabras
        .slice(inicio, fin)
        .map((palabra) => ({ clave: claveDeTitulo(palabra), forma: escribir(palabra) }))
        .filter(({ clave }, i, todas) => !sobra(clave, todas[i - 1]?.clave));
    // Lo que está antes de la marca va al final: "Rodeo Nike SB Dunk Low".
    const modelo = [...sinColores(utiles(desde + largo)), ...sinColores(utiles(0, desde))]
        .filter(({ clave }, i, todas) => todas.findIndex((otra) => otra.clave === clave) === i)
        .slice(0, MAX_PALABRAS_DE_TITULO);
    if (modelo.length === 0)
        return [];
    const esSb = ({ clave }) => clave === 'sb';
    const conAir = marca === 'Jordan' && /^\d/.test(modelo[0].clave); // "Jordan 1" y "Air Jordan 1" son las mismas
    return [
        { clave: claveDeTitulo(marca), forma: conAir ? 'Air Jordan' : marca },
        ...modelo.filter(esSb),
        ...modelo.filter((palabra) => !esSb(palabra)),
    ];
}

// src/server/calzado/nombreDeTitulos.ts -------------------------------------------------------------------------------

/** Con menos sitios que digan lo mismo, no se sabe. */
const SITIOS_MINIMOS = 3;

/** Desde acá son "muchas coincidencias" y el nombre se puede poner solo. */
const SITIOS_PARA_ESTAR_SEGURO = 5;

/** Para estar seguro, el nombre tiene que tener por lo menos esta cantidad de veces los sitios de cualquier otro modelo. */
const VENTAJA_CLARA = 2;

/** Una palabra entra si la dice por lo menos esta parte de los sitios que nombran ese modelo. */
const PARTE_QUE_LA_DICE = 0.5;

const MAX_TITULOS_LEIDOS = 100;

const NADA_ENCONTRADO = { resultado: 'nada', nombre: null };

function aVoto({ titulo, sitio }) {
    const palabras = leerTitulo(titulo, sitio);
    const tienda = nombreDelSitio(sitio);
    return palabras.length > 0 && tienda !== '' ? [{ sitio: tienda, palabras, claves: new Set(palabras.map(({ clave }) => clave)) }] : [];
}

const diceTodas = ({ claves }, buscadas) => buscadas.every((clave) => claves.has(clave));

const sitiosQueDicen = (votos, buscadas) => new Set(votos.filter((voto) => diceTodas(voto, buscadas)).map(({ sitio }) => sitio)).size;

/** El que más sitios tiene. En un empate, el primero: Lens los da del más parecido al menos. */
function elMasDicho(opciones, sitiosDe) {
    let mejor = null;
    for (const opcion of opciones) {
        const sitios = sitiosDe(opcion);
        if (sitios > (mejor?.sitios ?? 0))
            mejor = { opcion, sitios };
    }
    return mejor;
}

/** Cuántos sitios dicen otra cosa en lugar de `nombre`: la palabra más repetida en los títulos que no lo tienen entero. */
function sitiosDelRival(votos, nombre, sinContar = nombre) {
    const otros = votos.filter((voto) => !diceTodas(voto, nombre));
    const distinguen = otros.flatMap(({ claves }) => [...claves]).filter((clave) => !NO_ALCANZAN_SOLAS.has(clave) && !sinContar.includes(clave));
    return elMasDicho(new Set(distinguen), (clave) => sitiosQueDicen(otros, [clave]))?.sitios ?? 0;
}

/** La marca y la palabra que más se repiten juntas: "Nike" y "Dunk". Una que no distingue ("Air", "Low") no alcanza. */
function marcaYLinea(votos) {
    const pares = new Map();
    for (const { palabras: [marca, ...modelo] } of votos) {
        for (const { clave } of modelo) {
            if (!NO_ALCANZAN_SOLAS.has(clave) && !ALTURAS_DE_CALZADO.has(clave))
                pares.set(`${marca.clave} ${clave}`, [marca.clave, clave]);
        }
    }
    const mejor = elMasDicho(pares.values(), (par) => sitiosQueDicen(votos, par));
    return mejor && mejor.sitios >= SITIOS_MINIMOS ? mejor.opcion : null;
}

/**
 * Le suma al nombre, de a una, las palabras en las que los sitios están de acuerdo. Si unos dicen "Rodeo" y otros tantos "Panda", no entra
 * ninguna: queda la parte común.
 */
function completarNombre(votos, inicio) {
    const delModelo = votos.filter((voto) => diceTodas(voto, inicio));
    const total = sitiosQueDicen(delModelo, inicio);
    const nombre = [...inicio];
    for (;;) {
        const posibles = new Set(delModelo.filter((voto) => diceTodas(voto, nombre)).flatMap(({ claves }) => [...claves]));
        const mejor = elMasDicho(posibles, (clave) => {
            if (nombre.includes(clave))
                return 0;
            const laDicen = sitiosQueDicen(delModelo, [clave]);
            const deAcuerdo = laDicen >= total * PARTE_QUE_LA_DICE && laDicen > sitiosDelRival(delModelo, [clave], [...nombre, clave]);
            return deAcuerdo ? sitiosQueDicen(delModelo, [...nombre, clave]) : 0;
        });
        if (!mejor || mejor.sitios < SITIOS_MINIMOS)
            return nombre;
        nombre.push(mejor.opcion);
    }
}

/** En el orden y con la escritura que más se repiten entre los que dicen el nombre entero. */
function escribirNombre(votos, nombre) {
    const formas = votos
        .filter((voto) => diceTodas(voto, nombre))
        .map(({ sitio, palabras }) => ({ sitio, texto: palabras.filter(({ clave }) => nombre.includes(clave)).map(({ forma }) => forma).join(' ') }));
    const textos = new Set(formas.map(({ texto }) => texto));
    const mejor = elMasDicho(textos, (texto) => new Set(formas.filter((una) => una.texto === texto).map(({ sitio }) => sitio)).size);
    return recortarPorPalabra(mejor?.opcion ?? '');
}

/** El nombre en el que están de acuerdo los títulos, y cuánto. */
function elegirNombre(coincidencias) {
    const votos = coincidencias.slice(0, MAX_TITULOS_LEIDOS).flatMap(aVoto);
    const inicio = marcaYLinea(votos);
    if (!inicio)
        return NADA_ENCONTRADO;
    const claves = completarNombre(votos, inicio);
    const sitios = sitiosQueDicen(votos, claves);
    const segura = sitios >= SITIOS_PARA_ESTAR_SEGURO && sitios >= sitiosDelRival(votos, claves) * VENTAJA_CLARA;
    return { resultado: segura ? 'segura' : 'dudosa', nombre: escribirNombre(votos, claves) };
}

// src/server/calzado/respuestas.ts ------------------------------------------------------------------------------------

/** Lo que contesta la función y lo que anota en su registro. */

// Nunca un 404: para la app, un 404 quiere decir que la función no está publicada.
const ESTADO_DE_CALZADO = {
    no_autorizado: 401,
    pedido_invalido: 400,
    no_encontrada: 422,
    no_se_busca: 422,
    en_curso: 409,
    limite_diario: 429,
    sin_cupo: 429,
    no_disponible: 503,
    error: 500,
};

const conModelo = (modelo) => ({ status: 200, body: { modelo } });

const sinModelo = (error) => ({ status: ESTADO_DE_CALZADO[error], body: { error } });

/**
 * Anota solo un código, nunca el mensaje del error: puede traer la dirección del pedido, con la clave, el link firmado o los ids. Lo que
 * no tiene forma de código tampoco se escribe.
 */
function anotarFalla(donde, error) {
    const { code, name } = (error ?? {});
    const codigo = [code, name].find((uno) => typeof uno === 'string' && /^\w{1,30}$/.test(uno));
    console.error(`[calzado] ${donde}:`, codigo ?? 'sin código');
}

// src/server/calzado/rutaDeFoto.ts ------------------------------------------------------------------------------------

/** Letras, números, punto, guion y guion bajo, como los nombres que arma la app (ver buildPhotoRef): ni otra barra ni un "%2F". */
const ARCHIVO_DE_FOTO = /^[a-z0-9][a-z0-9._-]{0,120}$/i;

/**
 * Si esa ruta es un archivo suelto en la carpeta de esa cuenta. `garments.photo_path` lo escribe la app: alguien podría poner ahí la foto
 * de otra persona, y la clave de servicio firmaría cualquier cosa.
 */
function esFotoDeLaCuenta(ruta, userId) {
    const carpeta = `${userId}/`;
    const archivo = ruta.slice(carpeta.length);
    return userId !== '' && ruta.startsWith(carpeta) && ARCHIVO_DE_FOTO.test(archivo) && !archivo.includes('..');
}

// src/server/calzado/handler.ts ---------------------------------------------------------------------------------------

/**
 * El corazón de la Edge Function `reconocer-calzado`: busca en Google Lens la foto de un calzado, una sola vez por prenda. No sabe de
 * HTTP ni de Deno (eso está en supabase/functions/reconocer-calzado/entry.ts) y recibe todo lo de afuera por parámetro.
 */

const UUID_DE_PRENDA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Lo que dura el link de la foto: alcanza para que Lens la baje. */
const VIDA_DEL_LINK_SEGUNDOS = 300;

// Todo se cuenta desde que llegó el pedido. La app corta a los 20 segundos (ESPERA_DE_LA_APP_MS) y ya gastó algo en el viaje.
const HASTA_LENS_MS = 18_000;

const HASTA_CONTESTAR_MS = 19_300;

const PARA_EL_CUPO_MS = 4_000;

/** Lens tarda varios segundos: con menos que esto no se empieza, porque se gastaría una búsqueda que no llega a contestar. */
const MINIMO_PARA_LENS_MS = 6_000;

/** Una copia más vieja no la está usando nadie: la búsqueda entera dura 20 segundos. */
const VIDA_DE_UNA_COPIA_MS = 10 * 60_000;

/** Lo que se espera para cerrar la reserva o borrar la copia. */
const PARA_ORDENAR_MS = 600;

/** Del pedido se toma solo el id: una dirección, aunque venga, no se mira. */
function idDelPedido(body) {
    const { id } = (typeof body === 'object' && body !== null ? body : {});
    return typeof id === 'string' && UUID_DE_PRENDA.test(id) ? id : null;
}

function createManejadorDeCalzado({ autenticar, store, lens, now = () => new Date() }) {
    const { quedan } = crearReloj(now);
    /** Lo que se hace al final, haya salido bien o mal: si falla se anota y nada más. */
    const ordenar = (que, tarea) => conTope(tarea, PARA_ORDENAR_MS).catch((error) => anotarFalla(que, error));
    /** Con la reserva hecha. `foto` ya está comprobada: es un archivo de la carpeta de esa cuenta. */
    async function buscarYGuardar({ reserva, userId, id, foto }, enLens, inicio) {
        let cierre = 'sin_gastar';
        try {
            const link = await store.firmarFoto(foto, VIDA_DEL_LINK_SEGUNDOS);
            const tiempo = quedan(inicio, HASTA_LENS_MS);
            if (tiempo < MINIMO_PARA_LENS_MS)
                throw new LensError('tiempo', false);
            cierre = 'fallida'; // desde acá la búsqueda pudo gastarse: cuenta en el límite aunque no quede nada
            const coincidencias = await enLens.buscar(link, tiempo);
            const modelo = await store.guardar(userId, id, elegirNombre(coincidencias));
            cierre = 'guardada';
            return conModelo(modelo);
        }
        catch (error) {
            if (error instanceof LensError && !error.pudoGastar)
                cierre = 'sin_gastar';
            throw error;
        }
        finally {
            await ordenar('cerrar la reserva', store.cerrar(reserva, cierre));
        }
    }
    async function reconocer(userId, id, inicio) {
        const prenda = await store.getPrenda(userId, id);
        if (!prenda)
            return sinModelo('no_encontrada');
        const { category, photo_path: foto } = prenda;
        if (category !== 'calzado' || foto === null || !esFotoDeLaCuenta(foto, userId))
            return sinModelo('no_se_busca');
        const yaBuscado = await store.getModelo(userId, id);
        if (yaBuscado)
            return conModelo(yaBuscado);
        if (!lens)
            return sinModelo('no_disponible');
        if ((await lens.quedan(PARA_EL_CUPO_MS)) < MINIMO_EN_SERPAPI)
            return sinModelo('sin_cupo');
        const reserva = await store.reservar(userId, id, LIMITE_CALZADO_POR_DIA);
        switch (reserva.estado) {
            case 'ok': {
                // Espejada, Lens no la reconoce bien: se usa la copia al derecho que dejó la app. Si no está, no se puede firmar y no se gasta nada.
                const paraBuscar = esEspejada(foto) ? rutaDeLaCopia(userId, id) : foto;
                return buscarYGuardar({ reserva: reserva.id, userId, id, foto: paraBuscar }, lens, inicio);
            }
            case 'lista': {
                const modelo = await store.getModelo(userId, id); // lo acaba de guardar otro pedido
                return modelo ? conModelo(modelo) : sinModelo('error');
            }
            case 'en_curso':
                return sinModelo('en_curso');
            case 'limite':
                return sinModelo('limite_diario');
            case 'no_corresponde': // cambió desde que se leyó
                return sinModelo('no_se_busca');
        }
    }
    async function atender({ token, body }, inicio) {
        const userId = token ? await autenticar(token) : null;
        if (!userId)
            return sinModelo('no_autorizado');
        const id = idDelPedido(body);
        if (!id)
            return sinModelo('pedido_invalido');
        let respuesta = sinModelo('error');
        try {
            respuesta = await reconocer(userId, id, inicio);
            return respuesta;
        }
        finally {
            // Siempre, también si algo falló antes de saber si la foto está espejada. Menos si la está usando otro pedido: la borra ese.
            const laUsaOtro = 'error' in respuesta.body && respuesta.body.error === 'en_curso';
            await Promise.all([
                laUsaOtro ? undefined : ordenar('borrar la copia', store.borrarFoto(rutaDeLaCopia(userId, id))),
                ordenar('borrar copias viejas', store.borrarCopiasViejas(userId, new Date(inicio - VIDA_DE_UNA_COPIA_MS))),
            ]);
        }
    }
    return async (pedido) => {
        try {
            return await conTope(atender(pedido, now().getTime()), HASTA_CONTESTAR_MS);
        }
        catch (error) {
            anotarFalla('pedido', error);
            return sinModelo(faltaLaMigracion(error) ? 'no_disponible' : 'error');
        }
    };
}

// src/server/calzado/store.ts -----------------------------------------------------------------------------------------

/**
 * Las tablas y las fotos que usa la Edge Function `reconocer-calzado` (ver supabase/migrations/20261231010000_calzado_modelos.sql).
 */

const PRENDAS = 'garments';

const MODELOS = 'calzado_modelos';

const BUSQUEDAS_DE_CALZADO = 'calzado_busquedas';

const FOTOS_DE_PRENDAS = 'garment-photos';

/** Entero: `search` busca en cualquier parte del nombre, y acá se borra. */
const ES_UNA_COPIA = new RegExp(`^${PREFIJO_DE_COPIA}[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$`);

const SIN_RESERVA_DE_CALZADO = ['no_corresponde', 'lista', 'en_curso', 'limite'];

function siNoFallo(error) {
    if (error)
        throw new StoreError(error.code || 'base', 'La base contestó con un error.');
}

/** `client` usa la clave de servicio: no pasa por RLS y nunca sale de la función. Por eso cada consulta filtra por la cuenta. */
function createCalzadoStore(client) {
    const fotos = () => client.storage.from(FOTOS_DE_PRENDAS);
    return {
        async getPrenda(userId, garmentId) {
            const { data, error } = await client.from(PRENDAS).select('category, photo_path').eq('id', garmentId).eq('user_id', userId).maybeSingle();
            siNoFallo(error);
            return data;
        },
        async getModelo(userId, garmentId) {
            const { data, error } = await client
                .from(MODELOS)
                .select('resultado, nombre, respuesta')
                .eq('garment_id', garmentId)
                .eq('user_id', userId)
                .maybeSingle();
            siNoFallo(error);
            if (!data)
                return null;
            const modelo = leerModeloEncontrado(data);
            if (!modelo)
                throw new StoreError('modelo', 'El modelo guardado no se entiende.');
            return modelo;
        },
        async reservar(userId, garmentId, limite) {
            const { data, error } = await client.rpc('reservar_busqueda_calzado', { p_user_id: userId, p_garment_id: garmentId, p_limite: limite });
            siNoFallo(error);
            const { estado, reserva } = (data ?? {});
            if (estado === 'ok' && typeof reserva === 'string')
                return { estado, id: reserva };
            const sinReserva = SIN_RESERVA_DE_CALZADO.find((conocido) => conocido === estado);
            if (!sinReserva)
                throw new StoreError('reserva', 'La base contestó una reserva que no se entiende.');
            return { estado: sinReserva };
        },
        async guardar(userId, garmentId, { resultado, nombre }) {
            const { error } = await client.from(MODELOS).insert({ garment_id: garmentId, user_id: userId, resultado, nombre });
            siNoFallo(error);
            return { resultado, nombre, respuesta: null };
        },
        async cerrar(reserva, cierre) {
            const { error } = await client.from(BUSQUEDAS_DE_CALZADO).update({ estado: cierre }).eq('id', reserva);
            siNoFallo(error);
        },
        async firmarFoto(ruta, segundos) {
            const { data, error } = await fotos().createSignedUrl(ruta, segundos);
            if (error || !data?.signedUrl)
                throw new StoreError('firmar', 'No se pudo firmar la foto.');
            return data.signedUrl;
        },
        async borrarFoto(ruta) {
            const { error } = await fotos().remove([ruta]);
            if (error)
                throw new StoreError('borrar', 'No se pudo borrar la copia.');
        },
        async borrarCopiasViejas(userId, antesDe) {
            const { data, error } = await fotos().list(userId, { search: PREFIJO_DE_COPIA });
            if (error)
                throw new StoreError('listar', 'No se pudieron mirar las copias.');
            const viejas = data.filter(({ name, created_at }) => ES_UNA_COPIA.test(name) && created_at !== null && new Date(created_at) < antesDe);
            if (viejas.length === 0)
                return;
            const { error: alBorrar } = await fotos().remove(viejas.map(({ name }) => `${userId}/${name}`));
            if (alBorrar)
                throw new StoreError('borrar', 'No se pudieron borrar las copias.');
        },
    };
}

// supabase/functions/reconocer-calzado/entry.ts -----------------------------------------------------------------------

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

// La clave de servicio la pone Supabase y vive solo en este servidor: nunca va en la app.
const admin = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
});

// La clave de SerpApi sale de los secretos del proyecto. Sin ella solo se contesta lo que ya se buscó.
const apiKey = Deno.env.get('SERPAPI_KEY')?.trim();

if (!apiKey)
    console.warn('[calzado] Falta el secreto SERPAPI_KEY: no se puede reconocer el calzado.');

const manejar = createManejadorDeCalzado({
    // La cuenta sale del token verificado, nunca de lo que mande la app.
    autenticar: async (token) => {
        const { data, error } = await admin.auth.getUser(token);
        return error ? null : (data.user?.id ?? null);
    },
    store: createCalzadoStore(admin),
    lens: apiKey ? createLens({ apiKey }) : null,
});

Deno.serve(async (request) => {
    if (request.method === 'OPTIONS')
        return new Response('ok', { headers: corsHeaders });
    if (request.method !== 'POST')
        return reply(405, { error: 'pedido_invalido' });
    const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') || null;
    const { status, body } = await manejar({ token, body: await request.json().catch(() => null) });
    return reply(status, body);
});
