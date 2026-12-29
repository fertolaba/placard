/**
 * Junta la Edge Function `referentes` en UN solo archivo, para pegarlo en el editor del panel de Supabase sin instalar
 * nada. Parte de supabase/functions/referentes/entry.ts, sigue todos sus imports (src/server, src/domain, el cliente de
 * Gemini) y escribe supabase/functions/referentes/index.ts, ya sin tipos y sin lo que no se usa.
 *
 * Uso (cada vez que cambia algo de lo que importa; src/server/referentes/bundle.test.ts avisa si falta):
 *   node scripts/build-referentes-function.js
 *
 * Es a propósito más simple que un empaquetador de verdad: todo queda en el mismo nivel, así que dos archivos no pueden
 * declarar el mismo nombre, y solo entiende `import { a, b } from './archivo'`. Con cualquier otra cosa se detiene y lo
 * explica, en vez de generar una función rota.
 */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ROOT = path.join(__dirname, '..');
const ENTRY_FILE = path.join(ROOT, 'supabase', 'functions', 'referentes', 'entry.ts');
const OUT_FILE = path.join(ROOT, 'supabase', 'functions', 'referentes', 'index.ts');

const HEADER = `// Generado por scripts/build-referentes-function.js: no editar a mano.
// Para cambiarlo, editá supabase/functions/referentes/entry.ts o src/server/referentes/ y volvé a correr el script.
`;
// Solo en el archivo generado: ya no tiene tipos, y sin esto el editor del panel lo marca todo en rojo.
const NO_CHECK = '// @ts-nocheck\n';

const COMPILER_OPTIONS = { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, removeComments: false };

const relative = (file) => path.relative(ROOT, file).replace(/\\/g, '/');
const readSource = (file) => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const messageOf = (diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');

function fail(message) {
  throw new Error(`[build-referentes-function] ${message}`);
}

/** './personas' desde un archivo → la ruta completa del .ts. */
function resolveImport(specifier, fromFile) {
  const base = path.resolve(path.dirname(fromFile), specifier);
  const found = [base, `${base}.ts`, path.join(base, 'index.ts')].find((file) => fs.existsSync(file) && fs.statSync(file).isFile());
  return found ?? fail(`${relative(fromFile)} importa "${specifier}", que no existe.`);
}

/** Los nombres que declara una sentencia del nivel superior (vacío si no declara nada). */
function declaredNames(statement) {
  if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) return statement.name ? [statement.name.text] : [];
  if (!ts.isVariableStatement(statement)) return [];
  const names = [];
  const collect = (name) => {
    if (ts.isIdentifier(name)) names.push(name.text);
    else name.elements.forEach((element) => ts.isBindingElement(element) && collect(element.name));
  };
  statement.declarationList.declarations.forEach((declaration) => collect(declaration.name));
  return names;
}

/** Los nombres que usa una sentencia. Puede traer de más (nunca de menos): a lo sumo queda algo sin usar. */
function usedNames(statement) {
  const names = new Set();
  const visit = (node) => {
    const { parent } = node;
    const isMember = parent && (ts.isPropertyAccessExpression(parent) || ts.isPropertyAssignment(parent)) && parent.name === node;
    if (ts.isIdentifier(node) && !isMember) names.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(statement);
  return names;
}

/** El comentario del principio del archivo: TypeScript lo saca junto con el import que tiene pegado. */
function fileComment(source) {
  const [first] = ts.getLeadingCommentRanges(source, 0) ?? [];
  const next = first && source.slice(first.end).trimStart();
  return next && /^import\b/.test(next) ? source.slice(first.pos, first.end) : '';
}

/** Un archivo sin tipos, separado en sentencias, y qué importa. */
function readModule(file) {
  const source = readSource(file);
  const { outputText, diagnostics } = ts.transpileModule(source, { fileName: file, compilerOptions: COMPILER_OPTIONS, reportDiagnostics: true });
  if (diagnostics.length > 0) fail(`${relative(file)} no se pudo leer: ${messageOf(diagnostics[0])}`);

  const js = outputText.replace(/\r\n/g, '\n');
  const parsed = ts.createSourceFile(`${file}.js`, js, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS);
  const module = { file, comment: fileComment(source), imports: [], packages: [], statements: [] };
  for (const statement of parsed.statements) {
    if (ts.isImportDeclaration(statement)) {
      const specifier = statement.moduleSpecifier.text;
      if (specifier.startsWith('npm:')) {
        module.packages.push({ text: js.slice(statement.getStart(), statement.end), names: importedNames(statement, file) });
      } else if (specifier.startsWith('.')) {
        importedNames(statement, file);
        module.imports.push(resolveImport(specifier, file));
      } else {
        fail(`${relative(file)} importa "${specifier}": en la función solo se pueden usar archivos del proyecto o paquetes "npm:".`);
      }
      continue;
    }
    if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) {
      if (statement.exportClause?.elements?.length === 0) continue; // "export {}": lo agrega TypeScript
      fail(`${relative(file)} usa "export { … }" o "export default": exportá directamente la declaración.`);
    }
    // De la sentencia queda todo (con sus comentarios) menos la palabra "export".
    const exportKeyword = statement.modifiers?.find((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
    const text = exportKeyword
      ? js.slice(statement.pos, exportKeyword.getStart()) + js.slice(exportKeyword.end, statement.end).trimStart()
      : js.slice(statement.pos, statement.end);
    module.statements.push({ text: text.trim(), names: declaredNames(statement), uses: usedNames(statement) });
  }
  return module;
}

function importedNames(statement, file) {
  const clause = statement.importClause;
  const bindings = clause?.namedBindings;
  if (!clause || clause.name || !bindings || !ts.isNamedImports(bindings) || bindings.elements.some((element) => element.propertyName)) {
    fail(`${relative(file)}: "${statement.getText()}" no se puede juntar; usá import { nombre } sin "as".`);
  }
  return bindings.elements.map((element) => element.name.text);
}

/** La entrada y todo lo que importa, cada archivo después de los que necesita. */
function collectModules(entryFile) {
  const modules = [];
  const state = new Map(); // archivo → 'leyendo' | 'listo'
  const visit = (file, trail) => {
    if (state.get(file) === 'listo') return;
    if (state.get(file) === 'leyendo') fail(`Hay un import circular: ${[...trail, file].map(relative).join(' → ')}.`);
    state.set(file, 'leyendo');
    const module = readModule(file);
    module.imports.forEach((dependency) => visit(dependency, [...trail, file]));
    state.set(file, 'listo');
    modules.push(module);
  };
  visit(entryFile, []);
  return modules;
}

function checkRepeatedNames(modules) {
  const owners = new Map();
  for (const { file, packages, statements } of modules) {
    for (const name of [...packages, ...statements].flatMap((item) => item.names)) {
      const owner = owners.get(name);
      if (owner && owner !== file) {
        fail(`"${name}" está declarado en ${relative(owner)} y en ${relative(file)}. Al juntarlos se pisan: cambiale el nombre a uno.`);
      }
      owners.set(name, file);
    }
  }
}

/** Lo que hace falta: la entrada, las sentencias que no declaran nada y todo lo que esas usan, directa o indirectamente. */
function findUsed(modules, entryFile) {
  const statements = modules.flatMap((module) => module.statements);
  const byName = new Map(statements.flatMap((statement) => statement.names.map((name) => [name, statement])));
  const used = new Set();
  const pending = modules.flatMap(({ file, statements: own }) => own.filter(({ names }) => file === entryFile || names.length === 0));
  while (pending.length > 0) {
    const statement = pending.pop();
    if (used.has(statement)) continue;
    used.add(statement);
    for (const name of statement.uses) if (byName.has(name)) pending.push(byName.get(name));
  }
  return used;
}

/** Los errores que harían caer la función: sintaxis, un nombre que no existe, uno repetido o usado antes de tiempo. */
const FATAL_CODES = new Set([2300, 2304, 2448, 2451, 2503, 2552, 2663, 2693, 18004]);

/** Revisa el archivo ya armado y devuelve los problemas (vacío = está bien). */
function findProblems(text) {
  const mainFile = '/referentes/index.ts';
  const files = new Map([
    [mainFile, text.replace(NO_CHECK, '')],
    ['/referentes/deno.d.ts', 'declare const Deno: any;'],
  ]);
  const options = {
    ...COMPILER_OPTIONS,
    lib: ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    types: [],
    noEmit: true,
    noResolve: true,
    skipLibCheck: true,
  };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists, readFile } = host;
  host.getSourceFile = (name, target) =>
    files.has(name) ? ts.createSourceFile(name, files.get(name), target, true) : getSourceFile.call(host, name, target);
  host.fileExists = (name) => files.has(name) || fileExists.call(host, name);
  host.readFile = (name) => files.get(name) ?? readFile.call(host, name);
  const program = ts.createProgram([...files.keys()], options, host);
  const source = program.getSourceFile(mainFile);
  return [
    ...program.getSyntacticDiagnostics(source),
    ...program.getSemanticDiagnostics(source).filter((diagnostic) => FATAL_CODES.has(diagnostic.code)),
  ].map((diagnostic) => {
    const { line } = source.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
    return `${messageOf(diagnostic)} (línea ${line + 1}: ${source.text.split('\n')[line].trim().slice(0, 100)})`;
  });
}

/** El contenido de index.ts. No escribe nada: el test lo compara con el que está guardado. */
function buildFunction(entryFile = ENTRY_FILE) {
  const modules = collectModules(entryFile);
  checkRepeatedNames(modules);
  const used = findUsed(modules, entryFile);

  const packages = [...new Set(modules.flatMap((module) => module.packages.map((item) => item.text)))];
  const sections = modules.flatMap(({ file, comment, statements }) => {
    const own = statements.filter((statement) => used.has(statement)).map((statement) => statement.text);
    if (own.length === 0) return [];
    const withComment = comment !== '' && !own[0].startsWith(comment) ? [comment, ...own] : own;
    return [`// ${`${relative(file)} `.padEnd(117, '-')}\n\n${withComment.join('\n\n')}`];
  });
  const text = `${HEADER}${NO_CHECK}${packages.join('\n')}\n\n${sections.join('\n\n')}\n`;

  if (text.includes('EXPO_PUBLIC')) fail('La función nombra una variable EXPO_PUBLIC: esas viajan adentro de la app y son públicas.');
  const problems = findProblems(text);
  if (problems.length > 0) fail(`El archivo generado no funcionaría:\n- ${problems.join('\n- ')}`);
  return text;
}

module.exports = { buildFunction, findProblems, ENTRY_FILE, OUT_FILE };

if (require.main === module) {
  const text = buildFunction();
  fs.writeFileSync(OUT_FILE, text);
  console.log(`Listo: ${relative(OUT_FILE)} (${text.split('\n').length} líneas, ${Math.round(Buffer.byteLength(text) / 1024)} KB).`);
}
