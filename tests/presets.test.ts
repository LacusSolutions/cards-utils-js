import { describe, expect, it } from 'bun:test';

import { type AnyCard, Card } from '../src/card';
import { Deck } from '../src/deck';
import {
  createDeckByPreset,
  createElferRausDeck,
  createEuchreDeck,
  createGermanDeck,
  createPinochleDeck,
  createSpanishDeck,
  createStandardDeck,
  createStandardDeckWithJokers,
  createTarotDeck,
  createTrucoDeck,
  DeckPresetRegistry,
  deckPresets,
  type FrenchCard,
  type FrenchRank,
  type FrenchSuit,
  getDeckPreset,
  listDeckPresets,
  type PinochleDeckOptions,
  type PresetDeckOptions,
  type SpanishDeckOptions,
} from '../src/presets';

function values(deck: Deck<Card>): unknown[] {
  return deck.toArray().map((card) => card.value);
}

function unique<T>(items: T[]): T[] {
  const result: T[] = [];

  for (const item of items) {
    if (result.indexOf(item) === -1) {
      result.push(item);
    }
  }

  return result;
}

describe('Deck presets', () => {
  describe('when creating standard decks', () => {
    it('creates a 52-card French deck with four suits and thirteen ranks', () => {
      const deck = createStandardDeck();

      expect(deck.size).toBe(52);
      expect(deck.duplicatePolicy).toBe('reject-id');
      expect(unique(deck.map((card) => card.symbol))).toEqual([
        'spades',
        'hearts',
        'diamonds',
        'clubs',
      ]);
      expect(unique(deck.map((card) => card.value))).toEqual([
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
      ]);
      expect(deck.some((card) => (card.symbol as string) === 'joker')).toBe(false);
    });

    it('creates a 54-card deck with two distinct jokers', () => {
      const deck = createStandardDeckWithJokers();
      const jokers = deck.filter((card) => card.symbol === 'joker');

      expect(deck.size).toBe(54);
      expect(jokers.map((card) => card.value)).toEqual(['red', 'black']);
      expect(jokers.map((card) => card.category)).toEqual(['joker', 'joker']);
      expect(jokers.map((card) => card.name)).toEqual(['Red Joker', 'Black Joker']);
    });

    it('returns independent card instances on each call', () => {
      const first = createStandardDeck();
      const second = createStandardDeck();

      expect(first.get(0)).not.toBe(second.get(0));
      expect(first.get(0).isEquivalentTo(second.get(0))).toBe(true);
      first.draw();
      expect(second.size).toBe(52);
    });

    it('allows consumers to customize generated decks', () => {
      const deck = createStandardDeck({
        customize: (cards) =>
          [
            new Card<FrenchSuit, FrenchRank>({
              symbol: 'hearts',
              value: 'A',
              name: 'Extra ace',
            }),
          ].concat(cards.slice(1)),
      });
      const firstCard = deck.get(0);

      expect(deck.size).toBe(52);
      expect(firstCard.name).toBe('Extra ace');

      deck.reset();
      expect(deck.size).toBe(52);
      expect(deck.get(0)).not.toBe(firstCard);
      expect(deck.get(0).name).toBe('Extra ace');
    });

    it('rejects invalid preset options and customizers', () => {
      expect(() => createStandardDeck(null as unknown as PresetDeckOptions<FrenchCard>)).toThrow(
        TypeError,
      );
      expect(() =>
        createStandardDeck({ customize: 'nope' as unknown as () => FrenchCard[] }),
      ).toThrow(TypeError);
      expect(() =>
        createStandardDeck({ customize: () => 'nope' as unknown as FrenchCard[] }),
      ).toThrow(TypeError);
      expect(() =>
        createStandardDeck({ duplicatePolicy: 'invalid' as unknown as 'allow' }),
      ).toThrow(TypeError);
      expect(() => createStandardDeck({ validator: (card) => card.value !== 'A' })).toThrow(Error);
    });
  });

  describe('when creating Truco decks', () => {
    it('creates 40 French-suited cards for Paulista and Mineiro variants', () => {
      for (const variant of ['paulista', 'mineiro'] as const) {
        const deck = createTrucoDeck(variant);

        expect(deck.size).toBe(40);
        expect(unique(deck.map((card) => card.symbol))).toEqual([
          'spades',
          'hearts',
          'diamonds',
          'clubs',
        ]);
        expect(unique(deck.map((card) => card.value))).toEqual([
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
        ]);
      }
    });

    it('creates 40 Spanish-suited cards for the Gaúcho variant', () => {
      const deck = createTrucoDeck('gaucho');

      expect(deck.size).toBe(40);
      expect(unique(deck.map((card) => card.symbol))).toEqual([
        'oros',
        'copas',
        'espadas',
        'bastos',
      ]);
      expect(unique(deck.map((card) => card.value))).toEqual([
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
      ]);
    });

    it('requires an explicit valid variant', () => {
      expect(() => createTrucoDeck('unknown' as unknown as 'paulista')).toThrow(RangeError);
    });
  });

  describe('when creating Spanish decks', () => {
    it('defaults to 40 cards and supports the 48-card configuration', () => {
      const forty = createSpanishDeck();
      const fortyEight = createSpanishDeck({ size: 48 });

      expect(forty.size).toBe(40);
      expect(values(forty as unknown as Deck<Card>)).not.toContain('8');
      expect(fortyEight.size).toBe(48);
      expect(values(fortyEight as unknown as Deck<Card>)).toContain('8');
      expect(values(fortyEight as unknown as Deck<Card>)).toContain('9');
      expect(unique(fortyEight.map((card) => card.value))).toEqual([
        '1',
        '2',
        '3',
        '4',
        '5',
        '6',
        '7',
        '8',
        '9',
        'sota',
        'caballo',
        'rey',
      ]);
    });

    it('rejects invalid sizes and options', () => {
      expect(() => createSpanishDeck({ size: 50 as unknown as 40 })).toThrow(RangeError);
      expect(() => createSpanishDeck(null as unknown as SpanishDeckOptions)).toThrow(TypeError);
    });
  });

  describe('when creating regional and international decks', () => {
    it('creates a 32-card German-suited Skat deck', () => {
      const deck = createGermanDeck();

      expect(deck.size).toBe(32);
      expect(unique(deck.map((card) => card.symbol))).toEqual([
        'eichel',
        'laub',
        'herz',
        'schellen',
      ]);
      expect(unique(deck.map((card) => card.value))).toEqual([
        '7',
        '8',
        '9',
        '10',
        'unter',
        'ober',
        'koenig',
        'ass',
      ]);
    });

    it('creates an 80-card Elfer Raus deck with numeric values', () => {
      const deck = createElferRausDeck();

      expect(deck.size).toBe(80);
      expect(unique(deck.map((card) => card.symbol))).toEqual(['blue', 'green', 'red', 'orange']);
      expect(unique(deck.map((card) => card.value))).toEqual(
        Array.from({ length: 20 }, (_, index) => index + 1),
      );
    });

    it('creates a 78-card Tarot deck with major and minor arcana', () => {
      const deck = createTarotDeck();
      const major = deck.filter((card) => card.category === 'major');
      const minor = deck.filter((card) => card.category === 'minor');

      expect(deck.size).toBe(78);
      expect(major.length).toBe(22);
      expect(minor.length).toBe(56);
      expect(major[0].symbol).toBe('major');
      expect(major[0].value).toBe('0');
      expect(major[21].value).toBe('21');
      expect(unique(minor.map((card) => card.symbol))).toEqual([
        'wands',
        'cups',
        'swords',
        'pentacles',
      ]);
    });

    it('creates a 24-card Euchre deck', () => {
      const deck = createEuchreDeck();

      expect(deck.size).toBe(24);
      expect(unique(deck.map((card) => card.value))).toEqual(['9', '10', 'J', 'Q', 'K', 'A']);
    });

    it('creates a 48-card Pinochle deck and allows a single copy of each card', () => {
      const deck = createPinochleDeck();
      const single = createPinochleDeck({ copies: 1 });

      expect(deck.size).toBe(48);
      expect(single.size).toBe(24);
      expect(deck.filter((card) => card.symbol === 'hearts' && card.value === 'A').length).toBe(2);
      expect(unique(deck.map((card) => card.value))).toEqual(['A', '10', 'K', 'Q', 'J', '9']);

      expect(() => createPinochleDeck({ copies: 3 as unknown as 1 })).toThrow(RangeError);
      expect(() => createPinochleDeck(null as unknown as PinochleDeckOptions)).toThrow(TypeError);
    });

    it('rejects an equivalent-duplicate policy when the preset contains duplicates', () => {
      expect(() => createPinochleDeck({ duplicatePolicy: 'reject-equivalent' })).toThrow(Error);
    });
  });

  describe('when using the preset registry', () => {
    it('registers built-in presets with metadata matching their decks', () => {
      const presets = listDeckPresets();
      const ids = presets.map((preset) => preset.id);

      expect(ids).toContain('standard-52');
      expect(ids).toContain('standard-54-jokers');
      expect(ids).toContain('truco-paulista');
      expect(ids).toContain('truco-mineiro');
      expect(ids).toContain('truco-gaucho');
      expect(ids).toContain('spanish-40');
      expect(ids).toContain('spanish-48');
      expect(ids).toContain('german-32');
      expect(ids).toContain('elfer-raus-80');
      expect(ids).toContain('tarot-78');
      expect(ids).toContain('euchre-24');
      expect(ids).toContain('pinochle-48');

      for (const preset of presets) {
        const deck = deckPresets.createDeck(preset.id);

        expect(deck.size).toBe(preset.cardCount);
        expect(preset.name.length).toBeGreaterThan(0);
        expect(preset.description.length).toBeGreaterThan(0);
      }

      expect(getDeckPreset('truco-gaucho')?.cardCount).toBe(40);
      expect(getDeckPreset('missing')).toBeUndefined();
    });

    it('contains every symbol and value combination exactly once per copy', () => {
      for (const preset of listDeckPresets()) {
        const counts: Record<string, number> = {};
        const copies = preset.id === 'pinochle-48' ? 2 : 1;

        deckPresets.createDeck(preset.id).forEach((card) => {
          const key = `${String(card.symbol)}/${String(card.value)}`;

          counts[key] = (counts[key] ?? 0) + 1;
        });

        expect([preset.id, Object.keys(counts).length]).toEqual([
          preset.id,
          preset.cardCount / copies,
        ]);
        expect(unique(Object.keys(counts).map((key) => counts[key]))).toEqual([copies]);
      }
    });

    it('uses the suits of each regional variant', () => {
      const suits = (id: string): unknown[] =>
        unique(deckPresets.createDeck(id).map((card) => card.symbol)).sort();
      const french = ['clubs', 'diamonds', 'hearts', 'spades'];
      const spanish = ['bastos', 'copas', 'espadas', 'oros'];

      for (const id of ['truco-paulista', 'truco-mineiro', 'euchre-24', 'pinochle-48']) {
        expect(suits(id)).toEqual(french);
      }

      for (const id of ['truco-gaucho', 'spanish-40', 'spanish-48']) {
        expect(suits(id)).toEqual(spanish);
      }
    });

    it('forwards options for every preset without changing its registered size', () => {
      for (const { id, cardCount } of listDeckPresets()) {
        const options = {
          copies: 1,
          customize: (cards: AnyCard[]): AnyCard[] => cards.slice().reverse(),
          owner: 'dealer',
          size: 40,
          validator: (): boolean => true,
        };
        const deck = deckPresets.createDeck(id, options);

        expect([id, deck.size]).toEqual([id, cardCount]);
        expect(deck.owner).toBe('dealer');
        expect(deck.validator).toBe(options.validator);
        expect(deck.get(0).isEquivalentTo(deckPresets.createDeck(id).get(cardCount - 1))).toBe(
          true,
        );
      }
    });

    it('creates decks by preset id and forwards options', () => {
      const deck = createDeckByPreset('standard-52', { duplicatePolicy: 'allow' });

      expect(deck.size).toBe(52);
      expect(deck.duplicatePolicy).toBe('allow');
      expect(deckPresets.has('standard-52')).toBe(true);
      expect(deckPresets.has('missing')).toBe(false);
      expect(deckPresets.get('missing')).toBeUndefined();
    });

    it('returns metadata copies so registry state cannot be mutated externally', () => {
      const info = deckPresets.get('standard-52');

      expect(info).toBeDefined();

      if (info !== undefined) {
        (info as { name: string }).name = 'changed';
      }

      expect(getDeckPreset('standard-52')?.name).not.toBe('changed');

      const listed = deckPresets.list();

      expect(listed[0]).not.toBe(listDeckPresets()[0]);
    });

    it('rejects unknown and invalid preset identifiers', () => {
      expect(() => deckPresets.createDeck('missing')).toThrow(Error);
      expect(() => deckPresets.createDeck('')).toThrow(TypeError);
      expect(() => createDeckByPreset('missing')).toThrow(Error);
    });

    it('validates registry options before adapting preset-specific configurations', () => {
      expect(() => createDeckByPreset('spanish-40', null as unknown as PresetDeckOptions)).toThrow(
        TypeError,
      );
      expect(() => createDeckByPreset('spanish-48', [] as unknown as PresetDeckOptions)).toThrow(
        TypeError,
      );
      expect(() =>
        deckPresets.createDeck('spanish-40', null as unknown as PresetDeckOptions),
      ).toThrow(TypeError);
      expect(createDeckByPreset('spanish-40', undefined).size).toBe(40);
    });

    it('supports registering custom presets and rejects invalid registrations', () => {
      const registry = new DeckPresetRegistry();
      const custom = {
        id: 'custom-2',
        name: 'Custom pair',
        description: 'Two custom cards.',
        cardCount: 2,
        createDeck: (): Deck<Card<string, number>> =>
          new Deck({
            cards: [
              new Card<string, number>({ symbol: 'sun', value: 1 }),
              new Card<string, number>({ symbol: 'moon', value: 2 }),
            ],
          }),
      };

      expect(registry.register(custom)).toBe(registry);
      expect(registry.has('custom-2')).toBe(true);
      expect(registry.get('custom-2')).toEqual({
        id: 'custom-2',
        name: 'Custom pair',
        description: 'Two custom cards.',
        cardCount: 2,
      });
      expect(registry.createDeck('custom-2').size).toBe(2);
      expect(registry.list().length).toBe(1);
      expect(() => registry.register(custom)).toThrow(Error);
      expect(() => registry.register(null as unknown as typeof custom)).toThrow(TypeError);
      expect(() => registry.register({ ...custom, id: '' })).toThrow(TypeError);
      expect(() => registry.register({ ...custom, name: 1 as unknown as string })).toThrow(
        TypeError,
      );
      expect(() => registry.register({ ...custom, description: 1 as unknown as string })).toThrow(
        TypeError,
      );
      expect(() => registry.register({ ...custom, cardCount: -1 })).toThrow(TypeError);
      expect(() => registry.register({ ...custom, cardCount: 1.5 })).toThrow(TypeError);
      expect(() =>
        registry.register({ ...custom, createDeck: 'nope' as unknown as () => Deck }),
      ).toThrow(TypeError);
    });

    it('creates explicit Spanish and Pinochle registry variants', () => {
      const spanish40 = deckPresets.createDeck('spanish-40');
      const spanish48 = deckPresets.createDeck('spanish-48');
      const pinochle = deckPresets.createDeck('pinochle-48');

      expect(spanish40.size).toBe(40);
      expect(spanish48.size).toBe(48);
      expect(pinochle.size).toBe(48);
    });

    it('reads options from getters and prototypes in every built-in preset', () => {
      const options = Object.create({
        get owner(): string {
          return 'alice';
        },
      }) as PresetDeckOptions;

      for (const preset of deckPresets.list()) {
        expect(deckPresets.createDeck(preset.id, options).owner).toBe('alice');
      }
    });
  });
});
