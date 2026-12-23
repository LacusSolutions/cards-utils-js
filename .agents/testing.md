# Testing

## Runner and Commands

The project uses Bun's native test runner (`bun:test`). Do not add or substitute Jest, Vitest, Mocha, or coverage providers. Do not modify existing test scripts or tooling configuration unless a task explicitly requests a tooling change.

```bash
bun test                                              # run all tests
bun run test                                          # package script: Bun tests with LCOV coverage in tests/__coverage__/
bun run test:ci                                       # package script: tests without coverage
bun test --coverage --coverage-reporter=text          # terminal coverage table
bun test tests/card.test.ts                           # single file
```

Commands are run from the project root. Bun coverage output in `tests/__coverage__/` is ignored by Git.

## Test Organization

Tests live under `tests/` with `.test.ts` suffix and are organized by domain module:

- `tests/card.test.ts` — construction, generic data/attributes, defensive copies, validation, equality, ownership, clone, serialization/deserialization.
- `tests/collection.test.ts` — construction/options, duplicate policies, validation, add/insert/remove/discard/clear, queries/iteration, ownership, transfers, shuffling/sorting/reversing/cutting/grouping, cloning, serialization, membership invariant.
- `tests/deck.test.ts` — factory/initial construction, draw/peek, deal strategies/preflight/atomicity, dealTo, reset, clone/fromJSON, delegated collection operations.
- `tests/presets.test.ts` — composition of every preset, variations, independence, customization, options/error paths, registry behavior and custom registration.
- `tests/recovery.test.ts` — rollback after failed transfers, deals, draws, and ownership changes.
- `tests/types.test.ts` — assignability and inference of the public types, enforced by `bun run type-check`.
- `tests/bundle.test.ts` — smoke test of the UMD bundles; runs when `dist/` exists, as it does in CI.
- `tests/exports.test.ts` — public entry-point surface, plain JavaScript usage, no default export.

## Better Specs Conventions

- Use nested `describe` blocks with context titles starting with `when ...` (e.g., `when handling duplicates and validation`).
- Use `it` blocks that state the observable result (e.g., `it('draws the top card and removes it from the deck')`).
- Group related specifications logically; keep each test independent, deterministic, and isolated.
- Prefer behavior-oriented tests over implementation-detail assertions.
- Assert exact values and outcomes where practical; avoid internal field names except where a Proxy test must target an internal slot.

Example structure:

```ts
import { describe, expect, it } from 'bun:test';

import { Card } from '../src/card';

describe('Card', () => {
  describe('when comparing cards', () => {
    it('ignores physical id and ownership when comparing definitions', () => {
      const left = new Card({ symbol: 'hearts', value: 'A', id: 'one' });
      const right = new Card({ symbol: 'hearts', value: 'A', id: 'two' });

      left.assignOwner('alice');
      right.assignOwner('bob');

      expect(left.isEquivalentTo(right)).toBe(true);
    });
  });
});
```

## Determinism and Test Data

- Do not mock pure domain logic or private internals.
- For shuffle tests, inject a deterministic seeded random function through the `random` collection/deck option.
- For deterministic deal/order assertions, construct cards explicitly and choose the distribution strategy explicitly.
- Use fresh `Card` instances per collection in tests; reusing the same instance across collections triggers the membership invariant intentionally.
- Validators, comparators, equivalence predicates, and factories are injected through options rather than replaced with mocks.

## Coverage Expectations

Aim for at least 90% function and line coverage of core domain logic as reported by Bun's built-in text reporter (`bun test --coverage --coverage-reporter=text`), with strong behavioral coverage across branches in tests. Bun's text report exposes function and line percentages rather than statement coverage, so use those reported metrics as the verifiable target. Current tests cover all core classes, presets, registry, entry point, the main rollback paths, and callback reentrancy guards.

Coverage checklist for changes:

- **Card:** construction, generic symbols/values/attributes, invalid data, deep copying, logical vs physical equality, ownership, clone options, `toJSON`/`fromJSON`.
- **CardCollection:** options validation, duplicate policies including custom functions, validators, same-instance and cross-collection membership, batch atomicity, queries, removals/discard/clear, ownership claim/release, transfers and rollback safety, deterministic shuffle/invalid random, stable sort/missing/invalid comparator, reverse/cut/grouping, clone options, serialization.
- **Deck:** construction/factory errors, draw/peek boundaries, deal strategies, preflight rejection atomicity, dealTo, reset with/without factory and invalid factory output, clone/fromJSON, delegated collection operations/configuration getters.
- **Presets:** exact composition/counts/symbols/values, options validation/customize/reset, independence across invocations, variants, duplicate behavior, registry metadata/registration/errors, helper functions.
- **Public API:** exports and plain JS-style usage.

Do not inflate coverage with meaningless assertions. Every new public feature requires tests for its happy path, boundaries, and error behavior.

## Coverage / Tooling Recommendations

Bun's native coverage works with the existing scripts. If richer reporting or thresholds are desired later, prefer documenting the recommended command/configuration rather than modifying project configuration in source-focused tasks.
