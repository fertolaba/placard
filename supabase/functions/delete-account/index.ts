// Elimina la cuenta de quien la llama. La clave de servicio vive solo en este servidor: nunca va en la app.
// Las filas de profiles, garments, outfit_feedback, user_referentes y user_referente_fotos se borran solas (on delete
// cascade); las fotos hay que borrarlas a mano.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const PAGE_SIZE = 100;

/** Los buckets con fotos de cada cuenta. El de los referentes es más nuevo: sin su migración todavía no existe. */
const BUCKETS = [
  { name: 'garment-photos', optional: false },
  { name: 'referente-fotos', optional: true },
];

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const reply = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

/** Borra la carpeta de la cuenta en un bucket. Devuelve null si no quedó nada, o el código del error. */
async function deletePhotos(admin: SupabaseClient, bucket: { name: string; optional: boolean }, userId: string): Promise<string | null> {
  const photos = admin.storage.from(bucket.name);
  for (;;) {
    const { data: files, error } = await photos.list(userId, { limit: PAGE_SIZE });
    // Solo se saltea si Supabase dice que el bucket no existe: con cualquier otro error podrían quedar fotos.
    if (error) return bucket.optional && /bucket not found/i.test(error.message) ? null : 'storage_list_failed';
    if (!files || files.length === 0) return null;
    const { error: removeError } = await photos.remove(files.map((file) => `${userId}/${file.name}`));
    if (removeError) return 'storage_remove_failed';
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'unauthorized' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // El id sale del token verificado, nunca de lo que mande la app: nadie puede borrar otra cuenta.
  const { data, error: userError } = await admin.auth.getUser(token);
  if (userError || !data.user) return reply(401, { error: 'unauthorized' });
  const userId = data.user.id;

  // Primero las fotos: si alguna no se puede borrar, la cuenta sigue y se puede volver a intentar.
  for (const bucket of BUCKETS) {
    const error = await deletePhotos(admin, bucket, userId);
    if (error) return reply(500, { error });
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) return reply(500, { error: 'delete_failed' });
  return reply(200, { deleted: true });
});
