import type { GarmentCategory } from '../../domain/entities/Garment';
import { CROPPED_EN_DUDA_HASTA, CROPPED_HASTA } from '../../domain/services/garmentAnalysis';
import { GARMENT_COLORS } from '../../domain/services/garmentColors';

/**
 * Cómo se le explican a la IA las categorías, los cortes, el calzado, el estampado, la formalidad, la tela, el subtipo y los
 * colores. Lo comparten los prompts de las prendas, los de los referentes y el de las prendas de una foto: si cada uno las
 * definiera a su manera, el "Tenés N de M" y "Recreá este look" compararían cosas distintas.
 */

export const GARMENT_CATEGORY_DEFINITIONS = `  - "top": prenda de arriba femenina, corta o de tiras, que suele dejar ver hombros, escote o cintura: top de tiras, crop top, top strapless o bandeau, corset, corpiño deportivo usado como prenda, body, top halter.
  - "arriba": el resto de las prendas de arriba: remeras, musculosas comunes, camisas, chombas, buzos, sweaters, camperas, abrigos.
  - "pollera": falda de cualquier largo (mini, midi o larga), también la pollera-short. Se reconoce porque es una sola pieza de tela que cae desde la cintura sin separarse en dos piernas.
  - "abajo": pantalones, jeans, joggers, calzas, shorts y bermudas (todo lo que tiene dos piernas).
  - "calzado": zapatillas, zapatos, botas, sandalias, ojotas.`;

/** Va aparte: la función `referentes` usa las categorías de arriba y no mira accesorios. */
export const GARMENT_ACCESORIO_DEFINITION = `  - "accesorio": gorras, pilusos, gorros, lentes, medias, bolsos, riñoneras y mochilas. Cinturones, bufandas, relojes y joyas no: con esos, esPrenda es false.`;

export const GARMENT_CUT_DEFINITIONS = `  - Arriba: "ajustado" (pegada al cuerpo), "regular" (calce clásico, ni pegada ni suelta), "oversize" (holgada, hombros caídos, más grande que el talle), "boxy" (recta y ancha, de forma cuadrada, largo hasta la cadera), "cropped" (corta, deja ver la cintura).
  - Top: "ajustado" (pegado al cuerpo, como un corset o un body), "regular" (calce clásico), "oversize" (holgado), "cropped" (corto, deja ver la cintura).
  - Abajo: "skinny" (pegado a toda la pierna), "slim" (angosto pero no pegado), "straight" (recto desde la cadera hasta el tobillo), "baggy" (holgado, con mucha tela, suele angostarse abajo), "wide leg" (ancho desde la cadera y en toda la pierna), "flared" (acampanado, oxford o pata de elefante: ajustado hasta la rodilla y se abre recién de la rodilla para abajo).
  - Pollera: "lápiz" (angosta y pegada, se cierra hacia la rodilla), "recta" (cae derecha desde la cadera, sin abrirse), "acampanada" (se abre desde la cintura en forma de A, sin pliegues marcados), "tableada" (con tablas o pliegues planchados, como la de colegio o una plisada), "cruzada" (envolvente o wrap: una tela se cruza sobre la otra adelante).
  - Calzado: "no_aplica".`;

/**
 * Para una foto de la prenda sola, donde no se ve si deja la cintura al aire. Va aparte de GARMENT_CUT_DEFINITIONS porque esa también
 * la usa la función `referentes`, que siempre mira a una persona con la ropa puesta.
 */
export const GARMENT_SIN_CUERPO_DEFINITIONS = `  - presentacion: "sin_cuerpo" si la prenda está extendida, colgada o sola; "puesta" si la lleva una persona o un maniquí.
  - proporcion_torso: el largo dividido por el ancho, con dos decimales. El largo va desde el hombro, al lado del cuello, hasta el ruedo. El ancho es el del cuerpo de la prenda, de costura a costura, justo debajo de las axilas: las mangas NO cuentan, aunque estén abiertas a los costados. Medí sobre la prenda aunque en la foto esté de costado, y poné lo que da, sin acomodarlo al corte que te parezca. Si está doblada o no se ve entera, 0.
  - ruedo: "recto" si termina abajo en una línea horizontal, pareja de un costado al otro; "no_recto" si es curvo, en punta, desparejo o más largo atrás, como el de muchas camisas.
  - Con eso, en una prenda sin cuerpo: hasta ${CROPPED_HASTA} y con el ruedo recto, el corte es probablemente "cropped". Más de ${CROPPED_EN_DUDA_HASTA}, no es "cropped". En el medio no se puede saber: elegí el que más se le parezca de los otros cortes.
  - Si está puesta en alguien, "puesta", 0 y "no_aplica", y el corte se decide mirando cómo le queda.`;

/** Solo calzado. Dónde va un mocasín lo aclara cada prompt: en el de las prendas, además, es clásico. */
export const GARMENT_CALZADO_TIPO_DEFINITIONS = `  - "baja": zapatilla baja deportiva o urbana (Dunk low, Air Force 1 low, Samba, Stan Smith, zapatillas de skate bajas).
  - "gruesa": suela gruesa o plataforma (zapatillas chunky, suela notoriamente alta).
  - "alta": zapatilla de caña alta que cubre el tobillo (Jordan 1, botas de básquet, Dunk high).
  - "botita": bota o botita (Timberland, borcegos, botas tácticas o militares).`;

export const GARMENT_ESTAMPADO_DEFINITIONS = `  - "liso": sin logos ni textos visibles (rayas, cuadros o costuras contrastantes cuentan como liso).
  - "logo": un logo o texto chico (por ejemplo, el swoosh de Nike o un escudo chico en el pecho).
  - "grafico": una estampa, letras o un dibujo grande y protagonista (letras grandes en el pecho o la espalda, un estampado de banda, un personaje).
  - Si es calzado, usá los mismos valores pero con este significado:
    - "liso": un solo color o tonos muy parecidos, sin marca visible o casi invisible.
    - "logo": colores neutros (negro, blanco, gris, beige, marrón) con logo o detalles de marca visibles. Ejemplos: Samba blanca y negra, Dunk blanca y negra.
    - "grafico": dos o más colores en zonas grandes con al menos uno fuerte (no neutro), o una textura o un material llamativo, o un logo enorme. Ejemplos: Jordan 1 roja, Dunk multicolor.
    - Si dudás entre "logo" y "grafico" y hay un color fuerte en una zona grande, elegí "grafico".`;

export const GARMENT_FORMALITY_DEFINITIONS = `  - "clasico": sastrería, pantalón de vestir o sastrero, camisa, chomba, piloto, blazer, mocasines y zapatos de vestir.
  - "casual": remera, jean, buzo liso, sweater, campera urbana, zapatilla urbana.
  - "deportivo": jogger, pantalón o campera tech (tipo Nike Tech) o de nylon deportivo, ropa de entrenamiento, camiseta de fútbol o de básquet, botines.`;

/**
 * Cómo se reconoce cada tela a la vista. Los tres pedidos que la usan tienen "no_se_ve" como salida: sin eso, el esquema obligaría
 * a la IA a elegir una, y una campera deportiva negra terminaría siendo de cuero.
 */
export const GARMENT_MATERIAL_DEFINITIONS = `  - "cuero": cuero o símil (ecocuero, charol). Tiene brillo, con reflejos fuertes donde pega la luz, y arrugas marcadas, sobre todo en los codos y en los pliegues. Es compacto: no se le ve ninguna trama.
  - "gamuza": gamuza o nobuk. Mate y aterciopelada, sin reflejos, con zonas más claras y más oscuras según cómo quedó peinada.
  - "jean": denim del color que sea, también negro o blanco. Trama en diagonal, desgaste o lavado desparejo y costuras gruesas a la vista.
  - "algodon": la tela de una remera, una camisa o una chomba, y también la gabardina y el lino de un chino, un cargo o un piloto. Mate, con arrugas finas y blandas. Una remera común va acá aunque técnicamente sea de punto: de lejos se ve lisa.
  - "frisa": la tela de un buzo o un jogging de algodón, con el interior afelpado. Gruesa y opaca, con cuerpo: hace pocos pliegues, y redondeados.
  - "punto": SOLO si el tejido se ve a simple vista: los puntos, las trenzas o los canales de la lana o del hilo, como en un sweater, un cardigan o una chomba tejida.
  - "lana": paño, como el de un tapado o el de una campera universitaria. Grueso, opaco y apenas peludo, sin puntos a la vista.
  - "tecnico": nylon o poliéster deportivo, como el de una campera tipo Nike Tech, un rompeviento, una puffer o una camiseta de fútbol. Liso y parejo, muchas veces con brillo, pero suave y sin los reflejos fuertes del cuero, y con costuras selladas o planas.
  - "corderoy": canales finos en relieve, parejos y paralelos, de aspecto aterciopelado.
  - "satinado": satén, raso o seda. Brillo suave y continuo que acompaña los pliegues, en una tela fina y fluida.
  - "sastrero": la tela de un traje o de un pantalón de vestir. Lisa, mate y de trama muy fina, con caída recta y pliegues planchados; puede tener rayas finas o cuadros.
  - "lona": gruesa y rígida, con la trama cruzada a la vista, como la de una campera de trabajo o unas zapatillas de lona.
  - Las que más se confunden:
    - Una campera negra no es de cuero por ser negra. Es "cuero" si tiene reflejos fuertes y arrugas marcadas; si es lisa y pareja, mate o con un brillo suave, con costuras selladas o un cierre deportivo, es "tecnico". Una puffer brillosa también es "tecnico". Si la foto es oscura y no se ve ni una cosa ni la otra, "no_se_ve".
    - "algodon" o "frisa": mirá el grosor. La frisa se sostiene sola; el algodón cae y se arruga.
    - "gamuza" o "cuero": la gamuza no refleja la luz.
    - "satinado" o "cuero": los dos brillan, pero el satén es blando y cae; el cuero es firme y se quiebra en arrugas.
    - "satinado" o "tecnico": los dos pueden brillar, pero el satén es fluido y cae en pliegues blandos; el técnico es deportivo, de malla o de nylon.
    - "punto" o "algodon": si no se ven los puntos, las trenzas o los canales a simple vista, es "algodon", también en una remera o una chomba.
    - "punto" o "lana": si se ven los puntos es "punto", aunque sea de lana.
  - Vale la tela que ocupa más superficie, no la del cuello, los puños, las mangas ni el forro. En un calzado, la de la parte de arriba y no la suela: "cuero" (en una zapatilla puede ser casi mate: es liso, firme y sin trama), "gamuza", "lona" o "tecnico" (malla o tela deportiva).
  - Guiate por lo que se ve, no por lo que suele ser esa prenda. Si no se distingue, o es una tela que no está en la lista (peluche, polar, encaje, lentejuelas), "no_se_ve": es mejor que adivinar.`;

/**
 * Qué tan gruesa se ve la tela, para que climaPorTela decida el clima. Va aparte de las telas porque esas también las usa la función
 * `referentes`, que no mira el clima. En "tecnico", "gruesa" quiere decir acolchado: climaPorTela lo toma como un abrigo.
 */
export const GARMENT_GROSOR_DEFINITIONS = `  - "fina": se transparenta o deja adivinar lo que hay detrás, o cae suelta y blanda, sin sostener la forma. Cuello y costuras angostos, y muchas arrugas chicas.
  - "media": no se transparenta y tiene algo de cuerpo, pero igual cae y se arruga. Cuello y costuras de ancho común.
  - "gruesa": mantiene la forma sola. Cuello y costuras anchos o abultados, y pocas arrugas, grandes y redondeadas.
  - Si la tela es "tecnico", "gruesa" es SOLO para lo acolchado o inflado, con relleno. Sin relleno es "fina" o "media", aunque sea rígida.
  - Mirá esas pistas en la foto y no lo que suele ser esa prenda: dos chombas pueden tener distinto grosor. Si no se distingue, "no_se_ve": es mejor que adivinar.`;

/** Qué prenda es exactamente, por categoría: un valor de GARMENT_SUBTIPOS por línea, con lo que lo separa de los parecidos. */
export const GARMENT_SUBTIPO_DEFINITIONS: Record<GarmentCategory, string> = {
  arriba: `  - "remera": de manga corta o larga, sin cuello de camisa.
  - "musculosa": remera sin mangas.
  - "camiseta_deportiva": de fútbol, de básquet (aunque no tenga mangas), de otro deporte o de entrenamiento, de tela deportiva.
  - "camisa": con cuello y botones de arriba abajo, de la tela que sea.
  - "chomba": con cuello y pocos botones, también la de rugby.
  - "sweater": cualquier prenda tejida con mangas: pulóver, polera tejida o cardigan.
  - "buzo": de algodón o frisa y sin capucha, con cuello redondo o medio cierre.
  - "buzo_con_capucha": de algodón o frisa y con capucha, también si se abre con un cierre.
  - "campera_bomber": corta, sin capucha, con la cintura, los puños y casi siempre el cuello elastizados, de cualquier tela: también de cuero.
  - "campera_de_cuero": de cuero o símil y sin cintura elastizada: biker, aviador o racer. Si la cintura es elastizada, es "campera_bomber". Si no se ve que sea cuero, no es esta.
  - "campera_de_jean": de tela de jean, con botones.
  - "campera_puffer": inflable, con relleno y costuras que la dividen en franjas.
  - "campera_deportiva": con cierre y de tela deportiva, con cuello alto o capucha, como la de un conjunto (track, muchas veces con rayas en las mangas) o una tipo Nike Tech. Es esta aunque tenga la cintura elastizada.
  - "rompeviento": fina e impermeable, sin relleno, con capucha o cuello alto. Tiene menos cuerpo que una "campera_deportiva".
  - "campera_universitaria": varsity: cuerpo de paño y mangas de otro color o de cuero, con la cintura y los puños elastizados. Las mangas distintas la separan de una "campera_bomber".
  - "blazer": saco con solapas, hasta la cadera, de traje o suelto.
  - "tapado": abrigo largo de paño, también sobretodo.
  - "piloto": abrigo largo de gabardina o impermeable, también trench.
  - "chaleco": sin mangas y para usar sobre otra prenda: tejido, de vestir o inflable.`,
  top: `  - "top_de_tiras": con breteles finos o atado al cuello, sea corto o largo.
  - "crop_top": corto, deja ver la cintura, con mangas o breteles anchos.
  - "strapless": sin mangas ni breteles, también bandeau.
  - "corset": armado con ballenas, costuras verticales o cordones, y ceñido en la cintura.
  - "body": enterizo, se cierra entre las piernas. Si no se ve cómo termina abajo, no lo supongas.
  - "top_deportivo": corpiño o top de entrenamiento, de tela deportiva elástica.`,
  abajo: `  - "jean": largo y de tela de jean, del color que sea.
  - "pantalon_de_vestir": largo, sastrero o de tela con caída, con o sin pinzas.
  - "chino": largo, de una tela que no es jean ni sastrera: gabardina, corderoy, lino o cuero.
  - "cargo": largo y con bolsillos grandes a los costados de las piernas, de la tela que sea.
  - "jogger": cómodo y con puño elastizado abajo.
  - "pantalon_deportivo": de entrenamiento y recto hasta abajo, sin puño elastizado.
  - "short": termina arriba de la rodilla, de la tela que sea.
  - "bermuda": llega hasta la rodilla, de la tela que sea.
  - "calza": elástica y pegada a toda la pierna, larga o corta.`,
  pollera: `  - "pollera_corta": termina arriba de la rodilla.
  - "pollera_midi": termina entre la rodilla y la mitad de la pantorrilla.
  - "pollera_larga": llega cerca del tobillo o más abajo.
  - "pollera_short": por fuera parece una pollera, pero tiene un short incorporado.
  - Acá va solo el largo: la forma ya la dice el corte.`,
  calzado: `  - "zapatilla": urbana o deportiva, baja o de caña alta.
  - "zapato": de vestir, abotinado, náutico, guillermina o de taco.
  - "mocasin": sin cordones y bajo, se calza directo.
  - "borcego": bota con cordones y suela gruesa.
  - "bota": cubre el tobillo o más, sin cordones o con la suela fina: chelsea, texana o de caña alta.
  - "sandalia": abierta adelante o atrás: también ojotas, zuecos y Crocs.
  - "botin": SOLO el botín de fútbol, con tapones en la suela. Un zapato abotinado o una bota corta no es un botín.`,
  accesorio: `  - "gorra": con visera adelante, también trucker.
  - "piluso": sombrero de tela blanda con ala corta todo alrededor, también bucket.
  - "gorro": sin visera ni ala, tejido o de abrigo, también beanie.
  - "lentes": de sol o de ver.
  - "medias": cortas o largas, solas o de a par.
  - "bolso": de mano o de hombro: cartera, tote, morral o bolso de viaje.
  - "rinonera": chica, con correa para la cintura o cruzada en el pecho.
  - "mochila": con dos tiras, va en la espalda.`,
};

/** Cuánto pesa un color secundario. Un "detalle" no cuenta al combinar la prenda: unas letras rojas no la vuelven roja. */
export const GARMENT_ZONA_DE_COLOR_DEFINITIONS = `  - "grande": el color cubre una parte entera de la prenda: las mangas, un panel, la mitad del cuerpo, franjas anchas o los paneles de una zapatilla.
  - "detalle": letras, números, un logo, un escudo, costuras, vivos, ribetes, cordones o botones.
  - Las letras y los dibujos son "detalle" aunque el color sea fuerte, salvo que tapen casi todo el frente.
  - Si dudás, guiate por la superficie: si todo lo que hay de ese color, sumado, es menos de una sexta parte de la prenda, es "detalle".
  - Ejemplos: en una remera verde con letras rojas y azules, el rojo y el azul son "detalle". En una zapatilla blanca con paneles rojos, como una Jordan 1, el rojo es "grande". En una zapatilla verde agua con toques naranjas y rojos, el naranja y el rojo son "detalle".`;

/** Los nombres de GARMENT_COLORS entre comillas, para pedir "escrito exactamente igual". */
export const GARMENT_COLOR_NAMES_LIST = GARMENT_COLORS.map((color) => `"${color.name}"`).join(', ');
