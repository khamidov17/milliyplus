// Guards against the server bundle regressing back into the static root,
// which happened once already: dist/server.cjs and dist/api.cjs were
// unminified and world-readable at GET /server.cjs and /api.cjs because
// `vite build` and the esbuild server bundles shared one output directory
// that server.ts (and Vercel's outputDirectory) serves as static files.
import { readdirSync, statSync } from 'fs';
import { join } from 'path';

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const distDir = 'dist';
let files;
try {
  files = walk(distDir);
} catch (err) {
  if (err.code === 'ENOENT') process.exit(0); // nothing built yet
  throw err;
}

const offenders = files.filter((f) => f.endsWith('.cjs') || f.endsWith('.map'));
if (offenders.length > 0) {
  console.error('[assert-no-server-bundle] found server bundle or sourcemap files under the static root:');
  for (const f of offenders) console.error(`  ${f}`);
  console.error('These must build to dist-server/, not dist/ — see package.json "build".');
  process.exit(1);
}
