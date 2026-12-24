import { describe, expect, it } from 'bun:test';

import { Card } from '../src/card';
import { CardCollection, type CardReceiver } from '../src/collection';
import { type DealStrategy, Deck, type DeckOptions } from '../src/deck';

function card(symbol: string, value: string, id?: string): Card<string, string> {
  return new Card<string, string>({ symbol, value, id });
}

const originalCardOwnerGetter = Object.getOwnPropertyDescriptor(Card.prototype, 'owner')?.get as (
  this: Card,
) => unknown;

function makeThree(): Array<Card<string, string>> {
  return [card('hearts', 'A'), card('spades', 'K'), card('hearts', '2')];
}

describe('Deck', () => {
  describe('when constructed', () => {
    it('extends collection behavior and accepts initial cards or a factory', () => {
      const cards = makeThree();
      const deck = new Deck({ cards, owner: 'table' });

      expect(deck.size).toBe(3);
      expect(deck.first()).toBe(cards[0]);
      expect(deck.owner).toBe('table');
      expect(cards.every((item) => item.owner === 'table')).toBe(true);

      const generated = new Deck({ factory: makeThree });

      expect(generated.size).toBe(3);
      expect(generated.get(0)).not.toBe(cards[0]);
      expect(generated.get(0).isEquivalentTo(cards[0])).toBe(true);
    });

    it('rejects invalid constructor options and factories', () => {
      expect(() => new Deck(null as unknown as DeckOptions)).toThrow(TypeError);
      expect(() => new Deck([] as unknown as DeckOptions)).toThrow(TypeError);
      expect(() => new Deck({ cards: 'nope' as unknown as Card[] })).toThrow(TypeError);
      expect(() => new Deck({ factory: 'nope' as unknown as () => Card[] })).toThrow(TypeError);
      expect(() => new Deck({ factory: (): Card[] => 'nope' as unknown as Card[] })).toThrow(
        TypeError,
      );
    });
  });

  describe('when drawing and peeking', () => {
    it('draws the top card and removes it from the deck', () => {
      const cards = makeThree();
      const deck = new Deck({ cards, owner: 'alice' });

      const drawn = deck.draw();

      expect(drawn).toBe(cards[0]);
      expect(deck.size).toBe(2);
      expect(deck.first()).toBe(cards[1]);
      expect(drawn.owner).toBeUndefined();
    });

    it('draws multiple cards in deck order', () => {
      const cards = makeThree();
      const deck = new Deck({ cards });

      const drawn = deck.draw(2);

      expect(drawn).toEqual([cards[0], cards[1]]);
      expect(deck.toArray()).toEqual([cards[2]]);
    });

    it('rejects invalid draws without mutating the deck', () => {
      const empty = new Deck();

      expect(() => empty.draw()).toThrow(RangeError);
      expect(() => empty.draw(1)).toThrow(RangeError);

      const deck = new Deck({ cards: makeThree() });

      expect(() => deck.draw(0)).toThrow(RangeError);
      expect(() => deck.draw(-1)).toThrow(RangeError);
      expect(() => deck.draw(1.5)).toThrow(RangeError);
      expect(() => deck.draw(4)).toThrow(RangeError);
      expect(deck.size).toBe(3);
    });

    it('peeks without changing the deck', () => {
      const cards = makeThree();
      const deck = new Deck({ cards });

      expect(deck.peek()).toBe(cards[0]);
      expect(deck.peek(2)).toEqual([cards[0], cards[1]]);
      expect(deck.peek(0)).toEqual([]);
      expect(deck.size).toBe(3);
      expect(new Deck().peek()).toBeUndefined();
    });

    it('rejects invalid peeks', () => {
      const deck = new Deck({ cards: makeThree() });

      expect(() => deck.peek(-1)).toThrow(RangeError);
      expect(() => deck.peek(1.5)).toThrow(RangeError);
      expect(() => deck.peek(4)).toThrow(RangeError);
    });
  });

  describe('when dealing', () => {
    it('deals cards round-robin by default', () => {
      const deck = new Deck({
        cards: [
          card('hearts', '1'),
          card('hearts', '2'),
          card('hearts', '3'),
          card('hearts', '4'),
          card('hearts', '5'),
          card('hearts', '6'),
        ],
      });
      const alice = new CardCollection({ owner: 'alice' });
      const bob = new CardCollection({ owner: 'bob' });

      const hands = deck.deal(2, [alice, bob]);

      expect(hands.map((hand) => hand.map((item) => item.value))).toEqual([
        ['1', '3'],
        ['2', '4'],
      ]);
      expect(alice.toArray().map((item) => item.value)).toEqual(['1', '3']);
      expect(bob.toArray().map((item) => item.value)).toEqual(['2', '4']);
      expect(deck.size).toBe(2);
      expect(alice.get(0).owner).toBe('alice');
      expect(bob.get(0).owner).toBe('bob');
    });

    it('deals contiguous blocks with the block strategy', () => {
      const deck = new Deck({
        cards: [
          card('hearts', '1'),
          card('hearts', '2'),
          card('hearts', '3'),
          card('hearts', '4'),
          card('hearts', '5'),
          card('hearts', '6'),
        ],
      });
      const alice = new CardCollection();
      const bob = new CardCollection();

      const hands = deck.deal(2, [alice, bob], { strategy: 'block' });

      expect(hands.map((hand) => hand.map((item) => item.value))).toEqual([
        ['1', '2'],
        ['3', '4'],
      ]);
      expect(deck.toArray().map((item) => item.value)).toEqual(['5', '6']);
    });

    it('deals zero cards without mutating the deck', () => {
      const deck = new Deck({ cards: makeThree() });
      const alice = new CardCollection();

      expect(deck.deal(0, [alice])).toEqual([[]]);
      expect(deck.size).toBe(3);
      expect(alice.size).toBe(0);
    });

    it('deals to a single recipient through dealTo', () => {
      const deck = new Deck({ cards: makeThree() });
      const alice = new CardCollection();

      const dealt = deck.dealTo(alice, 2);

      expect(dealt.map((item) => item.value)).toEqual(['A', 'K']);
      expect(alice.toArray()).toEqual(dealt);
    });

    it('rejects invalid deal arguments', () => {
      const deck = new Deck({ cards: makeThree() });
      const recipient = new CardCollection();

      expect(() => deck.deal(-1, [recipient])).toThrow(RangeError);
      expect(() => deck.deal(1.5, [recipient])).toThrow(RangeError);
      expect(() => deck.deal(1, 'nope' as unknown as CardCollection[])).toThrow(TypeError);
      expect(() => deck.deal(1, [])).toThrow(RangeError);
      expect(() => deck.deal(1, [{} as unknown as CardCollection])).toThrow(TypeError);
      expect(() => deck.deal(1, [recipient, recipient])).toThrow(Error);
      expect(() =>
        deck.deal(1, [recipient], null as unknown as { strategy: DealStrategy }),
      ).toThrow(TypeError);
      expect(() =>
        deck.deal(1, [recipient], { strategy: 'other' as unknown as DealStrategy }),
      ).toThrow(TypeError);
    });

    it('does not mutate deck or recipients when the deck lacks enough cards', () => {
      const deck = new Deck({ cards: makeThree() });
      const alice = new CardCollection();
      const bob = new CardCollection();

      expect(() => deck.deal(2, [alice, bob])).toThrow(RangeError);
      expect(deck.size).toBe(3);
      expect(alice.size).toBe(0);
      expect(bob.size).toBe(0);
    });

    it('does not mutate deck or recipients when a recipient rejects cards', () => {
      const deck = new Deck({ cards: makeThree() });
      const rejecting = new CardCollection({
        validator: (item): boolean => item.value !== 'K',
      });
      const other = new CardCollection();

      expect(() => deck.deal(1, [other, rejecting])).toThrow(Error);
      expect(deck.size).toBe(3);
      expect(other.size).toBe(0);
      expect(rejecting.size).toBe(0);
    });

    it('rejects recipients without rollback support before removing deck cards', () => {
      const deck = new Deck({ cards: makeThree() });
      const recipient = {
        addMany: (): void => {},
        canAddMany: (): boolean => true,
      } as unknown as CardReceiver;

      expect(() => deck.deal(1, [recipient])).toThrow(TypeError);
      expect(deck.size).toBe(3);
    });

    it('rolls back earlier custom receivers that expose remove when a later recipient fails', () => {
      const received: Array<Card<string, string>> = [];
      const owner = { name: 'table' };
      const custom: CardReceiver<Card<string, string>> = {
        addMany: (cards): void => {
          for (const item of cards) {
            received.push(item);
          }
        },
        canAddMany: (cards): boolean =>
          cards.every((item): boolean => received.indexOf(item) === -1),
        remove: (item): Card<string, string> | undefined => {
          const index = received.indexOf(item);

          if (index === -1) {
            return undefined;
          }

          return received.splice(index, 1)[0];
        },
      };
      const cards = makeThree();
      const deck = new Deck({ cards, owner });
      const failing = new CardCollection({
        validator: (item): boolean => item.owner === owner,
      });

      expect(() => deck.deal(1, [custom, failing], { strategy: 'block' })).toThrow(Error);
      expect(received).toEqual([]);
      expect(deck.toArray()).toEqual(cards);
      expect(cards.every((item): boolean => item.owner === owner)).toBe(true);
    });

    it('locks the deck before reading owner snapshots during deal', () => {
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const deck = new Deck({ cards: [first, second] });
      const recipient = new CardCollection();

      let armed = true;

      Object.defineProperty(first, 'owner', {
        configurable: true,
        get(this: Card): unknown {
          if (armed) {
            armed = false;
            deck.reverse();
          }

          return originalCardOwnerGetter.call(this);
        },
      });

      expect(() => deck.deal(1, [recipient])).toThrow('locked');
      expect(deck.toArray()).toEqual([first, second]);
      expect(recipient.size).toBe(0);
    });

    it('locks deck mutations during recipient preflight and commit', () => {
      const cards = makeThree();
      const deck = new Deck({ cards });
      const recipient = new CardCollection();
      const sneakyPreflight: CardReceiver<Card<string, string>> = {
        addMany: (hand): unknown => recipient.addMany(hand),
        canAddMany: (): boolean => {
          deck.draw();

          return true;
        },
        remove: (item): unknown => recipient.remove(item),
      };

      expect(() => deck.deal(1, [sneakyPreflight])).toThrow(Error);
      expect(deck.toArray()).toEqual(cards);

      const sneakyCommit: CardReceiver<Card<string, string>> = {
        addMany: (hand): unknown => {
          deck.draw();

          return recipient.addMany(hand);
        },
        canAddMany: (): boolean => true,
        remove: (item): unknown => recipient.remove(item),
      };

      expect(() => deck.deal(1, [sneakyCommit])).toThrow(Error);
      expect(deck.toArray()).toEqual(cards);
      expect(recipient.size).toBe(0);
    });

    it('skips rollback removal for absent cards when a receiver exposes has', () => {
      const cards = makeThree();
      const deck = new Deck({ cards });
      let removeCalls = 0;
      const rejecting: CardReceiver<Card<string, string>> = {
        addMany: (): void => {
          throw new Error('rejected');
        },
        canAddMany: (): boolean => true,
        has: (): boolean => false,
        remove: (): void => {
          removeCalls += 1;
          throw new Error('absent removal');
        },
      };

      expect(() => deck.deal(1, [rejecting])).toThrow('rejected');
      expect(removeCalls).toBe(0);
      expect(deck.toArray()).toEqual(cards);
    });

    it('attempts rollback removal and restores deck when a receiver has check throws', () => {
      const cards = makeThree();
      const deck = new Deck({ cards });
      const removed: Array<Card<string, string>> = [];
      const rejecting: CardReceiver<Card<string, string>> = {
        addMany: (): void => {
          throw new Error('rejected');
        },
        canAddMany: (): boolean => true,
        has: (): boolean => {
          throw new Error('presence check failed');
        },
        remove: (card): void => {
          removed.push(card);
        },
      };

      expect(() => deck.deal(1, [rejecting])).toThrow('rejected');
      expect(removed).toEqual([cards[0]]);
      expect(deck.toArray()).toEqual(cards);
    });

    it('continues multi-recipient rollback when a recipient has getter throws', () => {
      const cards = [card('hearts', 'A'), card('spades', 'K')];
      const deck = new Deck({ cards });
      const firstReceived: Array<Card<string, string>> = [];
      const first = {
        addMany: (hand: ReadonlyArray<Card<string, string>>): void => {
          for (const item of hand) {
            firstReceived.push(item);
          }
        },
        canAddMany: (): boolean => true,
        get has(): boolean {
          throw new Error('presence getter failed');
        },
        remove: (item: Card<string, string>): void => {
          const index = firstReceived.indexOf(item);

          if (index !== -1) {
            firstReceived.splice(index, 1);
          }
        },
      } as unknown as CardReceiver<Card<string, string>>;
      let secondRemoveCalls = 0;
      const second: CardReceiver<Card<string, string>> = {
        addMany: (): void => {
          throw new Error('second failed');
        },
        canAddMany: (): boolean => true,
        has: (): boolean => true,
        remove: (): void => {
          secondRemoveCalls += 1;
        },
      };

      expect(() => deck.deal(1, [first, second])).toThrow('second failed');
      expect(firstReceived).toEqual([]);
      expect(secondRemoveCalls).toBe(1);
      expect(deck.toArray()).toEqual(cards);
    });

    it('restores dealt cards when an undealt card is frozen in place', () => {
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const deck = new Deck({ cards: [first, second] });
      const failing: CardReceiver<Card<string, string>> = {
        addMany: (): void => {
          throw new Error('recipient failure');
        },
        canAddMany: (): boolean => true,
        remove: (): void => {},
      };

      Object.freeze(second);

      expect(() => deck.deal(1, [failing])).toThrow('recipient failure');
      expect(deck.toArray()).toEqual([first, second]);
    });

    it('restores deck state when a later card release fails during deal', () => {
      const owner = { name: 'table' };
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const deck = new Deck({ cards: [first, second], owner });
      const recipient = new CardCollection();

      second.clearOwner = (): Card<string, string> => {
        throw new Error('release failed');
      };

      expect(() => deck.deal(2, [recipient])).toThrow('release failed');
      expect(deck.toArray()).toEqual([first, second]);
      expect(first.owner).toBe(owner);
      expect(second.owner).toBe(owner);
      expect(recipient.size).toBe(0);
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
      expect(() => new CardCollection().add(second)).toThrow(
        'already belongs to another collection',
      );
    });

    it('restores source admission sequences after failed deal rollback', () => {
      const owner = 'alice';
      const ten = card('hearts', '10');
      const five = card('spades', '5');
      const deck = new Deck({
        cards: [ten, five],
        owner,
        duplicatePolicy: (existing, incoming): boolean =>
          Number(existing.value) < Number(incoming.value),
      });
      const first = new CardCollection<Card<string, string>>();
      const second = new CardCollection<Card<string, string>>({
        validator: (item): boolean => item.owner === owner,
      });

      first.addMany([card('clubs', '1'), card('diamonds', '2')]);

      expect(() => deck.deal(1, [first, second])).toThrow('rejected by the collection validator');
      expect(deck.toArray()).toEqual([ten, five]);
      expect(ten.owner).toBe(owner);
      expect(five.owner).toBe(owner);
      expect(first.size).toBe(2);

      const one = card('clubs', '1');

      expect(deck.add(one)).toBe(deck);
      expect(deck.toArray()).toEqual([ten, five, one]);
    });

    it('restores an owned deck without revalidation when recipient commit fails', () => {
      const owner = { name: 'table' };
      const cards = [card('hearts', 'A'), card('spades', 'K')];
      const deck = new Deck({
        cards,
        owner,
        validator: (item): boolean => item.owner === undefined,
      });
      const failing: CardReceiver<Card<string, string>> = {
        addMany: (): void => {
          throw new Error('recipient failure');
        },
        canAddMany: (): boolean => true,
        remove: (): void => {},
      };

      expect(cards.every((item): boolean => item.owner === owner)).toBe(true);
      expect(() => deck.deal(1, [failing])).toThrow('recipient failure');
      expect(deck.toArray()).toEqual(cards);
      expect(cards.every((item): boolean => item.owner === owner)).toBe(true);
    });

    it('restores deck ownership when recipient preflight changes it before refusing', () => {
      const first = card('hearts', 'A');
      const deck = new Deck({ cards: [first], owner: 'table' });
      const recipient: CardReceiver<Card<string, string>> = {
        addMany: (): void => {},
        canAddMany: (hand): boolean => {
          hand[0].assignOwner('hijacked');

          return false;
        },
        remove: (): Card<string, string> | undefined => undefined,
      };

      expect(() => deck.deal(1, [recipient])).toThrow('recipient 0 cannot accept the dealt cards');
      expect(deck.toArray()).toEqual([first]);
      expect(first.owner).toBe('table');
    });

    it('restores resident recipient ownership after a later hand fails during commit', () => {
      const resident = card('clubs', '2');
      const alice = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      let bobChecks = 0;

      alice.add(resident);

      const originalFirstAssignOwner = first.assignOwner.bind(first);
      let hijackResident = false;

      first.assignOwner = (owner: unknown): Card<string, string> => {
        if (hijackResident) {
          resident.assignOwner('hijacked');
        }

        return originalFirstAssignOwner(owner);
      };

      const bob = new CardCollection<Card<string, string>>({
        owner: 'bob',
        validator: (): boolean => {
          bobChecks += 1;

          return bobChecks === 1;
        },
      });
      const deck = new Deck({ cards: [first, second], owner: 'table' });

      hijackResident = true;
      expect(() => deck.deal(1, [alice, bob])).toThrow('rejected by the collection validator');
      expect(resident.owner).toBe('alice');
      expect(alice.toArray()).toEqual([resident]);
      expect(bob.size).toBe(0);
      expect(deck.toArray()).toEqual([first, second]);
      expect(first.owner).toBe('table');
      expect(second.owner).toBe('table');
    });

    it('restores partially captured deck owners when snapshot reads throw', () => {
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const deck = new Deck({ cards: [first, second], owner: 'table' });
      const recipient = new CardCollection<Card<string, string>>();
      let armed = true;

      Object.defineProperty(second, 'owner', {
        configurable: true,
        get(this: Card): unknown {
          if (armed) {
            armed = false;
            first.assignOwner('hijacked');
            throw new Error('owner read failed');
          }

          return originalCardOwnerGetter.call(this);
        },
      });

      expect(() => deck.deal(1, [recipient])).toThrow('owner read failed');
      expect(deck.toArray()).toEqual([first, second]);
      expect(first.owner).toBe('table');
      expect(second.owner).toBe('table');
      expect(recipient.size).toBe(0);
    });

    it('reconciles source owners after recipient restoration callbacks during deal rollback', () => {
      const resident = card('clubs', '2');
      const alice = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const first = card('hearts', 'A');
      const originalResidentAssignOwner = resident.assignOwner.bind(resident);
      const bob: CardReceiver<Card<string, string>> = {
        addMany: (): void => {},
        canAddMany: (): boolean => {
          resident.assignOwner('hijacked');

          return false;
        },
        remove: (): Card<string, string> | undefined => undefined,
      };

      alice.add(resident);
      resident.assignOwner = (owner: unknown): Card<string, string> => {
        if (owner === 'alice') {
          first.clearOwner();
        }

        return originalResidentAssignOwner(owner);
      };

      const second = card('spades', 'K');
      const deck = new Deck({ cards: [first, second], owner: 'table' });

      expect(() => deck.deal(1, [alice, bob])).toThrow('recipient 1 cannot accept the dealt cards');
      expect(resident.owner).toBe('alice');
      expect(alice.owner).toBe('alice');
      expect(alice.toArray()).toEqual([resident]);
      expect(first.owner).toBe('table');
      expect(second.owner).toBe('table');
      expect(deck.toArray()).toEqual([first, second]);
    });

    it('restores recipient collection owners with resident cards after rejected preflight', () => {
      const resident = card('clubs', '2');
      const alice = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const first = card('hearts', 'A');
      const bob: CardReceiver<Card<string, string>> = {
        addMany: (): void => {},
        canAddMany: (): boolean => {
          alice.assignOwner('temporary');

          return false;
        },
        remove: (): Card<string, string> | undefined => undefined,
      };

      alice.add(resident);

      const second = card('spades', 'K');
      const deck = new Deck({ cards: [first, second], owner: 'table' });

      expect(() => deck.deal(1, [alice, bob])).toThrow('recipient 1 cannot accept the dealt cards');
      expect(alice.owner).toBe('alice');
      expect(resident.owner).toBe('alice');
      expect(alice.toArray()).toEqual([resident]);
      expect(deck.toArray()).toEqual([first, second]);
    });

    it('preserves separate successful transfers into a recipient during failed deal recovery', () => {
      const resident = card('clubs', '2');
      const alice = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const first = card('hearts', 'A');
      const otherSource = new CardCollection<Card<string, string>>();
      const extra = card('diamonds', '3');
      const bob: CardReceiver<Card<string, string>> = {
        addMany: (): void => {},
        canAddMany: (): boolean => {
          otherSource.transferTo(alice, extra);

          return false;
        },
        remove: (): Card<string, string> | undefined => undefined,
      };

      alice.add(resident);
      otherSource.add(extra);

      const second = card('spades', 'K');
      const deck = new Deck({ cards: [first, second], owner: 'table' });

      expect(() => deck.deal(1, [alice, bob])).toThrow('recipient 1 cannot accept the dealt cards');
      expect(alice.toArray()).toEqual([resident, extra]);
      expect(alice.has(extra)).toBe(true);
      expect(otherSource.size).toBe(0);
      expect(deck.toArray()).toEqual([first, second]);
    });

    it('preserves source cards when a later source release callback freezes an earlier card', () => {
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const deck = new Deck({ cards: [first, second], owner: 'table' });
      const recipient = new CardCollection<Card<string, string>>();

      second.clearOwner = (): Card<string, string> => {
        Object.freeze(first);
        throw new Error('release failed');
      };

      expect(() => deck.deal(2, [recipient])).toThrow('release failed');
      expect(deck.toArray()).toEqual([first, second]);
      expect(deck.has(first)).toBe(true);
      expect(deck.has(second)).toBe(true);
      expect(first.owner).toBe('table');
      expect(second.owner).toBe('table');
      expect(recipient.size).toBe(0);
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
    });

    it('restores the deck and recipients when a recipient fails after ownership release', () => {
      const table = { name: 'table' };
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const deck = new Deck({ cards: [first, second], owner: table });
      const alice = new CardCollection();
      const bob = new CardCollection({
        validator: (item): boolean => item.owner === table,
      });

      expect(() => deck.deal(1, [alice, bob])).toThrow(Error);
      expect(deck.toArray()).toEqual([first, second]);
      expect(first.owner).toBe(table);
      expect(second.owner).toBe(table);
      expect(alice.size).toBe(0);
      expect(bob.size).toBe(0);
    });
  });

  describe('when resetting', () => {
    it('clears the deck when no factory is configured', () => {
      const deck = new Deck({ cards: makeThree() });

      expect(deck.reset()).toBe(deck);
      expect(deck.size).toBe(0);
    });

    it('rebuilds independent cards from the factory and reapplies customization', () => {
      let generation = 0;
      const deck = new Deck({
        factory: (): Array<Card<string, string>> => {
          generation += 1;

          return [card('hearts', `A-${generation}`)];
        },
      });

      expect(deck.get(0).value).toBe('A-1');
      deck.reset();
      expect(deck.get(0).value).toBe('A-2');
      expect(deck.size).toBe(1);
    });

    it('restores the previous deck when replacement cards are rejected', () => {
      let generation = 0;
      const deck = new Deck({
        owner: 'table',
        factory: (): Array<Card<string, string>> => {
          generation += 1;

          if (generation === 1) {
            return [
              new Card({ symbol: 'hearts', value: 'A', id: 'a' }),
              new Card({ symbol: 'spades', value: 'K', id: 'k' }),
            ];
          }

          return [
            new Card({ symbol: 'clubs', value: '2', id: 'duplicate' }),
            new Card({ symbol: 'diamonds', value: '3', id: 'duplicate' }),
          ];
        },
      });
      const original = deck.toArray();

      expect(() => deck.reset()).toThrow(Error);
      expect(deck.toArray()).toEqual(original);
      expect(original.every((item): boolean => item.owner === 'table')).toBe(true);
      expect(deck.size).toBe(2);
    });

    it('restores an owned deck without revalidation when factory replacement fails', () => {
      const owner = { name: 'table' };
      let generation = 0;
      const deck = new Deck({
        owner,
        validator: (item): boolean => item.owner === undefined,
        factory: (): Array<Card<string, string>> => {
          generation += 1;

          if (generation === 1) {
            return [
              new Card({ symbol: 'hearts', value: 'A', id: 'a' }),
              new Card({ symbol: 'spades', value: 'K', id: 'k' }),
            ];
          }

          return [
            new Card({ symbol: 'clubs', value: '2', id: 'duplicate' }),
            new Card({ symbol: 'diamonds', value: '3', id: 'duplicate' }),
          ];
        },
      });
      const original = deck.toArray();

      expect(original.every((item): boolean => item.owner === owner)).toBe(true);
      expect(() => deck.reset()).toThrow('duplicate policy');
      expect(deck.toArray()).toEqual(original);
      expect(original.every((item): boolean => item.owner === owner)).toBe(true);
    });

    it('restores previous cards and retains a frozen replacement when cleanup fails', () => {
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const replacement = card('clubs', '2');
      const target = card('diamonds', '3');
      let frozen = false;
      const handler = {
        get(obj: Card<string, string>, property: PropertyKey): unknown {
          if (!frozen && property !== 'owner' && deck.has(replacement)) {
            frozen = true;
            Object.freeze(replacement);
            throw new Error('replacement failed');
          }

          return (obj as unknown as Record<PropertyKey, unknown>)[property];
        },
      };
      const proxyApi = (
        globalThis as unknown as {
          Proxy: {
            revocable<T extends object>(target: T, handler: object): { proxy: T; revoke(): void };
          };
        }
      ).Proxy;
      const { proxy: secondReplacement } = proxyApi.revocable(target, handler);
      const deck = new Deck<Card<string, string>, string>({
        cards: [first, second],
        owner: 'table',
        factory: (): Array<Card<string, string>> => [replacement, secondReplacement],
      });

      expect(() => deck.reset()).toThrow('replacement failed');

      const restored = deck.toArray();

      expect(restored).toEqual([first, second, replacement]);
      expect(restored.every((item): boolean => item.owner === 'table')).toBe(true);
      expect(deck.has(replacement)).toBe(true);
      expect(() => new CardCollection().add(replacement)).toThrow(
        'already belongs to another collection',
      );
    });

    it('contains owner-setter reentrancy during reset restoration', () => {
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const extra = card('clubs', '2');
      const deck = new Deck({
        owner: 0,
        cards: [first, second],
        factory: (): Array<Card<string, string>> => [
          new Card({ symbol: 'clubs', value: '3', id: 'duplicate' }),
          new Card({ symbol: 'diamonds', value: '4', id: 'duplicate' }),
        ],
      });
      const originalAssignOwner = first.assignOwner.bind(first);

      first.clearOwner = (): Card<string, string> => {
        originalAssignOwner(-0);

        return first;
      };

      let lockError: unknown;

      first.assignOwner = (nextOwner: unknown): Card<string, string> => {
        try {
          deck.add(extra);
        } catch (error) {
          lockError = error;
          throw error;
        }

        return originalAssignOwner(nextOwner);
      };

      expect(() => deck.reset()).toThrow('duplicate policy');
      expect(lockError).toBeInstanceOf(Error);
      expect(deck.toArray()).toEqual([first, second]);
      expect(deck.has(extra)).toBe(false);
      expect(1 / (first.owner as unknown as number)).toBe(Infinity);
      expect(1 / (second.owner as unknown as number)).toBe(Infinity);
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
      expect(deck.add(extra)).toBe(deck);
    });

    it('rejects a factory that stops returning an array', () => {
      let valid = true;
      const deck = new Deck({
        factory: (): Array<Card<string, string>> =>
          valid ? makeThree() : ('nope' as unknown as Array<Card<string, string>>),
      });

      valid = false;
      expect(() => deck.reset()).toThrow(TypeError);
      expect(deck.size).toBe(3);
    });
  });

  describe('when cloning and serializing', () => {
    it('clones the deck with independent cards and the same configuration', () => {
      const original = new Deck({
        cards: [new Card({ symbol: 'hearts', value: 'A', id: 'one' })],
        owner: 'alice',
        duplicatePolicy: 'reject-equivalent',
        comparator: (left, right): number => left.value.localeCompare(right.value),
        factory: (): Array<Card<string, string>> => [new Card({ symbol: 'clubs', value: '2' })],
      });
      const clone = original.clone();

      expect(clone).not.toBe(original);
      expect(clone.size).toBe(1);
      expect(clone.get(0)).not.toBe(original.get(0));
      expect(clone.get(0).id).toBeUndefined();
      expect(clone.owner).toBeUndefined();
      expect(clone.duplicatePolicy).toBe('reject-equivalent');
      expect(clone.comparator).toBe(original.comparator);

      clone.reset();
      expect(clone.get(0).value).toBe('2');
      expect(original.get(0).value).toBe('A');

      const preserved = original.clone({ preserveId: true, preserveOwner: true });

      expect(preserved.get(0).id).toBe('one');
      expect(preserved.owner).toBe('alice');
      expect(preserved.get(0).owner).toBe('alice');
      expect(() => original.clone(null as unknown as Record<string, boolean>)).toThrow(TypeError);
    });

    it('preserves individual card owners when cloning with preserveOwner', () => {
      const deck = new Deck({ cards: [card('hearts', 'A'), card('spades', 'K')], owner: 'alice' });

      deck.get(1).assignOwner('bob');

      const preserved = deck.clone({ preserveOwner: true });

      expect(preserved.owner).toBe('alice');
      expect(preserved.get(0).owner).toBe('alice');
      expect(preserved.get(1).owner).toBe('bob');

      const dropped = deck.clone();

      expect(dropped.owner).toBeUndefined();
      expect(dropped.get(0).owner).toBeUndefined();
      expect(dropped.get(1).owner).toBeUndefined();
    });

    it('applies the validator passed to fromJSON', () => {
      const data = new Deck({ cards: [new Card({ symbol: 'a', value: 1 })] }).toJSON();

      expect(() => Deck.fromJSON(data, { validator: (): boolean => false })).toThrow('validator');
    });

    it('round-trips through fromJSON and validates input', () => {
      const original = new Deck({
        cards: [
          new Card({ symbol: 'hearts', value: 'A', id: 'a' }),
          new Card({ symbol: 'spades', value: 'K', attributes: { x: 1 } }),
        ],
      });
      const restored = Deck.fromJSON(original.toJSON());

      expect(restored).not.toBe(original);
      expect(restored.toJSON()).toEqual(original.toJSON());
      expect(restored.get(0)).not.toBe(original.get(0));
      expect(() => Deck.fromJSON('nope' as unknown as Card[])).toThrow(TypeError);
      expect(() => Deck.fromJSON([], null as unknown as DeckOptions)).toThrow(TypeError);
    });
  });

  describe('when delegating collection operations', () => {
    it('exposes configuration getters', () => {
      const comparator = (left: Card<string, string>, right: Card<string, string>): number =>
        left.value.localeCompare(right.value);
      const random = (): number => 0.5;
      const validator = (item: Card<string, string>): boolean => item.value.length > 0;
      const areEquivalent = (left: Card<string, string>, right: Card<string, string>): boolean =>
        left.value === right.value;
      const deck = new Deck({
        cards: makeThree(),
        duplicatePolicy: 'reject-equivalent',
        comparator,
        random,
        validator,
        areEquivalent,
      });

      expect(deck.duplicatePolicy).toBe('reject-equivalent');
      expect(deck.comparator).toBe(comparator);
      expect(deck.random).toBe(random);
      expect(deck.validator).toBe(validator);
      expect(deck.areEquivalent).toBe(areEquivalent);
    });

    it('delegates queries and iteration', () => {
      const cards = makeThree();
      const deck = new Deck({
        cards: [
          new Card({ symbol: 'hearts', value: 'A', id: 'a', category: 'red' }),
          new Card({ symbol: 'spades', value: 'K', id: 'k', category: 'black' }),
          new Card({ symbol: 'hearts', value: '2', id: 'two', category: 'red' }),
        ],
      });
      const visited: string[] = [];

      deck.forEach((item, index): void => {
        visited.push(`${index}:${item.value}`);
      });

      expect(deck.toArray().length).toBe(3);
      expect(deck.get(0).value).toBe('A');
      expect(deck.first()?.value).toBe('A');
      expect(deck.last()?.value).toBe('2');
      expect(visited).toEqual(['0:A', '1:K', '2:2']);
      expect(deck.map((item): string => item.value)).toEqual(['A', 'K', '2']);
      expect(deck.filter((item): boolean => item.symbol === 'hearts').length).toBe(2);
      expect(deck.find((item): boolean => item.value === 'K')?.symbol).toBe('spades');
      expect(deck.findById('two')?.value).toBe('2');
      expect(deck.findById('missing')).toBeUndefined();
      expect(deck.has(deck.get(0))).toBe(true);
      expect(deck.has(cards[0])).toBe(false);
      expect(deck.hasId('a')).toBe(true);
      expect(deck.hasId('missing')).toBe(false);
      expect(deck.some((item): boolean => item.value === 'A')).toBe(true);
      expect(deck.every((item): boolean => item.symbol.length > 0)).toBe(true);
      expect(deck.canAdd(card('clubs', '3'))).toBe(true);
      expect(deck.canAddMany([card('clubs', '3'), card('clubs', '4')])).toBe(true);
    });

    it('delegates mutations and ownership', () => {
      const deck = new Deck();
      const first = card('hearts', 'A', 'a');
      const second = card('spades', 'K', 'k');
      const third = card('clubs', '2', 'two');

      expect(deck.add(first)).toBe(deck);
      expect(deck.addMany([second, third])).toBe(deck);
      expect(deck.size).toBe(3);
      expect(deck.insert(0, card('diamonds', '3'))).toBe(deck);
      expect(deck.insertMany(0, [card('diamonds', '4')])).toBe(deck);
      expect(deck.removeById('two')).toBe(third);
      expect(deck.remove(deck.first() as Card<string, string>)).toBeDefined();
      expect(deck.removeAt(0)).toBeDefined();
      expect(deck.removeWhere((item): boolean => item.value === 'A').length).toBe(1);
      expect(deck.discard(deck.get(0))).toHaveLength(1);
      expect(deck.assignOwner('alice')).toBe(deck);
      expect(deck.owner).toBe('alice');
      expect(deck.clearOwner()).toBe(deck);
      expect(deck.owner).toBeUndefined();
      expect(deck.clear()).toBe(deck);
      expect(deck.isEmpty).toBe(true);
    });

    it('delegates ordering, grouping, shuffling, and transfers', () => {
      const deck = new Deck({
        cards: [
          new Card({ symbol: 'hearts', value: '2', category: 'red' }),
          new Card({ symbol: 'spades', value: 'A', category: 'black' }),
          new Card({ symbol: 'hearts', value: 'K', category: 'red' }),
        ],
        random: (): number => 0.25,
      });

      expect(deck.sort((left, right): number => left.value.localeCompare(right.value))).toBe(deck);
      expect(deck.toArray().map((item): string => item.value)).toEqual(['2', 'A', 'K']);
      expect(deck.reverse()).toBe(deck);
      expect(deck.toArray().map((item): string => item.value)).toEqual(['K', 'A', '2']);
      expect(deck.cut(1)).toBe(deck);
      expect(deck.toArray().map((item): string => item.value)).toEqual(['A', '2', 'K']);
      expect(deck.groupBy((item): string => item.category ?? '').length).toBe(2);
      expect(deck.groupBySymbol().map((group): unknown => group.key)).toEqual(['spades', 'hearts']);
      expect(deck.groupByValue().length).toBe(3);
      expect(deck.groupByCategory().map((group): unknown => group.key)).toEqual(['black', 'red']);
      expect(deck.shuffle()).toBe(deck);

      const target = new CardCollection<Card<string, string>>();
      const moved = deck.transferTo(target, deck.get(0));

      expect(moved).toHaveLength(1);
      expect(target.size).toBe(1);
      expect(deck.size).toBe(2);
    });
  });
});
