# Architectural Decisions

Each record states context, decision, alternatives considered, rationale, and consequences.

## ADR-001: Generic Card Data Model with Immutable Definition

**Context:** Cards must support traditional playing cards, numeric/color cards, RPG stat blocks, and arbitrary custom attributes without core changes.

**Decision:** `Card<TSymbol, TValue, TAttributes, TOwner>` stores generic `symbol` and `value`, optional `id`, `name`, `category`, and a generic plain-object `attributes` bag. Definition fields are immutable and defensively deep-cloned on input and getter access.

**Alternatives:** Fixed `{ suit, rank }` structure; arbitrary untyped object; separate subclasses per game.

**Rationale:** Generics preserve type safety and inference while keeping the core game-agnostic. Defensive cloning prevents external mutation from corrupting collection invariants.

**Consequences:** Structured `symbol`/`value` and `attributes` are deep-cloned for plain data (arrays, plain objects, dates), including enumerable symbol keys and `__proto__` own data properties; non-plain custom objects such as `Map`, `Set`, or class instances are kept by reference, so plain data is the recommended shape. Attributes must be a plain object.

## ADR-002: Separate Logical and Physical Card Identity

**Context:** Games need to distinguish "same card definition" from "this specific physical card", including duplicate copies such as Pinochle's two identical packs.

**Decision:** Logical identity is deep structural equality of `symbol`, `value`, `name`, `category`, and `attributes` (`isEquivalentTo`), ignoring `id` and `owner`. Physical identity is object reference (`isSameInstance`). `id` is an optional physical identifier used by policies and lookup. Dates compare with SameValueZero timestamps (so invalid `Date` values with `NaN` compare equal), and plain objects compare enumerable string and symbol keys.

**Alternatives:** Treat all cards with equal symbol/value as identical; use `id` as primary equality; make duplicates always forbidden.

**Rationale:** A single equality rule cannot serve both deck-composition rules and card-instance tracking. Keeping both concepts explicit lets games decide what counts as a duplicate.

**Consequences:** Two distinct objects are required for duplicate card definitions. Custom equality can be supplied per collection via `areEquivalent`.

## ADR-003: Configurable Duplicate Policies with Default `reject-id`

**Context:** Some games permit multiple copies with equivalent definitions; others require unique physical identifiers, unique definitions, or custom rules. Imposing one universal restriction would be wrong.

**Decision:** `DuplicatePolicy` supports `'allow'`, `'reject-id'` (default), `'reject-equivalent'`, and a custom predicate. The same card instance is always rejected twice in the same collection, independent of policy.

**Alternatives:** Default `'allow'`; default `'reject-equivalent'`; no same-instance special case.

**Rationale:** Rejecting duplicate physical ids by default prevents accidental double-entry of identified cards while allowing equivalent definitions (e.g., Pinochle) and card games with repeated values. Same-instance rejection protects ownership and membership consistency.

**Consequences:** Callers wanting unrestricted duplicates use `'allow'` or a custom predicate. `'reject-id'` only compares cards that both define an `id`.

## ADR-004: Each Physical Card Instance Belongs to at Most One Collection

**Context:** A card cannot physically be in a deck and a hand simultaneously; double membership would make ownership and removal inconsistent.

**Decision:** Internal non-enumerable membership tracking records the owning collection. Add/insert operations reject cards held by another collection. `transferTo` validates, removes from source, then adds to target. `canAdd`/`canAddMany` check duplicate, validator, same-instance, and batch rules; final add/insert also enforces cross-collection membership.

**Alternatives:** Allow shared card references; clone automatically on cross-collection add; only track ownership via `card.owner`.

**Rationale:** Prevents subtle state corruption and makes transfer semantics explicit. Keeping membership internal avoids polluting the public `Card` surface and avoids exposing mutable internals.

**Consequences:** Moving a card requires `transferTo` or explicit removal before adding elsewhere. Preflight in transfer/deal works with cards still attached to the source because membership is enforced at commit.

## ADR-005: Ownership as Generic Card State and Collection Claiming; No Mandatory Player Class

**Context:** Cards may belong to players, hands, or other collections, but the library must integrate with arbitrary application-level player models.

**Decision:** `Card` and `CardCollection` accept a generic `TOwner` (default `unknown`). A collection with an owner claims added cards and releases its own cards on removal. `assignOwner`/`clearOwner` on collections keep existing cards consistent. `discard` unconditionally clears ownership. `transferTo` releases source ownership and claims target ownership. Hands are `CardCollection` instances with an `owner`; there is no mandatory `Player` class.

**Alternatives:** Dedicated `Player` and `Hand` classes; string owner ids only; store ownership only on cards.

**Rationale:** Generic ownership supports any application player object without coupling. A concrete `Player`/`Hand` hierarchy would impose extra API and assumptions while `CardCollection` already models hands/zones and handles ownership consistently.

**Consequences:** Unowned collections (such as most decks) leave card ownership untouched. Ownership is runtime state and is intentionally excluded from serialization.

## ADR-006: Deck Composes CardCollection Instead of Inheriting

**Context:** A deck needs collection management plus drawing/peeking/dealing/reset. Inheritance would couple deck construction to collection internals and expose protected state.

**Decision:** `Deck` holds a private `CardCollection` and delegates public collection methods, adding top-of-deck operations. Deck satisfies the structural `CardReceiver` contract (`canAddMany`, `addMany`).

**Alternatives:** `Deck extends CardCollection`; duplicate collection logic in `Deck`; free-function utilities only.

**Rationale:** Composition keeps responsibilities explicit and prevents `Deck` from depending on `CardCollection` protected fields. It also keeps the deck's extra behavior isolated and avoids TypeScript emit helpers that complicate the existing UMD build pipeline.

**Consequences:** Collection methods are forwarded explicitly in `Deck`; new public collection methods require a matching delegation if they should be part of deck behavior. Configuration getters on `CardCollection` allow `Deck#clone` to reproduce settings.

## ADR-007: Mutable Collections and Immutable Card Definitions

**Context:** Card definitions represent identity and should not change; decks and collections inherently change order, membership, and ownership.

**Decision:** Card definitions are immutable and cloned defensively. Collections mutate in place and return `this` for chainable mutators; queries return arrays/cards/undefined. Clones create independent card instances and collection state.

**Alternatives:** Fully immutable persistent collections; mutable card properties; fluent builders everywhere.

**Rationale:** Matches real-world deck manipulation and predictable JavaScript API expectations while preserving card identity semantics and avoiding aliasing bugs.

**Consequences:** Consumers must call `clone()` for an independent copy; by default clones drop physical ids and ownership unless requested via options.

## ADR-008: Fisher-Yates Shuffle with Injectable Random Source

**Context:** Games and tests need reproducible shuffles; `Math.random` alone is not deterministic and invalid random sources should not cause partial mutation.

**Decision:** `shuffle()` uses Fisher-Yates with a configurable `random: () => number`. Random values are generated and validated in `[0, 1)` before any swaps occur. Default is `Math.random`.

**Alternatives:** Sort with random comparator; inject a full shuffle strategy; no validation of random output.

**Rationale:** Fisher-Yates is unbiased and simple; dependency injection enables deterministic tests and seeded applications. Pre-validation keeps shuffle atomic on errors.

**Consequences:** Custom random sources must be finite numbers in `[0, 1)`; invalid outputs throw `RangeError` without changing order.

## ADR-009: Stable Comparator-Based Sort Without Universal Ordering

**Context:** Symbols and values can be arbitrary types; there is no game-agnostic natural ordering. Sorting must remain deterministic and support consumer-defined rules.

**Decision:** `sort(comparator?)` requires an explicit comparator or one configured in the collection; otherwise it throws `TypeError`. It uses a stable merge sort and rejects non-finite comparator results before committing the sorted copy. No default symbol/value ordering is assumed.

**Alternatives:** Lexicographic string sorting of symbol/value; locale-dependent default; native `Array#sort` relying on engine stability.

**Rationale:** Avoids baking game assumptions into core behavior and guarantees stable, transactional sorting across engines (including ES5 targets).

**Consequences:** Consumers must supply comparators for every sort or configure one at collection creation. `comparator` is also exposed via getter and preserved by `clone`.

## ADR-010: Deck Top at Index 0; Preflighted Dealing at Two Strategies

**Context:** Draw/peek/deal must have consistent direction and atomic behavior for multiple recipients.

**Decision:** The front/top of the deck is index `0`. `draw` removes from the front; `peek` reads without removal. `deal` supports `'round-robin'` (default) and `'block'` strategies and preflights total card availability, recipient validity, and `canAddMany` for every recipient before mutating the deck or recipients. `dealTo` wraps single-recipient dealing.

**Alternatives:** Draw from end; partial dealing with errors; arbitrary callback strategies.

**Rationale:** Index 0 matches intuitive queue/array deck handling and keeps draw/deal order aligned. Preflight avoids half-dealt states; two strategies cover common distribution patterns with a small API.

**Consequences:** Invalid counts/empty recipients/insufficient cards throw before mutation. Recipients must be distinct `CardReceiver` objects. Custom distribution strategies are not supported yet; new strategies would extend `DealStrategy`.

## ADR-011: Explicit Preset Factories and Runtime Registry

**Context:** Common deck configurations should be convenient examples and starting points without hardcoding core behavior or duplicating game assumptions.

**Decision:** Each preset is a factory function returning a new `Deck` with fresh `Card` instances via `createPresetDeck`. A `DeckPresetRegistry` holds metadata and factories; `deckPresets` is preloaded with built-ins. Preset options extend deck options with `customize`, and the deck `factory` re-applies customization on `reset()`. Regional variations are explicit (e.g., required Truco variant; Spanish size option; separate registry ids).

**Alternatives:** Static arrays exported directly; class per deck preset; implicit default regional variants.

**Rationale:** Factories guarantee independence between invocations and reset support; registry metadata provides discovery; explicit variants prevent silently choosing incorrect regional composition.

**Consequences:** Adding a preset requires generator + factory + registry entry + tests + `.agents/presets.md` update. Registry metadata getters return copies to protect internal state.

## ADR-012: Standard Error Types and Message Prefix

**Context:** Consumers need predictable failure categories and debuggable messages in plain JavaScript and TypeScript.

**Decision:** Invalid argument types/options/definitions throw `TypeError`; out-of-range numeric values, invalid counts, indexes, and random sources throw `RangeError`; domain conflicts (duplicate policy, same instance, double membership, target rejection, unknown preset) throw `Error`. Messages start with `cards-utils:`.

**Alternatives:** Custom error classes; silent no-ops; returning `null`/`undefined` for invalid operations.

**Rationale:** Uses standard JS error types without adding API classes; keeps errors easy to identify. Explicit throws align with predictable boundary behavior.

**Consequences:** Tests assert error classes and behavior; documentation should list boundary behavior for new methods.

## ADR-013: Card Serialization Excludes Ownership; JSON Shape Is Definition Data

**Context:** Cards and decks may need persistence or transport, but ownership and collection configuration can include arbitrary runtime objects/functions.

**Decision:** `Card#toJSON` emits definition fields and `id`, omitting empty `attributes` and ownership. `Card.fromJSON` validates and rebuilds cards. `CardCollection#toJSON`/`Deck#toJSON` emit card snapshots; `Deck.fromJSON` rebuilds a deck. Optional collection configuration can be supplied to `fromJSON`; ownership is not serialized. JSON-safe output assumes definition values are JSON-serializable; values like `bigint` or cyclic graphs still throw standard `JSON.stringify` errors.

**Alternatives:** Serialize owner values; serialize full runtime config including functions; no serialization helpers.

**Rationale:** Keeps serialization portable for JSON-serializable plain data; arbitrary owner objects, callbacks, and non-JSON values cannot be safely serialized. Configuration can be passed explicitly when reconstructing.

**Consequences:** `JSON.stringify`/parse round-trips JSON-serializable plain data; special values like `Date` become strings and non-JSON values like `bigint` throw, consistent with standard JSON behavior. Symbol-keyed attributes are preserved by in-memory cloning/equality but are ignored by `JSON.stringify`. Ownership must be re-established after deserialization.

## ADR-014: Bun Native Testing with Better Specs and Injectable Determinism

**Context:** The project uses Bun's native test runner and existing tooling must not be replaced. Tests should verify observable domain behavior and remain deterministic.

**Decision:** Tests import `describe`, `it`, `expect` from `bun:test` and follow Better Specs (`describe` contexts starting with `when ...`, behavior-focused `it` titles). Randomized behavior is tested by injecting deterministic seeded random functions. Tests cover core classes, boundaries, ownership/transfers, clone/serialization, all presets/registry behavior, and public exports; coverage is measured with Bun's native coverage.

**Alternatives:** Vitest/Jest; mocking private internals; snapshot-heavy tests; testing implementation details.

**Rationale:** Respects the existing environment and dependency policy, keeps tests readable and behavior-oriented, and avoids brittle implementation-coupled tests.

**Consequences:** Use `bun test` to run tests and Bun's coverage options for reporting. Coverage configuration remains in existing scripts; if new reporting needs configuration outside `src`/`tests`, document the recommendation instead of modifying project configuration.

## ADR-015: Transactional Handoffs and Callback Reentrancy Guards

**Context:** Validators, duplicate predicates, comparators, random sources, and factory callbacks are application-supplied code. Ownership release can change inputs seen by later validation, membership attachment can fail on non-extensible cards, and callbacks can mutate collections while an operation is computing a result.

**Decision:** Keep mutation callbacks from committing stale state:

- CardCollection tracks an internal state version bumped by structural and ownership mutations. `removeWhere`, `sort`, `shuffle`, and add/insert validation detect version changes during callbacks and throw instead of committing stale arrays.
- Add/insert preflight checks membership attachment and owner writability, then rechecks membership and same-instance conflicts after all validation callbacks and immediately before committing. Commit runs under the collection lock, snapshots storage plus existing/incoming card owners and admission sequences (distinguishing unreadable metadata from absence and rejecting unreadable captures before mutation), requires admission sequence recording to succeed and be verified, claims all incoming cards (rechecking membership after each claim), revalidates the duplicate policy in admission order (existing cards ordered by stored admission sequence, followed by incoming cards), rechecks membership after admission writes and immediately before attachment, attaches the card, and then verifies the assigned admission sequence remained unchanged, rejecting the batch on mismatch; `'reject-id'` uses a linear ID-set check while callback-sensitive policies rescan in admission direction. Attaching before the post-attachment admission verification keeps the final membership check adjacent to attachment with no intervening Proxy-triggerable read and prevents that verification getter from handing the card to another collection; membership attachment rechecks the holder after the last attachment probe, publishes the intended holder in a pending `WeakMap` marker before `defineProperty`, verifies the membership slot after writing, and prevents attachment-time Proxy traps from seeing the card as detached and nested admission attempts reject rather than publishing twice. Any thrown ownership/attachment/duplicate/admission-metadata error restores original storage plus writable existing and incoming prior owners/membership/admission metadata via direct writes without invoking public setters before rethrowing; direct writes still traverse Proxy traps and are not callback-proof. Existing owners are reapplied after incoming-card cleanup, uncontained incoming owners are reapplied after existing-card admission restoration, and writable non-configurable admission slots are restored while genuinely unrestorable metadata remains a documented limitation (for example a Proxy rejecting the rollback admission write can leave a changed sequence affecting later directional duplicate checks). If rollback cannot detach a card still attached to this collection (for example a frozen attached incoming card), it is retained in storage and collection version advances to keep storage/membership consistent despite the operation throwing. Retained incoming cards are an explicit exception to the owned-collection claim rule: rollback restores their pre-batch owner before detachment, so a retained card may not carry the collection owner, and later rollback callbacks can still change it. If a callback makes an existing or incoming card's owner unwritable (for example by freezing it after changing the owner), that owner change cannot be restored from snapshot and remains a documented limitation. Incoming-card cleanup confirms holder removal by rereading membership before restoring ownership/membership, preserving the holder's state if the card remains attached elsewhere; a guarded membership-slot data-descriptor read recovers cards after transient membership-read failures, and restoration is only attempted when that evidence proves the holder is absent or this collection. If membership genuinely cannot be determined safely, writable ownership/membership alone does not guarantee incoming-card restoration.
- `transferTo` (source to receiver), `Deck.deal`/`dealTo`, and factory-backed `Deck.reset` are transactional: failures in source removal, commit, or rollback roll back previously accepted cards and restore original order, membership, and exact ownership directly from saved snapshots without rerunning admission rules. Sources/decks acquire the lock before presence/index checks and reading owner snapshots, and collection removal runs preflight/index lookups inside the lock; sources/decks remain locked against reentrant mutations throughout preflight, source removal, commit, rollback cleanup, and restoration (released in `finally`), and transfer rollback reclaims a detached card from any third collection before restoring membership, skipping unclaimable frozen cards so remaining entries restore. Transfer and deal recipient preflight runs inside the restoring catch so callbacks that mutate source ownership before refusing are rolled back; owner-snapshot capture is also inside guarded boundaries and partial captures restore already-read owners. Transfer and deal snapshot built-in `CardCollection`/`Deck` receivers/recipients (including collection owner and resident card state), restore deck/source snapshots before recipient snapshots, preserve unrelated cards added by separate successful operations, and reconcile saved owners via direct writes after callback-producing restoration. Deal source removal is atomic across the dealt prefix, preserving earlier cards if a later release callback freezes and throws. Snapshot restoration retains any leftover card whose membership still names the target collection when release cannot detach it; reset cleanup failure is contained so restoration still runs and the original replacement error is rethrown, at the cost of a frozen replacement remaining in storage alongside restored previous cards because full replacement rollback cannot detach it. Collection removal is failure-atomic: absent-card removal returns `undefined` before reading owner getters; release callbacks run under the collection lock, and if a card cannot be released (for example a frozen card or a throwing overridden `clearOwner()`), holder storage and membership/ownership are restored from snapshot. Multi-card built-in releases (`clear`, `discard`, `removeWhere`, transfer source removal) preflight then run ownership callbacks in reverse before validating and detaching membership, reconcile release-rule ownership after all callbacks (with direct-write fallback), and preserve cards when a callback freezes an earlier card so it cannot be stranded already detached. Rollback skips cards only when receiver `has` returns `false`, attempts removal when reading or invoking `has` throws, and ignores cleanup errors so restoration always proceeds. Snapshot restoration uses guarded SameValue (`Object.is`) owner reads and guarded membership/descriptor/holder-type reads, retries membership reads once before fallback so transient failures reconcile normally, preserves signed-zero exactness, allows untouched frozen cards to survive rollback, preserves permanently unreadable still-stored cards, contains per-card owner getter/setter and descriptor-trap failures so remaining entries reconcile, and verifies/falls back to direct property writes when a public setter throws or returns without restoring the saved owner.
- `CardReceiver` includes a required `remove(card)` rollback capability; deal/transfer validate it before any destructive mutation. `CardCollection#clone` and `Deck#clone` restore individual card owners after construction when `preserveOwner` is true.

**Alternatives:** Trust callback purity; allow partial commits and document recovery; require reservation APIs on receivers.

**Rationale:** Preserves the advertised atomic/no-partial-mutation invariants for built-in collections without sandboxing callbacks or forcing custom receivers into a complex reservation protocol. Rollback uses existing collection APIs and exact runtime owner/membership helpers.

**Consequences:** Callbacks that mutate a locked transfer source or deck during deal preflight/commit fail fast with `cards-utils:` errors, and stale callback mutations during sort/shuffle/removeWhere/admission are rejected. Custom `CardReceiver` implementations must expose `canAddMany`, `addMany`, and `remove`; optional `has` avoids absent-card removals during rollback, presence-check failures fall back to attempting removal, and receivers without `has` must tolerate removing absent cards. Rollback cleanup errors do not prevent direct snapshot restoration, so stateful validators cannot block restoring saved deck/source state. Because cleanup errors are ignored, a custom receiver can retain a card after failed rollback while it is also restored to the source; callers must not assume a thrown transfer/deal leaves every card in exactly one collection.
