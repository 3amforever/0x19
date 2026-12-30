const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');
const read = (name) => fs.readFileSync(path.resolve(__dirname, name), 'utf8').replace(/\r\n/g, '\n');

// The offline build is deliberately small. Only the named function/const exports
// and named static imports used by the v1 modules are allowed. Fail on new syntax.
const modules = [
  'domain/record',
  'archive/portable-archive',
  'application/archive-import',
  'application/archive-service',
  'storage/indexeddb-adapter',
];
const available = new Map();
const blocks = [];
for (const id of modules) {
  const src = read('../src/' + id + '.js');
  const names = [...src.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map((m) => m[1]);
  const code = src
    .replace(/^import\s*\{([^}]+)\}\s*from\s*["']([^"']+)\.js["'];/gm, (_, spec, from) => {
      const dependency = path.posix.normalize(path.posix.join(path.posix.dirname(id), from));
      for (const name of spec
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)) {
        if (available.get(name) !== dependency)
          throw Error('Missing or out-of-order dependency in ' + id + ' for ' + name);
      }
      return '';
    })
    .replace(/^export (?=(?:async )?(?:function|const) )/gm, '');
  if (!names.length || /^\s*(?:export|import)\b/m.test(code))
    throw Error('Unsupported module syntax in ' + id);
  for (const name of names) {
    if (available.has(name)) throw Error('Duplicate name ' + name);
    available.set(name, id);
  }
  blocks.push(
    'const {' + names.join(',') + '} = (()=>{\n' + code + '\nreturn {' + names.join(',') + '};\n})();',
  );
}
const core = '"use strict";\n' + blocks.join('\n');
const app = '"use strict";\n' + ['flight.js', 'ui.js', 'panels.js'].map(read).join('\n');
new Script(core + '\n' + app);
let output = read('shell.html');
for (const [token, source] of Object.entries({ BASE: read('base.css'), CORE: core, APP: app })) {
  const marker = '/*' + token + '*/';
  if (output.split(marker).length !== 2 || /<\/(?:script|style)\b/i.test(source))
    throw Error('Invalid inline block ' + token);
  output = output.replace(marker, () => source);
}
fs.writeFileSync(path.join(__dirname, 'Palimpsest.html'), output);
