import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const bundles = ['cards-utils.js', 'cards-utils.min.js'].map(
  (name) => new URL(`../dist/${name}`, import.meta.url),
);

// `dist/` only exists after `bun run build`, which CI runs before the tests. Once
// it exists, a missing bundle is a failure.
describe.if(existsSync(new URL('../dist/', import.meta.url)))('UMD bundle', () => {
  describe('when loaded as a plain browser script', () => {
    for (const bundle of bundles) {
      it(`creates and deals decks from ${bundle.pathname.split('/').pop()}`, () => {
        const context = createContext({});

        runInContext(readFileSync(bundle, 'utf8'), context);

        expect(
          runInContext(
            `var deck = cardsUtils.createStandardDeck();
             var hand = new cardsUtils.CardCollection({ owner: 'alice' });
             deck.shuffle().dealTo(hand, 5);
             [deck.size, hand.size, hand.first().owner].join()`,
            context,
          ),
        ).toBe('47,5,alice');
      });
    }
  });
});
