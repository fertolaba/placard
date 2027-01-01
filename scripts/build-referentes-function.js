/**
 * Arma supabase/functions/referentes/index.ts, el archivo que se pega en el panel de Supabase (cómo, en juntar-funcion.js).
 *
 * Uso (cada vez que cambia algo de lo que importa; src/server/referentes/bundle.test.ts avisa si falta):
 *   node scripts/build-referentes-function.js
 */
const { createBuilder } = require('./juntar-funcion.js');

const { buildFunction, writeFunction, OUT_FILE } = createBuilder({
  nombre: 'referentes',
  script: 'build-referentes-function.js',
  codigo: 'src/server/referentes/',
});

module.exports = { buildFunction, OUT_FILE };

if (require.main === module) writeFunction();
