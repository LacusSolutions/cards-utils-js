import { type AnyCard, Card } from './card';
import { Deck, type DeckOptions } from './deck';
import { isInteger, isNonEmptyString, isObject } from './utils';

/**
 * Options for creating a preset deck.
 */
export type PresetDeckOptions<TCard extends AnyCard = AnyCard> = Omit<
  DeckOptions<TCard>,
  'cards' | 'factory'
> & {
  /**
   * Transforms the generated cards before the deck is constructed.
   */
  customize?: (cards: TCard[]) => TCard[];
};

/**
 * Metadata and factory contract for a deck preset.
 */
export interface DeckPreset<TCard extends AnyCard = AnyCard> {
  /**
   * Number of cards produced by default.
   */
  readonly cardCount: number;
  /**
   * Creates an independent deck for this preset.
   *
   * @param options Preset deck options.
   * @returns A new deck instance.
   */
  createDeck(options?: PresetDeckOptions<TCard>): Deck<TCard>;
  /**
   * Description of the deck composition.
   */
  readonly description: string;
  /**
   * Stable preset identifier.
   */
  readonly id: string;
  /**
   * Human-readable preset name.
   */
  readonly name: string;
}

/**
 * Read-only metadata returned by the preset registry.
 */
export interface DeckPresetInfo {
  readonly cardCount: number;
  readonly description: string;
  readonly id: string;
  readonly name: string;
}

interface RegisteredPreset {
  factory: (options?: PresetDeckOptions<AnyCard>) => Deck<AnyCard>;
  info: DeckPresetInfo;
}

/**
 * Builds a preset deck from a card generator and optional customization.
 *
 * @param generate Function producing fresh cards on each call.
 * @param options Preset options.
 * @returns A new deck.
 */
function createPresetDeck<TCard extends AnyCard>(
  generate: () => TCard[],
  options: PresetDeckOptions<TCard> = {},
): Deck<TCard> {
  if (!isObject(options) || Array.isArray(options)) {
    throw new TypeError('cards-utils: preset options must be an object');
  }

  const customize = options.customize;

  if (customize !== undefined && typeof customize !== 'function') {
    throw new TypeError('cards-utils: customize option must be a function');
  }

  const applyCustomize = (cards: TCard[]): TCard[] => {
    if (customize === undefined) {
      return cards;
    }

    const customized = customize(cards.slice());

    if (!Array.isArray(customized)) {
      throw new TypeError('cards-utils: customize must return an array of cards');
    }

    return customized;
  };

  const deckOptions: DeckOptions<TCard> = {
    cards: applyCustomize(generate()),
    factory: () => applyCustomize(generate()),
    owner: options.owner,
    duplicatePolicy: options.duplicatePolicy,
    areEquivalent: options.areEquivalent,
    comparator: options.comparator,
    random: options.random,
    validator: options.validator,
  };

  return new Deck<TCard>(deckOptions);
}

/**
 * French playing card suits used by standard decks.
 */
export type FrenchSuit = 'clubs' | 'diamonds' | 'hearts' | 'spades';

/**
 * French playing card ranks.
 */
export type FrenchRank =
  '10' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'A' | 'J' | 'K' | 'Q';

/**
 * A card from a standard French-suited deck.
 */
export type FrenchCard = Card<FrenchSuit, FrenchRank>;

/**
 * Joker colors in a 54-card deck.
 */
export type StandardJokerValue = 'black' | 'red';

/**
 * Symbols used by a French deck including jokers.
 */
export type StandardDeckSymbol = 'joker' | FrenchSuit;

/**
 * Values used by a French deck including jokers.
 */
export type StandardDeckValue = FrenchRank | StandardJokerValue;

/**
 * A card from a 54-card French deck.
 */
export type StandardDeckCard = Card<StandardDeckSymbol, StandardDeckValue>;

const FRENCH_SUITS: readonly FrenchSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

const FRENCH_RANKS: readonly FrenchRank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
];

function generateFrench52(): FrenchCard[] {
  const cards: FrenchCard[] = [];

  for (const suit of FRENCH_SUITS) {
    for (const rank of FRENCH_RANKS) {
      cards.push(new Card<FrenchSuit, FrenchRank>({ symbol: suit, value: rank }));
    }
  }

  return cards;
}

/**
 * Creates a standard 52-card French-suited deck without jokers.
 *
 * @param options Preset options.
 * @returns A new 52-card deck.
 */
export function createStandardDeck(options: PresetDeckOptions<FrenchCard> = {}): Deck<FrenchCard> {
  return createPresetDeck(generateFrench52, options);
}

function generateFrench54(): StandardDeckCard[] {
  const cards: StandardDeckCard[] = [];

  for (const suit of FRENCH_SUITS) {
    for (const rank of FRENCH_RANKS) {
      cards.push(
        new Card<StandardDeckSymbol, StandardDeckValue>({
          symbol: suit,
          value: rank,
        }),
      );
    }
  }

  cards.push(
    new Card<StandardDeckSymbol, StandardDeckValue>({
      symbol: 'joker',
      value: 'red',
      name: 'Red Joker',
      category: 'joker',
    }),
  );
  cards.push(
    new Card<StandardDeckSymbol, StandardDeckValue>({
      symbol: 'joker',
      value: 'black',
      name: 'Black Joker',
      category: 'joker',
    }),
  );

  return cards;
}

/**
 * Creates a standard 54-card French-suited deck with two jokers.
 *
 * @param options Preset options.
 * @returns A new 54-card deck.
 */
export function createStandardDeckWithJokers(
  options: PresetDeckOptions<StandardDeckCard> = {},
): Deck<StandardDeckCard> {
  return createPresetDeck(generateFrench54, options);
}

/**
 * Spanish card suits.
 */
export type SpanishSuit = 'bastos' | 'copas' | 'espadas' | 'oros';

/**
 * Spanish card ranks, including the 40-card and 48-card variants.
 */
export type SpanishRank =
  '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'caballo' | 'rey' | 'sota';

/**
 * A card from a Spanish-suited deck.
 */
export type SpanishCard = Card<SpanishSuit, SpanishRank>;

/**
 * Supported Spanish deck sizes.
 */
export type SpanishDeckSize = 40 | 48;

/**
 * Options for creating a Spanish deck.
 */
export type SpanishDeckOptions = {
  /**
   * Deck size. Defaults to `40`.
   */
  size?: SpanishDeckSize;
} & PresetDeckOptions<SpanishCard>;

const SPANISH_SUITS: readonly SpanishSuit[] = ['oros', 'copas', 'espadas', 'bastos'];

function generateSpanish(size: SpanishDeckSize): SpanishCard[] {
  const ranks: SpanishRank[] = ['1', '2', '3', '4', '5', '6', '7'];

  if (size === 48) {
    ranks.push('8', '9');
  }

  ranks.push('sota', 'caballo', 'rey');

  const cards: SpanishCard[] = [];

  for (const suit of SPANISH_SUITS) {
    for (const rank of ranks) {
      cards.push(new Card<SpanishSuit, SpanishRank>({ symbol: suit, value: rank }));
    }
  }

  return cards;
}

/**
 * Creates a Spanish-suited deck with 40 or 48 cards.
 *
 * @param options Preset options, including `size`.
 * @returns A new Spanish deck.
 */
export function createSpanishDeck(options: SpanishDeckOptions = {}): Deck<SpanishCard> {
  if (!isObject(options) || Array.isArray(options)) {
    throw new TypeError('cards-utils: preset options must be an object');
  }

  const size = options.size === undefined ? 40 : options.size;

  if (size !== 40 && size !== 48) {
    throw new RangeError('cards-utils: Spanish deck size must be 40 or 48');
  }

  return createPresetDeck(() => generateSpanish(size), options);
}

/**
 * Brazilian Truco regional deck variants.
 */
export type TrucoVariant = 'gaucho' | 'mineiro' | 'paulista';

/**
 * French-suited Truco ranks used by Paulista and Mineiro variants.
 */
export type TrucoFrenchRank = '2' | '3' | '4' | '5' | '6' | '7' | 'A' | 'J' | 'K' | 'Q';

/**
 * Spanish-suited Truco ranks used by the Gaúcho variant.
 */
export type TrucoSpanishRank = '1' | '2' | '3' | '4' | '5' | '6' | '7' | 'caballo' | 'rey' | 'sota';

/**
 * Symbols used by all Truco variants.
 */
export type TrucoCardSymbol = FrenchSuit | SpanishSuit;

/**
 * Values used by all Truco variants.
 */
export type TrucoCardValue = TrucoFrenchRank | TrucoSpanishRank;

/**
 * A card from a Truco deck.
 */
export type TrucoCard = Card<TrucoCardSymbol, TrucoCardValue>;

const TRUCO_FRENCH_RANKS: readonly TrucoFrenchRank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  'Q',
  'J',
  'K',
];

const TRUCO_SPANISH_RANKS: readonly TrucoSpanishRank[] = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  'sota',
  'caballo',
  'rey',
];

function generateTruco(variant: TrucoVariant): TrucoCard[] {
  const cards: TrucoCard[] = [];

  if (variant === 'gaucho') {
    for (const suit of SPANISH_SUITS) {
      for (const rank of TRUCO_SPANISH_RANKS) {
        cards.push(
          new Card<TrucoCardSymbol, TrucoCardValue>({
            symbol: suit,
            value: rank,
          }),
        );
      }
    }

    return cards;
  }

  for (const suit of FRENCH_SUITS) {
    for (const rank of TRUCO_FRENCH_RANKS) {
      cards.push(
        new Card<TrucoCardSymbol, TrucoCardValue>({
          symbol: suit,
          value: rank,
        }),
      );
    }
  }

  return cards;
}

/**
 * Creates a 40-card Truco deck for an explicit regional variant.
 *
 * @param variant Regional variant.
 * @param options Preset options.
 * @returns A new Truco deck.
 */
export function createTrucoDeck(
  variant: TrucoVariant,
  options: PresetDeckOptions<TrucoCard> = {},
): Deck<TrucoCard> {
  if (variant !== 'paulista' && variant !== 'mineiro' && variant !== 'gaucho') {
    throw new RangeError('cards-utils: Truco variant must be "paulista", "mineiro", or "gaucho"');
  }

  return createPresetDeck(() => generateTruco(variant), options);
}

/**
 * German-suited cards used by Skat decks.
 */
export type GermanSuit = 'eichel' | 'herz' | 'laub' | 'schellen';

/**
 * German Skat ranks.
 */
export type GermanRank = '10' | '7' | '8' | '9' | 'ass' | 'koenig' | 'ober' | 'unter';

/**
 * A card from a German-suited Skat deck.
 */
export type GermanCard = Card<GermanSuit, GermanRank>;

const GERMAN_SUITS: readonly GermanSuit[] = ['eichel', 'laub', 'herz', 'schellen'];

const GERMAN_RANKS: readonly GermanRank[] = ['7', '8', '9', '10', 'unter', 'ober', 'koenig', 'ass'];

function generateGerman(): GermanCard[] {
  const cards: GermanCard[] = [];

  for (const suit of GERMAN_SUITS) {
    for (const rank of GERMAN_RANKS) {
      cards.push(new Card<GermanSuit, GermanRank>({ symbol: suit, value: rank }));
    }
  }

  return cards;
}

/**
 * Creates a 32-card German-suited Skat deck.
 *
 * @param options Preset options.
 * @returns A new German deck.
 */
export function createGermanDeck(options: PresetDeckOptions<GermanCard> = {}): Deck<GermanCard> {
  return createPresetDeck(generateGerman, options);
}

/**
 * Elfer Raus card colors.
 */
export type ElferRausColor = 'blue' | 'green' | 'orange' | 'red';

/**
 * An Elfer Raus card with a numeric value from 1 through 20.
 */
export type ElferRausCard = Card<ElferRausColor, number>;

const ELFER_RAUS_COLORS: readonly ElferRausColor[] = ['blue', 'green', 'red', 'orange'];

function generateElferRaus(): ElferRausCard[] {
  const cards: ElferRausCard[] = [];

  for (const color of ELFER_RAUS_COLORS) {
    for (let value = 1; value <= 20; value += 1) {
      cards.push(new Card<ElferRausColor, number>({ symbol: color, value }));
    }
  }

  return cards;
}

/**
 * Creates an 80-card Elfer Raus deck with numbers 1 through 20 in four colors.
 *
 * @param options Preset options.
 * @returns A new Elfer Raus deck.
 */
export function createElferRausDeck(
  options: PresetDeckOptions<ElferRausCard> = {},
): Deck<ElferRausCard> {
  return createPresetDeck(generateElferRaus, options);
}

/**
 * Tarot minor arcana suits.
 */
export type TarotSuit = 'cups' | 'pentacles' | 'swords' | 'wands';

/**
 * Tarot major arcana symbol.
 */
export type TarotMajorSymbol = 'major';

/**
 * Tarot minor arcana ranks.
 */
export type TarotRank =
  | '10'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'ace'
  | 'king'
  | 'knight'
  | 'page'
  | 'queen';

/**
 * Tarot major arcana numeric values.
 */
export type TarotMajorValue =
  | '0'
  | '1'
  | '10'
  | '11'
  | '12'
  | '13'
  | '14'
  | '15'
  | '16'
  | '17'
  | '18'
  | '19'
  | '2'
  | '20'
  | '21'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9';

/**
 * A card from a 78-card Tarot deck.
 */
export type TarotCard = Card<TarotMajorSymbol | TarotSuit, TarotMajorValue | TarotRank>;

const TAROT_SUITS: readonly TarotSuit[] = ['wands', 'cups', 'swords', 'pentacles'];

const TAROT_RANKS: readonly TarotRank[] = [
  'ace',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'page',
  'knight',
  'queen',
  'king',
];

function generateTarot(): TarotCard[] {
  const cards: TarotCard[] = [];

  for (let value = 0; value <= 21; value += 1) {
    cards.push(
      new Card<TarotMajorSymbol | TarotSuit, TarotMajorValue | TarotRank>({
        symbol: 'major',
        value: String(value) as TarotMajorValue,
        category: 'major',
      }),
    );
  }

  for (const suit of TAROT_SUITS) {
    for (const rank of TAROT_RANKS) {
      cards.push(
        new Card<TarotMajorSymbol | TarotSuit, TarotMajorValue | TarotRank>({
          symbol: suit,
          value: rank,
          category: 'minor',
        }),
      );
    }
  }

  return cards;
}

/**
 * Creates a 78-card Tarot deck with 22 major and 56 minor arcana cards.
 *
 * @param options Preset options.
 * @returns A new Tarot deck.
 */
export function createTarotDeck(options: PresetDeckOptions<TarotCard> = {}): Deck<TarotCard> {
  return createPresetDeck(generateTarot, options);
}

/**
 * Euchre card ranks.
 */
export type EuchreRank = '10' | '9' | 'A' | 'J' | 'K' | 'Q';

/**
 * A card from a 24-card Euchre deck.
 */
export type EuchreCard = Card<FrenchSuit, EuchreRank>;

const EUCHRE_RANKS: readonly EuchreRank[] = ['9', '10', 'J', 'Q', 'K', 'A'];

function generateEuchre(): EuchreCard[] {
  const cards: EuchreCard[] = [];

  for (const suit of FRENCH_SUITS) {
    for (const rank of EUCHRE_RANKS) {
      cards.push(new Card<FrenchSuit, EuchreRank>({ symbol: suit, value: rank }));
    }
  }

  return cards;
}

/**
 * Creates a 24-card French-suited Euchre deck.
 *
 * @param options Preset options.
 * @returns A new Euchre deck.
 */
export function createEuchreDeck(options: PresetDeckOptions<EuchreCard> = {}): Deck<EuchreCard> {
  return createPresetDeck(generateEuchre, options);
}

/**
 * Pinochle card ranks.
 */
export type PinochleRank = '10' | '9' | 'A' | 'J' | 'K' | 'Q';

/**
 * A card from a Pinochle deck.
 */
export type PinochleCard = Card<FrenchSuit, PinochleRank>;

/**
 * Options for creating a Pinochle deck.
 */
export type PinochleDeckOptions = {
  /**
   * Number of standard 24-card Pinochle packs. Defaults to `2` (48 cards).
   */
  decks?: 1 | 2;
} & PresetDeckOptions<PinochleCard>;

const PINOCHLE_RANKS: readonly PinochleRank[] = ['A', '10', 'K', 'Q', 'J', '9'];

function generatePinochle(decks: 1 | 2): PinochleCard[] {
  const cards: PinochleCard[] = [];

  for (let deckIndex = 0; deckIndex < decks; deckIndex += 1) {
    for (const suit of FRENCH_SUITS) {
      for (const rank of PINOCHLE_RANKS) {
        cards.push(
          new Card<FrenchSuit, PinochleRank>({
            symbol: suit,
            value: rank,
          }),
        );
      }
    }
  }

  return cards;
}

/**
 * Creates a Pinochle deck with one or two 24-card packs.
 *
 * @param options Preset options, including `decks`.
 * @returns A new Pinochle deck.
 */
export function createPinochleDeck(options: PinochleDeckOptions = {}): Deck<PinochleCard> {
  if (!isObject(options) || Array.isArray(options)) {
    throw new TypeError('cards-utils: preset options must be an object');
  }

  const decks = options.decks === undefined ? 2 : options.decks;

  if (decks !== 1 && decks !== 2) {
    throw new RangeError('cards-utils: Pinochle deck count must be 1 or 2');
  }

  return createPresetDeck(() => generatePinochle(decks), options);
}

/**
 * Runtime registry of predefined deck configurations.
 */
export class DeckPresetRegistry {
  private readonly _entries: RegisteredPreset[] = [];

  /**
   * Registers a preset under its identifier.
   *
   * @param preset Preset definition.
   * @returns This registry for chaining.
   */
  public register<TCard extends AnyCard>(preset: DeckPreset<TCard>): this {
    if (!isObject(preset)) {
      throw new TypeError('cards-utils: preset must be an object');
    }

    if (!isNonEmptyString(preset.id)) {
      throw new TypeError('cards-utils: preset id must be a non-empty string');
    }

    if (typeof preset.name !== 'string' || typeof preset.description !== 'string') {
      throw new TypeError('cards-utils: preset name and description must be strings');
    }

    if (!isInteger(preset.cardCount) || preset.cardCount < 0) {
      throw new TypeError('cards-utils: preset cardCount must be a non-negative integer');
    }

    if (typeof preset.createDeck !== 'function') {
      throw new TypeError('cards-utils: preset createDeck must be a function');
    }

    if (this.has(preset.id)) {
      throw new Error(`cards-utils: deck preset "${preset.id}" is already registered`);
    }

    const info: DeckPresetInfo = {
      id: preset.id,
      name: preset.name,
      description: preset.description,
      cardCount: preset.cardCount,
    };

    this._entries.push({
      info,
      factory: (options?: PresetDeckOptions<AnyCard>): Deck<AnyCard> =>
        preset.createDeck(options as PresetDeckOptions<TCard>) as unknown as Deck<AnyCard>,
    });

    return this;
  }

  /**
   * Checks whether a preset identifier is registered.
   *
   * @param id Preset identifier.
   * @returns Whether the preset exists.
   */
  public has(id: string): boolean {
    return this._find(id) !== undefined;
  }

  /**
   * Returns metadata for a registered preset.
   *
   * @param id Preset identifier.
   * @returns A copy of the preset metadata or `undefined`.
   */
  public get(id: string): DeckPresetInfo | undefined {
    const entry = this._find(id);

    if (entry === undefined) {
      return undefined;
    }

    return this._copyInfo(entry.info);
  }

  /**
   * Lists metadata for all registered presets.
   *
   * @returns New array of preset metadata copies.
   */
  public list(): DeckPresetInfo[] {
    const result: DeckPresetInfo[] = [];

    for (const entry of this._entries) {
      result.push(this._copyInfo(entry.info));
    }

    return result;
  }

  /**
   * Creates a deck from a registered preset.
   *
   * @param id Preset identifier.
   * @param options Preset options.
   * @returns A new deck.
   */
  public createDeck<TCard extends AnyCard = AnyCard>(
    id: string,
    options?: PresetDeckOptions<TCard>,
  ): Deck<TCard> {
    if (!isNonEmptyString(id)) {
      throw new TypeError('cards-utils: preset id must be a non-empty string');
    }

    if (options !== undefined && (!isObject(options) || Array.isArray(options))) {
      throw new TypeError('cards-utils: preset options must be an object');
    }

    const entry = this._find(id);

    if (entry === undefined) {
      throw new Error(`cards-utils: unknown deck preset "${id}"`);
    }

    return entry.factory(options as PresetDeckOptions<AnyCard>) as unknown as Deck<TCard>;
  }

  /**
   * Finds an entry by identifier.
   *
   * @param id Preset identifier.
   * @returns Entry or `undefined`.
   */
  private _find(id: string): RegisteredPreset | undefined {
    for (const entry of this._entries) {
      if (entry.info.id === id) {
        return entry;
      }
    }

    return undefined;
  }

  /**
   * Copies preset metadata to avoid exposing internal references.
   *
   * @param info Preset metadata.
   * @returns A new metadata object.
   */
  private _copyInfo(info: DeckPresetInfo): DeckPresetInfo {
    return {
      id: info.id,
      name: info.name,
      description: info.description,
      cardCount: info.cardCount,
    };
  }
}

function makePreset<TCard extends AnyCard>(
  id: string,
  name: string,
  description: string,
  cardCount: number,
  createDeck: (options?: PresetDeckOptions<TCard>) => Deck<TCard>,
): DeckPreset<TCard> {
  return { id, name, description, cardCount, createDeck };
}

/**
 * Registry containing the built-in deck presets.
 */
export const deckPresets = new DeckPresetRegistry()
  .register(
    makePreset<FrenchCard>(
      'standard-52',
      'Standard 52-card French deck',
      '52 French-suited cards across four suits and thirteen ranks, without jokers.',
      52,
      createStandardDeck,
    ),
  )
  .register(
    makePreset<StandardDeckCard>(
      'standard-54-jokers',
      'Standard 54-card deck with jokers',
      'Standard 52-card French deck plus red and black jokers.',
      54,
      createStandardDeckWithJokers,
    ),
  )
  .register(
    makePreset<TrucoCard>(
      'truco-paulista',
      'Truco Paulista / Mineiro deck',
      '40 French-suited cards with ranks A, 2-7, Q, J, K used in Paulista and Mineiro Truco.',
      40,
      (options) => createTrucoDeck('paulista', options),
    ),
  )
  .register(
    makePreset<TrucoCard>(
      'truco-mineiro',
      'Truco Mineiro deck',
      '40 French-suited cards with ranks A, 2-7, Q, J, K used in Mineiro Truco.',
      40,
      (options) => createTrucoDeck('mineiro', options),
    ),
  )
  .register(
    makePreset<TrucoCard>(
      'truco-gaucho',
      'Truco Gaúcho deck',
      '40 Spanish-suited cards with ranks 1-7, sota, caballo, rey used in Gaúcho Truco.',
      40,
      (options) => createTrucoDeck('gaucho', options),
    ),
  )
  .register(
    makePreset<SpanishCard>(
      'spanish-40',
      'Spanish 40-card deck',
      '40 Spanish-suited cards with ranks 1-7, sota, caballo, rey.',
      40,
      (options) => {
        const presetOptions: SpanishDeckOptions = {
          owner: options?.owner,
          duplicatePolicy: options?.duplicatePolicy,
          areEquivalent: options?.areEquivalent,
          comparator: options?.comparator,
          random: options?.random,
          validator: options?.validator,
          customize: options?.customize,
          size: 40,
        };

        return createSpanishDeck(presetOptions);
      },
    ),
  )
  .register(
    makePreset<SpanishCard>(
      'spanish-48',
      'Spanish 48-card deck',
      '48 Spanish-suited cards with ranks 1-9, sota, caballo, rey.',
      48,
      (options) => {
        const presetOptions: SpanishDeckOptions = {
          owner: options?.owner,
          duplicatePolicy: options?.duplicatePolicy,
          areEquivalent: options?.areEquivalent,
          comparator: options?.comparator,
          random: options?.random,
          validator: options?.validator,
          customize: options?.customize,
          size: 48,
        };

        return createSpanishDeck(presetOptions);
      },
    ),
  )
  .register(
    makePreset<GermanCard>(
      'german-32',
      'German 32-card Skat deck',
      '32 German-suited cards across eichel, laub, herz and schellen with Skat ranks.',
      32,
      createGermanDeck,
    ),
  )
  .register(
    makePreset<ElferRausCard>(
      'elfer-raus-80',
      'Elfer Raus deck',
      '80 cards numbered 1-20 in blue, green, red and orange.',
      80,
      createElferRausDeck,
    ),
  )
  .register(
    makePreset<TarotCard>(
      'tarot-78',
      'Tarot 78-card deck',
      '22 major arcana cards and 56 minor arcana cards across four suits.',
      78,
      createTarotDeck,
    ),
  )
  .register(
    makePreset<EuchreCard>(
      'euchre-24',
      'Euchre 24-card deck',
      '24 French-suited cards with ranks 9, 10, J, Q, K and A.',
      24,
      createEuchreDeck,
    ),
  )
  .register(
    makePreset<PinochleCard>(
      'pinochle-48',
      'Pinochle 48-card deck',
      'Two 24-card Pinochle packs with ranks A, 10, K, Q, J and 9 in four suits.',
      48,
      createPinochleDeck,
    ),
  );

/**
 * Creates a deck by preset identifier.
 *
 * @param id Preset identifier.
 * @param options Preset options.
 * @returns A new deck.
 */
export function createDeckByPreset<TCard extends AnyCard = AnyCard>(
  id: string,
  options?: PresetDeckOptions<TCard>,
): Deck<TCard> {
  return deckPresets.createDeck<TCard>(id, options);
}

/**
 * Gets metadata for a registered preset.
 *
 * @param id Preset identifier.
 * @returns Preset metadata or `undefined`.
 */
export function getDeckPreset(id: string): DeckPresetInfo | undefined {
  return deckPresets.get(id);
}

/**
 * Lists metadata for all built-in presets.
 *
 * @returns Array of preset metadata.
 */
export function listDeckPresets(): DeckPresetInfo[] {
  return deckPresets.list();
}
