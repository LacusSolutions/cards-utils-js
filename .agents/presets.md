# Deck Presets

## Purpose and Architecture

Presets live exclusively in `src/presets.ts`. They demonstrate how to compose generic `Card` and `Deck` primitives for specific card systems without adding game rules to the core domain. Each preset is:

- A generator function producing fresh `Card` instances on every call.
- A public factory accepting `PresetDeckOptions<TCard>` and returning a new `Deck<TCard>` via `createPresetDeck`.
- Registered in the built-in `deckPresets` registry with metadata (`id`, `name`, `description`, `cardCount`).

`PresetDeckOptions` extends `DeckOptions` (minus `cards`/`factory`) with `customize?: (cards: TCard[]) => TCard[]`. The customizer receives a copy of the generated array and must return an array. The deck's internal factory reapplies the customizer on every `reset()`, producing fresh cards.

Every factory invocation returns independent card instances and deck state. Duplicate definitions are allowed where the composition requires them (for example, double Pinochle), because default duplicate policy is `'reject-id'` and presets do not assign physical ids.

## Built-in Presets and Compositions

### `standard-52` — Standard 52-card French deck (`createStandardDeck`)

- Suits: `spades`, `hearts`, `diamonds`, `clubs`
- Ranks: `A`, `2`–`10`, `J`, `Q`, `K`
- 4 × 13 = **52 cards**, no jokers.

### `standard-54-jokers` — Standard 54-card deck (`createStandardDeckWithJokers`)

- Standard 52 French cards plus:
  - `symbol: 'joker'`, `value: 'red'`, `name: 'Red Joker'`, `category: 'joker'`
  - `symbol: 'joker'`, `value: 'black'`, `name: 'Black Joker'`, `category: 'joker'`
- **54 cards**.

### Truco presets (`createTrucoDeck(variant, options?)`)

Variant is required and explicit; Paulista and Mineiro share the same deck composition (rules differ, composition does not). Gaúcho uses Spanish suits.

- `truco-paulista` / `truco-mineiro`:
  - French suits: `spades`, `hearts`, `diamonds`, `clubs`
  - Ranks: `A`, `2`, `3`, `4`, `5`, `6`, `7`, `Q`, `J`, `K`
  - 4 × 10 = **40 cards**.
- `truco-gaucho`:
  - Spanish suits: `oros`, `copas`, `espadas`, `bastos`
  - Ranks: `1`–`7`, `sota`, `caballo`, `rey`
  - 4 × 10 = **40 cards**.
- Invalid variant throws `RangeError`.

### Spanish presets (`createSpanishDeck(options?)`)

- Suits: `oros`, `copas`, `espadas`, `bastos`
- `size: 40` (default): ranks `1`–`7`, `sota`, `caballo`, `rey` → **40 cards**.
- `size: 48`: ranks `1`–`9`, `sota`, `caballo`, `rey` → **48 cards**.
- Registry exposes both explicit variants: `spanish-40` and `spanish-48`.
- Invalid size throws `RangeError`.

### `german-32` — German 32-card Skat deck (`createGermanDeck`)

- Suits: `eichel`, `laub`, `herz`, `schellen`
- Ranks: `7`, `8`, `9`, `10`, `unter`, `ober`, `koenig`, `ass`
- 4 × 8 = **32 cards**.

### `elfer-raus-80` — Elfer Raus deck (`createElferRausDeck`)

- Colors: `blue`, `green`, `red`, `orange`
- Numeric values: `1` through `20` (inclusive) as `number`
- 4 × 20 = **80 cards**.

### `tarot-78` — Tarot deck (`createTarotDeck`)

- Major arcana: 22 cards, `symbol: 'major'`, values `'0'` through `'21'` as strings, `category: 'major'` → **22 cards**.
- Minor arcana: suits `wands`, `cups`, `swords`, `pentacles`; ranks `ace`, `2`–`10`, `page`, `knight`, `queen`, `king`, `category: 'minor'` → 4 × 14 = **56 cards**.
- Total **78 cards**.

### `euchre-24` — Euchre deck (`createEuchreDeck`)

- French suits: `spades`, `hearts`, `diamonds`, `clubs`
- Ranks: `9`, `10`, `J`, `Q`, `K`, `A`
- 4 × 6 = **24 cards**.

### `pinochle-48` — Pinochle deck (`createPinochleDeck(options?)`)

- French suits: `spades`, `hearts`, `diamonds`, `clubs`
- Ranks: `A`, `10`, `K`, `Q`, `J`, `9`
- 24 distinct cards; the `copies` option accepts `1` or `2` (default `2`).
- Default **48 cards**, the standard Pinochle deck; each definition appears twice as distinct card instances (no physical ids, so default `'reject-id'` accepts them).
- Registry entry `pinochle-48` always has 48 cards. An invalid `copies` value throws `RangeError`.

## Registry Usage

```ts
import { createDeckByPreset, deckPresets, getDeckPreset, listDeckPresets } from 'cards-utils';

const deck = createDeckByPreset('standard-52');
const info = getDeckPreset('standard-52'); // metadata copy or undefined
const all = listDeckPresets(); // metadata copies
```

- `DeckPresetRegistry` supports `register(preset)`, `has(id)`, `get(id)`, `list()`, and `createDeck(id, options?)`.
- Duplicate ids and unknown ids throw `Error`; malformed preset definitions throw `TypeError`.
- Metadata getters return copies so registry state cannot be mutated externally.
- Consumers can create their own registry or register custom presets on their own `DeckPresetRegistry` instance. Custom presets have shape `{ id, name, description, cardCount, createDeck(options?) }`.

## Adding a New Preset — Checklist

1. Define specific exported card types for the new card system where useful.
2. Write a generator returning fresh `Card` instances. Do not reuse card instances or exported arrays across calls.
3. Add a public factory using `createPresetDeck(generate, options)` so deck options and `customize` work consistently.
4. Make regional/historical variants explicit options or separate factory calls/registry ids; never silently pick a variant when compositions differ.
5. Register the preset (or each variant) in `deckPresets` with accurate `id`, `name`, `description`, and `cardCount`.
6. Do not implement gameplay rules; keep presets to card composition and deck creation.
7. Add tests in `tests/presets.test.ts` covering:
   - exact card count;
   - suits/symbols and ranks/values;
   - expected duplicates/variants;
   - independence between two factory calls;
   - `customize` and `reset`;
   - invalid options/variants and registry metadata/creation.
8. Update this document and `.agents/decisions.md` if the preset model changes.
