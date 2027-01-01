import type { Plugin } from 'vite';

import { terrainTransform } from './terrain-revision.ts';

// Resolved by the same loader in the app and simulation worker. Only fixed
// resource names are allowed. A new private JSON import must be classified.
const original = new Set(['ava-gear', 'tactical-layouts']);
const gameplay = new Set(['anuire-characters15', 'monster-units15', 'pc-units']);
const presentation = new Set([
  'art-selections', 'battlefield-roster-hashes', 'battlefield-environments-hd',
  'battlefield-environment-hq', 'battlefield-environments-hq', 'landmark-selections',
  'character-inquiry-voices', 'character-portraits', 'council-art', 'council-briefings-hd', 'strategic-colors', 'strategic-movement',
  'strategic-movement-hd', 'named-movement-hd', 'strategic-art-identities', 'strategic-figures',
  'chimaera-figure', 'regent-figures', 'strategic-monsters', 'exterior-scenery',
]);
const prefix = '\0regency:';

export function engineContent(): Plugin {
  return {
    name: 'regency-content',
    transform: terrainTransform,
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || importer.includes('/node_modules/')) return;
      const match = /(?:^|\/)([\w-]+)\.json(\?raw)?$/.exec(source);
      if (!match) return;
      const name = match[1]!;
      if (name === 'simulation-defaults') return;
      // The opt-in archer trial is only used by a private review screen.
      if (name === 'battlefield-hd-trials') return prefix + 'trial';
      const layer = original.has(name) ? 'original' : gameplay.has(name) ? 'gameplay'
        : presentation.has(name) ? 'enhancements' : undefined;
      if (!layer) this.error('Unclassified content module: ' + source);
      return prefix + layer + '/' + name + (match[2] ? ':text' : '');
    },
    load(id) {
      if (!id.startsWith(prefix)) return;
      if (id === prefix + 'trial') return 'export default {}';
      const url = '/' + id.slice(prefix.length).replace(/:text$/, '') + '.json';
      return 'const r = await fetch(' + JSON.stringify(url) + ');' +
        'if (!r.ok) throw Error("Missing local content: " + r.url);' +
        'export default await r.' + (id.endsWith(':text') ? 'text' : 'json') + '();';
    },
    generateBundle(_, output) {
      for (const [file, chunk] of Object.entries(output)) {
        if (!/^(index\.html|assets\/[\w.-]+\.(js|css))$/.test(file))
          this.error('Unexpected engine output: ' + file);
        const text = chunk.type === 'chunk' ? chunk.code : String(chunk.source);
        const privateData = /reference[\\/](original|assets|extracted)|masterReviewSha256|checkpointSha256|masterSha256|worldanvil-scenery|completecompendium\.com|original\/catalog\.html|npm run assets:import|[a-z]:[\\/]+(?:Users|home)[\\/]+|\b(?:ACTNMENU|BATTLE|GAMEMAP)\.CPP|enhanced\/battlefield\/(?:archer-|roster\/)/i.exec(text);
        if (privateData) this.error('Private content in ' + file + ': ' + privateData[0]);
      }
    },
  };
}

export function enginePreview(): Plugin {
  return {
    name: 'regency-local-preview',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace('<script type="module" src="/src/main.tsx"></script>',
          '<script type="module">import("/src/main.tsx").catch(error => {' +
          'console.error(error);document.getElementById("root").textContent=' +
          '"Could not start Birthright HD. Check your local installation."})</script>');
      },
    },
  };
}
