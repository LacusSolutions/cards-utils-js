# API Design

## General Conventions

- All public runtime symbols and types are exported from `src/index.ts`; there is no default export.
- Classes are generic and infer types from constructor inputs where possible. Consumers may specify explicit generics for stronger domain types.
- Configuration is passed through typed options objects (`CardCollectionOptions`, `DeckOptions`, `PresetDeckOptions`, `DealOptions`).
- Card definitions are immutable and defensively copied for plain data. Collection operations mutate the collection and return `this` when chaining is useful; queries return values or new arrays.
- Internal arrays are never exposed; `toArray()` returns a shallow copy. `filter`/`map`/`groupBy` return new arrays/groups.
- Error messages use the `cards-utils:` prefix. Use `TypeError` for invalid types/options, `RangeError` for numeric bounds/random values, and `Error` for domain conflicts.

## Card API

```ts
new Card<TSymbol, TValue, TAttributes extends object, TOwner>(data: CardData)
```

`CardData`: `{ symbol, value, id?, name?, category?, attributes? }`.

Properties (getters): `symbol`, `value`, `id`, `name`, `category`, `attributes`, `owner`.

Methods:

- `getAttribute(key)`, `hasAttribute(key)` — attribute access.
- `isEquivalentTo(other: CardLike): boolean` — logical definition equality, ignoring `id` and `owner`.
- `isSameInstance(other: unknown): boolean` — reference equality.
- `assignOwner(owner): this`, `clearOwner(): this`, `isOwned(): boolean`, `isOwnedBy(owner): boolean`.
- `clone(options?: CardCloneOptions): Card` — defaults drop id/owner; options preserve them.
- `toJSON(): CardData` — plain definition snapshot (ownership excluded). Definition values should be JSON-serializable when consumers rely on `JSON.stringify`; values such as `bigint` or cyclic graphs still follow normal JSON limitations.
- `Card.fromJSON<...>(data): Card` — validated deserialization.

Defensive behavior: `symbol`, `value`, and `attributes` are deep-cloned on input and getter access for plain data (arrays, plain objects, and `Date`). Non-plain object values such as `Map`, `Set`, or class instances are retained by reference, so mutating those objects is visible through the card. Enumerable symbol keys and `__proto__` own properties in plain objects are preserved as own data properties.

## CardCollection API

### Types and Options

- `CardCollectionOptions<TCard, TOwner>`: `cards`, `owner`, `duplicatePolicy`, `areEquivalent`, `comparator`, `random`, `validator`.
- `DuplicatePolicy<TCard>`: `'allow' | 'reject-id' | 'reject-equivalent' | ((existing, incoming) => boolean)`; default exported as `DEFAULT_DUPLICATE_POLICY = 'reject-id'`.
- `CardComparator<TCard>`, `CardEquivalence<TCard>`, `CardValidator<TCard>`, `RandomSource`, `CardPredicate<TCard>`, `CardCallback<TCard>`.
- `CardReceiver<TCard>`: reversible structural contract with `canAddMany(cards): boolean`, `addMany(cards): unknown`, `remove(card): unknown`, and optional `has?(card): boolean`. Receivers missing `remove` fail validation before any deck/source mutation. Rollback skips removal only when `has` successfully returns `false`; if reading or invoking `has` throws, presence is unknown and cleanup still attempts `remove`. Individual cleanup failures are ignored so source restoration can proceed. Receivers without `has` must tolerate removal of absent cards. Snapshot restoration skips redundant owner and membership writes when a card already matches the saved state.
- `CardGroup<TKey, TCard>`: `{ key, cards }`.
- `CollectionCloneOptions`: `{ preserveId?: boolean; preserveOwner?: boolean }`.

Getters: `size`, `isEmpty`, `owner`, `duplicatePolicy`, `comparator`, `areEquivalent`, `random`, `validator`.

### Collection Management

- `toArray(): TCard[]`, `get(index): TCard`, `first(): TCard | undefined`, `last(): TCard | undefined`
- `forEach(callback)`, `map(callback)`, `filter(predicate)`, `find(predicate)`, `findById(id)`, `has(card)`, `hasId(id)`, `some(predicate)`, `every(predicate)`
- `canAdd(card)`, `canAddMany(cards)`
- `add(card): this`, `addMany(cards): this`, `insert(index, card): this`, `insertMany(index, cards): this`
- `remove(card)`, `removeById(id)`, `removeAt(index)`, `removeWhere(predicate)` — removal/release is failure-atomic: the collection lock is acquired before presence/index checks and owner snapshots, with absent-card removal returning `undefined` before reading owner getters; preflight plus index lookup run inside the locked action, release callbacks run under the lock, and if any release or overridden `clearOwner()` throws, the saved storage, membership, and ownership snapshot is restored before the original error is rethrown.
- `discard(cardOrCards): TCard[]`, `clear(): this`
- `assignOwner(owner): this`, `clearOwner(): this`
- `transferTo(target: CardReceiver<TCard>, cardOrCards): TCard[]`
- `clone(options?): CardCollection`, `toJSON(): CardData[]`

Batch add/insert operations validate all cards before mutating, recheck batch membership after owner-snapshot reads, claim incoming cards and recheck membership after each claim, revalidate the duplicate policy in admission order (existing cards by admission sequence followed by incoming cards) before attachment, and recheck each card immediately before attaching it. Commit runs under lock, captures admission metadata with unreadable captures rejected before any mutation, requires admission sequence metadata to be stored and verified, rechecks membership after that write and immediately before attaching each card, attaches the card, and then verifies the assigned admission sequence remained unchanged, rejecting the batch on mismatch. The final membership check is adjacent to attachment with no intervening Proxy-triggerable read, re-reads the holder after the last attachment probe before publishing membership, and attachment verifies the membership slot was recorded after `defineProperty`; membership attachment also publishes the intended holder in a pending `WeakMap` marker before the membership write, so Proxy attachment traps see the first collection as holder and nested admission attempts reject instead of publishing the card twice. Post-attachment verification cannot let a getter hand the card to another collection because membership is already recorded. If an ownership/attachment/duplicate check throws, original storage plus writable existing and incoming cards' prior ownership/membership/admission metadata are restored directly without invoking public setters before rethrowing the original error; admission restoration supports writable non-configurable slots, and snapshot capture distinguishes unreadable metadata from absence so valid sequences are not erased. Direct writes bypass public setters but still traverse Proxy traps, so they are not callback-proof. Existing-owner restoration is reapplied after incoming-card cleanup, uncontained incoming owners are reapplied after existing-card admission restoration, and rollback advances collection version when a retained card changes storage. If rollback cannot detach a card that remains attached to the collection (for example an incoming card frozen after attachment), that card is retained in storage to keep storage/membership consistent despite the thrown operation. Retained incoming cards are an explicit exception to the owned-collection claim rule: rollback restores their pre-batch owner before detachment, so a retained card may not carry the collection owner, and later rollback callbacks can still change it; metadata that genuinely cannot be restored (for example a Proxy that accepts admission writes but rejects the rollback write, leaving a changed sequence that can affect later directional duplicate checks) or other unrecoverable changes remain documented atomicity limitations. If a callback changes an existing or incoming card's owner and makes that owner unwritable (for example by freezing the card), snapshot rollback can restore storage/membership but cannot undo the now-unrestorable owner change. `transferTo` preflights target acceptance inside the restoring catch and validates that every listed card belongs to the source and appears once, so target preflight callbacks that change source ownership before refusing are rolled back. Multiple built-in removals (`clear`, `discard`, `removeWhere`, and transfer source removal) run ownership-release callbacks before validating and detaching any membership marker, reconcile release-rule ownership after all callbacks (with a direct-write fallback for still-owned cards), so a later callback freezing an earlier card cannot strand an already detached card; snapshot capture rejects unreadable admission metadata before mutation. Transfer also snapshots built-in receivers (including collection owner and resident card state) inside the rollback boundary, restores receiver and source snapshots, preserves unrelated cards added by separate successful operations, and reconciles saved owners via direct writes after callback-producing restoration.

### Ordering and Organization

- `shuffle(): this` — Fisher-Yates using configured `random`; validates values in `[0, 1)`.
- `sort(comparator?): this` — stable merge sort; uses explicit comparator or configured `comparator`; throws `TypeError` if none is available or comparator returns a non-finite number.
- `reverse(): this`
- `cut(position): this`
- `groupBy(keySelector)`, `groupBySymbol()`, `groupByValue()`, `groupByCategory()`

### Membership and Ownership

- A card instance can live in only one collection; `add`/`insert` reject cards held elsewhere.
- Owned collections claim cards on add and release their own cards on removal; unowned collections leave ownership untouched.
- `discard` clears ownership unconditionally; `clearOwner` releases only cards owned by the previous collection owner.

## Deck API

`DeckOptions<TCard, TOwner>` extends `CardCollectionOptions` with `factory?: () => readonly TCard[]`.

The deck exposes the same collection getters and methods as `CardCollection` (delegated through composition), plus:

- `draw(): TCard` / `draw(count: number): TCard[]` — removes from index `0`; throws `RangeError` on empty/invalid counts.
- `peek(): TCard | undefined` / `peek(count: number): TCard[]` — non-mutating front inspection.
- `deal(countPerRecipient, recipients, options?): TCard[][]` — distribution strategies `'round-robin'` (default) and `'block'`; preflights all recipients before mutation.
- `dealTo(recipient, countPerRecipient, options?): TCard[]`.
- `reset(): this` — clears and rebuilds from `factory` if present.
- `clone(options?): Deck`, `toJSON()`, `static fromJSON(data, options?)`.

Recipients are typed as the reversible `CardReceiver<TCard>` contract; both `CardCollection` and `Deck` satisfy it, including `has` and `remove`. Dealing validates rollback capability for every recipient, locks the deck before reading owner snapshots and holds the lock against reentrant mutations throughout preflight, source removal, and commit, preflights with `canAddMany`, then removes cards from the deck and commits additions; recipient preflight runs inside the failure rollback boundary, and failures in preflight, source removal, or commit restore the saved deck cards, order, membership, and ownership directly from snapshot without rerunning admission rules. Built-in recipients (`CardCollection` and `Deck`) are snapshotted inside the guarded boundary before preflight/commit, capturing collection owner plus resident card ownership/admission/membership, so failed deals also restore resident cards and collection owners changed by recipient callbacks; capture failures restore owners already read, deck restoration runs before recipient restoration, unrelated cards added through separate successful transfers are preserved, and final direct owner reconciliation runs after callback-producing restoration. Deal source removal uses the atomic multi-release path, preserving earlier cards if a later release callback freezes and throws. Custom receivers use receiver cleanup only. `reset()` also locks the deck during replacement and restoration, contains per-card owner-setter failures so remaining entries reconcile, and restores writable owners directly without re-invoking a failing setter. If replacement rollback retains an undetachable frozen card, reset cleanup failure is contained so snapshot restoration still restores previous cards and retains that leftover replacement card alongside them to preserve storage/membership consistency; the original replacement error is rethrown. Shared snapshot restoration retains any leftover card whose membership still names the collection when release cannot detach it, including transfer and deal rollback paths; full factory replacement rollback cannot detach a frozen replacement, so it may remain alongside restored cards. `transferTo` locks the source during destination preflight, source removal, commit, rollback cleanup, and snapshot restoration (releasing in `finally`), and restores source state directly on failure including source-release errors. Snapshot restoration skips redundant owner/membership writes using guarded SameValue (`Object.is`) owner reads and guarded membership/descriptor/holder-type reads, falls back to direct owner writes when a getter/setter or descriptor trap throws or a public setter returns without changing the owner, and continues membership reconciliation. Membership reads are retried and then fall back to a guarded own-data-descriptor read of the membership slot; transient failures reconcile normally, and ownership/membership restoration proceeds only when the descriptor proves the holder is absent or this collection. Permanently unreadable or third-holder-unreclaimable cards are preserved/excluded so remaining snapshot entries still restore; if membership genuinely cannot be established safely, writable owner/membership fields alone do not guarantee incoming-card restoration. Incoming-card rollback confirms holder removal by rereading membership before restoring owner/membership; if a card remains attached elsewhere, that holder's state is preserved. Collection removal is failure-atomic on frozen cards and release-callback failures, preserving holder storage and membership. Receiver cleanup errors are ignored: a custom receiver may keep a card after failed rollback, so callers cannot assume a thrown transfer/deal leaves each card in exactly one collection.

## Presets and Registry API

- `PresetDeckOptions<TCard>`: `DeckOptions<TCard>` minus `cards`/`factory`, plus optional `customize?: (cards: TCard[]) => TCard[]`.
- Individual factories: `createStandardDeck`, `createStandardDeckWithJokers`, `createTrucoDeck(variant, options?)`, `createSpanishDeck({ size?, ...options })`, `createGermanDeck`, `createElferRausDeck`, `createTarotDeck`, `createEuchreDeck`, `createPinochleDeck({ decks?, ...options })`.
- `DeckPreset<TCard>`: metadata (`id`, `name`, `description`, `cardCount`) plus `createDeck(options?)`.
- `DeckPresetRegistry`: `register(preset)`, `has(id)`, `get(id)`, `list()`, `createDeck<TCard>(id, options?)`.
- `deckPresets`: built-in registry instance.
- `createDeckByPreset(id, options?)`, `getDeckPreset(id)`, `listDeckPresets()`.

Registry metadata getters return copies; duplicate/unknown preset ids throw `Error`, invalid preset definitions throw `TypeError`. All preset factory calls create independent card instances and decks.

## Mutation Conventions

- Chainable mutators (`add`, `addMany`, `insert`, `insertMany`, `clear`, `assignOwner`, `clearOwner`, `shuffle`, `sort`, `reverse`, `cut`, `reset`) return `this`.
- `remove*`/`discard`/`transferTo`/`draw`/`deal` return removed/moved/dealt cards.
- Predictable boundaries avoid partial mutation: batches, transfers, deals, and draws validate before committing; `shuffle` validates random values before swapping.
- Clones and preset invocations never share card instances or collection state with originals.

## TypeScript and Plain JavaScript Use

- Public types are exported alongside runtime values; `import type` works for type-only consumers.
- Plain JavaScript consumers can construct `new Card({ symbol, value })`, `new Deck({ cards })`, and call preset factories/registry helpers without generics.
- Generics default to `unknown` / `Card` where unconstrained, while helper types narrow presets automatically.
