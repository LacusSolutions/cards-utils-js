import { describe, expect, it } from 'bun:test';

import { Card } from '../src/card';
import {
  CardCollection,
  type CardCollectionOptions,
  type CardReceiver,
  DEFAULT_DUPLICATE_POLICY,
} from '../src/collection';
import { Deck } from '../src/deck';

function card(symbol: string, value: string, id?: string): Card<string, string> {
  return new Card<string, string>({ symbol, value, id });
}

const originalCardOwnerGetter = Object.getOwnPropertyDescriptor(Card.prototype, 'owner')?.get as (
  this: Card,
) => unknown;

function makeThree(): Array<Card<string, string>> {
  return [card('hearts', 'A'), card('spades', 'K'), card('hearts', '2')];
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (1664525 * state + 1013904223) >>> 0;

    return state / 4294967296;
  };
}

describe('CardCollection', () => {
  describe('when constructed', () => {
    it('starts empty by default with the documented default duplicate policy', () => {
      const collection = new CardCollection();

      expect(collection.size).toBe(0);
      expect(collection.isEmpty).toBe(true);
      expect(collection.owner).toBeUndefined();
      expect(collection.duplicatePolicy).toBe(DEFAULT_DUPLICATE_POLICY);
      expect(collection.comparator).toBeUndefined();
      expect(collection.toArray()).toEqual([]);
      expect(collection.first()).toBeUndefined();
      expect(collection.last()).toBeUndefined();
    });

    it('populates initial cards and claims them for the collection owner', () => {
      const cards = makeThree();
      const collection = new CardCollection({ cards, owner: 'alice' });

      expect(collection.size).toBe(3);
      expect(collection.isEmpty).toBe(false);
      expect(collection.owner).toBe('alice');
      expect(collection.duplicatePolicy).toBe('reject-id');
      expect(collection.toArray()).toEqual(cards);
      expect(collection.toArray()).not.toBe(cards);
      expect(cards[0].owner).toBe('alice');
    });

    it('rejects invalid options and initial card lists', () => {
      expect(() => new CardCollection(null as unknown as CardCollectionOptions)).toThrow(TypeError);
      expect(() => new CardCollection([] as unknown as CardCollectionOptions)).toThrow(TypeError);
      expect(() => new CardCollection({ cards: 'nope' as unknown as Card[] })).toThrow(TypeError);
      expect(
        () =>
          new CardCollection({
            duplicatePolicy: 'invalid' as unknown as 'allow',
          }),
      ).toThrow(TypeError);
      expect(
        () =>
          new CardCollection({
            comparator: 'not-a-function' as unknown as () => number,
          }),
      ).toThrow(TypeError);
      expect(
        () =>
          new CardCollection({
            random: 'not-a-function' as unknown as () => number,
          }),
      ).toThrow(TypeError);
      expect(
        () =>
          new CardCollection({
            validator: 'not-a-function' as unknown as () => boolean,
          }),
      ).toThrow(TypeError);
      expect(
        () =>
          new CardCollection({
            areEquivalent: 'not-a-function' as unknown as () => boolean,
          }),
      ).toThrow(TypeError);
    });
  });

  describe('when handling duplicates and validation', () => {
    it('allows equivalent definitions and rejects duplicate physical identifiers by default', () => {
      const collection = new CardCollection();
      const first = card('hearts', 'A', 'id-1');
      const second = card('hearts', 'A', 'id-2');

      collection.add(first).add(second);

      expect(collection.size).toBe(2);
      expect(first.isEquivalentTo(second)).toBe(true);
      expect(() => collection.add(card('spades', '2', 'id-1'))).toThrow(Error);
      expect(collection.size).toBe(2);
    });

    it('allows all duplicate kinds when the policy is allow', () => {
      const collection = new CardCollection({ duplicatePolicy: 'allow' });
      const first = card('hearts', 'A', 'same');

      collection
        .add(first)
        .add(card('hearts', 'A', 'same'))
        .add(card('hearts', 'A', 'same'));

      expect(collection.size).toBe(3);
      expect(() => collection.add(first)).toThrow(Error);
    });

    it('rejects equivalent definitions when configured', () => {
      const collection = new CardCollection({ duplicatePolicy: 'reject-equivalent' });

      collection.add(card('hearts', 'A', 'one'));

      expect(collection.canAdd(card('hearts', 'A', 'two'))).toBe(false);
      expect(() => collection.add(card('hearts', 'A', 'two'))).toThrow(Error);
      expect(collection.size).toBe(1);
    });

    it('supports a custom duplicate predicate', () => {
      const collection = new CardCollection({
        duplicatePolicy: (existing, incoming): boolean => existing.value === incoming.value,
      });

      collection.add(card('hearts', 'A'));

      expect(collection.canAdd(card('spades', 'A'))).toBe(false);
      expect(collection.canAdd(card('spades', 'K'))).toBe(true);
      expect(() => collection.add(card('spades', 'A'))).toThrow(Error);
    });

    it('compares only the incoming card when adding cards one at a time', () => {
      let comparisons = 0;
      const collection = new CardCollection<Card<string, string>>({
        duplicatePolicy: (): boolean => {
          comparisons += 1;

          return false;
        },
      });

      for (let index = 0; index < 50; index += 1) {
        collection.add(card('hearts', String(index)));
      }

      // Preflight and commit each compare the card with every stored card once.
      expect(comparisons).toBe(50 * 49);
    });

    it('passes the stored card first to the equivalence predicate', () => {
      const pairs: string[] = [];
      const collection = new CardCollection<Card<string, string>>({
        cards: [card('hearts', 'stored')],
        duplicatePolicy: 'reject-equivalent',
        areEquivalent: (existing, incoming): boolean => {
          pairs.push(`${existing.value}:${incoming.value}`);

          return false;
        },
      });

      collection.canAdd(card('hearts', 'incoming'));
      expect(pairs).toEqual(['stored:incoming']);
    });

    it('supports custom equivalence for reject-equivalent', () => {
      const collection = new CardCollection({
        duplicatePolicy: 'reject-equivalent',
        areEquivalent: (existing, incoming): boolean => existing.value === incoming.value,
      });

      collection.add(card('hearts', 'A'));

      expect(collection.canAdd(card('spades', 'A'))).toBe(false);
      expect(collection.canAdd(card('spades', 'K'))).toBe(true);
    });

    it('rejects the same card instance regardless of policy', () => {
      const collection = new CardCollection({ duplicatePolicy: 'allow' });
      const first = card('hearts', 'A');

      collection.add(first);

      expect(collection.canAdd(first)).toBe(false);
      expect(() => collection.add(first)).toThrow(Error);
    });

    it('prevents the same physical instance from belonging to multiple collections', () => {
      const first = new CardCollection();
      const second = new CardCollection();
      const item = card('hearts', 'A');

      first.add(item);

      expect(() => second.add(item)).toThrow(Error);
      expect(() => second.insert(0, item)).toThrow(Error);
      expect(second.size).toBe(0);
      expect(first.has(item)).toBe(true);

      first.remove(item);
      second.add(item);

      expect(second.has(item)).toBe(true);
      expect(first.has(item)).toBe(false);

      second.discard(item);
      first.add(item);

      expect(first.has(item)).toBe(true);
    });

    it('applies a validator and reports rejection without mutating', () => {
      const collection = new CardCollection({
        validator: (candidate): boolean => candidate.value !== 'blocked',
      });

      expect(collection.canAdd(card('hearts', 'allowed'))).toBe(true);
      expect(collection.canAdd(card('hearts', 'blocked'))).toBe(false);
      expect(() => collection.add(card('hearts', 'blocked'))).toThrow(Error);
      expect(collection.size).toBe(0);
    });

    it('validates batches sequentially and atomically', () => {
      const collection = new CardCollection({ duplicatePolicy: 'reject-id' });
      const first = card('hearts', 'A', 'dup');
      const second = card('spades', 'K', 'dup');

      expect(collection.canAddMany([card('hearts', 'A', 'x'), card('hearts', 'A', 'x')])).toBe(
        false,
      );
      expect(collection.canAddMany([first, second])).toBe(false);
      expect(() => collection.addMany([first, second, card('clubs', '2')])).toThrow(Error);
      expect(collection.size).toBe(0);
      expect(collection.has(first)).toBe(false);
    });

    it('treats non-array and non-card values as rejected by canAddMany', () => {
      const collection = new CardCollection();

      expect(collection.canAddMany('nope' as unknown as Card[])).toBe(false);
      expect(collection.canAddMany([{} as unknown as Card])).toBe(false);
      expect(() => collection.addMany('nope' as unknown as Card[])).toThrow(TypeError);
      expect(() => collection.addMany([{} as unknown as Card])).toThrow(TypeError);
    });

    it('keeps add and insert batches atomic when membership cannot be attached', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const first = card('hearts', 'A');
      const blocked = Object.preventExtensions(card('spades', 'K'));

      expect(() => collection.addMany([first, blocked])).toThrow(TypeError);
      expect(collection.size).toBe(0);
      expect(first.owner).toBeUndefined();
      expect(blocked.owner).toBeUndefined();

      const existing = card('clubs', '2');

      collection.add(existing);
      expect(() => collection.insertMany(0, [first, blocked])).toThrow(TypeError);
      expect(collection.toArray()).toEqual([existing]);
      expect(first.owner).toBeUndefined();
      expect(collection.canAddMany([first, blocked])).toBe(false);
    });

    it('rejects cards moved to another collection by a validator before commit', () => {
      const target = new CardCollection();
      const item = card('hearts', 'A');
      let moved = false;
      const source = new CardCollection({
        validator: (candidate): boolean => {
          if (!moved) {
            moved = true;
            target.add(candidate);
          }

          return true;
        },
      });

      expect(() => source.add(item)).toThrow(Error);
      expect(source.size).toBe(0);
      expect(target.toArray()).toEqual([item]);
    });

    it('rejects reentrant additions during validation without duplicating cards', () => {
      let entered = false;
      const item = card('hearts', 'A');
      const collection = new CardCollection<Card<string, string>>({
        validator: (candidate): boolean => {
          if (!entered) {
            entered = true;
            collection.add(candidate);
          }

          return true;
        },
      });

      expect(() => collection.add(item)).toThrow(Error);
      expect(collection.toArray()).toEqual([item]);
    });

    it('canAdd checks a single card', () => {
      const collection = new CardCollection();

      expect(collection.canAdd(card('hearts', 'A'))).toBe(true);
      expect(collection.canAdd({} as unknown as Card)).toBe(false);
    });
  });

  describe('when adding, inserting and removing cards', () => {
    it('adds multiple cards and allows chaining', () => {
      const collection = new CardCollection();
      const cards = makeThree();

      expect(collection.addMany(cards)).toBe(collection);
      expect(collection.size).toBe(3);
      expect(collection.toArray()).toEqual(cards);
      expect(collection.add).toBeTypeOf('function');
    });

    it('inserts cards at boundaries and middle positions', () => {
      const collection = new CardCollection();
      const [first, second, third] = makeThree();

      collection.insert(0, first);
      collection.insertMany(1, [second, third]);
      collection.insert(0, card('clubs', '2'));

      expect(collection.map((item) => item.symbol)).toEqual([
        'clubs',
        'hearts',
        'spades',
        'hearts',
      ]);
      expect(() => collection.insert(-1, card('hearts', '3'))).toThrow(RangeError);
      expect(() => collection.insert(collection.size + 1, card('hearts', '3'))).toThrow(RangeError);
      expect(() => collection.insert(1.5, card('hearts', '3'))).toThrow(RangeError);
      expect(() => collection.insertMany(0, 'nope' as unknown as Card[])).toThrow(TypeError);
    });

    it('leaves the collection unchanged when insertion fails validation', () => {
      const collection = new CardCollection({ duplicatePolicy: 'reject-id' });
      const existing = card('hearts', 'A', 'same');

      collection.add(existing);

      expect(() =>
        collection.insertMany(0, [card('spades', 'K', 'ok'), card('clubs', '2', 'same')]),
      ).toThrow(Error);
      expect(collection.toArray()).toEqual([existing]);
    });

    it('rejects cards attached elsewhere by assignOwner during batch commits', () => {
      for (const method of ['addMany', 'insertMany'] as const) {
        const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
        const third = new CardCollection<Card<string, string>>();
        const item = card('hearts', 'A');
        const originalAssignOwner = item.assignOwner.bind(item);

        item.assignOwner = (owner: unknown): Card<string, string> => {
          if (owner === 'alice') {
            third.add(item);

            return item;
          }

          return originalAssignOwner(owner);
        };

        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany' ? collection.addMany([item]) : collection.insertMany(0, [item]);

        expect(action).toThrow('already belongs to another collection');
        expect(collection.size).toBe(0);
        expect(third.size).toBe(0);
        expect(item.owner).toBeUndefined();
        expect(() => new CardCollection().add(item)).not.toThrow();
      }
    });

    it('avoids orphaned frozen cards when duplicate callbacks reject before attachment', () => {
      const collection = new CardCollection<Card<string, string>>({
        owner: 'alice',
        duplicatePolicy: (existing, incoming): boolean => {
          if (existing.value === 'A' && incoming.value === 'K' && incoming.owner === 'alice') {
            Object.freeze(incoming);

            return true;
          }

          return false;
        },
      });
      const existing = card('hearts', 'A');
      const incoming = card('spades', 'K');

      collection.add(existing);

      expect(() => collection.add(incoming)).toThrow('duplicate policy');
      expect(collection.toArray()).toEqual([existing]);
      expect(collection.has(incoming)).toBe(false);
      expect(collection.remove(incoming)).toBeUndefined();
      expect(() => new CardCollection().add(incoming)).toThrow(
        'cannot track collection membership',
      );
    });

    it('restores existing card owners when a batch commit rolls back', () => {
      for (const method of ['addMany', 'insertMany'] as const) {
        const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
        const existing = card('clubs', '2');
        const first = card('hearts', 'A');
        const second = card('spades', 'K');
        const originalFirstAssignOwner = first.assignOwner.bind(first);

        collection.add(existing);

        first.assignOwner = (owner: unknown): Card<string, string> => {
          existing.clearOwner();

          return originalFirstAssignOwner(owner);
        };
        second.assignOwner = (): Card<string, string> => {
          throw new Error('owner commit failed');
        };

        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany'
            ? collection.addMany([first, second])
            : collection.insertMany(0, [first, second]);

        expect(action).toThrow('owner commit failed');
        expect(collection.toArray()).toEqual([existing]);
        expect(existing.owner).toBe('alice');
      }
    });

    it('preserves existing/incoming argument order during duplicate revalidation', () => {
      const collection = new CardCollection<Card<string, string>>({
        duplicatePolicy: (existing, incoming): boolean =>
          Number(existing.value) < Number(incoming.value),
      });
      const existing = card('hearts', '10');
      const incoming = card('spades', '5');

      collection.add(existing);

      expect(collection.insert(0, incoming)).toBe(collection);

      const extra = card('clubs', '1');

      expect(collection.add(extra)).toBe(collection);
      expect(collection.toArray()).toEqual([incoming, existing, extra]);
    });

    it('detects ownership-induced conflicts between existing cards in admission order', () => {
      const collection = new CardCollection<Card<string, string>>({
        owner: 'alice',
        duplicatePolicy: (existing, incoming): boolean =>
          existing.owner === 'conflict-old' && incoming.owner === 'conflict-new',
      });
      const first = card('hearts', '1');
      const second = card('spades', '2');

      collection.addMany([first, second]);
      collection.reverse();

      const incoming = card('clubs', '3');

      incoming.assignOwner = (): Card<string, string> => {
        first.assignOwner('conflict-old');
        second.assignOwner('conflict-new');

        return incoming;
      };

      expect(() => collection.add(incoming)).toThrow('duplicate policy');
      expect(collection.toArray()).toEqual([second, first]);
      expect(first.owner).toBe('alice');
      expect(second.owner).toBe('alice');
    });

    it('rejects batch additions when admission sequence cannot be recorded', () => {
      for (const method of ['addMany', 'insertMany'] as const) {
        const collection = new CardCollection<Card<string, string>>();
        const item = card('hearts', 'A');

        Object.defineProperty(item, '__cardsUtilsCollection', {
          configurable: true,
          enumerable: false,
          value: undefined,
          writable: true,
        });
        Object.preventExtensions(item);

        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany' ? collection.addMany([item]) : collection.insertMany(0, [item]);

        expect(action).toThrow('admission sequence cannot be recorded');
        expect(collection.size).toBe(0);
        expect(collection.has(item)).toBe(false);
      }
    });

    it('keeps storage consistent when rollback cannot detach a frozen attached card', () => {
      for (const method of ['addMany', 'insertMany'] as const) {
        const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
        const first = card('hearts', 'A');
        const secondTarget = card('spades', 'K');
        let frozen = false;
        const handler = {
          get(obj: Card<string, string>, property: PropertyKey): unknown {
            if (!frozen && property !== 'owner' && collection.has(first)) {
              frozen = true;
              Object.freeze(first);
              throw new Error('membership read failed');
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
        const { proxy: second } = proxyApi.revocable(secondTarget, handler);

        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany'
            ? collection.addMany([first, second])
            : collection.insertMany(0, [first, second]);

        expect(action).toThrow('membership read failed');
        expect(collection.toArray()).toEqual([first]);
        expect(collection.has(first)).toBe(true);
        expect(() => collection.remove(first)).toThrow(TypeError);
        expect(() => new CardCollection().add(first)).toThrow(
          'already belongs to another collection',
        );
      }
    });

    it('restores source admission sequences after failed transfer rollback', () => {
      const source = new CardCollection<Card<string, string>>({
        duplicatePolicy: (existing, incoming): boolean =>
          Number(existing.value) < Number(incoming.value),
      });
      const ten = card('hearts', '10');
      const five = card('spades', '5');
      const accepted = new CardCollection<Card<string, string>>();

      accepted.addMany([card('clubs', '1'), card('diamonds', '2')]);
      source.addMany([ten, five]);

      const target: CardReceiver<Card<string, string>> = {
        addMany: (cards): void => {
          accepted.addMany(cards);
          throw new Error('commit failed');
        },
        canAddMany: (): boolean => true,
        remove: (item): Card<string, string> | undefined => accepted.remove(item),
      };

      expect(() => source.transferTo(target, ten)).toThrow('commit failed');
      expect(source.toArray()).toEqual([ten, five]);
      expect(accepted.size).toBe(2);

      const one = card('clubs', '1');

      expect(source.add(one)).toBe(source);
      expect(source.toArray()).toEqual([ten, five, one]);
    });

    it('restores writable non-configurable admission metadata on rollback', () => {
      const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const existing = card('hearts', 'A');
      const incoming = card('spades', 'K');

      collection.add(existing);

      incoming.assignOwner = (): Card<string, string> => {
        Object.defineProperty(existing, '__cardsUtilsAdmissionSequence', {
          configurable: false,
          enumerable: false,
          value: 42,
          writable: true,
        });
        throw new Error('owner failed');
      };

      expect(() => collection.add(incoming)).toThrow('owner failed');
      expect((existing as unknown as Record<string, unknown>).__cardsUtilsAdmissionSequence).toBe(
        0,
      );
    });

    it('rejects admission metadata when defineProperty does not store it', () => {
      const target = card('hearts', 'A');
      const proxyApi = (
        globalThis as unknown as {
          Proxy: new <T extends object>(target: T, handler: object) => T;
        }
      ).Proxy;
      const proxy = new proxyApi(target, {
        defineProperty(): boolean {
          return true;
        },
      });
      const collection = new CardCollection<Card<string, string>>();

      expect(() => collection.add(proxy)).toThrow('admission sequence cannot be recorded');
      expect(collection.size).toBe(0);
    });

    it('rechecks membership after the admission write', () => {
      for (const method of ['addMany', 'insertMany'] as const) {
        const third = new CardCollection<Card<string, string>>();
        const target = card('hearts', 'A');
        let trapFired = false;
        const proxyApi = (
          globalThis as unknown as {
            Proxy: new <T extends object>(target: T, handler: object) => T;
          }
        ).Proxy;
        const handler = {
          defineProperty(
            obj: Card<string, string>,
            property: PropertyKey,
            descriptor: PropertyDescriptor,
          ): boolean {
            if (!trapFired && property === '__cardsUtilsAdmissionSequence') {
              trapFired = true;
              third.add(proxy);
            }

            Object.defineProperty(obj, property, descriptor);

            return true;
          },
        };

        const proxy = new proxyApi(target, handler);

        const collection = new CardCollection<Card<string, string>>();
        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany' ? collection.addMany([proxy]) : collection.insertMany(0, [proxy]);

        expect(action).toThrow('already belongs to another collection');
        expect(collection.size).toBe(0);
        expect(third.size).toBe(0);
        expect(() => new CardCollection().add(proxy)).not.toThrow();
      }
    });

    it('rejects batches when membership verification replaces the admission sequence', () => {
      const admissionKey = '__cardsUtilsAdmissionSequence';
      const membershipKey = '__cardsUtilsCollection';

      for (const method of ['addMany', 'insertMany'] as const) {
        const third = new CardCollection<Card<string, string>>();

        third.addMany([card('clubs', '1'), card('diamonds', '2')]);

        const target = card('hearts', '10');
        let armed = true;
        let phase = 0;
        const proxyApi = (
          globalThis as unknown as {
            Proxy: new <T extends object>(target: T, handler: object) => T;
          }
        ).Proxy;
        const handler = {
          defineProperty(
            obj: Card<string, string>,
            property: PropertyKey,
            descriptor: PropertyDescriptor,
          ): boolean {
            if (
              armed
              && phase === 0
              && property === admissionKey
              && typeof descriptor.value === 'number'
            ) {
              armed = false;
              phase = 1;
            }

            Object.defineProperty(obj, property, descriptor);

            return true;
          },
          get(obj: Card<string, string>, property: PropertyKey): unknown {
            if (phase === 1 && property === membershipKey) {
              phase = 2;
              third.add(proxy);
              third.remove(proxy);
              phase = 0;
            }

            return (obj as unknown as Record<PropertyKey, unknown>)[property];
          },
        };
        const proxy = new proxyApi(target, handler);
        const collection = new CardCollection<Card<string, string>>({
          duplicatePolicy: (existing, incoming): boolean =>
            Number(existing.value) < Number(incoming.value),
        });
        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany' ? collection.addMany([proxy]) : collection.insertMany(0, [proxy]);

        expect(action).toThrow('admission sequence changed during membership verification');
        expect(collection.size).toBe(0);
        expect(third.size).toBe(2);
        expect(() => new CardCollection().add(proxy)).not.toThrow();
      }
    });

    it('rejects batch additions when admission sequence capture fails before mutation', () => {
      const admissionKey = '__cardsUtilsAdmissionSequence';

      for (const method of ['addMany', 'insertMany'] as const) {
        const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
        const target = card('hearts', 'A');
        let remainingReadFailures = 2;
        let descriptorFails = true;
        const proxyApi = (
          globalThis as unknown as {
            Proxy: new <T extends object>(target: T, handler: object) => T;
          }
        ).Proxy;
        const proxy = new proxyApi(target, {
          get(obj: Card<string, string>, property: PropertyKey): unknown {
            if (property === admissionKey && remainingReadFailures > 0) {
              remainingReadFailures -= 1;
              throw new Error('admission read failed');
            }

            return (obj as unknown as Record<PropertyKey, unknown>)[property];
          },
          getOwnPropertyDescriptor(
            obj: Card<string, string>,
            property: PropertyKey,
          ): PropertyDescriptor | undefined {
            if (property === admissionKey && descriptorFails) {
              descriptorFails = false;
              throw new Error('admission descriptor failed');
            }

            return Object.getOwnPropertyDescriptor(obj, property);
          },
        });
        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany' ? collection.addMany([proxy]) : collection.insertMany(0, [proxy]);

        expect(action).toThrow('admission sequence cannot be captured');
        expect(collection.size).toBe(0);
        expect(collection.has(proxy)).toBe(false);
        expect(proxy.owner).toBeUndefined();
        expect(() => new CardCollection().add(proxy)).not.toThrow();
      }
    });

    it('publishes membership before Proxy attachment traps can admit the card elsewhere', () => {
      const membershipKey = '__cardsUtilsCollection';

      for (const method of ['addMany', 'insertMany'] as const) {
        const source = new CardCollection<Card<string, string>>();
        const third = new CardCollection<Card<string, string>>();
        const target = card('hearts', 'A');
        let trapFired = false;
        let nestedError: unknown;
        const proxyApi = (
          globalThis as unknown as {
            Proxy: new <T extends object>(target: T, handler: object) => T;
          }
        ).Proxy;
        const handler = {
          defineProperty(
            obj: Card<string, string>,
            property: PropertyKey,
            descriptor: PropertyDescriptor,
          ): boolean {
            if (property === membershipKey && !trapFired) {
              trapFired = true;

              try {
                third.add(proxy);
              } catch (error) {
                nestedError = error;
              }
            }

            Object.defineProperty(obj, property, descriptor);

            return true;
          },
        };
        const proxy = new proxyApi(target, handler);
        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany' ? source.addMany([proxy]) : source.insertMany(0, [proxy]);

        expect(action).not.toThrow();
        expect(source.toArray()).toEqual([proxy]);
        expect(third.size).toBe(0);
        expect(nestedError).toBeInstanceOf(Error);
        expect(() => new CardCollection().add(proxy)).toThrow(
          'already belongs to another collection',
        );
      }
    });

    it('rechecks membership after attachment probes before publishing membership', () => {
      const admissionKey = '__cardsUtilsAdmissionSequence';
      const membershipKey = '__cardsUtilsCollection';

      for (const method of ['addMany', 'insertMany'] as const) {
        const source = new CardCollection<Card<string, string>>();
        const third = new CardCollection<Card<string, string>>();
        const target = card('hearts', 'A');
        let armed = false;
        let trapFired = false;
        const proxyApi = (
          globalThis as unknown as {
            Proxy: new <T extends object>(target: T, handler: object) => T;
          }
        ).Proxy;
        const handler = {
          defineProperty(
            obj: Card<string, string>,
            property: PropertyKey,
            descriptor: PropertyDescriptor,
          ): boolean {
            if (!trapFired && property === admissionKey && typeof descriptor.value === 'number') {
              trapFired = true;
              armed = true;
            }

            Object.defineProperty(obj, property, descriptor);

            return true;
          },
          getOwnPropertyDescriptor(
            obj: Card<string, string>,
            property: PropertyKey,
          ): PropertyDescriptor | undefined {
            if (armed && property === membershipKey) {
              armed = false;
              third.add(proxy);
            }

            return Object.getOwnPropertyDescriptor(obj, property);
          },
        };
        const proxy = new proxyApi(target, handler);
        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany' ? source.addMany([proxy]) : source.insertMany(0, [proxy]);

        expect(action).toThrow('already belongs to another collection');
        expect(source.size).toBe(0);
        expect(third.size).toBe(0);
        expect(() => new CardCollection().add(proxy)).not.toThrow();
      }
    });

    it('rejects membership attachment when defineProperty does not record the holder', () => {
      const membershipKey = '__cardsUtilsCollection';

      for (const method of ['addMany', 'insertMany'] as const) {
        const collection = new CardCollection<Card<string, string>>();
        const target = card('hearts', 'A');
        let skipped = false;
        const proxyApi = (
          globalThis as unknown as {
            Proxy: new <T extends object>(target: T, handler: object) => T;
          }
        ).Proxy;
        const proxy = new proxyApi(target, {
          defineProperty(
            obj: Card<string, string>,
            property: PropertyKey,
            descriptor: PropertyDescriptor,
          ): boolean {
            if (property === membershipKey && !skipped) {
              skipped = true;

              return true;
            }

            Object.defineProperty(obj, property, descriptor);

            return true;
          },
        });
        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany' ? collection.addMany([proxy]) : collection.insertMany(0, [proxy]);

        expect(action).toThrow('membership was not recorded');
        expect(collection.size).toBe(0);
        expect(() => new CardCollection().add(proxy)).not.toThrow();
      }
    });

    it('keeps one collection holding the card when admission capture attaches it elsewhere', () => {
      const admissionKey = '__cardsUtilsAdmissionSequence';
      const membershipKey = '__cardsUtilsCollection';

      for (const method of ['addMany', 'insertMany'] as const) {
        const source = new CardCollection<Card<string, string>>();
        const third = new CardCollection<Card<string, string>>();
        const target = card('hearts', 'A');
        let phase = 0;
        const proxyApi = (
          globalThis as unknown as {
            Proxy: new <T extends object>(target: T, handler: object) => T;
          }
        ).Proxy;
        const handler = {
          defineProperty(
            obj: Card<string, string>,
            property: PropertyKey,
            descriptor: PropertyDescriptor,
          ): boolean {
            if (phase === 0 && property === admissionKey && typeof descriptor.value === 'number') {
              phase = 1;
            }

            Object.defineProperty(obj, property, descriptor);

            return true;
          },
          get(obj: Card<string, string>, property: PropertyKey): unknown {
            if (property === membershipKey && phase === 1) {
              phase = 2;
            } else if (property === admissionKey && phase === 2) {
              phase = 0;
              third.add(proxy);
            }

            return (obj as unknown as Record<PropertyKey, unknown>)[property];
          },
        };
        const proxy = new proxyApi(target, handler);
        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany' ? source.addMany([proxy]) : source.insertMany(0, [proxy]);

        expect(action).not.toThrow();
        expect(source.toArray()).toEqual([proxy]);
        expect(third.size).toBe(0);
        expect(() => new CardCollection().add(proxy)).toThrow(
          'already belongs to another collection',
        );
      }
    });

    it('reapplies incoming owners after restoring existing-card admission metadata', () => {
      const admissionKey = '__cardsUtilsAdmissionSequence';

      for (const method of ['addMany', 'insertMany'] as const) {
        const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
        const existingTarget = card('hearts', 'A');
        const incoming = card('clubs', '2');
        let armed = false;
        const proxyApi = (
          globalThis as unknown as {
            Proxy: new <T extends object>(target: T, handler: object) => T;
          }
        ).Proxy;
        const existing = new proxyApi(existingTarget, {
          defineProperty(
            obj: Card<string, string>,
            property: PropertyKey,
            descriptor: PropertyDescriptor,
          ): boolean {
            if (armed && property === admissionKey) {
              armed = false;
              incoming.clearOwner();
            }

            Object.defineProperty(obj, property, descriptor);

            return true;
          },
        });

        collection.add(existing);
        incoming.assignOwner('carol');
        incoming.assignOwner = (): Card<string, string> => {
          armed = true;
          throw new Error('owner failed');
        };

        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany'
            ? collection.addMany([incoming])
            : collection.insertMany(0, [incoming]);

        expect(action).toThrow('owner failed');
        expect(collection.toArray()).toEqual([existing]);
        expect(existing.owner).toBe('alice');
        expect(incoming.owner).toBe('carol');
      }
    });

    it('does not erase admission sequences when snapshot capture is unreadable', () => {
      const admissionKey = '__cardsUtilsAdmissionSequence';
      const source = new CardCollection<Card<string, string>>({
        duplicatePolicy: (existing, incoming): boolean =>
          Number(existing.value) < Number(incoming.value),
      });
      const tenTarget = card('hearts', '10');
      const five = card('spades', '5');
      let armed = false;
      let admissionReadsToFail = 0;
      const handler = {
        get(obj: Card<string, string>, property: PropertyKey): unknown {
          if (armed && property === admissionKey && admissionReadsToFail > 0) {
            admissionReadsToFail -= 1;
            throw new Error('admission read failed');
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
      const { proxy: ten } = proxyApi.revocable(tenTarget, handler);
      const accepted = new CardCollection<Card<string, string>>();

      source.addMany([ten, five]);
      accepted.addMany([card('clubs', '1'), card('diamonds', '2')]);

      const target: CardReceiver<Card<string, string>> = {
        addMany: (cards): void => {
          accepted.addMany(cards);
          throw new Error('commit failed');
        },
        canAddMany: (): boolean => true,
        remove: (item): Card<string, string> | undefined => accepted.remove(item),
      };

      armed = true;
      admissionReadsToFail = 2;

      expect(() => source.transferTo(target, ten)).toThrow('commit failed');
      expect(source.toArray()).toEqual([ten, five]);
      expect(accepted.size).toBe(2);

      const one = card('clubs', '1');

      expect(source.add(one)).toBe(source);
      expect(source.toArray()).toEqual([ten, five, one]);
    });

    it('reapplies existing owners after incoming-card cleanup', () => {
      for (const method of ['addMany', 'insertMany'] as const) {
        const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
        const existing = card('clubs', '2');
        const third = new CardCollection<Card<string, string>>({ owner: 'bob' });
        const incoming = card('hearts', 'A');
        const originalAssignOwner = incoming.assignOwner.bind(incoming);

        collection.add(existing);

        incoming.assignOwner = (owner: unknown): Card<string, string> => {
          if (owner === 'alice') {
            third.add(incoming);
            throw new Error('commit failed');
          }

          return originalAssignOwner(owner);
        };
        incoming.clearOwner = (): Card<string, string> => {
          existing.clearOwner();
          throw new Error('release failed');
        };

        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany'
            ? collection.addMany([incoming])
            : collection.insertMany(0, [incoming]);

        expect(action).toThrow('commit failed');
        expect(collection.toArray()).toEqual([existing]);
        expect(existing.owner).toBe('alice');
        expect(third.has(incoming)).toBe(true);
      }
    });

    it('advances version when rollback retains a card', () => {
      const first = card('hearts', 'A', 'dup');
      const secondTarget = card('spades', 'K');
      const candidate = card('clubs', '2', 'dup');
      let frozen = false;
      const handler = {
        get(obj: Card<string, string>, property: PropertyKey): unknown {
          if (!frozen && property !== 'owner' && collection.has(first)) {
            frozen = true;
            Object.freeze(first);
            throw new Error('membership read failed');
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
      const { proxy: second } = proxyApi.revocable(secondTarget, handler);
      let triggered = false;

      const collection = new CardCollection<Card<string, string>>({
        validator: (item): boolean => {
          if (!triggered && item === candidate) {
            triggered = true;

            try {
              collection.addMany([first, second]);
            } catch {
              // Expected nested batch failure retaining the frozen first card.
            }
          }

          return true;
        },
      });

      expect(collection.canAdd(candidate)).toBe(false);
      expect(collection.toArray()).toEqual([first]);
      expect(collection.has(first)).toBe(true);
    });

    it('rechecks each card immediately before attachment during batch commits', () => {
      for (const method of ['addMany', 'insertMany'] as const) {
        const third = new CardCollection<Card<string, string>>();
        const first = card('hearts', 'A');
        const secondTarget = card('spades', 'K');
        let armed = false;
        const handler = {
          get(obj: Card<string, string>, property: PropertyKey): unknown {
            if (armed && property !== 'owner') {
              armed = false;
              third.add(first);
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
        const { proxy: second } = proxyApi.revocable(secondTarget, handler);
        const collection = new CardCollection<Card<string, string>>({
          owner: 'alice',
          duplicatePolicy: (_existing, incoming): boolean => {
            if (incoming === second && incoming.owner === 'alice') {
              armed = true;
            }

            return false;
          },
        });

        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany'
            ? collection.addMany([first, second])
            : collection.insertMany(0, [first, second]);

        expect(action).toThrow('already belongs to another collection');
        expect(collection.size).toBe(0);
        expect(third.size).toBe(0);
        expect(() => new CardCollection().add(first)).not.toThrow();
        expect(() => new CardCollection().add(second)).not.toThrow();
      }
    });

    it('restores existing owners without invoking public setters on rollback', () => {
      for (const method of ['addMany', 'insertMany'] as const) {
        const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
        const first = card('hearts', 'A');
        const second = card('spades', 'K');

        collection.addMany([first, second]);

        const originalSecondAssignOwner = second.assignOwner.bind(second);

        second.assignOwner = (owner: unknown): Card<string, string> => {
          first.clearOwner();

          return originalSecondAssignOwner(owner);
        };

        const incoming = card('clubs', '2');

        incoming.assignOwner = (): Card<string, string> => {
          second.clearOwner();
          throw new Error('owner failed');
        };

        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany'
            ? collection.addMany([incoming])
            : collection.insertMany(0, [incoming]);

        expect(action).toThrow('owner failed');
        expect(collection.toArray()).toEqual([first, second]);
        expect(first.owner).toBe('alice');
        expect(second.owner).toBe('alice');
      }
    });

    it('revalidates ownership-dependent duplicate policy after batch commits', () => {
      for (const method of ['addMany', 'insertMany'] as const) {
        const collection = new CardCollection<Card<string, string>>({
          owner: 'alice',
          duplicatePolicy: (existing, incoming): boolean =>
            existing.owner === 'marked' && incoming.owner === 'marked',
        });
        const first = card('hearts', 'A');
        const second = card('spades', 'K');
        const originalFirstAssignOwner = first.assignOwner.bind(first);
        const originalSecondAssignOwner = second.assignOwner.bind(second);

        first.assignOwner = (): Card<string, string> => {
          originalFirstAssignOwner('marked');
          originalSecondAssignOwner('marked');

          return first;
        };
        second.assignOwner = (): Card<string, string> => {
          originalSecondAssignOwner('marked');

          return second;
        };

        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany'
            ? collection.addMany([first, second])
            : collection.insertMany(0, [first, second]);

        expect(action).toThrow('duplicate policy');
        expect(collection.size).toBe(0);
        expect(first.owner).toBeUndefined();
        expect(second.owner).toBeUndefined();
        expect(() => new CardCollection().add(first)).not.toThrow();
        expect(() => new CardCollection().add(second)).not.toThrow();
      }
    });

    it('restores batch cards when two membership reads fail during rollback', () => {
      for (const method of ['addMany', 'insertMany'] as const) {
        const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
        const targetCard = card('hearts', 'A');
        const second = card('spades', 'K');
        let membershipFailures = 0;
        const handler = {
          get(obj: Card<string, string>, property: PropertyKey): unknown {
            if (membershipFailures > 0) {
              membershipFailures -= 1;
              throw new Error('membership read failed');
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
        const { proxy: first } = proxyApi.revocable(targetCard, handler);

        second.assignOwner = (): Card<string, string> => {
          membershipFailures = 2;
          throw new Error('owner commit failed');
        };

        const action = (): CardCollection<Card<string, string>> =>
          method === 'addMany'
            ? collection.addMany([first, second])
            : collection.insertMany(0, [first, second]);

        expect(action).toThrow('owner commit failed');
        expect(collection.size).toBe(0);
        expect(membershipFailures).toBe(0);
        expect(first.owner).toBeUndefined();
        expect(() => new CardCollection().add(first)).not.toThrow();
        expect(() => new CardCollection().add(second)).not.toThrow();
      }
    });

    it('rechecks batch membership after owner snapshot reads', () => {
      const collectionA = new CardCollection<Card<string, string>>();
      const collectionB = new CardCollection<Card<string, string>>();
      const item = card('hearts', 'A');

      let armed = true;

      Object.defineProperty(item, 'owner', {
        configurable: true,
        get(this: Card): unknown {
          if (armed) {
            armed = false;
            collectionB.add(item);
          }

          return originalCardOwnerGetter.call(this);
        },
      });

      expect(() => collectionA.add(item)).toThrow('already belongs to another collection');
      expect(collectionA.size).toBe(0);
      expect(collectionB.toArray()).toEqual([item]);
      expect(() => new CardCollection().add(item)).toThrow('already belongs to another collection');
    });

    it('rechecks inserted batch membership after owner snapshot reads', () => {
      const collectionA = new CardCollection<Card<string, string>>();
      const collectionB = new CardCollection<Card<string, string>>();
      const existing = card('clubs', '2');
      const item = card('hearts', 'A');

      collectionA.add(existing);

      let armed = true;

      Object.defineProperty(item, 'owner', {
        configurable: true,
        get(this: Card): unknown {
          if (armed) {
            armed = false;
            collectionB.add(item);
          }

          return originalCardOwnerGetter.call(this);
        },
      });

      expect(() => collectionA.insert(0, item)).toThrow('already belongs to another collection');
      expect(collectionA.toArray()).toEqual([existing]);
      expect(collectionB.toArray()).toEqual([item]);
      expect(() => new CardCollection().add(item)).toThrow('already belongs to another collection');
    });

    it('preserves holder state when reclaiming an incoming card fails', () => {
      const collectionA = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const collectionB = new CardCollection<Card<string, string>>({ owner: 'bob' });
      const item = card('hearts', 'A');
      const originalAssignOwner = item.assignOwner.bind(item);

      item.assignOwner = (owner: unknown): Card<string, string> => {
        if (owner === 'alice') {
          collectionB.add(item);
          throw new Error('commit failed');
        }

        return originalAssignOwner(owner);
      };
      item.clearOwner = (): Card<string, string> => {
        throw new Error('release failed');
      };

      expect(() => collectionA.add(item)).toThrow('commit failed');
      expect(collectionA.size).toBe(0);
      expect(collectionB.toArray()).toEqual([item]);
      expect(collectionB.has(item)).toBe(true);
      expect(item.owner).toBe('bob');
      expect(() => new CardCollection().add(item)).toThrow('already belongs to another collection');
    });

    it('restores addMany state when a later ownership commit throws', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const existing = card('clubs', '2');
      const first = card('hearts', 'A');
      const second = card('spades', 'K');

      collection.add(existing);
      first.assignOwner('bob');
      second.assignOwner('carol');

      const originalAssignOwner = second.assignOwner.bind(second);

      second.assignOwner = (): Card<string, string> => {
        originalAssignOwner('mutated');
        throw new Error('owner commit failed');
      };

      expect(() => collection.addMany([first, second])).toThrow('owner commit failed');
      expect(collection.toArray()).toEqual([existing]);
      expect(existing.owner).toBe('alice');
      expect(first.owner).toBe('bob');
      expect(second.owner).toBe('carol');
      expect(() => new CardCollection().add(first)).not.toThrow();
      expect(() => new CardCollection().add(second)).not.toThrow();
    });

    it('restores insertMany state when a later ownership commit throws', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const existingFirst = card('clubs', '2');
      const existingSecond = card('diamonds', '3');
      const first = card('hearts', 'A');
      const second = card('spades', 'K');

      collection.addMany([existingFirst, existingSecond]);
      first.assignOwner('bob');
      second.assignOwner('carol');

      const originalAssignOwner = second.assignOwner.bind(second);

      second.assignOwner = (): Card<string, string> => {
        originalAssignOwner('mutated');
        throw new Error('owner commit failed');
      };

      expect(() => collection.insertMany(1, [first, second])).toThrow('owner commit failed');
      expect(collection.toArray()).toEqual([existingFirst, existingSecond]);
      expect(existingFirst.owner).toBe('alice');
      expect(existingSecond.owner).toBe('alice');
      expect(first.owner).toBe('bob');
      expect(second.owner).toBe('carol');
      expect(() => new CardCollection().add(first)).not.toThrow();
      expect(() => new CardCollection().add(second)).not.toThrow();
    });

    it('retrieves cards by index and handles bounds', () => {
      const collection = new CardCollection({ cards: makeThree() });

      expect(collection.get(0).symbol).toBe('hearts');
      expect(collection.get(2).value).toBe('2');
      expect(collection.first()?.value).toBe('A');
      expect(collection.last()?.value).toBe('2');
      expect(() => collection.get(-1)).toThrow(RangeError);
      expect(() => collection.get(3)).toThrow(RangeError);
      expect(() => collection.get(0.5)).toThrow(RangeError);
    });

    it('removes cards by instance, id, index, and predicate', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const first = card('hearts', 'A', 'a');
      const second = card('spades', 'K', 'k');
      const third = card('hearts', '2', '2');

      collection.addMany([first, second, third]);

      expect(collection.remove(card('clubs', '2'))).toBeUndefined();
      expect(collection.remove(first)).toBe(first);
      expect(first.owner).toBeUndefined();
      expect(collection.removeById('missing')).toBeUndefined();
      expect(collection.removeById('k')).toBe(second);
      expect(second.owner).toBeUndefined();
      expect(collection.removeAt(0)).toBe(third);
      expect(third.owner).toBeUndefined();
      expect(() => collection.removeAt(0)).toThrow(RangeError);

      const fourth = card('clubs', '3', '3');
      const fifth = card('clubs', '4', '4');

      collection.addMany([fourth, fifth]);
      expect(collection.removeWhere((item) => item.value === '4')).toEqual([fifth]);
      expect(fifth.owner).toBeUndefined();
      expect(collection.toArray()).toEqual([fourth]);
    });

    it('rejects structural mutations from removeWhere predicates without stale writes', () => {
      const source = new CardCollection();
      const target = new CardCollection();
      const moved = card('hearts', 'A');
      const kept = card('spades', 'K');

      source.addMany([moved, kept]);

      expect(() =>
        source.removeWhere((item): boolean => {
          if (item === moved) {
            source.transferTo(target, moved);
          }

          return false;
        }),
      ).toThrow(Error);
      expect(source.toArray()).toEqual([kept]);
      expect(target.toArray()).toEqual([moved]);
    });

    it('clears ownership and cards on clear', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const cards = makeThree();

      collection.addMany(cards);
      expect(collection.clear()).toBe(collection);
      expect(collection.size).toBe(0);
      expect(collection.isEmpty).toBe(true);
      for (const item of cards) {
        expect(item.owner).toBeUndefined();
      }
    });

    it('discards cards and clears ownership even for unowned collections', () => {
      const collection = new CardCollection();
      const [first, second] = makeThree();

      collection.addMany([first, second]);
      first.assignOwner('someone');

      expect(collection.discard(first)).toEqual([first]);
      expect(first.owner).toBeUndefined();
      expect(collection.toArray()).toEqual([second]);
      expect(collection.discard([second])).toEqual([second]);
      expect(collection.discard([])).toEqual([]);

      expect(() => collection.discard(first)).toThrow(Error);
      expect(() => collection.discard([second, second])).toThrow(Error);
      expect(() => collection.discard({} as unknown as Card)).toThrow(TypeError);
      expect(() => collection.discard([{} as unknown as Card])).toThrow(TypeError);
      expect(() => collection.discard('nope' as unknown as Card[])).toThrow(TypeError);
    });
  });

  describe('when searching and iterating', () => {
    it('finds, filters, checks, maps, and iterates in order', () => {
      const collection = new CardCollection({ cards: makeThree() });

      expect(collection.find((item) => item.value === 'K')?.symbol).toBe('spades');
      expect(collection.find(() => false)).toBeUndefined();
      expect(collection.findById('missing')).toBeUndefined();
      expect(collection.findById('nope')).toBeUndefined();
      expect(collection.has(collection.get(0))).toBe(true);
      expect(collection.has(card('hearts', 'A'))).toBe(false);
      expect(collection.hasId('missing')).toBe(false);
      expect(collection.filter((item) => item.symbol === 'hearts').length).toBe(2);
      expect(collection.some((item) => item.value === 'A')).toBe(true);
      expect(collection.some(() => false)).toBe(false);
      expect(collection.every((item) => item.symbol.length > 0)).toBe(true);
      expect(collection.every((item) => item.symbol === 'hearts')).toBe(false);
      expect(collection.map((item, index) => `${index}:${item.value}`)).toEqual([
        '0:A',
        '1:K',
        '2:2',
      ]);

      const visited: string[] = [];

      collection.forEach((item, index) => visited.push(`${index}:${item.value}`));
      expect(visited).toEqual(['0:A', '1:K', '2:2']);
    });

    it('visits the cards present at the start when a callback mutates the collection', () => {
      const growing = new CardCollection({ cards: makeThree() });
      let visits = 0;

      growing.forEach((item) => {
        visits += 1;

        if (visits <= 10) {
          growing.add(item.clone());
        }
      });

      expect(visits).toBe(3);
      expect(growing.size).toBe(6);

      const pile = new CardCollection<Card<string, string>>();
      const moveAll: Array<(hand: CardCollection<Card<string, string>>) => unknown> = [
        (hand): unknown => hand.forEach((item) => hand.transferTo(pile, item)),
        (hand): unknown => hand.map((item) => hand.transferTo(pile, item)),
        (hand): unknown => hand.filter((item) => hand.transferTo(pile, item).length > 0),
        (hand): unknown => hand.every((item) => hand.transferTo(pile, item).length > 0),
        (hand): unknown => hand.some((item) => hand.transferTo(pile, item).length === 0),
        (hand): unknown => hand.find((item) => hand.transferTo(pile, item).length === 0),
        (hand): unknown => hand.groupBy((item) => hand.transferTo(pile, item).length),
      ];

      for (const move of moveAll) {
        const hand = new CardCollection({ cards: makeThree() });

        move(hand);
        expect(hand.isEmpty).toBe(true);
      }

      expect(pile.size).toBe(3 * moveAll.length);
    });

    it('rejects non-function callbacks and invalid ids', () => {
      const collection = new CardCollection({ cards: makeThree() });

      expect(() => collection.forEach(null as unknown as () => void)).toThrow(TypeError);
      expect(() => collection.map('nope' as unknown as () => void)).toThrow(TypeError);
      expect(() => collection.filter('nope' as unknown as () => boolean)).toThrow(TypeError);
      expect(() => collection.find('nope' as unknown as () => boolean)).toThrow(TypeError);
      expect(() => collection.some('nope' as unknown as () => boolean)).toThrow(TypeError);
      expect(() => collection.every('nope' as unknown as () => boolean)).toThrow(TypeError);
      expect(() => collection.removeWhere('nope' as unknown as () => boolean)).toThrow(TypeError);
      expect(() => collection.findById('')).toThrow(TypeError);
      expect(() => collection.findById(2 as unknown as string)).toThrow(TypeError);
      expect(() => collection.hasId('')).toThrow(TypeError);
    });
  });

  describe('when ordering cards', () => {
    it('shuffles deterministically with an injectable random source', () => {
      const cards = makeThree();
      const collection = new CardCollection({
        cards,
        random: seededRandom(42),
      });

      const before = collection.toArray();

      expect(collection.shuffle()).toBe(collection);
      expect(collection.size).toBe(3);
      expect(
        collection
          .toArray()
          .slice()
          .sort((a, b) => a.value.localeCompare(b.value)),
      ).toEqual(before.slice().sort((a, b) => a.value.localeCompare(b.value)));

      const firstRandom = seededRandom(7);
      const secondRandom = seededRandom(7);
      const first = new CardCollection({ cards: makeThree(), random: firstRandom }).shuffle();
      const second = new CardCollection({ cards: makeThree(), random: secondRandom }).shuffle();

      expect(first.toArray().map((item) => item.value)).toEqual(
        second.toArray().map((item) => item.value),
      );
    });

    it('reaches every permutation from the matching random values', () => {
      const orders: string[] = [];

      for (const second of [0, 1]) {
        for (const third of [0, 1, 2]) {
          const randoms = [(second + 0.5) / 2, (third + 0.5) / 3];
          const collection = new CardCollection({
            cards: makeThree(),
            random: (): number => randoms.shift() as number,
          });

          orders.push(
            collection
              .shuffle()
              .map((item) => item.value)
              .join(),
          );
        }
      }

      expect(orders.sort()).toEqual(['2,A,K', '2,K,A', 'A,2,K', 'A,K,2', 'K,2,A', 'K,A,2']);
    });

    it('handles empty and single-card shuffles and validates random values', () => {
      const empty = new CardCollection();

      expect(empty.shuffle()).toBe(empty);

      const single = new CardCollection({ cards: [card('hearts', 'A')] });

      expect(single.shuffle().size).toBe(1);
      expect(() =>
        new CardCollection({ cards: makeThree(), random: (): number => 1 }).shuffle(),
      ).toThrow(RangeError);
      expect(() =>
        new CardCollection({ cards: makeThree(), random: (): number => -0.1 }).shuffle(),
      ).toThrow(RangeError);
      expect(() =>
        new CardCollection({ cards: makeThree(), random: (): number => Number.NaN }).shuffle(),
      ).toThrow(RangeError);
      expect(() =>
        new CardCollection({ cards: makeThree(), random: (): number => Infinity }).shuffle(),
      ).toThrow(RangeError);
    });

    it('sorts stably with explicit and configured comparators', () => {
      const cards = [card('hearts', 'A'), card('spades', 'K'), card('clubs', 'A')];
      const collection = new CardCollection({ cards });
      const byValue = (left: Card<string, string>, right: Card<string, string>): number =>
        left.value.localeCompare(right.value);

      expect(collection.sort(byValue)).toBe(collection);
      expect(collection.toArray().map((item) => `${item.value}:${item.symbol}`)).toEqual([
        'A:hearts',
        'A:clubs',
        'K:spades',
      ]);

      const configured = new CardCollection({
        cards: [card('hearts', 'A'), card('spades', 'K')],
        comparator: (left, right): number => right.value.localeCompare(left.value),
      });

      configured.sort();
      expect(configured.toArray().map((item) => item.value)).toEqual(['K', 'A']);

      expect(() => new CardCollection().sort()).toThrow(TypeError);
      expect(() =>
        new CardCollection({
          cards: [card('hearts', 'A'), card('spades', 'K')],
        }).sort('nope' as unknown as () => number),
      ).toThrow(TypeError);
      expect(() =>
        new CardCollection({
          cards: [card('hearts', 'A'), card('spades', 'K')],
        }).sort(() => Number.NaN),
      ).toThrow(TypeError);
      expect(() =>
        new CardCollection({
          cards: [card('hearts', 'A'), card('spades', 'K')],
        }).sort(() => Infinity),
      ).toThrow(TypeError);
    });

    it('rejects structural mutations from sort comparators without restoring stale cards', () => {
      const collection = new CardCollection({
        cards: [card('hearts', 'A'), card('spades', 'K')],
      });
      let firstComparison = true;

      expect(() =>
        collection.sort((): number => {
          if (firstComparison) {
            firstComparison = false;
            collection.clear();
          }

          return 0;
        }),
      ).toThrow(Error);
      expect(collection.size).toBe(0);
    });

    it('rejects structural mutations from shuffle random sources before swapping', () => {
      const cards = [card('hearts', 'A'), card('spades', 'K'), card('clubs', '2')];
      const collection = new CardCollection<Card<string, string>>({
        cards,
        random: (): number => {
          collection.clear();

          return 0.5;
        },
      });

      expect(() => collection.shuffle()).toThrow(Error);
      expect(collection.size).toBe(0);
    });

    it('reverses and cuts cards while validating cut positions', () => {
      const collection = new CardCollection({ cards: makeThree() });

      expect(collection.reverse()).toBe(collection);
      expect(collection.toArray().map((item) => item.value)).toEqual(['2', 'K', 'A']);
      expect(collection.cut(0)).toBe(collection);
      expect(collection.cut(3)).toBe(collection);
      expect(
        collection
          .cut(1)
          .toArray()
          .map((item) => item.value),
      ).toEqual(['K', 'A', '2']);
      expect(() => collection.cut(-1)).toThrow(RangeError);
      expect(() => collection.cut(4)).toThrow(RangeError);
      expect(() => collection.cut(1.5)).toThrow(RangeError);
    });

    it('groups cards by custom key, symbol, value, and category', () => {
      const collection = new CardCollection({
        cards: [
          new Card({ symbol: 'hearts', value: 'A', category: 'red' }),
          new Card({ symbol: 'spades', value: 'K', category: 'black' }),
          new Card({ symbol: 'hearts', value: '2', category: 'red' }),
        ],
      });

      const bySymbol = collection.groupBySymbol();

      expect(bySymbol.map((group) => group.key)).toEqual(['hearts', 'spades']);
      expect(bySymbol[0].cards.length).toBe(2);
      expect(bySymbol[1].cards.length).toBe(1);

      expect(collection.groupByValue().map((group) => group.key)).toEqual(['A', 'K', '2']);
      expect(collection.groupByCategory().map((group) => group.key)).toEqual(['red', 'black']);

      const custom = collection.groupBy((item, index) => (index === 0 ? Number.NaN : item.value));

      expect(custom.length).toBe(3);
      expect(
        collection.groupBy((item) => {
          if (item.symbol === 'hearts') {
            return Number.NaN;
          }

          return 'black';
        }).length,
      ).toBe(2);
      expect(() => collection.groupBy('nope' as unknown as () => string)).toThrow(TypeError);
    });
  });

  describe('when grouping structured definitions', () => {
    it('matches object keys of a custom selector by identity', () => {
      const shared = { suit: 'a' };
      const collection = new CardCollection({
        cards: [1, 2, 3].map((value) => new Card({ symbol: 'a', value })),
      });
      const groups = collection.groupBy((card) => (card.value === 3 ? { suit: 'a' } : shared));

      expect(groups.map((group) => group.cards.length)).toEqual([2, 1]);
    });

    it('matches equal structured symbols and values by content', () => {
      const cards = [1, 2, 1].map(
        (attack) => new Card({ symbol: { kind: 'creature' }, value: { attack } }),
      );
      const collection = new CardCollection({ cards });

      expect(collection.groupByValue()).toEqual([
        { key: { attack: 1 }, cards: [cards[0], cards[2]] },
        { key: { attack: 2 }, cards: [cards[1]] },
      ]);
      expect(collection.groupBySymbol().length).toBe(1);
    });
  });

  describe('when managing collection ownership and transfers', () => {
    it('assigns and clears an owner across current cards', () => {
      const cards = makeThree();
      const collection = new CardCollection({ cards });

      expect(collection.assignOwner('alice')).toBe(collection);
      expect(collection.owner).toBe('alice');
      expect(cards.every((item) => item.owner === 'alice')).toBe(true);

      const outsider = card('clubs', '2');

      outsider.assignOwner('bob');
      collection.add(outsider);
      expect(outsider.owner).toBe('alice');

      expect(collection.clearOwner()).toBe(collection);
      expect(collection.owner).toBeUndefined();
      expect(cards.every((item) => item.owner === undefined)).toBe(true);

      expect(() => collection.assignOwner(undefined as unknown as string)).toThrow(TypeError);
    });

    it('leaves cards owned by another owner untouched when clearing collection ownership', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const first = card('hearts', 'A');

      collection.add(first);

      const manual = card('spades', 'K');

      collection.add(manual);
      manual.assignOwner('bob');
      collection.clearOwner();

      expect(manual.owner).toBe('bob');
    });

    it('transfers cards between collections and updates ownership', () => {
      const source = new CardCollection({ owner: 'alice' });
      const target = new CardCollection({ owner: 'bob' });
      const [first, second, third] = makeThree();

      source.addMany([first, second, third]);

      const moved = source.transferTo(target, [first, second]);

      expect(moved).toEqual([first, second]);
      expect(source.toArray()).toEqual([third]);
      expect(target.toArray()).toEqual([first, second]);
      expect(first.owner).toBe('bob');
      expect(second.owner).toBe('bob');
      expect(third.owner).toBe('alice');
    });

    it('transfers a single card and rejects invalid transfers atomically', () => {
      const source = new CardCollection();
      const target = new CardCollection({ duplicatePolicy: 'reject-id' });
      const first = card('hearts', 'A', 'a');
      const second = card('spades', 'K', 'a');

      source.addMany([first, card('clubs', '2')]);
      target.add(second);

      expect(() => source.transferTo(source, first)).toThrow(Error);
      expect(() => source.transferTo({} as unknown as CardCollection, first)).toThrow(TypeError);
      expect(() => source.transferTo(target, first)).toThrow(Error);
      expect(source.has(first)).toBe(true);
      expect(target.has(first)).toBe(false);
      expect(() => source.transferTo(target, card('diamonds', '4'))).toThrow(Error);
      expect(() => source.transferTo(target, [first, first])).toThrow(Error);
      expect(() => source.transferTo(target, {} as Card)).toThrow(TypeError);

      const other = new CardCollection();

      expect(() => source.transferTo(other, target.get(0))).toThrow(Error);

      const movedCard = source.get(0);

      expect(source.transferTo(other, movedCard)).toEqual([movedCard]);
      expect(other.has(movedCard)).toBe(true);
      expect(source.has(movedCard)).toBe(false);
    });

    it('restores source order, membership, and ownership when destination addition fails', () => {
      const owner = { name: 'alice' };
      const source = new CardCollection({ owner });
      const target = new CardCollection({
        validator: (item): boolean => item.owner === owner,
      });
      const cards = makeThree();

      source.addMany(cards);

      expect(() => source.transferTo(target, [cards[0], cards[1]])).toThrow(Error);
      expect(source.toArray()).toEqual(cards);
      expect(source.owner).toBe(owner);
      expect(cards[0].owner).toBe(owner);
      expect(cards[1].owner).toBe(owner);
      expect(cards[2].owner).toBe(owner);
      expect(target.size).toBe(0);
    });

    it('rejects a transfer target that does not support rollback before mutating', () => {
      const source = new CardCollection();
      const item = card('hearts', 'A');

      source.add(item);

      const receiver = {
        addMany: (): void => {},
        canAddMany: (): boolean => true,
      } as unknown as CardReceiver;

      expect(() => source.transferTo(receiver, item)).toThrow(TypeError);
      expect(source.toArray()).toEqual([item]);
    });

    it('prevents source mutations during a failed transfer commit', () => {
      const source = new CardCollection();
      const target = new CardCollection();
      const item = card('hearts', 'A');
      const extra = card('clubs', '2');
      let lockError: unknown;
      let phase = 0;

      source.add(item);

      const guarded = new CardCollection({
        validator: (): boolean => {
          phase += 1;

          if (phase === 1) {
            return true;
          }

          try {
            source.add(extra);
          } catch (error) {
            lockError = error;
          }

          return false;
        },
      });

      expect(() => source.transferTo(guarded, item)).toThrow(Error);
      expect(lockError).toBeInstanceOf(Error);
      expect(source.toArray()).toEqual([item]);
      expect(source.has(extra)).toBe(false);
      target.add(extra);
      expect(target.has(extra)).toBe(true);
    });

    it('skips rollback removal for absent cards when a target exposes has', () => {
      const source = new CardCollection();
      const item = card('hearts', 'A');
      let removeCalls = 0;
      const target: CardReceiver<Card<string, string>> = {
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

      source.add(item);

      expect(() => source.transferTo(target, item)).toThrow('rejected');
      expect(removeCalls).toBe(0);
      expect(source.toArray()).toEqual([item]);
    });

    it('attempts rollback removal and restores source when a target has check throws', () => {
      const source = new CardCollection();
      const item = card('hearts', 'A');
      const removed: Array<Card<string, string>> = [];
      const target: CardReceiver<Card<string, string>> = {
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

      source.add(item);

      expect(() => source.transferTo(target, item)).toThrow('rejected');
      expect(removed).toEqual([item]);
      expect(source.toArray()).toEqual([item]);
    });

    it('attempts rollback removal and restores source when a target has getter throws', () => {
      const source = new CardCollection();
      const item = card('hearts', 'A');
      const removed: Array<Card<string, string>> = [];
      const target = {
        addMany: (): void => {
          throw new Error('rejected');
        },
        canAddMany: (): boolean => true,
        get has(): boolean {
          throw new Error('presence getter failed');
        },
        remove: (card: Card<string, string>): void => {
          removed.push(card);
        },
      } as unknown as CardReceiver<Card<string, string>>;

      source.add(item);

      expect(() => source.transferTo(target, item)).toThrow('rejected');
      expect(removed).toEqual([item]);
      expect(source.toArray()).toEqual([item]);
      expect(() => new CardCollection().add(item)).toThrow('already belongs to another collection');
    });

    it('keeps the source locked during rollback callbacks and restores all cards', () => {
      const source = new CardCollection();
      const other = new CardCollection();
      const item = card('hearts', 'A');
      const bystander = card('spades', 'K');
      let callbackError: unknown;

      source.addMany([item, bystander]);

      const target: CardReceiver<Card<string, string>> = {
        addMany: (): void => {
          throw new Error('rejected');
        },
        canAddMany: (): boolean => true,
        has: (): boolean => {
          try {
            source.transferTo(other, bystander);
          } catch (error) {
            callbackError = error;
          }

          return true;
        },
        remove: (card): Card<string, string> => card,
      };

      expect(() => source.transferTo(target, item)).toThrow('rejected');
      expect(callbackError).toBeInstanceOf(Error);
      expect(source.toArray()).toEqual([item, bystander]);
      expect(other.size).toBe(0);
      expect(() => new CardCollection().add(bystander)).toThrow(
        'already belongs to another collection',
      );
    });

    it('restores remaining cards when a frozen transferred card cannot be reclaimed', () => {
      const source = new CardCollection();
      const third = new CardCollection();
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      let phase = 0;

      source.addMany([first, second]);

      const target = new CardCollection({
        validator: (candidate): boolean => {
          phase += 1;

          if (phase === 1) {
            return true;
          }

          third.add(candidate);
          Object.freeze(candidate);

          return false;
        },
      });

      expect(() => source.transferTo(target, first)).toThrow(
        'rejected by the collection validator',
      );
      expect(source.toArray()).toEqual([second]);
      expect(source.has(second)).toBe(true);
      expect(() => new CardCollection().add(second)).toThrow(
        'already belongs to another collection',
      );
      expect(third.toArray()).toEqual([first]);
      expect(third.has(first)).toBe(true);
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
    });

    it('preserves collection storage when releasing a frozen card fails', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const item = card('hearts', 'A');

      collection.add(item);
      Object.freeze(item);

      expect(() => collection.remove(item)).toThrow(TypeError);
      expect(() => collection.removeAt(0)).toThrow(TypeError);
      expect(() => collection.removeWhere(() => true)).toThrow(TypeError);
      expect(() => collection.discard(item)).toThrow(TypeError);
      expect(() => collection.clear()).toThrow(TypeError);
      expect(collection.toArray()).toEqual([item]);
      expect(collection.has(item)).toBe(true);
      expect(item.owner).toBe('alice');
      expect(() => new CardCollection().add(item)).toThrow('already belongs to another collection');
    });

    it('restores +0 owners with exact signed-zero semantics', () => {
      const source = new CardCollection();
      const item = card('hearts', 'A');

      item.assignOwner(0);
      source.add(item);

      const target: CardReceiver<Card<string, string>> = {
        addMany: (cards): void => {
          cards[0].assignOwner(-0);
          throw new Error('rejected');
        },
        canAddMany: (): boolean => true,
        remove: (): void => {},
      };

      expect(() => source.transferTo(target, item)).toThrow('rejected');
      expect(1 / (item.owner as unknown as number)).toBe(Infinity);
    });

    it('reclaims a transferred card moved into a third collection before rejecting', () => {
      const source = new CardCollection();
      const third = new CardCollection();
      const item = card('hearts', 'A');
      let phase = 0;
      const target = new CardCollection({
        validator: (candidate): boolean => {
          phase += 1;

          if (phase === 1) {
            return true;
          }

          third.add(candidate);

          return false;
        },
      });

      source.add(item);

      expect(() => source.transferTo(target, item)).toThrow(Error);
      expect(source.toArray()).toEqual([item]);
      expect(third.size).toBe(0);
    });

    it('restores source state when a later card release fails during transfer', () => {
      const source = new CardCollection({ owner: 'alice' });
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const target = new CardCollection();

      source.addMany([first, second]);
      second.clearOwner = (): Card<string, string> => {
        throw new Error('release failed');
      };

      expect(() => source.transferTo(target, [first, second])).toThrow('release failed');
      expect(source.toArray()).toEqual([first, second]);
      expect(first.owner).toBe('alice');
      expect(second.owner).toBe('alice');
      expect(target.size).toBe(0);
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
      expect(() => new CardCollection().add(second)).toThrow(
        'already belongs to another collection',
      );
    });

    it('guards removal storage commits against reentrant clearOwner callbacks', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const first = card('hearts', 'A');
      const second = card('spades', 'K');

      collection.addMany([first, second]);
      second.clearOwner = (): Card<string, string> => {
        collection.remove(first);

        return second;
      };

      expect(() => collection.remove(second)).toThrow('locked');
      expect(collection.toArray()).toEqual([first, second]);
      expect(first.owner).toBe('alice');
      expect(second.owner).toBe('alice');
      expect(() => collection.removeAt(1)).toThrow('locked');
      expect(collection.toArray()).toEqual([first, second]);
      expect(first.owner).toBe('alice');
      expect(second.owner).toBe('alice');
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
      expect(() => new CardCollection().add(second)).toThrow(
        'already belongs to another collection',
      );
    });

    it('locks before reading owner snapshots during removal', () => {
      const collection = new CardCollection();
      const first = card('hearts', 'A');
      const second = card('spades', 'K');

      collection.addMany([first, second]);

      let reversed = false;

      Object.defineProperty(first, 'owner', {
        configurable: true,
        get(this: Card): unknown {
          if (!reversed) {
            reversed = true;
            collection.reverse();
          }

          return originalCardOwnerGetter.call(this);
        },
      });

      expect(() => collection.remove(second)).toThrow('locked');
      expect(collection.toArray()).toEqual([first, second]);
      expect(first.owner).toBeUndefined();
      expect(second.owner).toBeUndefined();
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
      expect(() => new CardCollection().add(second)).toThrow(
        'already belongs to another collection',
      );
    });

    it('locks the source before reading owner snapshots during transfer', () => {
      const source = new CardCollection();
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const target = new CardCollection();

      source.addMany([first, second]);

      let reversed = false;

      Object.defineProperty(first, 'owner', {
        configurable: true,
        get(this: Card): unknown {
          if (!reversed) {
            reversed = true;
            source.reverse();
          }

          return originalCardOwnerGetter.call(this);
        },
      });

      expect(() => source.transferTo(target, second)).toThrow('locked');
      expect(source.toArray()).toEqual([first, second]);
      expect(target.size).toBe(0);
    });

    it('returns undefined for absent cards before reading stored owner snapshots', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const stored = card('hearts', 'A');
      const absent = card('spades', 'K');

      collection.add(stored);
      Object.defineProperty(stored, 'owner', {
        configurable: true,
        get(): unknown {
          throw new Error('owner getter failed');
        },
      });

      expect(collection.remove(absent)).toBeUndefined();
      expect(collection.toArray()).toEqual([stored]);
      expect(collection.has(stored)).toBe(true);
    });

    it('restores remaining cards when a holder collection proxy is revoked', () => {
      const source = new CardCollection<Card<string, string>>();
      const thirdTarget = new CardCollection<Card<string, string>>();
      const item = card('hearts', 'A');
      const other = card('spades', 'K');
      const proxyApi = (
        globalThis as unknown as {
          Proxy: {
            revocable<T extends object>(target: T, handler: object): { proxy: T; revoke(): void };
          };
        }
      ).Proxy;
      const { proxy: thirdProxy, revoke } = proxyApi.revocable(thirdTarget, {});
      let phase = 0;
      const target = new CardCollection<Card<string, string>>({
        validator: (candidate): boolean => {
          if (candidate === item) {
            phase += 1;

            if (phase === 1) {
              return true;
            }

            thirdProxy.add(candidate);
            revoke();

            return false;
          }

          return true;
        },
      });

      source.addMany([item, other]);

      expect(() => source.transferTo(target, [item, other])).toThrow(
        'rejected by the collection validator',
      );
      expect(source.toArray()).toEqual([other]);
      expect(source.has(other)).toBe(true);
      expect(() => new CardCollection().add(other)).toThrow(
        'already belongs to another collection',
      );
    });

    it('preserves still-stored cards after transient membership read failures', () => {
      const targetCard = card('hearts', 'A');
      let ownerReads = 0;
      let proxyReadFailures = 0;
      const handler = {
        get(obj: Card<string, string>, property: PropertyKey): unknown {
          if (property !== 'owner' && proxyReadFailures > 0) {
            proxyReadFailures -= 1;
            throw new Error('proxy read failed');
          }

          if (property === 'owner') {
            ownerReads += 1;

            if (ownerReads === 2) {
              proxyReadFailures = 1;
              throw new Error('owner getter failed');
            }

            return originalCardOwnerGetter.call(obj);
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
      const { proxy } = proxyApi.revocable(targetCard, handler);
      const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });

      collection.add(proxy);
      ownerReads = 0;
      proxyReadFailures = 0;

      expect(() => collection.remove(proxy)).toThrow('owner getter failed');
      expect(collection.toArray()).toEqual([proxy]);
      expect(collection.has(proxy)).toBe(true);
      expect(proxy.owner).toBe('alice');
      expect(() => new CardCollection().add(proxy)).toThrow(
        'already belongs to another collection',
      );
    });

    it('locks before owner reads during removal preflight and index lookup', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const first = card('hearts', 'A');
      const second = card('spades', 'K');

      collection.addMany([first, second]);

      let armed = true;

      Object.defineProperty(second, 'owner', {
        configurable: true,
        get(this: Card): unknown {
          if (armed) {
            collection.reverse();
          }

          return originalCardOwnerGetter.call(this);
        },
      });

      const actions: Array<() => unknown> = [
        (): unknown => collection.remove(second),
        (): unknown => collection.removeAt(1),
        (): unknown => collection.removeWhere((): boolean => true),
        (): unknown => collection.clear(),
        (): unknown => collection.discard(second),
      ];

      for (const action of actions) {
        expect(action).toThrow('locked');
        expect(collection.toArray()).toEqual([first, second]);
      }

      armed = false;
      expect(first.owner).toBe('alice');
      expect(second.owner).toBe('alice');
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
      expect(() => new CardCollection().add(second)).toThrow(
        'already belongs to another collection',
      );
    });

    it('locks before owner reads that add cards during removeWhere', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const extra = card('clubs', '2');

      collection.addMany([first, second]);

      let armed = true;

      Object.defineProperty(second, 'owner', {
        configurable: true,
        get(this: Card): unknown {
          if (armed) {
            armed = false;
            collection.add(extra);
          }

          return originalCardOwnerGetter.call(this);
        },
      });

      expect(() => collection.removeWhere((): boolean => true)).toThrow('locked');
      expect(armed).toBe(false);
      expect(collection.toArray()).toEqual([first, second]);
      expect(collection.has(extra)).toBe(false);
      expect(() => new CardCollection().add(extra)).not.toThrow();
    });

    it('reconciles earlier released cards after transient membership-read failure', () => {
      const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const targetCard = card('hearts', 'A');
      let membershipFailures = 0;
      const handler = {
        get(obj: Card<string, string>, property: PropertyKey): unknown {
          if (property !== 'owner' && membershipFailures > 0) {
            membershipFailures -= 1;
            throw new Error('membership read failed');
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
      const { proxy: first } = proxyApi.revocable(targetCard, handler);
      const second = card('spades', 'K');

      collection.addMany([first, second]);
      second.clearOwner = (): Card<string, string> => {
        membershipFailures = 1;
        throw new Error('release failed');
      };

      expect(() => collection.removeWhere((): boolean => true)).toThrow('release failed');
      expect(collection.toArray()).toEqual([first, second]);
      expect(first.owner).toBe('alice');
      expect(second.owner).toBe('alice');
      expect(membershipFailures).toBe(0);
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
      expect(() => new CardCollection().add(second)).toThrow(
        'already belongs to another collection',
      );
    });

    it('restores transferred cards after transient membership-read failure', () => {
      const source = new CardCollection<Card<string, string>>();
      const targetCard = card('hearts', 'A');
      const other = card('spades', 'K');
      let membershipFailures = 0;
      const handler = {
        get(obj: Card<string, string>, property: PropertyKey): unknown {
          if (property !== 'owner' && membershipFailures > 0) {
            membershipFailures -= 1;
            throw new Error('membership read failed');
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
      const { proxy: first } = proxyApi.revocable(targetCard, handler);
      let phase = 0;
      const target = new CardCollection<Card<string, string>>({
        validator: (candidate): boolean => {
          if (candidate === first) {
            phase += 1;

            if (phase === 1) {
              return true;
            }

            membershipFailures = 1;

            return false;
          }

          return true;
        },
      });

      source.addMany([first, other]);

      expect(() => source.transferTo(target, [first, other])).toThrow(
        'rejected by the collection validator',
      );
      expect(source.toArray()).toEqual([first, other]);
      expect(source.has(first)).toBe(true);
      expect(source.has(other)).toBe(true);
      expect(membershipFailures).toBe(0);
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
      expect(() => new CardCollection().add(other)).toThrow(
        'already belongs to another collection',
      );
    });

    it('restores remaining cards when a card proxy is revoked during rollback', () => {
      const source = new CardCollection();
      const other = card('spades', 'K');
      const targetCard = card('hearts', 'A');
      const proxyApi = (
        globalThis as unknown as {
          Proxy: {
            revocable<T extends object>(target: T, handler: object): { proxy: T; revoke(): void };
          };
        }
      ).Proxy;
      const { proxy, revoke } = proxyApi.revocable(targetCard, {});
      let phase = 0;
      const target = new CardCollection({
        validator: (candidate): boolean => {
          if (candidate === proxy) {
            phase += 1;

            if (phase === 1) {
              return true;
            }

            revoke();

            return false;
          }

          return true;
        },
      });

      source.addMany([proxy, other]);

      expect(() => source.transferTo(target, [proxy, other])).toThrow(
        'rejected by the collection validator',
      );
      expect(source.toArray()).toEqual([other]);
      expect(source.has(other)).toBe(true);
      expect(() => new CardCollection().add(other)).toThrow(
        'already belongs to another collection',
      );
    });

    it('contains owner getter errors during removal rollback', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const first = card('hearts', 'A');
      const second = card('spades', 'K');

      collection.addMany([first, second]);

      let ownerGetterFailures = 0;

      Object.defineProperty(second, 'owner', {
        configurable: true,
        get(this: Card): unknown {
          if (ownerGetterFailures > 0) {
            ownerGetterFailures -= 1;
            throw new Error('owner getter failed');
          }

          return originalCardOwnerGetter.call(this);
        },
      });

      second.clearOwner = (): Card<string, string> => {
        ownerGetterFailures = 2;
        throw new Error('release failed');
      };

      expect(() => collection.discard([first, second])).toThrow('release failed');
      expect(collection.toArray()).toEqual([first, second]);
      expect(first.owner).toBe('alice');
      expect(second.owner).toBe('alice');
      expect(ownerGetterFailures).toBe(0);
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
      expect(() => new CardCollection().add(second)).toThrow(
        'already belongs to another collection',
      );
    });

    it('verifies owner restoration when a custom setter returns without effect', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const item = card('hearts', 'A');

      collection.addMany([item]);

      const originalClearOwner = item.clearOwner.bind(item);

      item.clearOwner = (): Card<string, string> => {
        originalClearOwner();
        throw new Error('release failed');
      };
      item.assignOwner = (): Card<string, string> => item;

      expect(() => collection.remove(item)).toThrow('release failed');
      expect(collection.toArray()).toEqual([item]);
      expect(item.owner).toBe('alice');
      expect(() => new CardCollection().add(item)).toThrow('already belongs to another collection');
    });

    it('keeps discarded cards in storage when a later callback freezes an earlier card', () => {
      const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const first = card('hearts', 'A');
      const second = card('spades', 'K');

      collection.addMany([first, second]);
      second.clearOwner = (): Card<string, string> => {
        Object.freeze(first);
        throw new Error('release failed');
      };

      expect(() => collection.discard([first, second])).toThrow('release failed');
      expect(collection.toArray()).toEqual([first, second]);
      expect(collection.has(first)).toBe(true);
      expect(collection.has(second)).toBe(true);
      expect(first.owner).toBe('alice');
      expect(second.owner).toBe('alice');
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
      expect(() => new CardCollection().add(second)).toThrow(
        'already belongs to another collection',
      );
    });

    it('keeps cards in storage when a later clear callback freezes an earlier card', () => {
      const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const first = card('hearts', 'A');
      const second = card('spades', 'K');

      collection.addMany([first, second]);
      second.clearOwner = (): Card<string, string> => {
        Object.freeze(first);
        throw new Error('release failed');
      };

      expect(() => collection.clear()).toThrow('release failed');
      expect(collection.toArray()).toEqual([first, second]);
      expect(collection.has(first)).toBe(true);
      expect(collection.has(second)).toBe(true);
      expect(first.owner).toBe('alice');
      expect(second.owner).toBe('alice');
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
      expect(() => new CardCollection().add(second)).toThrow(
        'already belongs to another collection',
      );
    });

    it('reconciles discarded owners after all release callbacks finish', () => {
      const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const originalClearOwner = first.clearOwner.bind(first);

      collection.addMany([first, second]);
      first.clearOwner = (): Card<string, string> => {
        second.assignOwner('alice');

        return originalClearOwner();
      };

      expect(collection.discard([first, second])).toEqual([first, second]);
      expect(collection.size).toBe(0);
      expect(first.owner).toBeUndefined();
      expect(second.owner).toBeUndefined();
    });

    it('reconciles owned owners after all release callbacks finish', () => {
      for (const operation of ['clear', 'removeWhere', 'transfer'] as const) {
        const collection = new CardCollection<Card<string, string>>({ owner: 'alice' });
        const first = card('hearts', 'A');
        const second = card('spades', 'K');
        const originalClearOwner = first.clearOwner.bind(first);

        collection.addMany([first, second]);
        first.clearOwner = (): Card<string, string> => {
          second.assignOwner('alice');

          return originalClearOwner();
        };

        if (operation === 'clear') {
          expect(collection.clear()).toBe(collection);
          expect(collection.size).toBe(0);
        } else if (operation === 'removeWhere') {
          expect(collection.removeWhere((): boolean => true)).toEqual([first, second]);
          expect(collection.size).toBe(0);
        } else {
          const target = new CardCollection<Card<string, string>>();

          expect(collection.transferTo(target, [first, second])).toEqual([first, second]);
          expect(collection.size).toBe(0);
          expect(target.toArray()).toEqual([first, second]);
        }

        expect(first.owner).toBeUndefined();
        expect(second.owner).toBeUndefined();
      }
    });

    it('restores all cards when a removeWhere release callback throws', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const first = card('hearts', 'A');
      const second = card('spades', 'K');

      collection.addMany([first, second]);
      second.clearOwner = (): Card<string, string> => {
        throw new Error('release failed');
      };

      expect(() => collection.removeWhere(() => true)).toThrow('release failed');
      expect(collection.toArray()).toEqual([first, second]);
      expect(first.owner).toBe('alice');
      expect(second.owner).toBe('alice');
      expect(() => new CardCollection().add(first)).toThrow(
        'already belongs to another collection',
      );
      expect(() => new CardCollection().add(second)).toThrow(
        'already belongs to another collection',
      );
    });

    it('reconciles source owners after restoration callbacks during transfer rollback', () => {
      const source = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const first = card('hearts', 'A');
      const second = card('spades', 'K');
      const originalSecondAssignOwner = second.assignOwner.bind(second);
      const target: CardReceiver<Card<string, string>> = {
        addMany: (): void => {},
        canAddMany: (cards): boolean => {
          cards[1].clearOwner();

          return false;
        },
        remove: (): Card<string, string> | undefined => undefined,
      };

      source.addMany([first, second]);
      second.assignOwner = (owner: unknown): Card<string, string> => {
        first.clearOwner();

        return originalSecondAssignOwner(owner);
      };

      expect(() => source.transferTo(target, [first, second])).toThrow(
        'target collection cannot accept the transferred cards',
      );
      expect(source.toArray()).toEqual([first, second]);
      expect(first.owner).toBe('alice');
      expect(second.owner).toBe('alice');
    });

    it('restores built-in transfer receiver ownership when preflight changes it', () => {
      const source = new CardCollection<Card<string, string>>();
      const target = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const resident = card('clubs', '2');
      const incoming = card('hearts', 'A');

      target.add(resident);
      source.add(incoming);
      target.canAddMany = (): boolean => {
        target.assignOwner('temporary');
        resident.assignOwner('hijacked');

        return false;
      };

      expect(() => source.transferTo(target, incoming)).toThrow(
        'target collection cannot accept the transferred cards',
      );
      expect(target.owner).toBe('alice');
      expect(resident.owner).toBe('alice');
      expect(target.toArray()).toEqual([resident]);
      expect(source.toArray()).toEqual([incoming]);
    });

    it('restores source ownership when target preflight changes it before refusing', () => {
      const source = new CardCollection<Card<string, string>>({ owner: 'alice' });
      const item = card('hearts', 'A');

      source.add(item);

      const target: CardReceiver<Card<string, string>> = {
        addMany: (): void => {},
        canAddMany: (cards): boolean => {
          cards[0].assignOwner('hijacked');

          return false;
        },
        remove: (): Card<string, string> | undefined => undefined,
      };

      expect(() => source.transferTo(target, item)).toThrow(
        'target collection cannot accept the transferred cards',
      );
      expect(source.toArray()).toEqual([item]);
      expect(item.owner).toBe('alice');
    });

    it('does not mutate source when the target rejects cards', () => {
      const source = new CardCollection();
      const target = new CardCollection({ validator: (): boolean => false });
      const first = card('hearts', 'A');

      source.add(first);

      expect(() => source.transferTo(target, first)).toThrow(Error);
      expect(source.toArray()).toEqual([first]);
      expect(target.size).toBe(0);
    });
  });

  describe('when cloning and serializing', () => {
    it('clones cards and configuration independently without preserving ids or owners by default', () => {
      const original = new CardCollection({
        cards: [
          new Card({
            symbol: 'hearts',
            value: 'A',
            id: 'one',
            attributes: { tags: ['x'] } as Record<string, unknown>,
          }),
        ],
        owner: 'alice',
        duplicatePolicy: 'reject-equivalent',
        comparator: (left, right): number => left.value.localeCompare(right.value),
        random: seededRandom(1),
        validator: (): boolean => true,
      });
      const clone = original.clone();

      expect(clone).not.toBe(original);
      expect(clone.size).toBe(1);
      expect(clone.owner).toBeUndefined();
      expect(clone.get(0)).not.toBe(original.get(0));
      expect(clone.get(0).isEquivalentTo(original.get(0))).toBe(true);
      expect(clone.get(0).id).toBeUndefined();
      expect(clone.get(0).owner).toBeUndefined();
      expect(clone.duplicatePolicy).toBe('reject-equivalent');
      expect(clone.comparator).toBe(original.comparator);
      expect(clone.duplicatePolicy).toBe('reject-equivalent');
      expect(
        clone.canAdd(new Card({ symbol: 'hearts', value: 'A', attributes: { tags: ['x'] } })),
      ).toBe(false);

      clone.get(0).assignOwner('bob');
      expect(original.get(0).owner).toBe('alice');
    });

    it('preserves individual card owners and collection owner when preserveOwner is true', () => {
      const collection = new CardCollection({ owner: 'alice' });
      const owned = card('hearts', 'A');
      const manual = card('spades', 'K');

      collection.addMany([owned, manual]);
      manual.assignOwner('bob');

      const preserved = collection.clone({ preserveOwner: true });

      expect(preserved.owner).toBe('alice');
      expect(preserved.get(0).owner).toBe('alice');
      expect(preserved.get(1).owner).toBe('bob');

      const dropped = collection.clone();

      expect(dropped.owner).toBeUndefined();
      expect(dropped.get(0).owner).toBeUndefined();
      expect(dropped.get(1).owner).toBeUndefined();

      const unowned = new CardCollection();
      const item = card('clubs', '2');

      unowned.add(item);
      item.assignOwner('carol');

      const unownedClone = unowned.clone({ preserveOwner: true });

      expect(unownedClone.owner).toBeUndefined();
      expect(unownedClone.get(0).owner).toBe('carol');
    });

    it('keeps admission rules without re-running them on cloned cards', () => {
      let accepting = true;
      const collection = new CardCollection<Card<string, string>>({
        cards: makeThree(),
        random: seededRandom(3),
        validator: (): boolean => accepting,
      });

      accepting = false;

      const clone = collection.clone();

      expect(clone.size).toBe(3);
      expect(clone.random).toBe(collection.random);
      expect(() => clone.add(card('clubs', '9'))).toThrow('validator');

      const deck = new Deck({ cards: makeThree(), duplicatePolicy: 'reject-equivalent' });

      expect(() => deck.clone().add(deck.get(0).clone())).toThrow('duplicate policy');
    });

    it('can preserve ids and owners when cloning', () => {
      const original = new CardCollection({
        cards: [card('hearts', 'A', 'one')],
        owner: 'alice',
      });
      const clone = original.clone({ preserveId: true, preserveOwner: true });

      expect(clone.owner).toBe('alice');
      expect(clone.get(0).id).toBe('one');
      expect(clone.get(0).owner).toBe('alice');
      expect(() => original.clone(null as unknown as Record<string, boolean>)).toThrow(TypeError);
    });

    it('serializes cards as plain snapshots', () => {
      const original = new CardCollection({
        cards: [
          new Card({ symbol: 'hearts', value: 'A', id: 'one' }),
          new Card({ symbol: 'spades', value: 'K', attributes: { x: 1 } }),
        ],
      });

      expect(original.toJSON()).toEqual([
        { symbol: 'hearts', value: 'A', id: 'one' },
        { symbol: 'spades', value: 'K', attributes: { x: 1 } },
      ]);
    });
  });
});
