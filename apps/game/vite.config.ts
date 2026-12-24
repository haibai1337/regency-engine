import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { appendFileSync } from 'node:fs';
import { engineContent, enginePreview } from '../../scripts/engine-plugin.ts';

// Record the npm modules that actually contributed code, including workers.
function dependencies() {
  return {
    name: 'dependency-inventory',
    generateBundle(_, output) {
      const names = new Set<string>();
      for (const chunk of Object.values(output)) {
        if (chunk.type !== 'chunk') continue;
        for (const [id, info] of Object.entries(chunk.modules)) {
          const pkg = id.replaceAll('\\','/').split('/node_modules/').slice(1).pop();
          if (info.renderedLength && pkg) names.add(pkg.match(/^(?:@[^/]+\/)?[^/]+/)![0]);
        }
      }
      appendFileSync('dependencies.local', [...names].sort().join('\n') + '\n');
    },
  } satisfies import('vite').Plugin;
}
export default defineConfig({
  resolve: { preserveSymlinks: true },
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: false,
  plugins: [react(), engineContent(), enginePreview(), dependencies()],
  worker: { format: 'es', plugins: () => [engineContent(), dependencies()] },
  build: { target: 'es2022', outDir: 'dist-engine', emptyOutDir: true },
  clearScreen: false,
});
