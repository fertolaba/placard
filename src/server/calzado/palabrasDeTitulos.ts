/**
 * El vocabulario para leer el título de una publicación de calzado: qué es la marca y qué sobra. Todo va en minúsculas y sin tildes,
 * como lo deja `claveDeTitulo`. No hace falta que esté todo: lo que se escape no llega al nombre si no lo repiten varios sitios.
 */
import { enPalabras } from '../../domain/services/nombreCoincide';

/** Una palabra sin tildes, mayúsculas ni signos: "Levi's" → "levis", "Gel-1130" → "gel1130". */
export const claveDeTitulo = (texto: string): string => enPalabras(texto).join('');

const palabrasSueltas = (texto: string): ReadonlySet<string> => new Set(texto.trim().split(/\s+/));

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
const APODOS_DE_MARCA: Record<string, string> = {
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
export const MARCA_ESCRITA: ReadonlyMap<string, string> = new Map([
  ...MARCAS_DE_CALZADO.split(',').map((marca) => [marca.trim().split(/[\s-]+/).map(claveDeTitulo).join(' '), marca.trim()] as const),
  ...Object.entries(APODOS_DE_MARCA),
]);
export const MAX_PALABRAS_DE_MARCA = Math.max(...[...MARCA_ESCRITA.keys()].map((marca) => marca.split(' ').length));

/** Líneas que son de una sola marca: muchos sitios titulan "SB Dunk Low Rodeo", sin decir Nike. */
export const MARCA_DE_LINEA: Record<string, string> = {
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

export const PALABRAS_QUE_SOBRAN = palabrasSueltas([QUE_ES, PARA_QUIEN, VENTA_Y_ESTADO, DE_QUE_ES, NEXOS, SITIOS_DE_VENTA].join(' '));

/** Las que en esa marca son el nombre de una línea: Puma Suede, Vans Authentic, Reebok Classic Leather. */
export const SOBRAN_SALVO_EN: Record<string, readonly string[]> = {
  suede: ['Puma'],
  leather: ['Reebok'],
  authentic: ['Vans'],
  basket: ['Puma'],
};

// Colores ----------------------------------------------------------------------------------------------------------

/** La ficha ya tiene el suyo, y cada sitio los nombra a su manera: "White/Black", "Cloud White Core Black". */
export const COLORES_DE_TITULO = palabrasSueltas(`
  black white grey gray red blue green yellow orange pink purple violet brown beige cream ivory navy gold golden silver bronze copper
  metallic multicolor multicolour multi tan khaki olive burgundy maroon teal turquoise mint lilac lavender coral gum sail bone sand wheat charcoal
  anthracite platinum volt crimson aqua cyan rust taupe
  negro negra negros negras blanco blanca blancos blancas gris grises rojo roja rojos rojas azul azules verde verdes amarillo amarilla naranja
  rosa violeta marron celeste dorado dorada plateado plateada crudo bordo camel
  noir blanc schwarz weiss nero bianco preto branco`);

/** Las que solo dicen de qué tono es el color que viene después: "Core Black", "University Blue". Con otra cosa al lado, quedan. */
export const MATICES_DE_TITULO = palabrasSueltas(`
  core cloud ftwr footwear university triple wolf cool warm court light dark off pure deep pale royal bright team sport gym varsity midnight
  true neutral medium photon summit hyper game collegiate chalk crystal matte antique sea sky baby ice army forest pine hunter racer cherry
  college hot soft vivid electric dusty clear better cargo oil`);

/** Con otro color no son un tono, son la línea: unas "Court" blancas, pero el "Court Purple" de unas Jordan. */
export const TONOS_DE_POCOS_COLORES: Record<string, readonly string[]> = { court: ['purple', 'green', 'blue'] };

/** Las líneas que cada sitio titula con el color pegado: "Samba White", "Old Skool Black". */
export const LINEAS_QUE_VAN_CON_COLOR = palabrasSueltas(`
  samba gazelle campus forum superstar smith spezial handball ultraboost boost slide foam ozweego grandcourt vlcourt dunk blazer cortez force max
  huarache presto vomero pegasus freerun vision legacy royale court jordan star taylor chuck skool era authentic sk8hi slipon knu suede basket
  speedcat palermo caven leather club kayano nimbus quantum mexico arizona boston madrid gizeh clog wallabee desertboot tasman track triples
  speed rebound cloud clifton bondi speedcross disruptor`);

/** Con una de estas atrás, el color es parte de una edición: "Black Cat", "White Cement", "Red October". */
export const SIGUEN_A_UN_COLOR = palabrasSueltas('cat cement october toe lobster thunder bullet fog mountaineering ribbon');

// Cómo se escribe --------------------------------------------------------------------------------------------------

/** Solas no dicen qué modelo es: "Nike Air", "Nike SB Low". */
export const ALTURAS_DE_CALZADO = palabrasSueltas('low mid high');
export const NO_ALCANZAN_SOLAS = palabrasSueltas('air zoom og sb pro premium prm se lx qs sp nrg classic plus');

export const VAN_EN_MAYUSCULAS = palabrasSueltas(`
  sb og gtx gt xt rs vl rn lx se lv8 nmd eqt zx sl ua hovr nyc cdg acg tn qs prm sp nrg ltr ii iii iv vi vii viii ix xi xii xiii xiv xx xxi`);
