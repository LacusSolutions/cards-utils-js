import { describe, expect, it } from 'bun:test';

import * as cardsUtils from '../src/index';

describe('Public API', () => {
  describe('when imported from the package entry point', () => {
    it('exposes the core classes, preset factories, and registry helpers', () => {
      expect(typeof cardsUtils.Card).toBe('function');
      expect(typeof cardsUtils.CardCollection).toBe('function');
      expect(typeof cardsUtils.Deck).toBe('function');
      expect(typeof cardsUtils.DeckPresetRegistry).toBe('function');
      expect(typeof cardsUtils.createStandardDeck).toBe('function');
      expect(typeof cardsUtils.createStandardDeckWithJokers).toBe('function');
      expect(typeof cardsUtils.createTrucoDeck).toBe('function');
      expect(typeof cardsUtils.createSpanishDeck).toBe('function');
      expect(typeof cardsUtils.createGermanDeck).toBe('function');
      expect(typeof cardsUtils.createElferRausDeck).toBe('function');
      expect(typeof cardsUtils.createTarotDeck).toBe('function');
      expect(typeof cardsUtils.createEuchreDeck).toBe('function');
      expect(typeof cardsUtils.createPinochleDeck).toBe('function');
      expect(typeof cardsUtils.createDeckByPreset).toBe('function');
      expect(typeof cardsUtils.getDeckPreset).toBe('function');
      expect(typeof cardsUtils.listDeckPresets).toBe('function');
      expect(cardsUtils.DEFAULT_DUPLICATE_POLICY).toBe('reject-id');
      expect(cardsUtils.deckPresets).toBeDefined();
    });

    it('supports plain JavaScript-style usage without type annotations', () => {
      const card = new cardsUtils.Card({ symbol: 'red', value: 11 });
      const deck = new cardsUtils.Deck({ cards: [card] });

      expect(deck.draw().value).toBe(11);
      expect(deck.isEmpty).toBe(true);
    });

    it('does not expose a default export', () => {
      expect('default' in cardsUtils).toBe(false);
    });
  });
});
