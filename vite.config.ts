import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const publicDir = join(import.meta.dirname, 'public');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/**
 * Emits dist/sw.js with a precache list of every built asset plus everything
 * in public/ (the image library, icons, web manifest), so identification works
 * offline once the app has loaded (R4, R17). The cache name is a hash of the
 * file contents, so a rebuild with changes replaces the old cache.
 */
function serviceWorker(): Plugin {
  return {
    name: 'tree-id-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const hash = createHash('sha256');
      const files = new Set<string>(['./']);
      for (const [name, out] of Object.entries(bundle)) {
        if (name.endsWith('.map')) continue;
        files.add(name);
        hash.update(name).update(out.type === 'chunk' ? out.code : out.source);
      }
      for (const p of walk(publicDir)) {
        const name = relative(publicDir, p).split('\\').join('/');
        files.add(name);
        hash.update(name).update(readFileSync(p));
      }
      const list = [...files].sort();
      const version = hash.digest('hex').slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: readFileSync(join(import.meta.dirname, 'src', 'sw-template.js'), 'utf8')
          .replace('__VERSION__', version)
          .replace('__FILES__', JSON.stringify(list)),
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [serviceWorker()],
  build: { target: 'es2022' },
  test: { include: ['test/**/*.test.ts'] },
});
