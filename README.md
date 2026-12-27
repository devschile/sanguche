# Sánguche (`sanguche.devschile.cl`)

**Planificador de vacaciones y feriados en Chile** construido por la comunidad [devsChile](https://devschile.cl). Calcula los mejores *sánguches* y fines de semana largos según tu jornada real (L–V, L–S, L–J, turnos rotativos, región, feriado bancario, vísperas y feriados remotos), sin login y directo en el navegador.

> *Basado en la legislación chilena vigente. El Congreso puede aprobar feriados puente adicionales.*

---

## Quick Start (Zero Secrets Required)

### Prerequisites

- **Node.js 24 LTS** (see `.nvmrc`)
- **pnpm 11+** (`package.json` enforces `pnpm` via a zero-network `preinstall` guard)

### Local Development

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) (defaults to `2027`, with `/2027` and `/2028` statically pre-rendered).

No `.env` file or secrets are required locally. Optional production-only telemetry (`NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`, `NEXT_PUBLIC_SENTRY_DSN`) is documented in `.env.example` and degrades gracefully as a silent no-op when unset.

### Quality Gate & Scripts

```bash
pnpm lint               # oxlint (--deny-warnings) + Prettier check
pnpm typecheck          # TypeScript strict check (zero any, zero unused vars)
pnpm test               # Vitest unit & UI tests
pnpm test:coverage      # Vitest V8 coverage (>=90% enforced on src/engine/)
pnpm validate:holidays  # Programmatic statutory verification of 2027/2028 JSON snapshots
pnpm sync:feriados      # Reconcile upstream feriados.devschile.cl snapshots + statutory rules
pnpm build              # Next.js standalone production build
```

Full CI gate:

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm validate:holidays && pnpm build
```

## Architecture

- **`data/holidays/` & `data/overlays/`**: Zod-validated statutory Chilean holiday snapshots (`2027.json`, `2028.json`) and remote-work overlay packs (`us-2027.json`, `us-2028.json`).
- **`src/types/`**: Shared TypeScript interfaces and Zod v4 schemas (`holidays.ts`, `planner.ts`).
- **`src/engine/`**: Pure, framework-agnostic TypeScript optimization engine (zero React/Next.js imports, deterministic, `<10ms` in-browser) covering schedules, shifts, Art. 70 Código del Trabajo, blackout months, KPIs, RFC 5545 `.ics` export, PTO request copy, and `#plan=` URL hash encoding.
- **`src/components/` & `src/app/`**: Next.js App Router (`output: 'standalone'`) Spanish (`es-CL`) UI built with [`@devschile/chucao`](https://github.com/devschile/chucao) Web Components and Tailwind CSS v4.

## Contributing

We welcome community PRs! See [CONTRIBUTING.md](./CONTRIBUTING.md) for the four contribution tracks (Holiday Data, Engine/Algorithm, UI/Chucao, and Integrations).

## License

[MIT](./LICENSE) — devsChile SpA.
