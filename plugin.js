import { createRequire } from 'node:module';
import { join } from 'node:path';
import { defaults } from './preferences.js';
import { apply as installService } from './server.js';
export { inject } from './server.js';

const root = process.env.DSH_INSTALL_DIR || (process.resourcesPath && join(process.resourcesPath, 'app.asar'));
const schema = createRequire(root ? join(root, 'package.json') : import.meta.url)('@deepseek-ai/schemastery');
const z = schema.default ?? schema;
// Only display and network preferences. Never store credentials in the profile patch.
const fields = {};
for (const [key, value] of Object.entries({ ...defaults, base: '', proxy: true })) {
  const field = key === 'mode' ? z.union(['standard','compact','minimal']) : typeof value === 'boolean' ? z.boolean()
    : typeof value === 'number' ? z.number().step(1).min(1).max(86400) : z.string();
  fields[key] = field.default(value).volatile();
}
export const Config = z.object(fields);
export function apply(ctx) {
  ctx.inject(['settings'], child => { child.effect(() => child.settings.configure({auto:false}, ctx.fiber)); });
  return installService(ctx);
}
