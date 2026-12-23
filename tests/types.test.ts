import { describe, expect, it } from 'bun:test';

import {
  type AnyCard,
  Card,
  CardCollection,
  createStandardDeck,
  Deck,
  DeckPresetRegistry,
} from '../src/index';

// These cases mainly guard the public types: they fail `bun run type-check`
// when assignability or inference regresses.
describe('Public types', () => {
  describe('when passing specific decks to general APIs', () => {
    it('accepts a preset deck where any deck is expected', () => {
      const sizeOf = (deck: Deck): number => deck.size;
      const sizeOfAny = (deck: Deck<AnyCard>): number => deck.size;

      expect(sizeOf(createStandardDeck())).toBe(52);
      expect(sizeOfAny(createStandardDeck())).toBe(52);
    });

    it('stores differently typed zones together', () => {
      const zones: CardCollection[] = [
        new CardCollection({ cards: createStandardDeck().draw(2) }),
        new CardCollection({ cards: [new Card({ symbol: 'token', value: 1 })] }),
      ];

      expect(zones.map((zone) => zone.size)).toEqual([2, 1]);
    });

    it('registers an inline preset without type arguments', () => {
      const registry = new DeckPresetRegistry().register({
        id: 'pair',
        name: 'Pair',
        description: '',
        cardCount: 1,
        createDeck: () => new Deck({ cards: [new Card({ symbol: 'a', value: 1 })] }),
      });

      expect(registry.createDeck('pair').size).toBe(1);
    });
  });

  describe('when inferring from options and cards', () => {
    it('infers the owner type of preset decks', () => {
      const id: string | undefined = createStandardDeck({ owner: { id: 'p1' } }).owner?.id;

      expect(id).toBe('p1');
    });

    it('keeps card types in serialized decks', () => {
      const suit: 'clubs' | 'diamonds' | 'hearts' | 'spades' =
        createStandardDeck().toJSON()[0].symbol;

      expect(suit).toBe('spades');
    });
  });
});
