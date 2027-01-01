/**
 * Arma supabase/functions/reconocer-calzado/index.ts, el archivo que se pega en el panel de Supabase (cómo, en juntar-funcion.js).
 *
 * Uso (cada vez que cambia algo de lo que importa; src/server/calzado/bundle.test.ts avisa si falta):
 *   node scripts/build-calzado-function.js
 */
const { createBuilder } = require('./juntar-funcion.js');

const { buildFunction, writeFunction, OUT_FILE } = createBuilder({
  nombre: 'reconocer-calzado',
  script: 'build-calzado-function.js',
  codigo: 'src/server/calzado/',
});

module.exports = { buildFunction, OUT_FILE };

if (require.main === module) writeFunction();
