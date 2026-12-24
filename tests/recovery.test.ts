import { describe, expect, it } from 'bun:test';

import { Card } from '../src/card';
import { CardCollection, type CardReceiver } from '../src/collection';
import { Deck } from '../src/deck';

type TestCard = Card<string, number>;

function makeCards(count: number): TestCard[] {
  return Array.from({ length: count }, (_, index) => new Card({ symbol: 'test', value: index }));
}

/**
 * Collection that stores the incoming cards and then reports a failure.
 */
class FailingCollection extends CardCollection<TestCard> {
  public override addMany(cards: readonly TestCard[]): this {
    super.addMany(cards);

    if (cards.length > 0) {
      throw new Error('commit failed');
    }

    return this;
  }
}

/**
 * Collection whose preflight runs a callback and then refuses the cards.
 */
class RefusingCollection extends CardCollection<TestCard> {
  public onPreflight: (() => void) | undefined;

  public override canAddMany(cards: readonly TestCard[]): boolean {
    if (this.onPreflight === undefined) {
      return super.canAddMany(cards);
    }

    const callback = this.onPreflight;

    this.onPreflight = undefined;
    callback();

    return false;
  }
}

function failFirstRelease(card: TestCard): void {
  let failed = false;

  card.clearOwner = function clearOwner(this: TestCard): TestCard {
    if (!failed) {
      failed = true;
      throw new Error('release failed');
    }

    return Card.prototype.clearOwner.call(this) as TestCard;
  };
}

describe('Failed operation recovery', () => {
  describe('when receiver cleanup releases a card only on a later attempt', () => {
    const moves: Array<[string, (source: Deck<TestCard>, target: CardReceiver<TestCard>) => void]> =
      [
        ['transferTo', (source, target): unknown => source.transferTo(target, source.get(0))],
        ['deal', (source, target): unknown => source.deal(1, [target])],
      ];

    for (const [name, move] of moves) {
      it(`returns the card to the source after a failed ${name}`, () => {
        const [card] = makeCards(1);
        const source = new Deck({ cards: [card] });
        const target = new FailingCollection({ owner: 'bob' });

        failFirstRelease(card);

        expect(() => move(source, target)).toThrow('commit failed');
        expect(source.toArray()).toEqual([card]);
        expect(target.isEmpty).toBe(true);
        expect(card.owner).toBeUndefined();
      });
    }
  });

  describe('when reading a later card owner throws after changing an earlier one', () => {
    const operations: Array<[string, (source: CardCollection<TestCard>) => unknown]> = [
      ['transferTo', (source): unknown => source.transferTo(new CardCollection(), source.get(0))],
      ['remove', (source): unknown => source.remove(source.get(0))],
      ['clear', (source): unknown => source.clear()],
      ['add', (source): unknown => source.add(new Card({ symbol: 'test', value: 9 }))],
    ];

    for (const [name, operation] of operations) {
      it(`restores the earlier owner before ${name} rethrows`, () => {
        const [first, second] = makeCards(2);
        const source = new CardCollection({ cards: [first, second] });
        let armed = true;

        first.assignOwner('original');
        Object.defineProperty(second, 'owner', {
          get: (): undefined => {
            if (armed) {
              armed = false;
              first.assignOwner('interim');
              throw new Error('unreadable owner');
            }

            return undefined;
          },
        });

        expect(() => operation(source)).toThrow('unreadable owner');
        expect(first.owner).toBe('original');
        expect(source.toArray()).toEqual([first, second]);
      });
    }
  });

  describe('when an owner setter mutates the receiver during restoration', () => {
    it('keeps the receiver locked so residents stay attached', () => {
      const [first, second, incoming] = makeCards(3);
      const receiver = new RefusingCollection({ cards: [first, second], owner: 'alice' });
      const source = new CardCollection({ cards: [incoming] });
      let mutationError: unknown;

      receiver.onPreflight = (): void => {
        second.clearOwner();
      };
      second.assignOwner = function assignOwner(this: TestCard, owner: unknown): TestCard {
        try {
          receiver.remove(first);
        } catch (error) {
          mutationError = error;
        }

        return Card.prototype.assignOwner.call(this, owner) as TestCard;
      };

      expect(() => source.transferTo(receiver, incoming)).toThrow('cannot accept');
      expect((mutationError as Error).message).toContain('locked');
      expect(receiver.toArray()).toEqual([first, second]);
      expect(second.owner).toBe('alice');
      expect(() => new CardCollection<TestCard>().add(first)).toThrow('another collection');
      expect(receiver.remove(first)).toBe(first);
    });
  });

  describe('when a restored membership write cannot be verified', () => {
    it('keeps the card stored because its membership names the source', () => {
      const [target] = makeCards(1);
      let failVerification = false;
      let rejecting = false;
      const card = new Proxy(target, {
        getOwnPropertyDescriptor: (object, key): PropertyDescriptor | undefined => {
          if (failVerification && key === '__cardsUtilsCollection') {
            failVerification = false;
            throw new Error('unreadable descriptor');
          }

          return Reflect.getOwnPropertyDescriptor(object, key);
        },
        defineProperty: (object, key, descriptor): boolean => {
          const defined = Reflect.defineProperty(object, key, descriptor);

          failVerification = rejecting && key === '__cardsUtilsCollection';

          return defined;
        },
      });
      const source = new CardCollection({ cards: [card] });

      const receiver: CardReceiver<TestCard> = {
        canAddMany: () => true,
        addMany: () => {
          rejecting = true;
          throw new Error('commit failed');
        },
        has: () => false,
        remove: () => undefined,
      };

      expect(() => source.transferTo(receiver, card)).toThrow('commit failed');
      rejecting = false;
      failVerification = false;
      expect(source.has(card)).toBe(true);
      expect(source.remove(card)).toBe(card);
    });
  });

  describe('when a recipient overrides toArray', () => {
    it('restores every recipient and keeps the original error', () => {
      const [first, second, resident] = makeCards(3);
      const left = new CardCollection<TestCard>();
      const right = new RefusingCollection({ cards: [resident], owner: 'bob' });

      right.onPreflight = (): void => {
        resident.clearOwner();
        left.toArray = (): never => {
          throw new Error('toArray failed');
        };
      };

      expect(() => new Deck({ cards: [first, second] }).deal(1, [left, right])).toThrow(
        'recipient 1 cannot accept',
      );
      expect(resident.owner).toBe('bob');
    });
  });

  describe('when a callback completes a separate operation before the refusal', () => {
    it('does not take back a resident that moved to another collection', () => {
      const [incoming, resident] = makeCards(2);
      const hand = new RefusingCollection({ cards: [resident], owner: 'alice' });
      const table = new CardCollection<TestCard>();

      hand.onPreflight = (): void => {
        hand.transferTo(table, resident);
      };

      expect(() => new Deck({ cards: [incoming] }).deal(1, [hand])).toThrow('cannot accept');
      expect(table.toArray()).toEqual([resident]);
      expect(hand.isEmpty).toBe(true);
      expect(resident.owner).toBeUndefined();
    });

    it('moves a newly admitted card back to the restored collection owner', () => {
      const [incoming, extra] = makeCards(2);
      const hand = new RefusingCollection({ owner: 'alice' });
      const table = new CardCollection({ cards: [extra] });

      hand.onPreflight = (): void => {
        hand.assignOwner('interim');
        table.transferTo(hand, extra);
      };

      expect(() => new CardCollection({ cards: [incoming] }).transferTo(hand, incoming)).toThrow(
        'cannot accept',
      );
      expect(hand.owner).toBe('alice');
      expect(hand.toArray()).toEqual([extra]);
      expect(extra.owner).toBe('alice');
      hand.remove(extra);
      expect(extra.owner).toBeUndefined();
    });
  });

  describe('when a card refuses to release its owner', () => {
    for (const operation of ['clear', 'discard'] as const) {
      it(`fails ${operation} instead of detaching an owned card`, () => {
        const [target] = makeCards(1);

        target.clearOwner = (): TestCard => target;

        const card = new Proxy(target, {
          defineProperty: (object, key, descriptor): boolean =>
            key === '_owner' && descriptor.value === undefined
              ? false
              : Reflect.defineProperty(object, key, descriptor),
        });
        const collection = new CardCollection({ cards: [card], owner: 'alice' });

        expect(() =>
          operation === 'clear' ? collection.clear() : collection.discard(card),
        ).toThrow('ownership cannot be released');
        expect(collection.has(card)).toBe(true);
        expect(card.owner).toBe('alice');
      });
    }

    it('takes dealt cards back from a hand when clearOwner always throws', () => {
      const cards = makeCards(2);
      const deck = new Deck({ cards });
      const alice = new CardCollection<TestCard>({ owner: 'alice' });

      cards[0].clearOwner = (): never => {
        throw new Error('release failed');
      };

      expect(() => deck.deal(1, [alice, new FailingCollection()])).toThrow('commit failed');
      expect(deck.toArray()).toEqual(cards);
      expect(alice.size).toBe(0);
      expect(cards.map((card) => card.owner)).toEqual([undefined, undefined]);
    });

    it('reports the original transfer error when restoring the receiver also fails', () => {
      const cards = makeCards(2);
      const source = new CardCollection({ cards });
      const target = new FailingCollection();
      const canAddMany = target.canAddMany.bind(target);

      target.canAddMany = (list): boolean => {
        Object.defineProperty(target, 'owner', {
          get: (): never => {
            throw new Error('owner getter');
          },
        });

        return canAddMany(list);
      };

      expect(() => source.transferTo(target, cards[0])).toThrow('commit failed');
      expect(source.toArray()).toEqual(cards);
    });

    it('releases ownership on every removal path when clearOwner is overridden', () => {
      const removals: Array<(collection: CardCollection<TestCard>, card: TestCard) => unknown> = [
        (collection, card): unknown => collection.remove(card),
        (collection): unknown => collection.removeAt(0),
        (collection): unknown => collection.removeWhere((): boolean => true),
        (collection, card): unknown => collection.discard(card),
        (collection): unknown => collection.clear(),
      ];

      for (const removal of removals) {
        const [card] = makeCards(1);

        card.clearOwner = (): TestCard => card;
        removal(new CardCollection<TestCard>({ cards: [card], owner: 'alice' }), card);

        expect(card.owner).toBeUndefined();
      }
    });

    it('keeps every card in the deck when a multi-card draw fails', () => {
      const cards = makeCards(4);
      const deck = new Deck({ cards, owner: 'dealer' });

      cards[2].clearOwner = (): never => {
        throw new Error('release failed');
      };

      expect(() => deck.draw(3)).toThrow('release failed');
      expect(deck.toArray()).toEqual(cards);
      expect(cards.map((card) => card.owner)).toEqual(['dealer', 'dealer', 'dealer', 'dealer']);
    });
  });

  describe('when a card rejects a collection ownership change', () => {
    it('restores the collection and card owners', () => {
      const cards = makeCards(3);
      const collection = new CardCollection({ cards, owner: 'alice' });

      cards[1].assignOwner = function assignOwner(this: TestCard, owner: unknown): TestCard {
        if (owner === 'bob') {
          throw new Error('vetoed');
        }

        return Card.prototype.assignOwner.call(this, owner) as TestCard;
      };
      cards[1].clearOwner = (): never => {
        throw new Error('vetoed');
      };

      expect(() => collection.assignOwner('bob')).toThrow('vetoed');
      expect(collection.owner).toBe('alice');
      expect(cards.map((card) => card.owner)).toEqual(['alice', 'alice', 'alice']);
      expect(() => collection.clearOwner()).toThrow('vetoed');
      expect(collection.owner).toBe('alice');
      expect(cards.map((card) => card.owner)).toEqual(['alice', 'alice', 'alice']);
    });
  });

  describe('when a callback changes the state it was checked against', () => {
    it('commits only the cards the validator approved', () => {
      const [first, second, unapproved] = makeCards(3);

      for (const operation of ['addMany', 'insertMany'] as const) {
        const batch = [first, second];
        const collection = new CardCollection<TestCard>({
          validator: (card): boolean => {
            if (card === second) {
              batch[0] = unapproved;
            }

            return card !== unapproved;
          },
        });

        if (operation === 'addMany') {
          collection.addMany(batch);
        } else {
          collection.insertMany(0, batch);
        }

        expect(collection.toArray()).toEqual([first, second]);
        collection.clear();
      }
    });

    it('deals only to the recipients that were checked', () => {
      const deck = new Deck({ cards: makeCards(2) });
      const first = new CardCollection<TestCard>();
      const second = new CardCollection<TestCard>();
      const substitute = new CardCollection<TestCard>();
      const recipients: Array<CardReceiver<TestCard>> = [first, second];

      second.canAddMany = (): boolean => {
        recipients[0] = substitute;

        return true;
      };
      deck.deal(1, recipients);

      expect([first.size, second.size, substitute.size]).toEqual([1, 1, 0]);
    });

    it('hands off every card when a receiver consumes the list it is given', () => {
      class DrainingReceiver implements CardReceiver<TestCard> {
        public readonly stored: TestCard[] = [];

        public constructor(private readonly _fails: boolean) {}

        public canAddMany(cards: readonly TestCard[]): boolean {
          (cards as TestCard[]).pop();

          return true;
        }

        public addMany(cards: readonly TestCard[]): void {
          while (cards.length > 0) {
            this.stored.push((cards as TestCard[]).shift() as TestCard);
          }

          if (this._fails) {
            throw new Error('commit failed');
          }
        }

        public remove(card: TestCard): void {
          this.stored.splice(this.stored.indexOf(card), 1);
        }
      }

      const cards = makeCards(2);
      const handoffs: Array<(deck: Deck<TestCard>, to: DrainingReceiver) => TestCard[]> = [
        (deck, to): TestCard[] => deck.dealTo(to, 2),
        (deck, to): TestCard[] => deck.transferTo(to, cards),
      ];

      for (const handoff of handoffs) {
        const deck = new Deck({ cards });
        const failing = new DrainingReceiver(true);
        const receiver = new DrainingReceiver(false);

        expect(() => handoff(deck, failing)).toThrow('commit failed');
        expect(failing.stored).toEqual([]);
        expect(deck.toArray()).toEqual(cards);
        expect(handoff(deck, receiver)).toEqual(cards);
        expect(receiver.stored).toEqual(cards);
        expect(deck.isEmpty).toBe(true);
      }
    });

    it('rejects a batch when a validator makes stored cards conflict', () => {
      const [first, second, incoming] = makeCards(3);
      const collection = new CardCollection<TestCard>({
        cards: [first, second],
        duplicatePolicy: (existing, card): boolean =>
          existing.owner !== undefined && existing.owner === card.owner,
        validator: (card): boolean => {
          if (card === incoming) {
            second.assignOwner('alice');
          }

          return true;
        },
      });

      first.assignOwner('alice');
      second.assignOwner('bob');

      expect(() => collection.add(incoming)).toThrow('duplicate policy');
      expect(collection.toArray()).toEqual([first, second]);
    });
  });

  describe('when the owner is NaN', () => {
    it('releases cards on removal and when ownership is cleared', () => {
      const [removed, kept] = makeCards(2);
      const collection = new CardCollection<TestCard, number>({
        cards: [removed, kept],
        owner: NaN,
      });

      expect(removed.isOwnedBy(NaN)).toBe(true);
      collection.remove(removed);
      expect(removed.owner).toBeUndefined();
      collection.clearOwner();
      expect(kept.owner).toBeUndefined();
    });
  });

  describe('when cloning cards stored out of admission order', () => {
    it('keeps the argument order of directional duplicate policies', () => {
      const card = (value: number): TestCard => new Card({ symbol: 'test', value });
      const source = new CardCollection<TestCard>({
        cards: [card(10)],
        duplicatePolicy: (existing, incoming): boolean => existing.value < incoming.value,
        owner: 'alice',
      }).insert(0, card(5));

      for (const collection of [source.clone({ preserveOwner: true }), source]) {
        const incoming = card(1);

        // A changed owner makes the stored cards be compared with each other.
        incoming.assignOwner = function assignOwner(this: TestCard, owner: unknown): TestCard {
          collection.get(0).clearOwner();

          return Card.prototype.assignOwner.call(this, owner) as TestCard;
        };
        collection.add(incoming);

        expect(collection.map((entry) => entry.value)).toEqual([5, 10, 1]);
      }
    });
  });
});
