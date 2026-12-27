# Contributing to Sánguche

Thank you for helping make **Sánguche** (`sanguche.devschile.cl`) better for everyone working in or from Chile!

## Conventions

- **Language Policy:**
  - User-facing UI copy, ARIA labels, tooltips, `.ics` descriptions, and copied HR/Slack messages must be in natural Chilean **Spanish (`es-CL`)**.
  - Code, filenames, identifiers, comments, tests, documentation, and commit messages (`type(scope): summary`) must be in **English**.
- **Engineering Standards:**
  - Node.js 24 LTS + `pnpm` only.
  - TypeScript `strict` mode with **zero `any`** and **zero unused variables**.
  - `src/engine/` must remain 100% framework-agnostic (zero `react`, `react-dom`, or `next` imports) with **>= 90% Vitest coverage**.
  - **Chucao Web Components rule:** Never apply `display: contents` (CSS property or Tailwind `contents` utility class) to any `ch-*` custom element host or `<Ch*>` React wrapper.
  - Before opening a PR, verify the full quality gate passes locally:
    ```bash
    pnpm lint && pnpm typecheck && pnpm test && pnpm validate:holidays && pnpm build
    ```

---

## Contribution Tracks

### 1. Holiday Data PRs (`data/holidays/`, `data/overlays/`, `scripts/`)
- Add future statutory years (e.g., `2029.json`) or update existing snapshots when Congress enacts a new *feriado puente* or regional holiday law.
- Add new remote-work country overlay packs (e.g., `uk-2027.json`, `ar-2027.json`, `co-2027.json`) following `RemoteOverlayDatasetSchema`.
- Always cite the exact law (`Ley ...`) and update `scripts/validate-holidays.ts` so every date and weekday is verified programmatically in CI.

### 2. Engine & Algorithm PRs (`src/engine/`, `tests/engine/`)
- Improve optimization heuristics, shift presets, Art. 70 edge cases, or `.ics` / PTO text formatting.
- Preserve deterministic tie-breaking, pure UTC date math, `<10ms` execution time, and `>=90%` V8 coverage on `src/engine/`.
- Add targeted unit tests in `tests/engine/` covering every new branch or edge case.

### 3. UI & Chucao PRs (`src/components/`, `src/app/`, `tests/ui/`)
- Enhance mobile/desktop ergonomics, accessibility (ARIA labels, keyboard navigation, contrast), or Spanish (`es-CL`) clarity using `@devschile/chucao` components and Chucao design tokens in `src/app/globals.css`.
- Avoid hardcoded brand colors and never set `display: contents` on any Chucao host element.
- Keep SSR shells static-friendly and ensure all pages render cleanly with zero secrets configured.

### 4. Integrations (`src/lib/`, `.github/`, deployment)
- Improve privacy-safe telemetry hooks, CI workflows, container hardening, or upstream `feriados.devschile.cl` sync tooling (`scripts/sync-feriados.ts`).
- Keep runtime costs at **$0 CLP/month** and ensure local development never requires secrets or external services.
