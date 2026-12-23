# Domain Model

## Terminology

- **Card definition:** The immutable data describing a card: `symbol`, `value`, optional `name`, optional `category`, and custom `attributes`.
- **Card instance:** A specific `Card` object. Two instances can share an equivalent definition but remain physically distinct.
- **Physical identifier (`id`):** Optional string identifying a physical card instance for lookup and `'reject-id'` duplicate policy. It is not part of logical equivalence.
- **Collection:** An ordered mutable group of card instances (`CardCollection`), usable as a deck, hand, pile, discard zone, or table area.
- **Deck:** A collection with top-of-deck semantics and drawing, peeking, dealing, and factory reset (`Deck`).
- **Owner:** An arbitrary generic value (`TOwner`) associated with a card and/or a collection, typically an application-level player object or identifier.
- **Duplicate policy:** A configurable rule deciding whether an incoming card conflicts with existing cards in a collection.
- **Equivalence:** A predicate determining whether two cards represent the same logical definition. Defaults to `Card#isEquivalentTo` (deep structural comparison).
- **Card receiver:** Reversible structural contract (`canAddMany`, `addMany`, `remove`, optional `has`) implemented by collections/decks and accepted by `deal`/`transferTo`. `remove` is required so a failed operation can be rolled back; receivers without `has` must tolerate removing absent cards. See [ADR-015](./decisions.md#adr-015-transactional-handoffs-and-callback-reentrancy-guards) for rollback limits.

## Card Model and Lifecycle

`Card<TSymbol, TValue, TAttributes extends object, TOwner>`:

- `symbol` and `value` are required and may be primitives, arrays, or structured plain data; both are deeply cloned on construction and access for plain data (arrays, plain objects, dates), while non-plain objects are retained by reference.
- `id`, when provided, must be a non-empty string.
- `name` and `category`, when provided, must be strings.
- `attributes`, when provided, must be a plain object; it defaults to `{}` and is deeply cloned on input and getter access for plain data. Enumerable symbol keys and `__proto__` own properties are preserved as own data properties; non-plain values inside attributes are retained by reference. `getAttribute(key)` returns a defensive copy; `hasAttribute(key)` checks presence.
- Circular definition data throws `TypeError`. Definition values are immutable; no setters exist for `symbol`, `value`, `id`, `name`, `category`, or `attributes`.
- `owner` is mutable: `assignOwner(owner)` rejects `undefined`, replaces any previous owner, and returns `this`; `clearOwner()` removes ownership; `isOwned()` and `isOwnedBy(owner)` inspect it.
- `clone(options)` creates a new card instance. By default it drops `id` and `owner`; `{ preserveId: true }` and `{ preserveOwner: true }` retain them. Definition data is copied independently.
- `toJSON()` returns a plain `CardData` snapshot of the definition and `id` (omitting ownership and omitting `attributes` when empty). `Card.fromJSON(data)` validates and rebuilds a card.
- Invalid definitions throw `TypeError` with a `cards-utils:` message.

### Card Identity

- **Logical identity / equivalence:** `isEquivalentTo(other)` compares `symbol`, `value`, `name`, `category`, and `attributes` structurally. Key order is ignored; `NaN` equals `NaN`; dates compare by time; arrays compare by order/length. `id` and `owner` are ignored.
- **Physical identity:** `isSameInstance(other)` is strict reference equality (`this === other`).
- Logical equivalence can be customized per collection using `areEquivalent`, or through a custom duplicate predicate.

## Collection Model and Invariants

`CardCollection<TCard extends AnyCard, TOwner>` stores cards in a private array and exposes copies/derived arrays, never the internal array.

### Configuration

Constructor options (`CardCollectionOptions`):

- `cards?: readonly TCard[]` — initial cards, validated atomically.
- `owner?: TOwner` — optional owner that claims cards added to the collection.
- `duplicatePolicy?: DuplicatePolicy<TCard>` — default `'reject-id'`.
- `areEquivalent?: (left, right) => boolean` — defaults to `left.isEquivalentTo(right)`.
- `comparator?: (left, right) => number` — default comparator used by `sort()` when none is passed.
- `random?: () => number` — random source for `shuffle()`; default `Math.random`.
- `validator?: (card) => boolean` — per-card acceptance check; `false` rejects the card.

### Duplicate Policy

- `'allow'` — any distinct card instances may coexist, including identical ids/definitions.
- `'reject-id'` (default) — cards with the same defined `id` conflict; cards without ids and equivalent definitions are allowed.
- `'reject-equivalent'` — cards for which `areEquivalent(existing, incoming)` is true conflict.
- Custom predicate `(existing, incoming) => boolean` — returns `true` when the incoming card is a duplicate.

Invariants:

1. The **same card instance** can never appear twice in one collection, regardless of duplicate policy.
2. A card instance can belong to **at most one collection** at a time. `add`, `addMany`, `insert`, and `insertMany` reject a card held by another collection. `transferTo` removes from the source before adding to the target, preserving this invariant.
3. A card instance is attached to a collection when committed and detached when removed, discarded, cleared, drawn, or transferred.
4. `canAdd(card)` / `canAddMany(cards)` predict duplicate-policy, validator, same-instance, and batch-sequential rules without mutating the collection. Cross-collection membership is enforced during the actual add/insert operation.

### Ownership Consistency

- Unowned collection (`owner === undefined`): adding or removing does not alter card ownership.
- Owned collection: adding claims every card (`card.assignOwner(collection.owner)`), replacing any previous owner; removing a card clears its owner only when it matches the collection owner.
- `assignOwner(owner)` changes the collection owner and claims all current cards. `clearOwner()` clears the collection owner and releases only cards whose owner matches the previous collection owner.
- `discard(cards)` removes cards and unconditionally clears their owners.
- A failed `transferTo` restores the source and a built-in target. See [ADR-015](./decisions.md#adr-015-transactional-handoffs-and-callback-reentrancy-guards).
- `transferTo(target, cards)` preflights target acceptance, removes from source (releasing ownership), then adds to target (claiming target ownership).
- Applications create a hand/zone by constructing a `CardCollection` (or `Deck`) with an `owner`. No mandatory `Player` class exists.

### Mutation and Lifecycle

- Every mutation is failure-atomic and rejects reentrant changes to the collection it is updating. See [ADR-015](./decisions.md#adr-015-transactional-handoffs-and-callback-reentrancy-guards) for the guarantees and their limits.
- `remove`, `removeById`, `removeAt`, `removeWhere`, `clear`, and `discard` detach cards and release ownership per the rules above. An operation that cannot release a card's ownership fails and keeps the card.
- `shuffle` uses Fisher-Yates, validates random values in `[0, 1)`, and pre-generates random values so invalid sources do not partially shuffle.
- `sort` uses a stable merge sort with the explicit comparator or configured default; it never assumes universal symbol/value ordering.
- `reverse` reverses in place; `cut(position)` moves the first `position` cards to the end (0..size inclusive).
- `groupBy(keySelector)` preserves first-seen group order and card order within groups, matching keys by identity. `groupBySymbol` and `groupByValue` match structured data by content; `groupByCategory` compares strings.
- `clone(options)` creates new cards and a new collection with the same configuration. Card ids and owners are dropped by default; `preserveId`/`preserveOwner` retain them, and `preserveOwner` restores each card's individual owner after construction. The clone keeps the validator and duplicate policy without re-running them on the copied cards.
- `toJSON()` returns card definition snapshots; ownership and collection configuration are runtime state and are not serialized.

## Deck Lifecycle

`Deck<TCard, TOwner>` composes a `CardCollection` and delegates its public collection API.

- Top/front of deck is index `0`.
- `draw()` returns one card and removes it; `draw(count)` returns an array of `count` cards from the front. Drawing from an empty deck or with invalid/insufficient count throws `RangeError` without mutation.
- `peek()` returns the top card or `undefined` when empty; `peek(count)` returns an array slice without removing cards (count must be an integer in `0..size`).
- `deal(countPerRecipient, recipients, { strategy })` (and `dealTo`):
  - `strategy: 'round-robin'` (default) gives card `i` to recipient `i % recipients.length`.
  - `strategy: 'block'` gives each recipient `countPerRecipient` consecutive cards.
  - Recipients must be distinct reversible card receivers (`CardReceiver`, including `remove`), and enough cards must be available. Every recipient is checked with `canAddMany` before a card leaves the deck, and a failed deal restores the deck and built-in recipients. See [ADR-015](./decisions.md#adr-015-transactional-handoffs-and-callback-reentrancy-guards).
- `dealTo(recipient, count, options)` is the single-recipient convenience form.
- `reset()` clears the deck and, if a `factory` was configured, repopulates it with freshly generated cards. Without a factory, `reset()` simply clears the deck. If replacement cards are rejected, the previous cards are restored.
- `clone(options)` preserves configuration and factory while cloning cards; `preserveOwner` restores individual card owners as well as the deck owner.

## Boundary Cases Summary

| Situation                                   | Behavior                             |
| ------------------------------------------- | ------------------------------------ |
| Invalid index / count / cut / random value  | `RangeError`                         |
| Invalid option/card/attribute/callback type | `TypeError`                          |
| Duplicate policy or same-instance violation | `Error`                              |
| Card belongs to another collection          | `Error` on add/insert                |
| Transfer target rejects cards               | `Error`; source and target unchanged |
| Deal with insufficient cards                | `RangeError`; no mutation            |
| Deal to rejecting recipient                 | `Error`; no mutation                 |
| `peek()` on empty deck                      | `undefined`                          |
| `draw()` on empty deck                      | `RangeError`                         |
| Empty collection predicates                 | `some` → `false`, `every` → `true`   |
