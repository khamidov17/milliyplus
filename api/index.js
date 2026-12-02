// Vercel invokes this ESM handler. `npm run build` regenerates
// dist-server/api.cjs from the current TypeScript source on every
// deployment, so the serverless API cannot drift behind the application
// code.
//
// This bundle lives in dist-server/, a sibling of dist/, not inside dist/
// itself. `dist/` is Vercel's `outputDirectory` — everything under it is
// published as a public static asset. The bundle used to be dist/api.cjs
// (and dist/server.cjs) and both were fetchable at GET /api.cjs and
// GET /server.cjs, serving readable server source (route logic, gate
// names) to anyone. Moving the build target out of dist/ fixes that;
// Vercel's function file-tracer still picks up this relative import at
// build time (after buildCommand runs, before the deploy is packaged), and
// vercel.json also pins it explicitly via functions."api/index.js".includeFiles
// as a second line of defense. Do not move this bundle back under dist/.
import apiModule from '../dist-server/api.cjs';

export default apiModule.createApp();
