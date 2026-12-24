import {
  cloneValue,
  deepEqual,
  getEnumerableOwnKeys,
  hasOwn,
  isNonEmptyString,
  isObject,
  isPlainObject,
  sameValueZero,
} from './utils';

/**
 * Generic card input and serialization shape.
 */
export interface CardData<
  TSymbol = unknown,
  TValue = unknown,
  TAttributes extends object = Record<string, unknown>,
> {
  /**
   * Optional custom attributes or metadata.
   */
  attributes?: TAttributes;
  /**
   * Optional category or type information.
   */
  category?: string;
  /**
   * Optional physical identifier, unique within a collection when enforced.
   */
  id?: string;
  /**
   * Optional human-readable name or label.
   */
  name?: string;
  /**
   * Game-defined symbol, suit, color, category, or type.
   */
  symbol: TSymbol;
  /**
   * Game-defined value, rank, number, or structured payload.
   */
  value: TValue;
}

/**
 * Structural view of a card accepted by equality checks.
 */
export interface CardLike {
  readonly attributes?: object | undefined;
  readonly category?: string | undefined;
  readonly id?: string | undefined;
  readonly name?: string | undefined;
  readonly symbol: unknown;
  readonly value: unknown;
}

/**
 * Options controlling what a clone keeps from the original card.
 */
export interface CardCloneOptions {
  /**
   * Keep the physical identifier. Defaults to `false`.
   */
  preserveId?: boolean;
  /**
   * Keep the current owner. Defaults to `false`.
   */
  preserveOwner?: boolean;
}

/**
 * A generic card instance. Definition fields (`symbol`, `value`, `name`,
 * `category`, `attributes`) are immutable; ownership is mutable.
 */
export class Card<
  TSymbol = unknown,
  TValue = unknown,
  TAttributes extends object = Record<string, unknown>,
  TOwner = unknown,
> implements CardLike {
  private readonly _symbol: TSymbol;

  private readonly _value: TValue;

  private readonly _id: string | undefined;

  private readonly _name: string | undefined;

  private readonly _category: string | undefined;

  private readonly _attributes: TAttributes;

  private _owner: TOwner | undefined;

  /**
   * Creates a card from its definition.
   *
   * @param data Card definition.
   */
  public constructor(data: CardData<TSymbol, TValue, TAttributes>) {
    if (!isObject(data) || Array.isArray(data)) {
      throw new TypeError('cards-utils: card data must be an object');
    }

    if (!hasOwn(data, 'symbol') || data.symbol === undefined) {
      throw new TypeError('cards-utils: card symbol is required');
    }

    if (!hasOwn(data, 'value') || data.value === undefined) {
      throw new TypeError('cards-utils: card value is required');
    }

    if (data.id !== undefined && !isNonEmptyString(data.id)) {
      throw new TypeError('cards-utils: card id must be a non-empty string');
    }

    if (data.name !== undefined && typeof data.name !== 'string') {
      throw new TypeError('cards-utils: card name must be a string');
    }

    if (data.category !== undefined && typeof data.category !== 'string') {
      throw new TypeError('cards-utils: card category must be a string');
    }

    if (data.attributes !== undefined && !isPlainObject(data.attributes)) {
      throw new TypeError('cards-utils: card attributes must be a plain object');
    }

    this._symbol = cloneValue(data.symbol);
    this._value = cloneValue(data.value);
    this._id = data.id;
    this._name = data.name;
    this._category = data.category;
    this._attributes = (
      data.attributes === undefined ? {} : cloneValue(data.attributes)
    ) as TAttributes;
  }

  /**
   * Card symbol, suit, color, category, or type.
   */
  public get symbol(): TSymbol {
    return cloneValue(this._symbol);
  }

  /**
   * Card value, rank, number, or structured payload.
   */
  public get value(): TValue {
    return cloneValue(this._value);
  }

  /**
   * Optional physical identifier.
   */
  public get id(): string | undefined {
    return this._id;
  }

  /**
   * Optional human-readable name or label.
   */
  public get name(): string | undefined {
    return this._name;
  }

  /**
   * Optional category or type information.
   */
  public get category(): string | undefined {
    return this._category;
  }

  /**
   * Defensive copy of the custom attributes.
   */
  public get attributes(): TAttributes {
    return cloneValue(this._attributes);
  }

  /**
   * Current owner, if any.
   */
  public get owner(): TOwner | undefined {
    return this._owner;
  }

  /**
   * Reads a single custom attribute.
   *
   * @param key Attribute key.
   * @returns A defensive copy of the attribute value, or `undefined` when the
   *   card does not define it.
   */
  public getAttribute<K extends keyof TAttributes>(key: K): TAttributes[K] {
    if (!hasOwn(this._attributes, key)) {
      return undefined as TAttributes[K];
    }

    return cloneValue(this._attributes[key]);
  }

  /**
   * Checks whether a custom attribute is present.
   *
   * @param key Attribute key.
   * @returns Whether the attribute exists on the card.
   */
  public hasAttribute(key: PropertyKey): boolean {
    return hasOwn(this._attributes, key);
  }

  /**
   * Compares two cards by their logical definition, ignoring physical
   * identifiers and ownership.
   *
   * @param other Card-like object to compare with.
   * @returns Whether both represent the same card definition.
   */
  public isEquivalentTo(other: CardLike): boolean {
    if (!isObject(other)) {
      return false;
    }

    return (
      deepEqual(this._symbol, other.symbol)
      && deepEqual(this._value, other.value)
      && this._name === other.name
      && this._category === other.category
      && deepEqual(this._attributes, other.attributes === undefined ? {} : other.attributes)
    );
  }

  /**
   * Compares two card instances by reference.
   *
   * @param other Value to compare with.
   * @returns Whether both are the exact same card instance.
   */
  public isSameInstance(other: unknown): boolean {
    return this === other;
  }

  /**
   * Assigns an owner to the card, replacing any previous owner.
   *
   * @param owner New owner.
   * @returns This card for chaining.
   */
  public assignOwner(owner: TOwner): this {
    if (owner === undefined) {
      throw new TypeError(
        'cards-utils: owner must be defined; use clearOwner() to remove ownership',
      );
    }

    this._owner = owner;

    return this;
  }

  /**
   * Removes ownership from the card.
   *
   * @returns This card for chaining.
   */
  public clearOwner(): this {
    if (this._owner === undefined) {
      return this;
    }

    this._owner = undefined;

    return this;
  }

  /**
   * Checks whether the card currently has an owner.
   *
   * @returns Whether the card is owned.
   */
  public isOwned(): boolean {
    return this._owner !== undefined;
  }

  /**
   * Checks whether the card is owned by a specific owner.
   *
   * @param owner Owner to compare against.
   * @returns Whether the current owner matches.
   */
  public isOwnedBy(owner: TOwner): boolean {
    return this._owner !== undefined && sameValueZero(this._owner, owner);
  }

  /**
   * Creates an independent copy of the card. The copy is a plain `Card`;
   * subclasses must override this method to preserve their own type, which
   * collection and deck clones then use.
   *
   * @param options Clone options.
   * @returns A new card instance with the same definition.
   */
  public clone(options: CardCloneOptions = {}): Card<TSymbol, TValue, TAttributes, TOwner> {
    if (!isObject(options)) {
      throw new TypeError('cards-utils: clone options must be an object');
    }

    const data: CardData<TSymbol, TValue, TAttributes> = {
      symbol: cloneValue(this._symbol),
      value: cloneValue(this._value),
      attributes: cloneValue(this._attributes),
    };

    if (options.preserveId === true && this._id !== undefined) {
      data.id = this._id;
    }

    if (this._name !== undefined) {
      data.name = this._name;
    }

    if (this._category !== undefined) {
      data.category = this._category;
    }

    const copy = new Card<TSymbol, TValue, TAttributes, TOwner>(data);

    if (options.preserveOwner === true && this._owner !== undefined) {
      copy.assignOwner(this._owner);
    }

    return copy;
  }

  /**
   * Serializes the card definition as a plain object. Ownership is not included
   * because it belongs to runtime collection state.
   *
   * @returns A serializable card snapshot.
   */
  public toJSON(): CardData<TSymbol, TValue, TAttributes> {
    const data: CardData<TSymbol, TValue, TAttributes> = {
      symbol: cloneValue(this._symbol),
      value: cloneValue(this._value),
    };

    if (this._id !== undefined) {
      data.id = this._id;
    }

    if (this._name !== undefined) {
      data.name = this._name;
    }

    if (this._category !== undefined) {
      data.category = this._category;
    }

    if (getEnumerableOwnKeys(this._attributes).length > 0) {
      data.attributes = cloneValue(this._attributes);
    }

    return data;
  }

  /**
   * Rebuilds a card from a serialized definition.
   *
   * @param data Serialized card data.
   * @returns A new card instance.
   */
  public static fromJSON<
    TSymbol = unknown,
    TValue = unknown,
    TAttributes extends object = Record<string, unknown>,
    TOwner = unknown,
  >(data: CardData<TSymbol, TValue, TAttributes>): Card<TSymbol, TValue, TAttributes, TOwner> {
    return new Card<TSymbol, TValue, TAttributes, TOwner>(data);
  }
}

/**
 * Erased card type used by generic collections and registries.
 */
export type AnyCard<TOwner = unknown> = Card<unknown, unknown, object, TOwner>;

const COLLECTION_SLOT = '__cardsUtilsCollection';

const PENDING_COLLECTIONS = new WeakMap<object, object>();

/**
 * Internal helper returning the collection currently holding a card.
 *
 * @param card Card instance.
 * @returns The owning collection or `undefined`.
 */
export function getCardCollection(card: CardLike): object | undefined {
  const pending = PENDING_COLLECTIONS.get(card as unknown as object);

  if (pending !== undefined) {
    return pending;
  }

  return (card as unknown as Record<string, unknown>)[COLLECTION_SLOT] as object | undefined;
}

/**
 * Internal helper reading the membership slot's own data descriptor as a
 * fallback when direct property reads fail.
 *
 * @param card Card instance.
 * @returns Whether the slot was inspectable and its raw collection value.
 */
export function getCardCollectionDescriptor(card: CardLike): {
  collection: object | undefined;
  readable: boolean;
} {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(card, COLLECTION_SLOT) as
      { value?: unknown } | undefined;

    if (descriptor === undefined) {
      return { collection: undefined, readable: true };
    }

    if (!('value' in descriptor)) {
      return { collection: undefined, readable: false };
    }

    if (
      descriptor.value !== undefined
      && (descriptor.value === null || typeof descriptor.value !== 'object')
    ) {
      return { collection: undefined, readable: false };
    }

    return { collection: descriptor.value as object | undefined, readable: true };
  } catch {
    return { collection: undefined, readable: false };
  }
}

/**
 * Internal helper reporting whether membership can be recorded on a card.
 *
 * @param card Card instance.
 * @returns Whether the internal membership slot can be written.
 */
export function canAttachCardToCollection(card: CardLike): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(card, COLLECTION_SLOT);

  if (descriptor !== undefined) {
    return descriptor.writable === true || descriptor.configurable === true;
  }

  return Object.isExtensible(card);
}

/**
 * Internal helper reporting whether collection membership can be cleared.
 *
 * @param card Card instance.
 * @returns Whether the internal membership slot can be cleared.
 */
export function canDetachCardFromCollection(card: CardLike): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(card, COLLECTION_SLOT);

  if (descriptor === undefined) {
    return true;
  }

  return descriptor.writable === true || descriptor.configurable === true;
}

/**
 * Internal helper reporting whether a card's owner property can be updated.
 *
 * @param card Card instance.
 * @returns Whether ownership can be written.
 */
export function canAssignCardOwner(card: CardLike): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(card, '_owner');

  if (descriptor !== undefined) {
    return descriptor.writable === true || descriptor.configurable === true;
  }

  return Object.isExtensible(card);
}

/**
 * Internal helper recording which collection holds a card.
 *
 * @param card Card instance.
 * @param collection Owning collection.
 */
export function attachCardToCollection(card: CardLike, collection: object): void {
  const key = card as unknown as object;

  PENDING_COLLECTIONS.set(key, collection);

  try {
    Object.defineProperty(card, COLLECTION_SLOT, {
      configurable: true,
      enumerable: false,
      value: collection,
      writable: true,
    });
  } finally {
    if (PENDING_COLLECTIONS.get(key) === collection) {
      PENDING_COLLECTIONS.delete(key);
    }
  }

  if (getCardCollectionDescriptor(card).collection !== collection) {
    throw new TypeError('cards-utils: card membership was not recorded');
  }
}

/**
 * Internal helper clearing a card's collection membership.
 *
 * @param card Card instance.
 */
export function detachCardFromCollection(card: CardLike): void {
  Object.defineProperty(card, COLLECTION_SLOT, {
    configurable: true,
    enumerable: false,
    value: undefined,
    writable: true,
  });
}

/**
 * Internal helper restoring a card's owner to an exact runtime value.
 *
 * @param card Card instance.
 * @param owner Saved owner value, or `undefined` to clear ownership.
 */
export function setCardOwner(card: CardLike, owner: unknown): void {
  const ownedCard = card as unknown as Card<unknown, unknown, object, unknown>;

  if (owner === undefined) {
    ownedCard.clearOwner();
  } else {
    ownedCard.assignOwner(owner);
  }
}

/**
 * Internal helper writing a card's owner without invoking public
 * `assignOwner`/`clearOwner` methods, for rollback recovery after a custom
 * setter fails.
 *
 * @param card Card instance.
 * @param owner Exact owner value, or `undefined` to clear ownership.
 */
export function setCardOwnerDirect(card: CardLike, owner: unknown): void {
  const descriptor = Object.getOwnPropertyDescriptor(card, '_owner');

  if (descriptor === undefined) {
    if (!Object.isExtensible(card)) {
      throw new TypeError('cards-utils: card ownership cannot be restored');
    }

    Object.defineProperty(card, '_owner', {
      configurable: true,
      enumerable: true,
      value: owner,
      writable: true,
    });

    return;
  }

  if (descriptor.writable !== true && descriptor.configurable !== true) {
    throw new TypeError('cards-utils: card ownership cannot be restored');
  }

  Object.defineProperty(card, '_owner', {
    configurable: descriptor.configurable,
    enumerable: descriptor.enumerable,
    value: owner,
    writable: descriptor.writable,
  });
}

const ADMISSION_SLOT = '__cardsUtilsAdmissionSequence';

function readCardAdmissionSequence(card: CardLike): {
  readable: boolean;
  value: number | undefined;
} {
  let raw: unknown;
  let readable = false;

  for (let attempt = 0; attempt < 2 && !readable; attempt += 1) {
    try {
      raw = (card as unknown as Record<string, unknown>)[ADMISSION_SLOT];
      readable = true;
    } catch {
      readable = false;
    }
  }

  if (!readable) {
    try {
      const descriptor = Object.getOwnPropertyDescriptor(card, ADMISSION_SLOT) as
        { value?: unknown } | undefined;

      if (descriptor === undefined) {
        return { readable: true, value: undefined };
      }

      if (!('value' in descriptor)) {
        return { readable: false, value: undefined };
      }

      raw = descriptor.value;
      readable = true;
    } catch {
      return { readable: false, value: undefined };
    }
  }

  if (raw === undefined) {
    return { readable: true, value: undefined };
  }

  if (typeof raw === 'number' && raw === raw) {
    return { readable: true, value: raw };
  }

  return { readable: false, value: undefined };
}

/**
 * Internal helper reading a card's collection admission sequence.
 *
 * @param card Card instance.
 * @returns Admission sequence or `undefined`.
 */
export function getCardAdmissionSequence(card: CardLike): number | undefined {
  const info = readCardAdmissionSequence(card);

  return info.readable ? info.value : undefined;
}

/**
 * Internal helper capturing a card's admission sequence with an explicit
 * unreadable sentinel so rollback does not mistake failure for absence.
 *
 * @param card Card instance.
 * @returns Sequence, `undefined` when known absent, or `null` when unreadable.
 */
export function captureCardAdmissionSequence(card: CardLike): null | number | undefined {
  const info = readCardAdmissionSequence(card);

  return info.readable ? info.value : null;
}

/**
 * Internal helper capturing a card's admission sequence, rejecting unreadable
 * metadata before a transaction mutates card state.
 *
 * @param card Card instance.
 * @returns Sequence or `undefined` when known absent.
 */
export function requireCardAdmissionSequence(card: CardLike): number | undefined {
  const admission = captureCardAdmissionSequence(card);

  if (admission === null) {
    throw new TypeError('cards-utils: card admission sequence cannot be captured');
  }

  return admission;
}

/**
 * Internal helper recording a card's collection admission sequence.
 *
 * @param card Card instance.
 * @param sequence Monotonic admission sequence.
 * @returns Whether the requested sequence is stored and verified.
 */
export function setCardAdmissionSequence(card: CardLike, sequence: number | undefined): boolean {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(card, ADMISSION_SLOT) as
      PropertyDescriptor | undefined;

    if (descriptor !== undefined) {
      if (descriptor.writable !== true && descriptor.configurable !== true) {
        return false;
      }

      if (!('value' in descriptor) && descriptor.configurable !== true) {
        return false;
      }

      Object.defineProperty(card, ADMISSION_SLOT, {
        configurable: descriptor.configurable === true,
        enumerable: descriptor.enumerable === true,
        value: sequence,
        writable: descriptor.writable === true || descriptor.configurable === true,
      });
    } else {
      Object.defineProperty(card, ADMISSION_SLOT, {
        configurable: true,
        enumerable: false,
        value: sequence,
        writable: true,
      });
    }

    const stored = (card as unknown as Record<string, unknown>)[ADMISSION_SLOT];

    return stored === sequence;
  } catch {
    return false;
  }
}
