// Load the pre-built CJS bundle via createRequire. The bundle has all
// dependencies inlined so it needs no node_modules resolution. We use
// bundle.cjs (not bundle.js) so Node.js treats it as CommonJS regardless
// of the "type": "module" in package.json.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
createRequire(import.meta.url)(join(__dirname, 'dist', 'bundle.cjs'));
