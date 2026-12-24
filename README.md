<p align="center">
  <img src="docs/banner.jpg" alt="cards-utils banner" />
</p>

![NPM Latest Version](https://img.shields.io/npm/v/cards-utils)
![Bundle Size](https://img.shields.io/bundlephobia/min/cards-utils?label=bundle%20size)
![Downloads Count](https://img.shields.io/npm/dm/cards-utils.svg)
![Test Status](https://img.shields.io/github/actions/workflow/status/LacusSolutions/cards-utils-js/release.yml?label=ci/cd)
![Last Update Date](https://img.shields.io/github/last-commit/LacusSolutions/cards-utils-js)
![Project License](https://img.shields.io/github/license/LacusSolutions/cards-utils-js)

Zero-dependency TypeScript library for generic cards, collections, decks, and deck presets — game-agnostic, extensible, and usable from JavaScript or TypeScript.

## Browser Support

| ![Chrome](https://raw.github.com/alrra/browser-logos/master/src/chrome/chrome_48x48.png) | ![Firefox](https://raw.github.com/alrra/browser-logos/master/src/firefox/firefox_48x48.png) | ![Safari](https://raw.github.com/alrra/browser-logos/master/src/safari/safari_48x48.png) | ![Opera](https://raw.github.com/alrra/browser-logos/master/src/opera/opera_48x48.png) | ![Edge](https://raw.github.com/alrra/browser-logos/master/src/edge/edge_48x48.png) |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Latest ✔                                                                                 | Latest ✔                                                                                    | Latest ✔                                                                                 | Latest ✔                                                                              | Latest ✔                                                                           |

## Installation

```bash
# using NPM
$ npm install --save cards-utils

# using Bun
$ bun add cards-utils
```

## Import

The package exposes named exports only and has no runtime dependencies.

```js
// ES Modules
import { Card, CardCollection, Deck, createStandardDeck } from 'cards-utils';

// Common JS
const { Card, CardCollection, Deck, createStandardDeck } = require('cards-utils');
```

Or import it through your HTML file using a CDN:

```html
<script src="https://cdn.jsdelivr.net/npm/cards-utils@latest/dist/cards-utils.min.js"></script>
```

The UMD build exposes a global `cardsUtils` object:

```js
const deck = cardsUtils.createStandardDeck();

console.log(deck.draw());
```

## Usage

The library models game-agnostic card primitives:

- `Card` — an individual card with generic `symbol`, `value`, metadata, optional physical `id`, and ownership.
- `CardCollection` — an ordered mutable collection usable as a deck, hand, pile, or zone.
- `Deck` — wraps a `CardCollection` and adds top-of-deck drawing, peeking, dealing, and factory reset.
- `presets` — ready-to-use factories for standard and regional card systems.

### Card

A card is defined by a generic `symbol` and `value`, with optional `id`, `name`, `category`, and custom `attributes`:

```js
import { Card } from 'cards-utils';

const card = new Card({
  symbol: 'creature',
  value: { attack: 3, defense: 2, health: 5 },
  id: 'goblin-1',
  name: 'Goblin',
  category: 'monster',
  attributes: { rarity: 'common', cost: 2 },
});

card.symbol; // 'creature'
card.value; // { attack: 3, defense: 2, health: 5 }
card.getAttribute('rarity'); // 'common'
card.hasAttribute('cost'); // true
```

Definitions are immutable. Plain data (primitives, arrays, plain objects, and `Date`) is defensively cloned; non-plain objects such as `Map`, `Set`, or class instances are retained by reference.

Card common operations:

| Operation                             | Description                                                     |
| ------------------------------------- | --------------------------------------------------------------- |
| `isEquivalentTo(other)`               | Compares logical definitions deeply, ignoring `id` and `owner`. |
| `isSameInstance(other)`               | Strict reference equality for physical identity.                |
| `assignOwner(owner)` / `clearOwner()` | Sets or removes card ownership.                                 |
| `isOwned()` / `isOwnedBy(owner)`      | Checks ownership state.                                         |
| `clone(options)`                      | Creates an independent card; drops `id`/`owner` by default.     |
| `toJSON()` / `Card.fromJSON(data)`    | Serializes and restores card definitions.                       |

### CardCollection

`CardCollection` stores cards with configurable duplicate handling, validation, ordering, and ownership:

```js
import { Card, CardCollection } from 'cards-utils';

const player = { id: 'p1', name: 'Alice' };
const hand = new CardCollection({
  owner: player,
  duplicatePolicy: 'reject-id',
  comparator: (left, right) => String(left.value).localeCompare(String(right.value)),
});

hand.add(new Card({ symbol: 'hearts', value: 'A' }));
hand.addMany([
  new Card({ symbol: 'spades', value: 'K' }),
  new Card({ symbol: 'clubs', value: '2' }),
]);

hand.size; // 3
hand.isEmpty; // false
hand.filter((card) => card.symbol === 'hearts'); // [Card]
hand.find((card) => card.value === 'K'); // Card
```

#### Duplicate policies

| Policy                            | Behavior                                                                           |
| --------------------------------- | ---------------------------------------------------------------------------------- |
| `'reject-id'`                     | Default. Rejects incoming cards whose defined `id` matches an existing card.       |
| `'allow'`                         | Allows physically distinct cards with equivalent definitions or ids.               |
| `'reject-equivalent'`             | Rejects cards considered equivalent by `areEquivalent` (default `isEquivalentTo`). |
| `(existing, incoming) => boolean` | Custom predicate returning `true` when the incoming card is a duplicate.           |

The same card instance is always rejected twice in one collection, and a card instance can belong to only one collection at a time. Use `transferTo(target, cards)` to move cards between collections.

#### Collection management

- `add`, `addMany`, `insert`, `insertMany` — atomic operations (validate before mutating).
- `remove`, `removeById`, `removeAt`, `removeWhere`, `discard`, `clear`.
- `get`, `first`, `last`, `toArray`, `forEach`, `map`, `filter`, `find`, `findById`, `has`, `hasId`, `some`, `every`.
- `canAdd`, `canAddMany`.
- `shuffle` — Fisher-Yates with an injectable `random` source.
- `sort` — stable merge sort using an explicit or configured comparator.
- `reverse`, `cut`, `groupBy`, `groupBySymbol`, `groupByValue`, `groupByCategory`. Structured symbols and values are grouped by content; `groupBy` compares keys by identity.
- Iteration callbacks see the cards present at the start, so they may add, remove, or transfer cards.
- `assignOwner`, `clearOwner`, `owner`.
- `clone`, `toJSON`.

### Deck

`Deck` delegates collection operations to a `CardCollection` and adds top-of-deck operations. Index `0` is the top/front of the deck.

```js
import { CardCollection, Deck, createStandardDeck } from 'cards-utils';

const deck = createStandardDeck();

deck.shuffle();

const top = deck.peek(); // does not remove
const drawn = deck.draw(3); // removes 3 cards from the top

const alice = new CardCollection({ owner: { id: 'p1', name: 'Alice' } });
const bob = new CardCollection({ owner: { id: 'p2', name: 'Bob' } });

deck.deal(5, [alice, bob]); // round-robin by default
deck.deal(5, [alice, bob], { strategy: 'block' }); // consecutive blocks
```

Dealing validates all recipients before mutating the deck. `CardReceiver` recipients must implement `canAddMany`, `addMany`, and `remove` so failed commits can be rolled back. `dealTo(recipient, count)` deals to a single recipient.

Deck-specific methods:

| Method                                       | Description                                                                               |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `draw()` / `draw(count)`                     | Draws one card or multiple cards from the top. Throws `RangeError` when empty or invalid. |
| `peek()` / `peek(count)`                     | Inspects the top card(s) without removing them.                                           |
| `deal(count, recipients, options)`           | Deals cards to reversible recipients using `'round-robin'` or `'block'`.                  |
| `dealTo(recipient, count, options)`          | Deals to one recipient.                                                                   |
| `reset()`                                    | Clears and rebuilds from the configured `factory`, if present.                            |
| `clone(options)` / `fromJSON(data, options)` | Copies or restores a deck.                                                                |

### Ownership and players

Ownership is generic (`TOwner`) and integrates with arbitrary application player objects. A collection with an `owner` claims cards added to it and releases its own cards when they are removed. `discard` clears ownership unconditionally; `transferTo` moves cards and updates ownership.

### Presets

Preset factories return fresh `Deck` instances with new `Card` objects on every call. All accept `PresetDeckOptions` — deck options excluding `cards` and `factory`, plus `customize?: (cards) => cards`.

| Preset id            | Factory                           | Composition                                             |
| -------------------- | --------------------------------- | ------------------------------------------------------- |
| `standard-52`        | `createStandardDeck()`            | 52 French-suited cards, no jokers                       |
| `standard-54-jokers` | `createStandardDeckWithJokers()`  | 52 French cards plus red and black jokers               |
| `truco-paulista`     | `createTrucoDeck('paulista')`     | 40 French-suited Truco cards (A, 2–7, Q, J, K)          |
| `truco-mineiro`      | `createTrucoDeck('mineiro')`      | 40 French-suited Truco cards (A, 2–7, Q, J, K)          |
| `truco-gaucho`       | `createTrucoDeck('gaucho')`       | 40 Spanish-suited Truco cards (1–7, sota, caballo, rey) |
| `spanish-40`         | `createSpanishDeck({ size: 40 })` | 40 Spanish-suited cards                                 |
| `spanish-48`         | `createSpanishDeck({ size: 48 })` | 48 Spanish-suited cards (adds 8 and 9)                  |
| `german-32`          | `createGermanDeck()`              | 32 German-suited Skat cards                             |
| `elfer-raus-80`      | `createElferRausDeck()`           | 80 cards, numbers 1–20 in four colors                   |
| `tarot-78`           | `createTarotDeck()`               | 22 major arcana + 56 minor arcana cards                 |
| `euchre-24`          | `createEuchreDeck()`              | 24 French-suited cards (9–A)                            |
| `pinochle-48`        | `createPinochleDeck()`            | 48 cards (two of each; configurable with `copies`)      |

Presets can be discovered and created through the registry:

```js
import { createDeckByPreset, getDeckPreset, listDeckPresets } from 'cards-utils';

const deck = createDeckByPreset('standard-52');
const info = getDeckPreset('standard-52'); // metadata or undefined
const all = listDeckPresets(); // metadata for all built-in presets
```

Consumers can register custom presets with `new DeckPresetRegistry()` or use the built-in `deckPresets`.

### Preset customization

```js
import { Card, createStandardDeck } from 'cards-utils';

const deck = createStandardDeck({
  customize: (cards) => [
    new Card({ symbol: 'hearts', value: 'A', name: 'Bonus ace' }),
    ...cards.slice(1),
  ],
});

deck.size; // 52
```

### Cloning and serialization

- `card.clone()` creates an independent card; `{ preserveId: true, preserveOwner: true }` retains physical id and ownership.
- `collection.clone()` / `deck.clone()` create independent collections/decks; `{ preserveId, preserveOwner }` controls retention of card ids and individual owners. Admission rules are kept but not re-run.
- If you extend `Card`, override `clone()` so collection and deck clones keep your subclass.
- `toJSON()` emits plain card definition snapshots; ownership and callbacks are runtime state and are not serialized. Definition values should be JSON-serializable if you rely on `JSON.stringify`.

### Error handling

Errors use the `cards-utils:` message prefix. Standard error classes are used:

- `TypeError` — invalid argument, option, card definition, or callback types.
- `RangeError` — invalid index, count, size, variant, or random value outside `[0, 1)`.
- `Error` — domain conflicts: duplicate policy violation, same-instance duplicate, cross-collection membership, rollback/rejection failures, and unknown/duplicate preset ids.

```js
import { Deck } from 'cards-utils';

try {
  new Deck().draw();
} catch (error) {
  // RangeError: cards-utils: cannot draw from an empty deck
}
```

## Development

```bash
bun install          # install dependencies and activate Husky hooks
bun run build        # build CJS, ESM, UMD, and type declarations into dist/
bun run type-check   # tsc --noEmit
bun run lint         # lint with ESLint
bun run lint:fix     # lint and auto-fix
bun run test         # Bun tests with LCOV coverage in tests/__coverage__/
bun run test:ci      # Bun tests without coverage
```

Git hooks validate commits with conventional commit messages and lint-staged, and run `type-check` and tests before push. Architecture and agent guidance live in [`AGENTS.md`](./AGENTS.md) and [`.agents/`](./.agents/README.md).

## TypeScript

The package ships with type definitions and exports its public types:

```ts
import {
  type AnyCard,
  type CardData,
  type CardGroup,
  type CardReceiver,
  type DealOptions,
  type DeckOptions,
  type DuplicatePolicy,
  type PresetDeckOptions,
  type StandardDeckCard,
  type TrucoVariant,
  Card,
  CardCollection,
  Deck,
  createStandardDeck,
} from 'cards-utils';
```

Annotate cards and collections when you mix them with typed decks, because `new Card()` infers wide types from variables:

```ts
import { type FrenchCard, Card, CardCollection, createStandardDeck } from 'cards-utils';

const ace: FrenchCard = new Card({ symbol: 'hearts', value: 'A' });
const hand = new CardCollection<FrenchCard>();

hand.add(ace);
createStandardDeck().dealTo(hand, 4);
hand.size; // 5
```

## License

MIT
