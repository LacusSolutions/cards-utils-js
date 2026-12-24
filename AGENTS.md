# AGENTS.md

This file is the entry point for coding agents working on `cards-utils`. Read it before changing source, tests, or architecture. Detailed guidance lives in `.agents/`.

## Project Purpose

`cards-utils` is a zero-dependency TypeScript library for generic cards and decks. It is game-agnostic: symbols, values, attributes, duplicate rules, ordering, ownership, and deck presets are configurable. Card games and custom card systems should be modeled as configuration or presets, never as assumptions in the core domain classes.

## Architecture Overview

- `src/card.ts` — `Card`: immutable generic definition (`symbol`, `value`, `name`, `category`, `attributes`), optional physical `id`, mutable `owner`, equality, cloning, and serialization.
- `src/collection.ts` — `CardCollection`: ordered mutable collection used for decks, hands, piles, and zones. Owns duplicate policy, validation, ordering, grouping, ownership, transfer, discard, and cloning.
- `src/deck.ts` — `Deck`: composes a `CardCollection` and adds drawing, peeking, dealing, and reset-from-factory behavior. It delegates collection APIs rather than inheriting from `CardCollection`.
- `src/presets.ts` — deck factories, preset registry (`deckPresets`), and built-in game/system presets.
- `src/utils.ts` — internal plain-data cloning, structural equality, and validation helpers.
- `src/index.ts` — the only public entry point; exports classes, functions, constants, and types.

## Core Domain Rules

- Card **logical identity** is the deep value of `symbol`, `value`, `name`, `category`, and `attributes`. It ignores `id` and `owner`.
- Card **physical identity** is object reference; `id` is an optional physical identifier enforced by duplicate policies.
- A card instance cannot belong to two collections at once. Use `transferTo()` to move cards; `add()` rejects cards already held elsewhere.
- `CardCollection` ownership is generic (`TOwner`, often an application player object). Owned collections claim cards on add and release their own cards on remove. Unowned collections do not alter card ownership.
- Duplicate policy defaults to `'reject-id'`; alternatives are `'allow'`, `'reject-equivalent'`, or a custom `(existing, incoming) => boolean` predicate. The same card instance is always rejected twice in one collection.
- Drawing and peeking operate at index `0` (the top/front of the deck).
- Deck dealing preflights every recipient before mutating the deck or recipients.

## Source and Coding Conventions

- TypeScript strict mode; avoid `any`. Use generics and `unknown` appropriately.
- Explicit accessibility modifiers and explicit return types on exported functions/methods; follow the existing ESLint configuration.
- Follow existing formatting (single quotes, semicolons, 2-space indentation, trailing commas, organized imports).
- Keep `Card` and `CardCollection` free of game-specific rules. Game compositions belong in `src/presets.ts`.
- No runtime dependencies. Use native JavaScript/TypeScript and existing dev tooling only.
- Do not modify Rollup, ESLint, TypeScript, package metadata, lockfiles, or other infrastructure unless a task explicitly requires it.
- Preserve defensive copies: plain card definition data (arrays, plain objects, dates) is cloned on input and output. Non-plain object values (for example `Map`, `Set`, class instances) are retained by reference. Internal collections are never returned by reference.
- Use `cards-utils:` prefixes in error messages; throw `TypeError` for invalid types/options, `RangeError` for invalid indexes/counts/random values, and `Error` for domain conflicts (duplicates, membership, transfer rejection).

## Testing

Use Bun's native test runner (`bun:test`) only. Do not add Jest, Vitest, or other frameworks.

- Run tests: `bun test`
- Run package test script (LCOV coverage): `bun run test`
- Terminal coverage table: `bun test --coverage --coverage-reporter=text`
- CI-style without coverage: `bun run test:ci`

Follow Better Specs: organize with nested `describe` blocks whose titles start with `when ...`, and `it` blocks that state observable behavior. Use deterministic data and injectable random sources instead of mocks. Test public behavior, boundary cases, invariants, and every new public feature. Aim for at least 90% statement coverage of core domain logic; see `.agents/testing.md`.

## Adding or Changing Public APIs

- Prefer options objects for configuration and new behavior.
- Keep mutation conventions consistent: chainable mutators return `this`; queries return cards, arrays, or `undefined`; `draw()` throws on empty/invalid counts.
- Document new public symbols with concise JSDoc.
- Add corresponding tests and update `.agents/` documentation (especially `api-design.md`, `domain-model.md`, and `decisions.md`).
- Do not expose mutable internal arrays or bypass collection invariants.

## Adding Deck Presets

Add a generator, a public factory, and a registry entry in `src/presets.ts`. Use fresh `Card` instances per invocation, make regional/composition variations explicit, reuse generic `Deck`/`Card` behavior, and support `customize`/deck options through `createPresetDeck`. Update `.agents/presets.md` with composition and variation details. Do not implement game rules in presets.

## Documentation Maintenance

Treat `AGENTS.md` and `.agents/` as part of the architecture.

- Read `AGENTS.md` before changes and consult relevant `.agents/` files before modifying architectural components.
- Update docs whenever decisions, public APIs, conventions, behavior, presets, or testing strategy change.
- Do not document unimplemented features.
- Keep docs consistent with source and tests; record significant deviations and rationale in `.agents/decisions.md`.

## Documentation Index

- `.agents/README.md` — navigation and usage guidance
- `.agents/architecture.md` — architecture, boundaries, and relationships
- `.agents/domain-model.md` — cards, collections, identity, ownership, invariants
- `.agents/api-design.md` — public API, mutation rules, options, errors
- `.agents/decisions.md` — architectural decisions and trade-offs
- `.agents/testing.md` — Bun Test, Better Specs, coverage
- `.agents/presets.md` — preset composition and extension guide
- `.agents/development.md` — workflow, conventions, validation checklist
