// El buscador de referentes de Inspiración: encuentra personas en Wikipedia y arma su ficha de estilo con IA.
// Acá solo está lo que depende de Supabase (pedido, sesión y secretos); las reglas están en src/server/referentes/.
//
// Este archivo no se publica: `node scripts/build-referentes-function.js` lo junta con todo lo que importa en index.ts,
// que es el que se pega en el panel de Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createArmarEstiloDeFotos } from '../../../src/server/referentes/armarVersion';
import { createElegirLooksYFicha } from '../../../src/server/referentes/elegirLooks';
import { createGenerarEstilo } from '../../../src/server/referentes/generarEstilo';
import { createManejador } from '../../../src/server/referentes/handler';
import { createMirarPrendas } from '../../../src/server/referentes/mirarPrendas';
import { createSerpApi, esMiniaturaDeSerpApi } from '../../../src/server/referentes/serpApi';
import { createReferentesStore } from '../../../src/server/referentes/store';
import { createWikimedia } from '../../../src/server/referentes/wikimedia';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const reply = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

// La clave de servicio la pone Supabase y vive solo en este servidor: nunca va en la app.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// La clave de Gemini sale de los secretos del proyecto. Sin ella, las fichas ya guardadas se siguen viendo.
const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim();

// Con un contacto (una página o un email de la app), Wikimedia permite muchos más pedidos por minuto.
const contacto = Deno.env.get('WIKIMEDIA_CONTACTO')?.trim();
if (!contacto) console.warn('[referentes] Falta el secreto WIKIMEDIA_CONTACTO: Wikimedia permite solo 10 pedidos por minuto.');

// La clave de SerpApi, que busca las fotos de "Looks" en Pinterest y, si son pocas, en Google. Sin ella todo lo demás funciona igual.
const claveDeFotos = Deno.env.get('SERPAPI_KEY')?.trim();
if (!claveDeFotos) console.warn('[referentes] Falta el secreto SERPAPI_KEY: las fichas van sin fotos en "Looks".');

// null = falta la clave. La ficha, la elección de los looks, las versiones personales y las prendas de cada foto usan los mismos
// modelos.
const gemini = apiKey
  ? {
      apiKey,
      model: Deno.env.get('GEMINI_MODEL')?.trim() || undefined,
      fallbackModel: Deno.env.get('GEMINI_FALLBACK_MODEL')?.trim() || undefined,
    }
  : null;

const manejar = createManejador({
  // La cuenta sale del token verificado, nunca de lo que mande la app.
  autenticar: async (token) => {
    const { data, error } = await admin.auth.getUser(token);
    return error ? null : (data.user?.id ?? null);
  },
  store: createReferentesStore(admin),
  wikimedia: createWikimedia({ contacto }),
  generarEstilo: gemini && createGenerarEstilo(gemini),
  elegirLooks: gemini && createElegirLooksYFicha(gemini),
  armarEstiloDeFotos: gemini && createArmarEstiloDeFotos(gemini),
  mirarPrendas: gemini && createMirarPrendas(gemini),
  buscadorDeFotos: claveDeFotos ? createSerpApi({ apiKey: claveDeFotos }) : null,
  esMiniaturaPropia: esMiniaturaDeSerpApi,
});

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return reply(405, { error: 'pedido_invalido' });
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') || null;
  const { status, body } = await manejar({ token, body: await request.json().catch(() => null), signal: request.signal });
  return reply(status, body);
});
