// El modelo exacto de un calzado: busca su foto en Google Lens y guarda el nombre que se repite en los títulos.
// Acá solo está lo que depende de Supabase (pedido, sesión y secretos); las reglas están en src/server/calzado/.
//
// Este archivo no se publica: `node scripts/build-calzado-function.js` lo junta con todo lo que importa en index.ts,
// que es el que se pega en el panel de Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createManejadorDeCalzado } from '../../../src/server/calzado/handler';
import { createLens } from '../../../src/server/calzado/lens';
import { createCalzadoStore } from '../../../src/server/calzado/store';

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

// La clave de SerpApi sale de los secretos del proyecto. Sin ella solo se contesta lo que ya se buscó.
const apiKey = Deno.env.get('SERPAPI_KEY')?.trim();
if (!apiKey) console.warn('[calzado] Falta el secreto SERPAPI_KEY: no se puede reconocer el calzado.');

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
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return reply(405, { error: 'pedido_invalido' });
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') || null;
  const { status, body } = await manejar({ token, body: await request.json().catch(() => null) });
  return reply(status, body);
});
