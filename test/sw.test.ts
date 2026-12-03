import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

// Runs src/sw-template.js against a fake service worker scope and a fake cache.
const SCOPE = 'https://example.org/TreeID/';

function load(cached: Record<string, string>, online: boolean) {
  const listeners: Record<string, (event: any) => void> = {};
  const source = readFileSync(new URL('../src/sw-template.js', import.meta.url), 'utf8')
    .replace('__VERSION__', 'test')
    .replace('__FILES__', '[]');
  const caches = {
    match: async (req: string | { url: string }) => {
      const url = (typeof req === 'string' ? req : req.url).split('?')[0];
      return cached[url] === undefined ? undefined : cached[url];
    },
    open: async () => ({ addAll: async () => undefined }),
    keys: async () => [],
    delete: async () => true,
  };
  const fetchFn = async (req: { url: string }) => {
    if (!online) throw new Error('offline');
    return `network:${req.url}`;
  };
  runInNewContext(source, {
    self: {
      registration: { scope: SCOPE },
      location: { origin: 'https://example.org' },
      addEventListener: (name: string, fn: (event: any) => void) => (listeners[name] = fn),
      skipWaiting: () => undefined,
      clients: { claim: async () => undefined },
    },
    caches,
    fetch: fetchFn,
    URL,
  });
  return async (url: string) => {
    let response: Promise<unknown> | undefined;
    listeners.fetch({
      request: { method: 'GET', mode: 'navigate', url },
      respondWith: (r: Promise<unknown>) => (response = r),
    });
    return response;
  };
}

describe('service worker navigation', () => {
  const cached = {
    [SCOPE]: 'home',
    [`${SCOPE}index.html`]: 'home',
    [`${SCOPE}manual.html`]: 'manual',
  };

  it('opens the manual instead of always returning the home page', async () => {
    const navigate = load(cached, true);
    expect(await navigate(`${SCOPE}manual.html`)).toBe('manual');
    expect(await navigate(SCOPE)).toBe('home');
  });

  it('serves the manual offline', async () => {
    const navigate = load(cached, false);
    expect(await navigate(`${SCOPE}manual.html`)).toBe('manual');
  });

  it('goes to the network for a page that is not cached', async () => {
    const navigate = load(cached, true);
    expect(await navigate(`${SCOPE}other.html`)).toBe(`network:${SCOPE}other.html`);
  });

  it('falls back to the home page when offline and the page is not cached', async () => {
    const navigate = load(cached, false);
    expect(await navigate(`${SCOPE}other.html`)).toBe('home');
  });
});
