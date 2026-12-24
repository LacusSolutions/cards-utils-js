import { describe, expect, it } from 'bun:test';
import { runInNewContext } from 'node:vm';

import { Card } from '../src/card';

interface RpgValue {
  attack: number;
  defense: number;
  health: number;
}

describe('Card', () => {
  describe('when constructed', () => {
    it('stores generic symbol and value', () => {
      const card = new Card({ symbol: 'hearts', value: 'A' });

      expect(card.symbol).toBe('hearts');
      expect(card.value).toBe('A');
      expect(card.id).toBeUndefined();
      expect(card.name).toBeUndefined();
      expect(card.category).toBeUndefined();
      expect(card.attributes).toEqual({});
      expect(card.owner).toBeUndefined();
      expect(card.isOwned()).toBe(false);
    });

    it('accepts structured values and custom attributes', () => {
      const card = new Card<'creature', RpgValue, { cost: number; rarity: string }>({
        symbol: 'creature',
        value: { attack: 3, defense: 2, health: 5 },
        id: 'rpg-1',
        name: 'Goblin',
        category: 'monster',
        attributes: { rarity: 'common', cost: 2 },
      });

      expect(card.symbol).toBe('creature');
      expect(card.value).toEqual({ attack: 3, defense: 2, health: 5 });
      expect(card.id).toBe('rpg-1');
      expect(card.name).toBe('Goblin');
      expect(card.category).toBe('monster');
      expect(card.attributes).toEqual({ rarity: 'common', cost: 2 });
      expect(card.getAttribute('rarity')).toBe('common');
      expect(card.hasAttribute('cost')).toBe(true);
      expect(card.hasAttribute('missing')).toBe(false);
    });

    it('defensively copies input values and exposes copies', () => {
      const value: RpgValue = { attack: 1, defense: 2, health: 3 };
      const attributes = { tags: ['fire', 'rare'], nested: { active: true } };
      const card = new Card({
        symbol: 'rune',
        value,
        attributes: attributes as unknown as Record<string, unknown>,
      });

      value.attack = 99;
      attributes.tags.push('ice');
      attributes.nested.active = false;

      expect(card.value).toEqual({ attack: 1, defense: 2, health: 3 });
      expect(card.attributes).toEqual({
        tags: ['fire', 'rare'],
        nested: { active: true },
      });

      const returnedValue = card.value as RpgValue;
      returnedValue.attack = 50;
      const returnedAttributes = card.attributes as Record<string, unknown>;
      (returnedAttributes.nested as { active: boolean }).active = false;

      expect(card.value).toEqual({ attack: 1, defense: 2, health: 3 });
      expect(card.attributes).toEqual({
        tags: ['fire', 'rare'],
        nested: { active: true },
      });
    });

    it('supports numeric values and colors as symbols', () => {
      const card = new Card({ symbol: 'red', value: 11 });

      expect(card.symbol).toBe('red');
      expect(card.value).toBe(11);
    });

    it('returns undefined for attributes inherited from Object.prototype', () => {
      const card = new Card({ symbol: 'a', value: 1 });

      expect(card.hasAttribute('constructor')).toBe(false);
      expect(card.getAttribute('constructor')).toBeUndefined();
    });

    it('copies plain objects created in another realm', () => {
      const data = runInNewContext('({ symbol: "a", value: { x: 1 }, attributes: { y: 2 } })') as {
        attributes: { y: number };
        symbol: string;
        value: { x: number };
      };
      const card = new Card(data);

      data.value.x = 9;
      data.attributes.y = 9;
      expect(card.value.x).toBe(1);
      expect(card.getAttribute('y')).toBe(2);
    });

    it('copies and compares dates created in another realm', () => {
      const attributes = runInNewContext('({ date: new Date(0) })') as { date: Date };
      const card = new Card({ symbol: 'a', value: 1, attributes });

      attributes.date.setTime(1);
      card.getAttribute('date')?.setTime(2);

      expect(card.getAttribute('date')?.getTime()).toBe(0);
      expect(
        card.isEquivalentTo(new Card({ symbol: 'a', value: 1, attributes: { date: new Date(0) } })),
      ).toBe(true);
    });

    it('keeps objects that only look like dates by reference', () => {
      const lookalike = Object.create(Date.prototype) as object;
      const card = new Card({ symbol: 'a', value: 1, attributes: { lookalike } });

      expect(card.getAttribute('lookalike')).toBe(lookalike);
    });

    it('rejects circular data but accepts repeated references', () => {
      const circular: { self?: unknown } = {};
      const shared = { x: [1] };
      const value = [shared, shared, shared.x, shared.x];

      circular.self = [circular];
      expect(() => new Card({ symbol: 'a', value: circular })).toThrow('circular references');
      expect(new Card({ symbol: 'a', value }).value).toEqual(value);
    });

    it('rejects invalid definitions', () => {
      expect(() => new Card(null as unknown as { symbol: string; value: string })).toThrow(
        TypeError,
      );
      expect(() => new Card([] as unknown as { symbol: string; value: string })).toThrow(TypeError);
      expect(
        () => new Card({ value: 'A' } as unknown as { symbol: string; value: string }),
      ).toThrow(TypeError);
      expect(
        () => new Card({ symbol: 'hearts' } as unknown as { symbol: string; value: string }),
      ).toThrow(TypeError);
      expect(
        () =>
          new Card({ symbol: undefined, value: 'A' } as unknown as {
            symbol: string;
            value: string;
          }),
      ).toThrow(TypeError);
      expect(() => new Card({ symbol: 'hearts', value: 'A', id: '' })).toThrow(TypeError);
      expect(() => new Card({ symbol: 'hearts', value: 'A', id: 1 as unknown as string })).toThrow(
        TypeError,
      );
      expect(
        () => new Card({ symbol: 'hearts', value: 'A', name: 2 as unknown as string }),
      ).toThrow(TypeError);
      expect(
        () => new Card({ symbol: 'hearts', value: 'A', category: 3 as unknown as string }),
      ).toThrow(TypeError);
      expect(
        () =>
          new Card({
            symbol: 'hearts',
            value: 'A',
            attributes: [] as unknown as Record<string, unknown>,
          }),
      ).toThrow(TypeError);
    });
  });

  describe('when comparing cards', () => {
    it('considers cards with the same definition equivalent', () => {
      const left = new Card({
        symbol: 'hearts',
        value: 'A',
        name: 'Ace',
        category: 'court-ish',
        attributes: { a: 1, b: [2, 3] },
      });
      const right = new Card({
        symbol: 'hearts',
        value: 'A',
        name: 'Ace',
        category: 'court-ish',
        attributes: { b: [2, 3], a: 1 },
      });

      expect(left.isEquivalentTo(right)).toBe(true);
      expect(left.isSameInstance(right)).toBe(false);
    });

    it('ignores physical id and ownership when comparing definitions', () => {
      const left = new Card({ symbol: 'hearts', value: 'A', id: 'one' });
      const right = new Card({ symbol: 'hearts', value: 'A', id: 'two' });

      left.assignOwner('alice');
      right.assignOwner('bob');

      expect(left.isEquivalentTo(right)).toBe(true);
    });

    it('distinguishes cards whose definition differs', () => {
      const base = new Card({ symbol: 'hearts', value: 'A' });

      expect(base.isEquivalentTo(new Card({ symbol: 'spades', value: 'A' }))).toBe(false);
      expect(base.isEquivalentTo(new Card({ symbol: 'hearts', value: 'K' }))).toBe(false);
      expect(base.isEquivalentTo(new Card({ symbol: 'hearts', value: 'A', name: 'Ace' }))).toBe(
        false,
      );
      expect(
        base.isEquivalentTo(new Card({ symbol: 'hearts', value: 'A', category: 'face' })),
      ).toBe(false);
      expect(
        base.isEquivalentTo(new Card({ symbol: 'hearts', value: 'A', attributes: { rank: 1 } })),
      ).toBe(false);
    });

    it('compares structured values and handles NaN attributes deeply', () => {
      const left = new Card({
        symbol: 'creature',
        value: { attack: 1, tags: ['a'] },
        attributes: { score: Number.NaN },
      });
      const right = new Card({
        symbol: 'creature',
        value: { attack: 1, tags: ['a'] },
        attributes: { score: Number.NaN },
      });

      expect(left.isEquivalentTo(right)).toBe(true);
      expect(
        left.isEquivalentTo(new Card({ symbol: 'creature', value: { attack: 2, tags: ['a'] } })),
      ).toBe(false);
    });

    it('compares dates and arrays structurally', () => {
      const date = new Date('2026-01-02T03:04:05.000Z');
      const left = new Card({
        symbol: 'event',
        value: [1, 2],
        attributes: { date },
      });
      const right = new Card({
        symbol: 'event',
        value: [1, 2],
        attributes: { date: new Date('2026-01-02T03:04:05.000Z') },
      });

      expect(left.isEquivalentTo(right)).toBe(true);
      expect(
        left.isEquivalentTo(
          new Card({
            symbol: 'event',
            value: [1, 2],
            attributes: { date: new Date('2026-01-03T03:04:05.000Z') },
          }),
        ),
      ).toBe(false);
      expect(
        left.isEquivalentTo(
          new Card({ symbol: 'event', value: [1, 2], attributes: { date: 'not-date' } }),
        ),
      ).toBe(false);
      expect(
        left.isEquivalentTo(new Card({ symbol: 'event', value: [1], attributes: { date } })),
      ).toBe(false);
      expect(left.isEquivalentTo(new Card({ symbol: 'event', value: [1, 2] }))).toBe(false);
      expect(
        left.isEquivalentTo(new Card({ symbol: 'event', value: [1, 3], attributes: { date } })),
      ).toBe(false);
      expect(left.isEquivalentTo(new Card({ symbol: 'event', value: 'not-array' }))).toBe(false);
    });

    it('clones date attributes independently', () => {
      const date = new Date('2026-01-02T03:04:05.000Z');
      const card = new Card({ symbol: 'event', value: 1, attributes: { date } });
      const copy = card.clone();

      expect((copy.attributes.date as Date).getTime()).toBe(date.getTime());
      expect(copy.attributes.date).not.toBe(date);
    });

    it('treats invalid dates with NaN timestamps as equivalent', () => {
      const left = new Card({ symbol: 'event', value: new Date(Number.NaN) });
      const right = new Card({ symbol: 'event', value: new Date(Number.NaN) });

      expect(left.isEquivalentTo(left)).toBe(true);
      expect(left.isEquivalentTo(right)).toBe(true);
      expect(left.isEquivalentTo(new Card({ symbol: 'event', value: new Date(0) }))).toBe(false);
      expect(
        new Card({ symbol: 'event', value: new Date(5) }).isEquivalentTo(
          new Card({ symbol: 'event', value: new Date(5) }),
        ),
      ).toBe(true);
    });

    it('preserves enumerable symbol keys and __proto__ own properties in attributes', () => {
      const symbolKey = Symbol('metadata');
      const rawAttributes = JSON.parse('{"__proto__":{"rank":1}}') as Record<PropertyKey, unknown>;
      rawAttributes[symbolKey] = 7;
      const card = new Card<'card', number, Record<PropertyKey, unknown>>({
        symbol: 'card',
        value: 1,
        attributes: rawAttributes,
      });
      const cardsAttributes = card.attributes as Record<PropertyKey, unknown>;

      expect(card.getAttribute(symbolKey)).toBe(7);
      expect(card.getAttribute('__proto__')).toEqual({ rank: 1 });
      expect(card.hasAttribute(symbolKey)).toBe(true);
      expect(card.hasAttribute('__proto__')).toBe(true);
      expect(Object.getPrototypeOf(cardsAttributes)).toBe(Object.prototype);
      expect(Object.prototype.hasOwnProperty.call(cardsAttributes, '__proto__')).toBe(true);

      const clone = card.clone();
      const cloneAttributes = clone.attributes as Record<PropertyKey, unknown>;

      expect(clone.isEquivalentTo(card)).toBe(true);
      expect(cloneAttributes[symbolKey]).toBe(7);
      expect(cloneAttributes['__proto__']).toEqual({ rank: 1 });
      expect(Object.prototype.hasOwnProperty.call(cloneAttributes, '__proto__')).toBe(true);

      const snapshot = card.toJSON();
      const snapshotAttributes = snapshot.attributes as Record<PropertyKey, unknown>;
      const restored = Card.fromJSON(snapshot);

      expect(snapshotAttributes[symbolKey]).toBe(7);
      expect(Object.prototype.hasOwnProperty.call(snapshotAttributes, '__proto__')).toBe(true);
      expect(restored.isEquivalentTo(card)).toBe(true);
      expect(restored.hasAttribute('__proto__')).toBe(true);

      const differentSymbolKey = Symbol('metadata');
      const differentAttributes = JSON.parse('{"__proto__":{"rank":1}}') as Record<
        PropertyKey,
        unknown
      >;

      differentAttributes[differentSymbolKey] = 7;

      const other = new Card<'card', number, Record<PropertyKey, unknown>>({
        symbol: 'card',
        value: 1,
        attributes: differentAttributes,
      });

      expect(card.isEquivalentTo(other)).toBe(false);
      expect(
        card.isEquivalentTo(
          new Card<'card', number, Record<PropertyKey, unknown>>({
            symbol: 'card',
            value: 1,
            attributes: rawAttributes,
          }),
        ),
      ).toBe(true);
    });

    it('recognizes the same physical instance', () => {
      const card = new Card({ symbol: 'hearts', value: 'A' });

      expect(card.isSameInstance(card)).toBe(true);
      expect(card.isSameInstance(card.clone())).toBe(false);
      expect(card.isSameInstance(null)).toBe(false);
    });

    it('rejects non-object comparison targets', () => {
      const card = new Card({ symbol: 'hearts', value: 'A' });

      expect(card.isEquivalentTo(null as unknown as Card)).toBe(false);
      expect(card.isEquivalentTo(42 as unknown as Card)).toBe(false);
    });
  });

  describe('when managing ownership', () => {
    it('assigns, replaces, and clears ownership', () => {
      const card = new Card({ symbol: 'hearts', value: 'A' });

      expect(card.assignOwner('alice')).toBe(card);
      expect(card.owner).toBe('alice');
      expect(card.isOwned()).toBe(true);
      expect(card.isOwnedBy('alice')).toBe(true);
      expect(card.isOwnedBy('bob')).toBe(false);

      card.assignOwner('bob');
      expect(card.owner).toBe('bob');

      expect(card.clearOwner()).toBe(card);
      expect(card.owner).toBeUndefined();
      expect(card.isOwned()).toBe(false);
      expect(card.isOwnedBy('alice')).toBe(false);
    });

    it('rejects assigning undefined ownership', () => {
      const card = new Card({ symbol: 'hearts', value: 'A' });

      expect(() => card.assignOwner(undefined as unknown as string)).toThrow(TypeError);
    });
  });

  describe('when cloning', () => {
    it('creates an independent physical copy by default', () => {
      const card = new Card({
        symbol: 'creature',
        value: { attack: 1 },
        id: 'c-1',
        name: 'Imp',
        category: 'monster',
        attributes: { tags: ['fire'] },
      });

      card.assignOwner('alice');

      const copy = card.clone();

      expect(copy).not.toBe(card);
      expect(copy.isSameInstance(card)).toBe(false);
      expect(copy.isEquivalentTo(card)).toBe(true);
      expect(copy.id).toBeUndefined();
      expect(copy.owner).toBeUndefined();
      expect(copy.name).toBe('Imp');
      expect(copy.category).toBe('monster');

      (copy.attributes.tags as string[]).push('ice');
      expect(card.attributes.tags).toEqual(['fire']);
    });

    it('can preserve physical id and ownership when requested', () => {
      const card = new Card({ symbol: 'hearts', value: 'A', id: 'card-1' });

      card.assignOwner('alice');

      const copy = card.clone({ preserveId: true, preserveOwner: true });

      expect(copy.id).toBe('card-1');
      expect(copy.owner).toBe('alice');
      expect(copy.isSameInstance(card)).toBe(false);
    });

    it('rejects invalid clone options', () => {
      const card = new Card({ symbol: 'hearts', value: 'A' });

      expect(() => card.clone(null as unknown as Record<string, boolean>)).toThrow(TypeError);
    });
  });

  describe('when serializing', () => {
    it('serializes defined fields and omits empty attributes', () => {
      const bare = new Card({ symbol: 'hearts', value: 'A' });
      const detailed = new Card({
        symbol: 'hearts',
        value: 'A',
        id: 'c-1',
        name: 'Ace',
        category: 'face',
        attributes: { color: 'red' },
      });

      expect(bare.toJSON()).toEqual({ symbol: 'hearts', value: 'A' });
      expect(detailed.toJSON()).toEqual({
        symbol: 'hearts',
        value: 'A',
        id: 'c-1',
        name: 'Ace',
        category: 'face',
        attributes: { color: 'red' },
      });
      expect(JSON.stringify(detailed)).toContain('"symbol":"hearts"');
    });

    it('round-trips through fromJSON with independent data', () => {
      const original = new Card({
        symbol: 'creature',
        value: { attack: 2 },
        id: 'c-2',
        name: 'Orc',
        category: 'monster',
        attributes: { tags: ['strong'] },
      });
      const restored = Card.fromJSON(original.toJSON());

      expect(restored).not.toBe(original);
      expect(restored.isEquivalentTo(original)).toBe(true);
      expect(restored.id).toBe('c-2');
      expect(restored.owner).toBeUndefined();
      (restored.attributes.tags as string[]).push('weak');
      expect(original.attributes.tags).toEqual(['strong']);
    });

    it('rejects invalid serialized data', () => {
      expect(() => Card.fromJSON(null as unknown as { symbol: string; value: string })).toThrow(
        TypeError,
      );
    });
  });
});
