import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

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

describe('static architecture & code-quality boundaries', () => {
  it('contains zero React or Next.js imports anywhere in src/engine/', () => {
    const engineDir = path.join(rootDir, 'src', 'engine');
    const engineFiles = collectFiles(engineDir, ['.ts', '.tsx']);
    expect(engineFiles.length).toBeGreaterThan(0);

    const forbiddenImport =
      /\b(?:import|export)\s+[^'"]*['"](?:react|react-dom|next)(?:\/[^'"]*)?['"]|\brequire\(\s*['"](?:react|react-dom|next)(?:\/[^'"]*)?['"]\s*\)/u;

    for (const filePath of engineFiles) {
      const content = readFileSync(filePath, 'utf-8');
      expect(
        forbiddenImport.test(content),
        `Forbidden React/Next.js import found in ${path.relative(rootDir, filePath)}`,
      ).toBe(false);
    }
  });

  it('contains zero explicit any usages (: any, as any, <any>) in src/ and scripts/', () => {
    const sourceFiles = [
      ...collectFiles(path.join(rootDir, 'src'), ['.ts', '.tsx']),
      ...collectFiles(path.join(rootDir, 'scripts'), ['.ts', '.tsx']),
    ];
    expect(sourceFiles.length).toBeGreaterThan(0);

    const explicitAnyPattern = /:\s*any\b|\bas\s+any\b|<any>/u;

    for (const filePath of sourceFiles) {
      const content = readFileSync(filePath, 'utf-8');
      expect(
        explicitAnyPattern.test(content),
        `Explicit any usage found in ${path.relative(rootDir, filePath)}`,
      ).toBe(false);
    }
  });

  it('never applies display: contents or Tailwind contents utility to ch-* / <Ch*> hosts', () => {
    const srcFiles = [
      ...collectFiles(path.join(rootDir, 'src', 'app'), ['.ts', '.tsx', '.css']),
      ...collectFiles(path.join(rootDir, 'src', 'components'), ['.ts', '.tsx', '.css']),
    ];

    const cssHostDisplayContents = /ch-[a-z-]+[^{]*\{[^}]*display\s*:\s*contents/iu;
    const jsxContentsClassOnChucao = /<Ch[A-Z]\w*[^>]*className\s*=\s*["'{][^"'}>]*\bcontents\b/u;
    const jsxInlineDisplayContentsOnChucao =
      /<Ch[A-Z]\w*[^>]*style\s*=\s*\{\{[^}]*display\s*:\s*['"]contents['"]/u;

    for (const filePath of srcFiles) {
      const content = readFileSync(filePath, 'utf-8');
      const rel = path.relative(rootDir, filePath);
      expect(cssHostDisplayContents.test(content), `CSS display: contents on ch-* in ${rel}`).toBe(
        false,
      );
      expect(
        jsxContentsClassOnChucao.test(content),
        `Tailwind contents class on <Ch*> in ${rel}`,
      ).toBe(false);
      expect(
        jsxInlineDisplayContentsOnChucao.test(content),
        `Inline display: contents on <Ch*> in ${rel}`,
      ).toBe(false);
    }
  });
});
