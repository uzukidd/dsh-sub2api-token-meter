import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join, relative, sep } from 'node:path';

// Linked plugins must share the Host's dependencies, not load independent copies.
// DSH_INSTALL_DIR can be available to shell tools without being set in the Host.
export function createHostRequire({
  installDir = process.env.DSH_INSTALL_DIR,
  resourcesPath = process.resourcesPath,
  entry = process.argv[1],
} = {}) {
  const roots = new Set();
  if (installDir && isAbsolute(installDir)) roots.add(installDir);
  if (resourcesPath && isAbsolute(resourcesPath)) {
    const layouts = ['app', 'app.asar'];
    const active = entry && isAbsolute(entry) ? relative(resourcesPath, entry).split(sep)[0] : undefined;
    if (layouts.includes(active)) roots.add(join(resourcesPath, active));
    for (const layout of layouts) roots.add(join(resourcesPath, layout));
  }
  for (const root of roots) {
    const manifest = join(root, 'package.json');
    if (!existsSync(manifest)) continue;
    const require = createRequire(manifest);
    try {
      require.resolve('@deepseek-ai/dsh-http-proxy');
      return require;
    } catch (error) {
      if (error.code !== 'MODULE_NOT_FOUND') throw error;
    }
  }
  return createRequire(import.meta.url);
}

export const fromHost = createHostRequire();
