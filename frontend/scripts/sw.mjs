// Tras construir: escribe sw.js con la lista de ficheros y una versión que cambia si cambia cualquiera de ellos.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../dist/frontend/browser');
const files = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== 'sw.js').map((f) => path.relative(root, path.join(f.parentPath, f.name)).replaceAll('\\', '/')).sort();
const hash = crypto.createHash('sha256');
for (const f of files) hash.update(f).update(fs.readFileSync(path.join(root, f)));
const src = fs.readFileSync(path.resolve(import.meta.dirname, '../src/sw.js'), 'utf8'); hash.update(src);
const list = files.map((f) => (f === 'index.html' ? '/' : `/${f}`));
fs.writeFileSync(path.join(root, 'sw.js'), src.replace("'__VERSION__'", `'${hash.digest('hex').slice(0, 12)}'`).replace("['__FILES__']", JSON.stringify(list)));
console.log(`sw.js: ${files.length} ficheros`);
