import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { dynamicParams, generateStaticParams } from '@/app/[year]/page';
import { GET as getHealth } from '@/app/api/health/route';
import { THEME_INIT_SCRIPT } from '@/lib/theme-bootstrap';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function collectFiles(dir: string, extensions: readonly string[]): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath, extensions));
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('health endpoint, static routes, and Phase 1 guardrails', () => {
  it('GET /api/health returns HTTP 200, Cache-Control: no-store, and { ok: true }', async () => {
    const response = getHealth();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = (await response.json()) as { ok: boolean };
    expect(body).toEqual({ ok: true });
  });

  it('pre-renders 2027 and 2028 statically via generateStaticParams with dynamicParams = false', () => {
    expect(dynamicParams).toBe(false);
    expect(generateStaticParams()).toEqual([{ year: '2027' }, { year: '2028' }]);
  });

  it('inlines the theme bootstrap script so a stored dark theme never flashes light', () => {
    // Must apply the stored theme synchronously before first paint; an external
    // deferred script or a missing attribute would reintroduce the flash.
    expect(THEME_INIT_SCRIPT).toContain("localStorage.getItem('sanguche:theme')");
    expect(THEME_INIT_SCRIPT).toContain("removeAttribute('data-theme')");
    expect(THEME_INIT_SCRIPT).toContain("setAttribute('data-theme','light')");
    // Script is inlined in layout.tsx, not loaded from /theme-init.js
    const layout = readFileSync(path.join(rootDir, 'src/app/layout.tsx'), 'utf-8');
    expect(layout).toContain('dangerouslySetInnerHTML');
    expect(layout).not.toContain('src="/theme-init.js"');
  });

  it('exposes robots.txt and sitemap.xml for home and supported years', () => {
    expect(robots().sitemap).toBe('https://sanguche.devschile.cl/sitemap.xml');
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toEqual([
      'https://sanguche.devschile.cl/',
      'https://sanguche.devschile.cl/2027',
      'https://sanguche.devschile.cl/2028',
    ]);
  });

  it('excludes all Phase 2 deferred features and dependencies from package.json and src/', () => {
    const packageJson = readFileSync(path.join(rootDir, 'package.json'), 'utf-8');
    const forbiddenDeps = [
      '@sentry/nextjs',
      'serwist',
      '@serwist/next',
      'workbox',
      'next-auth',
      '@auth/core',
    ];
    for (const dep of forbiddenDeps) {
      expect(packageJson.includes(dep), `Forbidden dependency ${dep} in package.json`).toBe(false);
    }

    const srcFiles = collectFiles(path.join(rootDir, 'src'), ['.ts', '.tsx', '.css']);
    expect(srcFiles.length).toBeGreaterThan(0);

    const forbiddenPhase2Patterns = [
      /soy\.devschile\.cl/iu,
      /soy-app/iu,
      /Modo Pareja/iu,
      /Modo Equipo/iu,
      /huemul sanguche/iu,
      /serviceWorker\.register/iu,
    ];

    for (const filePath of srcFiles) {
      const content = readFileSync(filePath, 'utf-8');
      const rel = path.relative(rootDir, filePath);
      for (const pattern of forbiddenPhase2Patterns) {
        expect(pattern.test(content), `Forbidden Phase 2 pattern ${pattern} in ${rel}`).toBe(false);
      }
    }
  });

  it('never applies display: contents or Tailwind contents utility to ch-* / <Ch*> hosts', () => {
    const uiFiles = collectFiles(path.join(rootDir, 'src'), ['.ts', '.tsx', '.css']);
    const cssHostDisplayContents = /ch-[a-z-]+[^{]*\{[^}]*display\s*:\s*contents/iu;
    const jsxContentsClass = /<Ch[A-Z]\w*[^>]*className\s*=\s*["'{][^"'}>]*\bcontents\b/u;
    const jsxInlineDisplayContents =
      /<Ch[A-Z]\w*[^>]*style\s*=\s*\{\{[^}]*display\s*:\s*['"]contents['"]/u;

    for (const filePath of uiFiles) {
      const content = readFileSync(filePath, 'utf-8');
      const rel = path.relative(rootDir, filePath);
      expect(cssHostDisplayContents.test(content), `display: contents on ch-* in ${rel}`).toBe(
        false,
      );
      expect(jsxContentsClass.test(content), `Tailwind contents on <Ch*> in ${rel}`).toBe(false);
      expect(jsxInlineDisplayContents.test(content), `inline contents on <Ch*> in ${rel}`).toBe(
        false,
      );
    }
  });
});
