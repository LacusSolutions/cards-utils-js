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
- **Card receiver:** Reversible structural contract (`canAddMany`, `addMany`, `remove`, optional `has`) implemented by collections/decks and accepted by `deal`/`transferTo`. `remove` is required so failed multi-recipient commits can be rolled back; rollback skips cards only when `has` returns `false`, attempts removal when reading or invoking `has` throws, and ignores cleanup errors so source restoration proceeds, while receivers without `has` must tolerate removing absent cards. Snapshot restoration skips unchanged owner and membership fields so untouched frozen cards do not block rollback. If a custom receiver accepts a card and its cleanup `remove()` throws, the error is ignored per the cleanup rule and the receiver may still retain that card while it is restored to the source; callers must not assume a thrown `transferTo()` or `deal()` leaves every card in exactly one collection.

## Card Model and Lifecycle

`Card<TSymbol, TValue, TAttributes extends object, TOwner>`:

- `symbol` and `value` are required and may be primitives, arrays, or structured plain data; both are deeply cloned on construction and access for plain data (arrays, plain objects, dates), while non-plain objects are retained by reference.
- `id`, when provided, must be a non-empty string.
- `name` and `category`, when provided, must be strings.
- `attributes`, when provided, must be a plain object; it defaults to `{}` and is deeply cloned on input and getter access for plain data. Enumerable symbol keys and `__proto__` own properties are preserved as own data properties; non-plain values inside attributes are retained by reference. `getAttribute(key)` returns a defensive copy; `hasAttribute(key)` checks presence.
- Definition values are immutable; no setters exist for `symbol`, `value`, `id`, `name`, `category`, or `attributes`.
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
- `transferTo` locks the source before presence/index checks and reading owner snapshots, running preflight/index lookups, and holds that lock through destination preflight, source removal, commit, rollback cleanup, and snapshot restoration (released in `finally`); it reclaims transferred cards from any third collection they were moved into during a failed destination callback and rolls back both source and receiver on any failure including a later source-release error, restoring source order, membership, and exact ownership directly from snapshot without rerunning admission rules. Source release callbacks run under the lock, so reentrant mutations are rejected rather than corrupting stale indexes. Snapshot restoration performs guarded SameValue owner reads and guarded membership/descriptor/holder-type reads, retries membership reads and then falls back to a guarded own-data-descriptor read of the membership slot so transient failures reconcile through the normal attach/third-collection path, verifies public setters and falls back to direct owner writes when a getter/setter or trap throws or fails to restore the saved owner, and skips unchanged fields. Permanently unreadable still-stored cards are preserved with their owner, while unreclaimable frozen/revoked third-collection cards are excluded so remaining entries restore; when membership genuinely cannot be determined safely, writable ownership/membership alone does not guarantee incoming-card restoration. Receiver cleanup errors are ignored per the Card receiver rule, so a custom receiver may retain a card after a failed rollback; callers must not assume a thrown `transferTo()` leaves each card in exactly one collection.
- `transferTo(target, cards)` preflights target acceptance, removes from source (releasing ownership), then adds to target (claiming target ownership).
- Applications create a hand/zone by constructing a `CardCollection` (or `Deck`) with an `owner`. No mandatory `Player` class exists.

### Mutation and Lifecycle

- Add/insert operations are atomic: validation, duplicate checks, membership rechecks, and writability checks run for the whole batch before mutation; commit runs under the collection lock, rejects unreadable admission captures before mutation, records verified admission sequences, claims incoming cards, rechecks membership after owner-snapshot callbacks, after each claim, after admission metadata writes, and immediately before attaching each card, then attaches the card and verifies the assigned admission sequence remained unchanged, rejecting the batch on mismatch. The final membership check is adjacent to attachment with no intervening Proxy-triggerable read; membership attachment rechecks the holder after the last attachment probe, publishes the intended holder in a pending `WeakMap` marker before `defineProperty`, verifies the membership slot after writing, and prevents attachment-time Proxy traps from admitting the card to another collection; post-attachment verification cannot hand the card to another collection because membership is already recorded. Duplicate policy is revalidated in admission order (existing cards ordered by admission sequence, then incoming cards) before attachment. If an ownership, attachment, duplicate, or admission-metadata check throws, prior storage plus writable existing and incoming cards' ownership/membership/admission metadata are restored without invoking public setters; direct writes still traverse Proxy traps and are not callback-proof. Existing owners are reapplied after incoming cleanup, uncontained incoming owners are reapplied after existing-card admission restoration, and unreadable admission metadata is preserved instead of treated as absent. If rollback cannot detach a card still attached to the collection (for example an incoming card frozen after attachment), it is retained in storage and collection version advances to preserve storage/membership consistency. Retained incoming cards are an explicit exception to the owned-collection claim rule: rollback restores their pre-batch owner before detachment, so a retained card may not carry the collection owner, and later rollback callbacks can still change it. If a callback makes an existing or incoming card's owner or admission metadata unwritable (for example by freezing or making it non-writable/non-configurable after changing it), writable fields are restored but genuinely unrestorable metadata/owner changes cannot be undone; a Proxy that rejects the rollback admission write can leave a changed sequence that affects later directional duplicate checks. Callback-driven operations (`removeWhere`, `sort`, `shuffle`, add validation) reject structural collection changes made during callbacks via a state-version guard instead of committing stale state.
- `remove`, `removeById`, `removeAt`, `removeWhere`, `clear`, `discard` detach cards and release ownership per the rules above. Multi-card built-in releases (`clear`, `discard`, `removeWhere`, transfer source removal) run ownership callbacks before validating and detaching membership, then reconcile release-rule ownership after all callbacks (with a direct-write fallback), so a later release callback freezing an earlier card cannot strand an already detached card or leave an affected card owned; release failures restore prior storage/membership from snapshot.
- `shuffle` uses Fisher-Yates, validates random values in `[0, 1)`, and pre-generates random values so invalid sources do not partially shuffle.
- `sort` uses a stable merge sort with the explicit comparator or configured default; it never assumes universal symbol/value ordering.
- `reverse` reverses in place; `cut(position)` moves the first `position` cards to the end (0..size inclusive).
- `groupBy(keySelector)` preserves first-seen group order and card order within groups; `groupBySymbol`, `groupByValue`, and `groupByCategory` are convenience wrappers.
- `clone(options)` creates new cards and a new collection with the same configuration. Card ids and owners are dropped by default; `preserveId`/`preserveOwner` retain them, and `preserveOwner` restores each card's individual owner after construction.
- `toJSON()` returns card definition snapshots; ownership and collection configuration are runtime state and are not serialized.

## Deck Lifecycle

`Deck<TCard, TOwner>` composes a `CardCollection` and delegates its public collection API.

- Top/front of deck is index `0`.
- `draw()` returns one card and removes it; `draw(count)` returns an array of `count` cards from the front. Drawing from an empty deck or with invalid/insufficient count throws `RangeError` without mutation.
- `peek()` returns the top card or `undefined` when empty; `peek(count)` returns an array slice without removing cards (count must be an integer in `0..size`).
- `deal(countPerRecipient, recipients, { strategy })` (and `dealTo`):
  - `strategy: 'round-robin'` (default) gives card `i` to recipient `i % recipients.length`.
  - `strategy: 'block'` gives each recipient `countPerRecipient` consecutive cards.
  - Recipients must be distinct reversible card receivers (`CardReceiver`, including `remove`) — missing rollback capability is rejected before removing deck cards. Total required cards must be available; the deck is locked against reentrant mutations throughout recipient preflight and commit; every recipient is preflighted with `canAddMany` before any deck card is removed. If a recipient rejects during commit after ownership release, the deck and previously accepted hands are rolled back/restored directly from saved snapshot with their original order, membership, and ownership without rerunning admission rules; recipient preflight and owner-snapshot reads are inside that rollback boundary, and built-in recipients are snapshotted before preflight/commit with collection owner plus resident card ownership/admission/membership so failed deals restore resident cards and collection owners changed by recipient callbacks (partial captures restore already-read owners; deck snapshot restored first, then recipient snapshots; cards added by separate successful transfers are preserved; final direct owner reconciliation runs after callback-producing restoration). Deal source removal is atomic across the dealt prefix.
- `dealTo(recipient, count, options)` is the single-recipient convenience form.
- `reset()` clears the deck and, if a `factory` was configured, repopulates it with freshly generated cards. Without a factory, `reset()` simply clears the deck. The deck is locked before reading owner snapshots and held against reentrant mutations during reset, and if replacement cards are rejected, the previous cards, order, membership, ownership, and admission sequences are restored directly from saved snapshot without rerunning admission rules; per-card owner getter/setter, membership, holder-type, and descriptor-trap failures are contained so remaining entries reconcile, still-stored cards survive transient read failures, and writable owners are restored via direct writes when a public setter throws or returns without applying the saved owner. Snapshot restoration retains leftover cards whose membership still names the collection when release cannot detach them, and reset contains cleanup failure so restoration still runs and the original replacement error is rethrown; a frozen replacement cannot be detached by full replacement rollback and may remain alongside restored cards.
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
