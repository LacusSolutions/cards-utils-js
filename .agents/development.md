# Development Guide

## Development Workflow

1. Inspect the current source, tests, and relevant `.agents/` documents.
2. Design changes against the generic domain model; avoid adding game-specific assumptions to core classes.
3. Update documentation/decisions when architecture, API, conventions, or behavior changes.
4. Implement source changes under `src/`.
5. Add/update tests alongside implementation under `tests/`.
6. Run validation before considering the change complete.

## Commands

```bash
bun run type-check   # tsc --noEmit
bun run lint         # ESLint
bun run lint:fix     # ESLint with auto-fix
bun test             # Bun test suite
bun run test         # Bun tests with LCOV coverage in tests/__coverage__/
bun run test:ci      # Bun tests without coverage
bun run build        # Rollup CJS/ESM/UMD/type-declaration build
```

Use the existing tooling and project configuration. Unless a task explicitly asks for infrastructure changes, do not modify `rollup.config.mjs`, `tsconfig.json`, `eslint.config.mjs`, `package.json`, lockfiles, or CI configuration. If coverage/reporting changes seem necessary, document the recommendation instead of changing configuration silently.

## Source Conventions

- TypeScript strict mode; avoid `any`. Use generics, `unknown`, and explicit public return types.
- Explicit accessibility modifiers (`public`, `private`, `protected` where applicable).
- Follow existing ESLint/Prettier style: single quotes, semicolons, 2-space indentation, sorted imports/interfaces/unions, trailing commas.
- Keep public API exports in `src/index.ts` organized and discoverable. Use `export type` for type-only exports.
- Add concise JSDoc to public classes, methods, functions, and types. Document non-obvious decisions and invariants.
- Use native JavaScript/TypeScript features; no runtime dependencies.
- Keep `Card` and `CardCollection` independent of game rules. Presets and composition belong in `src/presets.ts`.
- Do not depend on Node.js-specific APIs unless strictly necessary; the library targets browser and Node/shared environments.
- Keep internal helpers out of the public `src/index.ts` barrel unless intentionally part of the API.
- Preserve defensive cloning and encapsulation: never expose internal arrays or mutable card definition internals.

## Dependency Policy

- Runtime dependencies: **zero**. This is a core project requirement.
- Development dependencies are managed through the existing Bun setup; do not add packages without explicit need and task approval. Do not add alternative test frameworks or coverage providers.

## Error Handling Conventions

- Prefix error messages with `cards-utils:`.
- `TypeError` for invalid argument types/options/definitions and callback type errors.
- `RangeError` for invalid numeric indexes, counts, cut positions, deck size/deck count, invalid variants, and random values outside `[0, 1)`.
- `Error` for domain conflicts: duplicate violations, same-instance duplicate, card belonging to another collection, transfer target rejection, deal preflight rejection, unknown preset, duplicate/unknown preset id.
- Validate batches, transfers, deals, draws, and shuffle randomness before committing mutations to preserve atomic behavior.

## Validation Checklist Before Completion

- `bun run type-check` passes.
- `bun run lint` passes (ideally with zero warnings).
- `bun test` passes.
- Coverage checked with `bun test --coverage --coverage-reporter=text` (≥90% core statement coverage).
- `bun run build` succeeds and bundles contain no unexpected external helper imports.
- New public behavior has happy-path, boundary, and error tests following Better Specs.
- No new runtime dependencies or unintended project configuration changes.
- Public exports/types organized in `src/index.ts`; JSDoc added for new public symbols.
- `AGENTS.md` and relevant `.agents/` files updated for architecture/API/preset/testing changes.

## Contribution and Documentation Maintenance

- Prefer focused changes with one coherent purpose; avoid unrelated refactors.
- Keep tests independent and deterministic; use dependency injection for randomness/comparators/validators instead of mocking internals.
- Treat `AGENTS.md` and `.agents/` as development infrastructure. Future agents should read `AGENTS.md`, consult relevant topic documents, and update them when decisions or behavior change.
- Document only implemented behavior; do not describe hypothetical features as available.
- Record significant deviations from prior decisions in `.agents/decisions.md` with context, rationale, and consequences.
