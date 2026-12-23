# Architecture

## Design Principles

- **Game-agnostic core:** `Card`, `CardCollection`, and `Deck` know nothing about standard playing cards, suits, ranks, or game rules.
- **Type-safe and generic:** Symbols, values, attributes, and owners are generic type parameters. Public helpers preserve inference where practical.
- **Object-oriented with composition:** Domain behavior lives in classes. `Deck` composes a `CardCollection` instead of inheriting from it, keeping the specialized deck API separate from general collection storage.
- **Dependency-free:** No runtime dependencies; only native JavaScript/TypeScript features.
- **Composable and extensible:** Behavior is configured through typed options objects: duplicate policies, equivalence predicates, comparators, random sources, validators, ownership, and card factories.
- **Minimal public surface:** Additional abstractions are added only when they solve a concrete domain need.

## Module Responsibilities and Dependency Direction

```text
src/index.ts         public barrel only
   │
   ├── src/presets.ts ──► src/deck.ts ──► src/collection.ts ──► src/card.ts ──► src/utils.ts
   │                        │                  │
   │                        └──────────────────┴──► types from card/collection
   └── re-exports all public classes/functions/types
```

- **`src/utils.ts`** — Internal low-level helpers: `isObject`, `isPlainObject`, `isFiniteNumber`, `isInteger`, `isNonEmptyString`, `hasOwn`, `getEnumerableOwnKeys`, `defineOwnDataProperty`, `cloneValue`, `deepEqual`, `sameValueZero`. Used by all domain modules; must not import domain modules.
- **`src/card.ts`** — `Card` class, card data/clone types, structural equality, cloning/serialization, and internal non-enumerable collection membership helpers. Does not depend on collections or decks.
- **`src/collection.ts`** — `CardCollection` class and collection types (`DuplicatePolicy`, comparators, validators, random source, groups, `CardReceiver`). Depends only on `Card` and `utils`.
- **`src/deck.ts`** — `Deck` class. Composes `CardCollection` through delegation and adds drawing, peeking, dealing, and reset. Depends on `Card`, `CardCollection`, and `utils`; does not import presets.
- **`src/presets.ts`** — Preset generators, individual factory functions, `DeckPreset`/`DeckPresetInfo` contracts, `DeckPresetRegistry`, built-in `deckPresets` registry, and lookup helpers. Depends on `Card`, `Deck`, and `utils`; never modifies core behavior.
- **`src/index.ts`** — Public export barrel. No implementation logic.

## Core Relationships

- A `Card` has an immutable generic definition and mutable ownership. Plain definition data is deeply cloned on construction and access (non-plain objects such as `Map`/`Set`/class instances are retained by reference); ownership is changed only through `assignOwner`/`clearOwner` or by an owning collection.
- A `CardCollection` stores ordered `Card` references, enforces duplicate policy and validation, optionally claims ownership, and tracks that each card instance belongs to at most one collection.
- A `Deck` delegates all collection operations to its internal `CardCollection`, then implements top-of-deck operations (`draw`, `peek`, `deal`) and factory-based `reset`. Because it exposes `canAddMany`, `addMany`, and `remove`, it also satisfies the structural `CardReceiver` contract used for dealing/transfers.
- Presets are factories: each invocation returns a new `Deck` with fresh `Card` instances and isolated state. `customize` transforms generated cards before construction and is reapplied on `reset()` via the deck factory.

## Architectural Boundaries

- Game-specific composition belongs only in `src/presets.ts`; it must use the generic `Card`/`Deck` APIs.
- Ownership is generic (`TOwner`) and never couples to an application player class. Applications can pass arbitrary owner objects.
- `CardReceiver` is a reversible structural contract (`canAddMany`, `addMany`, `remove`) so decks can deal to and transfer into collections without requiring a concrete inheritance hierarchy, while enabling rollback of failed multi-recipient commits.
- Internal membership tracking is stored through internal helpers in `card.ts` and is not exported from `src/index.ts`: a non-enumerable membership slot remains the persisted marker, while a short-lived module-level `WeakMap` publishes the intended holder before membership `defineProperty` writes so Proxy traps cannot pre-empt and admit the card to another collection. Attachment verifies the slot after writing, and built-in collection/deck recipients expose an internal collection core slot so shared snapshot helpers can restore them. Restoring a resident card can call its public `assignOwner()`/`clearOwner()`; [ADR-015](./decisions.md#adr-015-transactional-handoffs-and-callback-reentrancy-guards) describes the recovery order and limits.
- Public consumers only import from `src/index.ts`; built artifacts are produced by the existing Rollup configuration.
