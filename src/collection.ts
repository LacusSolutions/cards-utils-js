import {
  type AnyCard,
  attachCardToCollection,
  canAssignCardOwner,
  canAttachCardToCollection,
  canDetachCardFromCollection,
  captureCardAdmissionSequence,
  Card,
  type CardCloneOptions,
  detachCardFromCollection,
  getCardAdmissionSequence,
  getCardCollection,
  getCardCollectionDescriptor,
  requireCardAdmissionSequence,
  setCardAdmissionSequence,
  setCardOwner,
  setCardOwnerDirect,
} from './card';
import {
  deepEqual,
  isFiniteNumber,
  isInteger,
  isNonEmptyString,
  isObject,
  sameValue,
  sameValueZero,
} from './utils';

/**
 * Two-card callback whose parameters are compared bivariantly, like array
 * callbacks. This keeps `Deck<FrenchCard>` assignable to `Deck<AnyCard>`.
 */
type CardPairCallback<TCard extends AnyCard, TResult> = {
  bivarianceHack(left: TCard, right: TCard): TResult;
}['bivarianceHack'];

/**
 * Policy controlling which duplicate cards a collection accepts.
 */
export type DuplicatePolicy<TCard extends AnyCard = AnyCard> =
  | 'allow'
  | 'reject-equivalent'
  | 'reject-id'
  | {
      // Named parameters: `existing` was admitted before `incoming`.
      bivarianceHack(existing: TCard, incoming: TCard): boolean;
    }['bivarianceHack'];

/**
 * Comparator used to order cards. Negative, zero, or positive like
 * `Array#sort`.
 */
export type CardComparator<TCard extends AnyCard = AnyCard> = CardPairCallback<TCard, number>;

/**
 * Predicate checking whether two cards share a logical definition.
 */
export type CardEquivalence<TCard extends AnyCard = AnyCard> = CardPairCallback<TCard, boolean>;

/**
 * Predicate validating a card before it enters a collection.
 */
export type CardValidator<TCard extends AnyCard = AnyCard> = {
  bivarianceHack(card: TCard): boolean;
}['bivarianceHack'];

/**
 * Injectable random number source returning values in `[0, 1)`.
 */
export type RandomSource = () => number;

/**
 * Predicate used by filtering and searching operations.
 */
export type CardPredicate<TCard extends AnyCard = AnyCard> = (
  card: TCard,
  index: number,
) => boolean;

/**
 * Callback invoked while iterating over cards.
 */
export type CardCallback<TCard extends AnyCard = AnyCard> = (card: TCard, index: number) => void;

/**
 * Options for constructing a card collection or deck.
 */
export interface CardCollectionOptions<TCard extends AnyCard = AnyCard, TOwner = unknown> {
  /**
   * Logical equivalence predicate used by `'reject-equivalent'`.
   */
  areEquivalent?: CardEquivalence<TCard>;
  /**
   * Initial cards.
   */
  cards?: readonly TCard[];
  /**
   * Default comparator used by `sort()` when no explicit comparator is passed.
   */
  comparator?: CardComparator<TCard>;
  /**
   * Duplicate policy. Defaults to `'reject-id'`.
   */
  duplicatePolicy?: DuplicatePolicy<TCard>;
  /**
   * Owner claimed by cards in this collection.
   */
  owner?: TOwner;
  /**
   * Random source used by `shuffle()`. Defaults to `Math.random`.
   */
  random?: RandomSource;
  /**
   * Validator applied to cards added to the collection.
   */
  validator?: CardValidator<TCard>;
}

/**
 * Options controlling what a collection clone keeps.
 */
export interface CollectionCloneOptions {
  /**
   * Keep card physical identifiers. Defaults to `false`.
   */
  preserveId?: boolean;
  /**
   * Keep the collection owner and card ownership. Defaults to `false`.
   */
  preserveOwner?: boolean;
}

/**
 * A group produced by `groupBy()` and its key-specific helpers.
 */
export interface CardGroup<TKey, TCard extends AnyCard = AnyCard> {
  /**
   * Cards assigned to the group, in original order.
   */
  cards: TCard[];
  /**
   * Group key.
   */
  key: TKey;
}

/**
 * Structural contract for a collection that can accept cards.
 */
export interface CardReceiver<TCard extends AnyCard = AnyCard> {
  /**
   * Adds a batch of cards.
   *
   * @param cards Cards to add.
   * @returns Any value.
   */
  addMany(cards: readonly TCard[]): unknown;
  /**
   * Checks whether a batch of cards could be added.
   *
   * @param cards Cards to test.
   * @returns Whether all cards would be accepted.
   */
  canAddMany(cards: readonly TCard[]): boolean;
  /**
   * Checks whether a card is currently present, when supported by the receiver.
   * Rollback uses this to avoid removing absent cards.
   *
   * @param card Card to test.
   * @returns Whether the card is present.
   */
  has?(card: TCard): boolean;
  /**
   * Removes a card during rollback of a failed operation. Receivers without
   * `has` must tolerate removing absent cards.
   *
   * @param card Card to remove.
   * @returns Any value.
   */
  remove(card: TCard): unknown;
}

/**
 * Default duplicate policy: physical identifiers must be unique when present.
 */
export const DEFAULT_DUPLICATE_POLICY = 'reject-id' as const;

const RESTORE_SLOT = '__cardsUtilsRestoreSnapshot';

const OWNER_RESTORE_SLOT = '__cardsUtilsRestoreOwner';

export const INTERNAL_COLLECTION_SLOT = '__cardsUtilsCollectionCore';

export interface CardOwnerSnapshot<TCard extends AnyCard> {
  admission: null | number | undefined;
  card: TCard;
  owner: unknown;
}

interface IncomingCardState<TCard extends AnyCard> {
  admission: null | number | undefined;
  card: TCard;
  collection: object | undefined;
  owner: unknown;
}

/**
 * A mutable, ordered collection of card instances. Serves as the shared base
 * for decks and can be used directly as a hand, pile, or zone.
 */
export class CardCollection<TCard extends AnyCard = Card, TOwner = unknown> {
  private _cards: TCard[];

  private _owner: TOwner | undefined;

  private _duplicatePolicy: DuplicatePolicy<TCard>;

  private _areEquivalent: CardEquivalence<TCard>;

  private _comparator: CardComparator<TCard> | undefined;

  private _random: RandomSource;

  private _validator: CardValidator<TCard> | undefined;

  private _version: number;

  private _locked: boolean;

  private _nextAdmissionSequence: number;

  /**
   * Creates a collection.
   *
   * @param options Collection options.
   */
  public constructor(options: CardCollectionOptions<TCard, TOwner> = {}) {
    if (!isObject(options) || Array.isArray(options)) {
      throw new TypeError('cards-utils: collection options must be an object');
    }

    this._cards = [];
    this._version = 0;
    this._locked = false;
    this._nextAdmissionSequence = 0;
    this._owner = options.owner;
    this._duplicatePolicy = this._resolveDuplicatePolicy(options.duplicatePolicy);
    this._areEquivalent = this._resolveEquivalence(options.areEquivalent);
    this._comparator = this._resolveOptionalFunction(options.comparator, 'comparator');
    this._random = this._resolveOptionalFunction(options.random, 'random') ?? Math.random;
    this._validator = this._resolveOptionalFunction(options.validator, 'validator');

    Object.defineProperty(this, RESTORE_SLOT, {
      configurable: false,
      enumerable: false,
      value: (
        snapshot: readonly TCard[],
        owners: ReadonlyArray<CardOwnerSnapshot<TCard>>,
      ): void => {
        this._restoreSnapshot(snapshot, owners);
      },
      writable: false,
    });

    Object.defineProperty(this, OWNER_RESTORE_SLOT, {
      configurable: false,
      enumerable: false,
      value: (owner: TOwner | undefined): void => {
        this._owner = owner;
      },
      writable: false,
    });

    if (options.cards !== undefined) {
      if (!Array.isArray(options.cards)) {
        throw new TypeError('cards-utils: initial cards must be an array');
      }

      this.addMany(options.cards);
    }
  }

  /**
   * Number of cards in the collection.
   */
  public get size(): number {
    return this._cards.length;
  }

  /**
   * Whether the collection has no cards.
   */
  public get isEmpty(): boolean {
    return this._cards.length === 0;
  }

  /**
   * Collection owner, if any.
   */
  public get owner(): TOwner | undefined {
    return this._owner;
  }

  /**
   * Active duplicate policy.
   */
  public get duplicatePolicy(): DuplicatePolicy<TCard> {
    return this._duplicatePolicy;
  }

  /**
   * Default comparator, if configured.
   */
  public get comparator(): CardComparator<TCard> | undefined {
    return this._comparator;
  }

  /**
   * Logical equivalence predicate.
   */
  public get areEquivalent(): CardEquivalence<TCard> {
    return this._areEquivalent;
  }

  /**
   * Configured random source.
   */
  public get random(): RandomSource {
    return this._random;
  }

  /**
   * Configured validator, if any.
   */
  public get validator(): CardValidator<TCard> | undefined {
    return this._validator;
  }

  /**
   * Returns a defensive shallow copy of the card array.
   *
   * @returns A new array containing the same card instances.
   */
  public toArray(): TCard[] {
    return this._cards.slice();
  }

  /**
   * Retrieves the card at an index.
   *
   * @param index Zero-based index.
   * @returns The card at the index.
   */
  public get(index: number): TCard {
    this._assertIndex(index, false);

    return this._cards[index];
  }

  /**
   * Returns the first card, if any.
   *
   * @returns The first card or `undefined`.
   */
  public first(): TCard | undefined {
    return this._cards[0];
  }

  /**
   * Returns the last card, if any.
   *
   * @returns The last card or `undefined`.
   */
  public last(): TCard | undefined {
    return this._cards[this._cards.length - 1];
  }

  /**
   * Iterates over the cards present when the call starts, in order. The
   * callback may safely add, remove, or transfer cards.
   *
   * @param callback Callback receiving each card and index.
   */
  public forEach(callback: CardCallback<TCard>): void {
    this._assertFunction(callback, 'callback');

    const cards = this._cards.slice();

    for (let index = 0; index < cards.length; index += 1) {
      callback(cards[index], index);
    }
  }

  /**
   * Maps cards to a new array.
   *
   * @param callback Transformation callback.
   * @returns Array of mapped values.
   */
  public map<TResult>(callback: (card: TCard, index: number) => TResult): TResult[] {
    this._assertFunction(callback, 'callback');

    const results: TResult[] = [];

    const cards = this._cards.slice();

    for (let index = 0; index < cards.length; index += 1) {
      results.push(callback(cards[index], index));
    }

    return results;
  }

  /**
   * Filters cards into a new array.
   *
   * @param predicate Predicate receiving each card and index.
   * @returns Matching card instances.
   */
  public filter(predicate: CardPredicate<TCard>): TCard[] {
    this._assertFunction(predicate, 'predicate');

    const matches: TCard[] = [];

    const cards = this._cards.slice();

    for (let index = 0; index < cards.length; index += 1) {
      const card = cards[index];

      if (predicate(card, index)) {
        matches.push(card);
      }
    }

    return matches;
  }

  /**
   * Finds the first card matching a predicate.
   *
   * @param predicate Predicate receiving each card and index.
   * @returns The matching card or `undefined`.
   */
  public find(predicate: CardPredicate<TCard>): TCard | undefined {
    this._assertFunction(predicate, 'predicate');

    const cards = this._cards.slice();

    for (let index = 0; index < cards.length; index += 1) {
      const card = cards[index];

      if (predicate(card, index)) {
        return card;
      }
    }

    return undefined;
  }

  /**
   * Finds a card by physical identifier.
   *
   * @param id Non-empty card identifier.
   * @returns The matching card or `undefined`.
   */
  public findById(id: string): TCard | undefined {
    if (!isNonEmptyString(id)) {
      throw new TypeError('cards-utils: card id must be a non-empty string');
    }

    for (const card of this._cards) {
      if (card.id === id) {
        return card;
      }
    }

    return undefined;
  }

  /**
   * Checks whether a card instance is in the collection.
   *
   * @param card Card instance.
   * @returns Whether the exact instance is present.
   */
  public has(card: TCard): boolean {
    return this._cards.indexOf(card) !== -1;
  }

  /**
   * Checks whether a card with a physical identifier is in the collection.
   *
   * @param id Non-empty card identifier.
   * @returns Whether a matching card is present.
   */
  public hasId(id: string): boolean {
    return this.findById(id) !== undefined;
  }

  /**
   * Checks whether any card matches a predicate.
   *
   * @param predicate Predicate receiving each card and index.
   * @returns Whether at least one card matches.
   */
  public some(predicate: CardPredicate<TCard>): boolean {
    this._assertFunction(predicate, 'predicate');

    const cards = this._cards.slice();

    for (let index = 0; index < cards.length; index += 1) {
      if (predicate(cards[index], index)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Checks whether every card matches a predicate.
   *
   * @param predicate Predicate receiving each card and index.
   * @returns Whether all cards match (true for an empty collection).
   */
  public every(predicate: CardPredicate<TCard>): boolean {
    this._assertFunction(predicate, 'predicate');

    const cards = this._cards.slice();

    for (let index = 0; index < cards.length; index += 1) {
      if (!predicate(cards[index], index)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Checks whether a card can be added without mutating the collection.
   *
   * @param card Card to test.
   * @returns Whether the card would be accepted.
   */
  public canAdd(card: TCard): boolean {
    return this.canAddMany([card]);
  }

  /**
   * Checks whether a batch of cards can be added without mutating the
   * collection. The batch is evaluated sequentially against the current cards.
   *
   * @param cards Cards to test.
   * @returns Whether all cards would be accepted.
   */
  public canAddMany(cards: readonly TCard[]): boolean {
    if (!Array.isArray(cards)) {
      return false;
    }

    const version = this._version;
    const planned = this._cards.slice();

    for (const card of cards.slice()) {
      if (!(card instanceof Card)) {
        return false;
      }

      const incoming = card as TCard;

      if (planned.indexOf(incoming) !== -1) {
        return false;
      }

      if (!canAttachCardToCollection(incoming)) {
        return false;
      }

      if (this._owner !== undefined && !canAssignCardOwner(incoming)) {
        return false;
      }

      if (this._validator !== undefined && !this._validator(incoming)) {
        return false;
      }

      if (this._version !== version) {
        return false;
      }

      if (this._findDuplicate(incoming, planned) !== undefined) {
        return false;
      }

      if (this._version !== version) {
        return false;
      }

      planned.push(incoming);
    }

    return true;
  }

  /**
   * Adds a card to the end of the collection.
   *
   * @param card Card instance.
   * @returns This collection for chaining.
   */
  public add(card: TCard): this {
    return this.addMany([card]);
  }

  /**
   * Adds multiple cards atomically. If any card is rejected, none are added.
   *
   * @param cards Card instances.
   * @returns This collection for chaining.
   */
  public addMany(cards: readonly TCard[]): this {
    if (!Array.isArray(cards)) {
      throw new TypeError('cards-utils: cards must be an array');
    }

    this._assertUnlocked('add');
    this._admitCards(cards, this._cards.length, 'card addition validation');

    return this;
  }

  /**
   * Inserts a card at a specific position.
   *
   * @param index Insertion index from `0` through the collection size.
   * @param card Card instance.
   * @returns This collection for chaining.
   */
  public insert(index: number, card: TCard): this {
    return this.insertMany(index, [card]);
  }

  /**
   * Inserts multiple cards at a specific position atomically.
   *
   * @param index Insertion index from `0` through the collection size.
   * @param cards Card instances.
   * @returns This collection for chaining.
   */
  public insertMany(index: number, cards: readonly TCard[]): this {
    if (!Array.isArray(cards)) {
      throw new TypeError('cards-utils: cards must be an array');
    }

    this._assertUnlocked('insert');
    this._assertIndex(index, true);
    this._admitCards(cards, index, 'card insertion validation');

    return this;
  }

  /**
   * Removes a card by instance.
   *
   * @param card Card instance.
   * @returns The removed card or `undefined` when absent.
   */
  public remove(card: TCard): TCard | undefined {
    this._assertUnlocked('remove');

    const index = this._cards.indexOf(card);

    if (index === -1) {
      return undefined;
    }

    return this._runRemovalTransaction('remove', () => {
      this._releaseCardsAtomically([card]);
      this._cards.splice(index, 1);
      this._touch();

      return card;
    });
  }

  /**
   * Removes a card by physical identifier.
   *
   * @param id Non-empty card identifier.
   * @returns The removed card or `undefined` when absent.
   */
  public removeById(id: string): TCard | undefined {
    this._assertUnlocked('removeById');

    const card = this.findById(id);

    if (card === undefined) {
      return undefined;
    }

    return this.remove(card);
  }

  /**
   * Removes the card at an index.
   *
   * @param index Zero-based index.
   * @returns The removed card.
   */
  public removeAt(index: number): TCard {
    this._assertUnlocked('removeAt');

    return this._runRemovalTransaction('removeAt', () => {
      this._assertIndex(index, false);

      const removed = this._cards[index];

      this._assertCardReleasable(removed);
      this._releaseCardsAtomically([removed]);
      this._cards.splice(index, 1);
      this._touch();

      return removed;
    });
  }

  /**
   * Removes every card matching a predicate.
   *
   * @param predicate Predicate receiving each card and index.
   * @returns Removed card instances in their original order.
   */
  public removeWhere(predicate: CardPredicate<TCard>): TCard[] {
    this._assertFunction(predicate, 'predicate');
    this._assertUnlocked('removeWhere');

    const version = this._version;
    const snapshot = this._cards.slice();
    const kept: TCard[] = [];
    const removed: TCard[] = [];

    for (let index = 0; index < snapshot.length; index += 1) {
      const card = snapshot[index];
      const matches = predicate(card, index);

      this._assertUnmodified(version, 'removeWhere');

      if (matches) {
        removed.push(card);
      } else {
        kept.push(card);
      }
    }

    if (removed.length === 0) {
      return removed;
    }

    return this._runRemovalTransaction('removeWhere', () => {
      this._releaseCardsAtomically(removed);
      this._cards = kept;
      this._touch();

      return removed;
    });
  }

  /**
   * Removes cards from the collection and clears their ownership.
   *
   * @param cards Card instance or list of card instances.
   * @returns The discarded cards in the provided order.
   */
  public discard(cards: readonly TCard[] | TCard): TCard[] {
    this._assertUnlocked('discard');

    const list = this._normalizeCardList(cards);

    this._assertListBelongsToCollection(list);

    return this._runRemovalTransaction('discard', () => {
      for (const card of list) {
        if (card.owner !== undefined && !canAssignCardOwner(card)) {
          throw new TypeError('cards-utils: card ownership cannot be released');
        }

        if (!canDetachCardFromCollection(card)) {
          throw new TypeError('cards-utils: card membership cannot be released');
        }
      }

      for (let index = list.length - 1; index >= 0; index -= 1) {
        const card = list[index];

        if (card.owner !== undefined) {
          card.clearOwner();
        }
      }

      let discardChanged = true;

      for (let pass = 0; discardChanged && pass <= list.length; pass += 1) {
        discardChanged = false;

        for (let index = list.length - 1; index >= 0; index -= 1) {
          const card = list[index];

          if (card.owner !== undefined) {
            card.clearOwner();
            discardChanged = true;
          }
        }
      }

      for (const card of list) {
        if (card.owner !== undefined && canAssignCardOwner(card)) {
          try {
            setCardOwnerDirect(card, undefined);
          } catch {
            // Keep releasing remaining cards.
          }
        }
      }

      for (const card of list) {
        if (card.owner !== undefined) {
          throw new TypeError('cards-utils: card ownership cannot be released');
        }

        if (!canDetachCardFromCollection(card)) {
          throw new TypeError('cards-utils: card membership cannot be released');
        }
      }

      for (const card of list) {
        detachCardFromCollection(card);
      }

      this._cards = this._cards.filter((card): boolean => list.indexOf(card) === -1);

      if (list.length > 0) {
        this._touch();
      }

      return list;
    });
  }

  /**
   * Removes all cards and releases their ownership.
   *
   * @returns This collection for chaining.
   */
  public clear(): this {
    this._assertUnlocked('clear');

    return this._runRemovalTransaction('clear', () => {
      this._releaseCardsAtomically(this._cards.slice());
      this._cards = [];
      this._touch();

      return this;
    });
  }

  /**
   * Assigns an owner to the collection and claims every card in it.
   *
   * @param owner New owner.
   * @returns This collection for chaining.
   */
  public assignOwner(owner: TOwner): this {
    this._assertUnlocked('assignOwner');

    if (owner === undefined) {
      throw new TypeError(
        'cards-utils: owner must be defined; use clearOwner() to remove ownership',
      );
    }

    return this._runOwnerTransaction('assignOwner', () => {
      this._owner = owner;

      for (const card of this._cards) {
        this._claimCard(card);
      }
    });
  }

  /**
   * Clears the collection owner and releases cards previously claimed by it.
   *
   * @returns This collection for chaining.
   */
  public clearOwner(): this {
    this._assertUnlocked('clearOwner');

    return this._runOwnerTransaction('clearOwner', () => {
      const previousOwner = this._owner;

      this._owner = undefined;

      if (previousOwner !== undefined) {
        for (const card of this._cards) {
          if (sameValueZero(card.owner, previousOwner)) {
            card.clearOwner();
          }
        }
      }
    });
  }

  /**
   * Shuffles cards in place using Fisher-Yates and the configured random
   * source.
   *
   * @returns This collection for chaining.
   */
  public shuffle(): this {
    this._assertUnlocked('shuffle');

    const length = this._cards.length;

    if (length < 2) {
      return this;
    }

    const version = this._version;
    const randoms: number[] = [];

    for (let index = 0; index < length - 1; index += 1) {
      randoms.push(this._nextRandom());
      this._assertUnmodified(version, 'shuffle');
    }

    for (let index = length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(randoms[index - 1] * (index + 1));
      const current = this._cards[index];

      this._cards[index] = this._cards[swapIndex];
      this._cards[swapIndex] = current;
    }

    this._touch();

    return this;
  }

  /**
   * Sorts cards in place using a stable merge sort.
   *
   * @param comparator Comparator overriding the configured default.
   * @returns This collection for chaining.
   */
  public sort(comparator?: CardComparator<TCard>): this {
    this._assertUnlocked('sort');

    if (comparator !== undefined) {
      this._assertFunction(comparator, 'comparator');
    }

    const compare = comparator ?? this._comparator;

    if (compare === undefined) {
      throw new TypeError('cards-utils: a comparator function is required to sort cards');
    }

    const version = this._version;
    const sorted = this._stableSort(this._cards.slice(), compare);

    this._assertUnmodified(version, 'sort');
    this._cards = sorted;
    this._touch();

    return this;
  }

  /**
   * Reverses the current card order in place.
   *
   * @returns This collection for chaining.
   */
  public reverse(): this {
    this._assertUnlocked('reverse');
    this._cards.reverse();
    this._touch();

    return this;
  }

  /**
   * Cuts the collection by moving the first `position` cards to the end.
   *
   * @param position Number of cards to move, from `0` through the size.
   * @returns This collection for chaining.
   */
  public cut(position: number): this {
    this._assertUnlocked('cut');

    if (!isInteger(position)) {
      throw new RangeError('cards-utils: cut position must be an integer');
    }

    if (position < 0 || position > this._cards.length) {
      throw new RangeError('cards-utils: cut position is out of range');
    }

    if (position === 0 || position === this._cards.length) {
      return this;
    }

    this._cards = this._cards.slice(position).concat(this._cards.slice(0, position));
    this._touch();

    return this;
  }

  /**
   * Groups cards by a custom key while preserving first-seen group order and
   * card order within each group. Keys are matched by identity (SameValueZero),
   * so return a primitive when grouping by structured data.
   *
   * @param keySelector Function extracting a group key from each card.
   * @returns Groups with their keys.
   */
  public groupBy<TKey>(
    keySelector: (card: TCard, index: number) => TKey,
  ): Array<CardGroup<TKey, TCard>> {
    this._assertFunction(keySelector, 'keySelector');

    return this._groupCards(keySelector, sameValueZero);
  }

  /**
   * Groups cards by their symbol. Structured symbols are matched by content.
   *
   * @returns Groups keyed by symbol.
   */
  public groupBySymbol(): Array<CardGroup<TCard['symbol'], TCard>> {
    return this._groupCards((card) => card.symbol as TCard['symbol'], deepEqual);
  }

  /**
   * Groups cards by their value. Structured values are matched by content.
   *
   * @returns Groups keyed by value.
   */
  public groupByValue(): Array<CardGroup<TCard['value'], TCard>> {
    return this._groupCards((card) => card.value as TCard['value'], deepEqual);
  }

  /**
   * Groups cards by their category.
   *
   * @returns Groups keyed by category.
   */
  public groupByCategory(): Array<CardGroup<TCard['category'], TCard>> {
    return this.groupBy((card) => card.category as TCard['category']);
  }

  /**
   * Moves cards atomically to another collection, preserving their order in the
   * target and updating ownership.
   *
   * @param target Destination collection.
   * @param cards Card instance or list of instances present in this collection.
   * @returns The moved cards in the provided order.
   */
  public transferTo(target: CardReceiver<TCard>, cards: readonly TCard[] | TCard): TCard[] {
    this._assertUnlocked('transfer');

    const receiver = target as unknown as {
      addMany?: unknown;
      canAddMany?: unknown;
      remove?: unknown;
    };

    if (
      (Object(target) as unknown) !== target
      || typeof receiver.canAddMany !== 'function'
      || typeof receiver.addMany !== 'function'
      || typeof receiver.remove !== 'function'
    ) {
      throw new TypeError('cards-utils: transfer target must be a card receiver');
    }

    if ((target as unknown) === this) {
      throw new Error('cards-utils: cannot transfer cards to the same collection');
    }

    const list = this._normalizeCardList(cards);

    this._assertListBelongsToCollection(list);

    const version = this._version;

    this._locked = true;

    try {
      const previousCards = this._cards.slice();
      const previousOwners = captureCardOwnerSnapshots(previousCards);
      let receiverStarted = false;
      let targetSnapshot: BuiltInCollectionSnapshot<TCard> | undefined;

      try {
        const targetCollection = getBuiltInCollection<TCard>(target);

        if (targetCollection !== undefined) {
          targetSnapshot = createBuiltInCollectionSnapshot(targetCollection);
          captureBuiltInCollectionOwners(targetSnapshot);
        }

        if (!target.canAddMany(list)) {
          throw new Error('cards-utils: target collection cannot accept the transferred cards');
        }

        this._assertUnmodified(version, 'transfer preflight');

        for (const card of list) {
          this._assertCardReleasable(card);
        }

        this._removeCardsLocked(list);

        receiverStarted = true;
        target.addMany(list);
      } catch (error) {
        if (receiverStarted && targetSnapshot === undefined) {
          this._rollbackReceiver(target, list);
        }

        this._restoreSnapshot(previousCards, previousOwners);

        if (targetSnapshot !== undefined) {
          restoreBuiltInCollectionSnapshot(targetSnapshot, list);
          restoreBuiltInCollectionOwner(targetSnapshot);
        }

        // Receiver cleanup may only now have released a card that the first pass
        // could not reclaim.
        restoreMissingCards(this, previousCards, previousOwners);

        reconcileCardOwnerSnapshots(previousOwners, this);

        if (targetSnapshot !== undefined) {
          reconcileCardOwnerSnapshots(targetSnapshot.owners, targetSnapshot.collection);
          restoreBuiltInCollectionOwner(targetSnapshot);
        }

        throw error;
      }
    } finally {
      this._locked = false;
    }

    return list.slice();
  }

  /**
   * Creates an independent copy of this collection with cloned cards and the
   * same configuration. Admission rules are kept but not re-run. Cards are
   * copied with `card.clone()`, so `Card` subclasses must override it to be
   * preserved.
   *
   * @param options Clone options.
   * @returns A new collection.
   */
  public clone(options: CollectionCloneOptions = {}): CardCollection<TCard, TOwner> {
    if (!isObject(options)) {
      throw new TypeError('cards-utils: clone options must be an object');
    }

    const preserveId = options.preserveId === true;
    const preserveOwner = options.preserveOwner === true;
    const sourceCards = this._cards.slice();
    const admissionOrder = getAdmissionOrder(sourceCards);
    const clonedCards: TCard[] = [];
    const cardOwners: unknown[] = [];
    const cardCloneOptions: CardCloneOptions = {
      preserveId,
      preserveOwner: false,
    };

    for (const card of sourceCards) {
      cardOwners.push(card.owner);
      clonedCards.push(card.clone(cardCloneOptions) as unknown as TCard);
    }

    const clone = new CardCollection<TCard, TOwner>({
      cards: clonedCards,
      duplicatePolicy: 'allow',
      areEquivalent: this._areEquivalent,
      comparator: this._comparator,
      owner: preserveOwner ? this._owner : undefined,
      random: this._random,
    });

    // The cards were already admitted here, so the copy adopts the admission rules
    // without re-running them.
    clone._duplicatePolicy = this._duplicatePolicy;
    clone._validator = this._validator;

    // Directional duplicate policies compare cards in admission order, which can
    // differ from their positions.
    for (let sequence = 0; sequence < admissionOrder.length; sequence += 1) {
      setCardAdmissionSequence(clonedCards[admissionOrder[sequence]], sequence);
    }

    if (preserveOwner) {
      for (let index = 0; index < clonedCards.length; index += 1) {
        setCardOwner(clonedCards[index], cardOwners[index]);
      }
    }

    return clone;
  }

  /**
   * Serializes all cards as plain definitions.
   *
   * @returns Array of serializable card snapshots.
   */
  public toJSON(): Array<ReturnType<TCard['toJSON']>> {
    return this._cards.map((card) => card.toJSON() as ReturnType<TCard['toJSON']>);
  }

  /**
   * Validates an index against the current cards.
   *
   * @param index Index to validate.
   * @param allowEnd Whether `size` is a valid insertion index.
   */
  private _assertIndex(index: number, allowEnd: boolean): void {
    if (!isInteger(index)) {
      throw new RangeError('cards-utils: index must be an integer');
    }

    const maximum = allowEnd ? this._cards.length : this._cards.length - 1;

    if (index < 0 || index > maximum) {
      throw new RangeError('cards-utils: index is out of range');
    }
  }

  /**
   * Claims a card for this collection's owner, if the collection is owned.
   *
   * @param card Card to claim.
   */
  private _claimCard(card: TCard): void {
    if (this._owner === undefined) {
      return;
    }

    const ownedCard = card as unknown as Card<unknown, unknown, object, TOwner>;

    ownedCard.assignOwner(this._owner);
  }

  /**
   * Checks whether a card carries this collection's owner. `NaN` matches
   * itself.
   *
   * @param card Card to check.
   * @returns Whether removal must release the card's ownership.
   */
  private _isClaimed(card: TCard): boolean {
    return this._owner !== undefined && sameValueZero(card.owner, this._owner);
  }

  /**
   * Checks that a card's ownership and membership can be released.
   *
   * @param card Card to check.
   */
  private _assertCardReleasable(card: TCard): void {
    if (this._isClaimed(card) && !canAssignCardOwner(card)) {
      throw new TypeError('cards-utils: card ownership cannot be released');
    }

    if (!canDetachCardFromCollection(card)) {
      throw new TypeError('cards-utils: card membership cannot be released');
    }
  }

  /**
   * Releases a card when it is removed from this collection.
   *
   * @param card Card to release.
   */
  private _releaseCard(card: TCard): void {
    this._assertCardReleasable(card);

    if (this._isClaimed(card)) {
      card.clearOwner();
    }

    detachCardFromCollection(card);
  }

  /**
   * Finds an existing card conflicting with an incoming card under the active
   * duplicate policy.
   *
   * @param card Incoming card.
   * @param against Cards to compare against.
   * @returns Conflicting card, or `undefined`.
   */
  private _findDuplicate(card: TCard, against: readonly TCard[]): TCard | undefined {
    if (this._duplicatePolicy === 'allow') {
      return undefined;
    }

    if (typeof this._duplicatePolicy === 'function') {
      const isDuplicate = this._duplicatePolicy;

      for (const existing of against) {
        if (isDuplicate(existing, card)) {
          return existing;
        }
      }

      return undefined;
    }

    if (this._duplicatePolicy === 'reject-id') {
      if (card.id === undefined) {
        return undefined;
      }

      for (const existing of against) {
        if (existing.id === card.id) {
          return existing;
        }
      }

      return undefined;
    }

    for (const existing of against) {
      if (this._areEquivalent(existing, card)) {
        return existing;
      }
    }

    return undefined;
  }

  /**
   * Groups cards using a key matcher.
   *
   * @param keySelector Function extracting a group key from each card.
   * @param matches Predicate deciding whether two keys share a group.
   * @returns Groups with their keys.
   */
  private _groupCards<TKey>(
    keySelector: (card: TCard, index: number) => TKey,
    matches: (left: unknown, right: unknown) => boolean,
  ): Array<CardGroup<TKey, TCard>> {
    const groups: Array<CardGroup<TKey, TCard>> = [];
    const cards = this._cards.slice();

    for (let index = 0; index < cards.length; index += 1) {
      const card = cards[index];
      const key = keySelector(card, index);
      let group: CardGroup<TKey, TCard> | undefined;

      for (const candidate of groups) {
        if (matches(candidate.key, key)) {
          group = candidate;
          break;
        }
      }

      if (group === undefined) {
        group = { key, cards: [] };
        groups.push(group);
      }

      group.cards.push(card);
    }

    return groups;
  }

  /**
   * Validates that a card can join a prospective card list.
   *
   * @param card Card to validate.
   * @param against Prospective cards.
   */
  private _assertCardCanJoin(card: TCard, against: TCard[]): void {
    if (!(card instanceof Card)) {
      throw new TypeError('cards-utils: cards must be Card instances');
    }

    if (against.indexOf(card) !== -1) {
      throw new Error('cards-utils: the same card instance cannot be added twice to a collection');
    }

    const currentCollection = getCardCollection(card);

    if (currentCollection !== undefined && currentCollection !== (this as unknown as object)) {
      throw new Error('cards-utils: card already belongs to another collection');
    }

    if (!canAttachCardToCollection(card)) {
      throw new TypeError('cards-utils: card cannot track collection membership');
    }

    if (this._owner !== undefined && !canAssignCardOwner(card)) {
      throw new TypeError('cards-utils: card cannot accept collection ownership');
    }

    if (this._validator !== undefined && !this._validator(card)) {
      throw new Error('cards-utils: card was rejected by the collection validator');
    }

    if (this._findDuplicate(card, against) !== undefined) {
      throw new Error('cards-utils: card violates the collection duplicate policy');
    }
  }

  /**
   * Increments the internal state version.
   */
  private _touch(): void {
    this._version += 1;
  }

  /**
   * Rejects stale commits when a callback mutated the collection.
   *
   * @param version Version captured before the callback ran.
   * @param operation Operation name for the error message.
   */
  private _assertUnmodified(version: number, operation: string): void {
    if (this._version !== version) {
      throw new Error(`cards-utils: collection was modified during ${operation}`);
    }
  }

  /**
   * Rechecks membership and writability immediately before committing a card.
   *
   * @param card Card about to be committed.
   */
  private _assertCardCommutable(card: TCard): void {
    if (!(card instanceof Card)) {
      throw new TypeError('cards-utils: cards must be Card instances');
    }

    const currentCollection = getCardCollection(card);

    if (currentCollection !== undefined && currentCollection !== (this as unknown as object)) {
      throw new Error('cards-utils: card already belongs to another collection');
    }

    if (currentCollection === (this as unknown as object) || this._cards.indexOf(card) !== -1) {
      throw new Error('cards-utils: the same card instance cannot be added twice to a collection');
    }

    if (!canAttachCardToCollection(card)) {
      throw new TypeError('cards-utils: card cannot track collection membership');
    }

    if (this._owner !== undefined && !canAssignCardOwner(card)) {
      throw new TypeError('cards-utils: card cannot accept collection ownership');
    }
  }

  /**
   * Attempts to remove cards that a receiver may have accepted before failure.
   *
   * @param receiver Target receiver.
   * @param cards Cards to roll back.
   */
  private _rollbackReceiver(receiver: CardReceiver<TCard>, cards: readonly TCard[]): void {
    for (let index = cards.length - 1; index >= 0; index -= 1) {
      const card = cards[index];
      let present = true;

      try {
        const has = receiver.has;

        if (typeof has === 'function') {
          present = has.call(receiver, card);
        }
      } catch {
        present = true;
      }

      if (!present) {
        continue;
      }

      try {
        receiver.remove(card);
      } catch {
        continue;
      }
    }
  }

  /**
   * Runs a removal action while locked and restores the previous snapshot if
   * release callbacks throw.
   *
   * @param operation Operation name for lock errors.
   * @param action Removal action.
   * @returns Action result.
   */
  private _runRemovalTransaction<TResult>(operation: string, action: () => TResult): TResult {
    this._assertUnlocked(operation);
    this._locked = true;

    try {
      const snapshot = this._cards.slice();
      const owners = captureCardOwnerSnapshots(snapshot);

      try {
        return action();
      } catch (error) {
        this._restoreSnapshot(snapshot, owners);
        throw error;
      }
    } finally {
      this._locked = false;
    }
  }

  /**
   * Runs a collection ownership change and restores the previous collection and
   * card owners if a card rejects it.
   *
   * @param operation Operation name for lock errors.
   * @param action Ownership change.
   * @returns This collection for chaining.
   */
  private _runOwnerTransaction(operation: string, action: () => void): this {
    const previousOwner = this._owner;

    return this._runRemovalTransaction(operation, () => {
      try {
        action();
        this._touch();

        return this;
      } catch (error) {
        this._owner = previousOwner;
        throw error;
      }
    });
  }

  /**
   * Removes cards while the collection lock is already held, finishing
   * ownership release callbacks before detaching any membership marker.
   *
   * @param cards Cards to remove.
   */
  private _removeCardsLocked(cards: readonly TCard[]): void {
    for (const card of cards) {
      if (this._cards.indexOf(card) === -1) {
        throw new Error('cards-utils: card does not belong to this collection');
      }
    }

    this._releaseCardsAtomically(cards);
    this._cards = this._cards.filter((card): boolean => cards.indexOf(card) === -1);

    if (cards.length > 0) {
      this._touch();
    }
  }

  /**
   * Releases multiple owned cards after preflight, running ownership callbacks
   * before validating and detaching membership so a freezing callback cannot
   * strand an earlier detached card.
   *
   * @param cards Cards to release.
   */
  private _releaseCardsAtomically(cards: readonly TCard[]): void {
    for (const card of cards) {
      this._assertCardReleasable(card);
    }

    for (let index = cards.length - 1; index >= 0; index -= 1) {
      const card = cards[index];

      if (this._isClaimed(card)) {
        card.clearOwner();
      }
    }

    let releaseChanged = true;

    for (let pass = 0; releaseChanged && pass <= cards.length; pass += 1) {
      releaseChanged = false;

      for (let index = cards.length - 1; index >= 0; index -= 1) {
        const card = cards[index];

        if (this._isClaimed(card)) {
          card.clearOwner();
          releaseChanged = true;
        }
      }
    }

    for (const card of cards) {
      if (this._isClaimed(card) && canAssignCardOwner(card)) {
        try {
          setCardOwnerDirect(card, undefined);
        } catch {
          // Keep releasing remaining cards.
        }
      }
    }

    for (const card of cards) {
      if (this._isClaimed(card)) {
        throw new TypeError('cards-utils: card ownership cannot be released');
      }

      if (!canDetachCardFromCollection(card)) {
        throw new TypeError('cards-utils: card membership cannot be released');
      }
    }

    for (const card of cards) {
      detachCardFromCollection(card);
    }
  }

  /**
   * Restores a collection snapshot with exact membership and ownership without
   * revalidating admission rules.
   *
   * @param snapshot Cards in their original order.
   * @param owners Saved ownership entries for moved cards.
   */
  private _restoreSnapshot(
    snapshot: readonly TCard[],
    owners: ReadonlyArray<CardOwnerSnapshot<TCard>>,
  ): void {
    const wasLocked = this._locked;

    this._locked = true;

    try {
      this._restoreSnapshotLocked(snapshot, owners);
    } finally {
      this._locked = wasLocked;
    }
  }

  /**
   * Restores a collection snapshot while the lock rejects reentrant mutations
   * from ownership callbacks.
   *
   * @param snapshot Cards in their original order.
   * @param owners Saved ownership entries for moved cards.
   */
  private _restoreSnapshotLocked(
    snapshot: readonly TCard[],
    owners: ReadonlyArray<CardOwnerSnapshot<TCard>>,
  ): void {
    const restoredCards = snapshot.slice();

    for (const entry of owners) {
      const initialMembership = this._readCardMembership(entry.card);
      let currentCollection = initialMembership.collection;
      let membershipReadable = initialMembership.readable;

      if (!membershipReadable) {
        if (this._cards.indexOf(entry.card) !== -1) {
          this._restoreCardOwner(entry);
          this._restoreCardAdmission(entry);
        } else {
          this._pruneRestoredCard(restoredCards, entry.card);
        }

        continue;
      }

      if (currentCollection !== undefined && currentCollection !== (this as unknown as object)) {
        try {
          if (currentCollection instanceof CardCollection) {
            const holder = currentCollection as CardCollection<TCard, unknown>;

            if (holder.has(entry.card)) {
              holder.remove(entry.card);
            }
          }
        } catch {
          // Membership remains with the holder; the card is excluded below.
        }

        const postHolderMembership = this._readCardMembership(entry.card);

        currentCollection = postHolderMembership.collection;
        membershipReadable = postHolderMembership.readable;

        if (!membershipReadable) {
          if (this._cards.indexOf(entry.card) !== -1) {
            this._restoreCardOwner(entry);
            this._restoreCardAdmission(entry);
          } else {
            this._pruneRestoredCard(restoredCards, entry.card);
          }

          continue;
        }
      }

      if (currentCollection !== undefined && currentCollection !== (this as unknown as object)) {
        this._pruneRestoredCard(restoredCards, entry.card);
        continue;
      }

      this._restoreCardOwner(entry);

      const afterOwnerMembership = this._readCardMembership(entry.card);

      if (!afterOwnerMembership.readable) {
        if (this._cards.indexOf(entry.card) === -1) {
          this._pruneRestoredCard(restoredCards, entry.card);
        } else {
          this._restoreCardAdmission(entry);
        }

        continue;
      }

      const membershipAfterOwner = afterOwnerMembership.collection;

      if (
        membershipAfterOwner !== undefined
        && membershipAfterOwner !== (this as unknown as object)
      ) {
        this._pruneRestoredCard(restoredCards, entry.card);
        continue;
      }

      if (membershipAfterOwner !== (this as unknown as object)) {
        try {
          attachCardToCollection(entry.card, this);
        } catch {
          const attempted = this._readCardMembership(entry.card);

          // The write can succeed before its verification read fails.
          if (!attempted.readable || attempted.collection !== (this as unknown as object)) {
            this._pruneRestoredCard(restoredCards, entry.card);
            continue;
          }
        }
      }

      this._restoreCardAdmission(entry);
    }

    for (const card of this._cards) {
      if (restoredCards.indexOf(card) !== -1) {
        continue;
      }

      const membership = this._readCardMembership(card);

      if (!membership.readable || membership.collection !== (this as unknown as object)) {
        continue;
      }

      try {
        this._releaseCard(card);
      } catch {
        // Keep restoring the remaining cards.
      }

      const afterRelease = this._readCardMembership(card);

      if (afterRelease.readable && afterRelease.collection === (this as unknown as object)) {
        restoredCards.push(card);
      }
    }

    reconcileCardOwnerSnapshots(
      owners.filter((entry): boolean => restoredCards.indexOf(entry.card) !== -1),
      this,
    );

    this._cards = restoredCards;
    this._touch();
  }

  /**
   * Validates a batch and commits it at a position.
   *
   * @param cards Cards to admit.
   * @param index Position of the first card.
   * @param operation Operation name for the reentrancy error.
   */
  private _admitCards(cards: readonly TCard[], index: number, operation: string): void {
    // Callbacks may alter the caller's array; only validated cards are committed.
    const batch = cards.slice();
    const version = this._version;
    const planned = this._cards.slice();
    // Only equivalence and custom policies can depend on a stored card's owner.
    const ownersBefore =
      this._duplicatePolicy === 'allow' || this._duplicatePolicy === 'reject-id'
        ? []
        : planned.map((card): { card: TCard; owner: unknown } => ({
            card,
            owner: readOwner(card),
          }));

    for (const card of batch) {
      this._assertCardCanJoin(card, planned);
      this._assertUnmodified(version, operation);
      planned.push(card);
    }

    for (const card of batch) {
      this._assertCardCommutable(card);
    }

    if (batch.length === 0) {
      return;
    }

    this._commitCardsAtomically(batch, ownersBefore, () => {
      for (let offset = 0; offset < batch.length; offset += 1) {
        const card = batch[offset];

        this._assertCardCommutable(card);

        const admissionSequence = this._nextAdmissionSequence;

        if (!setCardAdmissionSequence(card, admissionSequence)) {
          throw new TypeError('cards-utils: card admission sequence cannot be recorded');
        }

        this._assertCardCommutable(card);

        if (getCardCollection(card) !== undefined) {
          throw new Error('cards-utils: card already belongs to another collection');
        }

        attachCardToCollection(card, this);

        if (captureCardAdmissionSequence(card) !== admissionSequence) {
          throw new TypeError(
            'cards-utils: card admission sequence changed during membership verification',
          );
        }

        this._nextAdmissionSequence += 1;
        this._cards.splice(index + offset, 0, card);
      }
    });
  }

  /**
   * Commits a validated card batch under lock and restores prior card states if
   * an ownership/attachment callback throws.
   *
   * @param cards Incoming cards.
   * @param ownersBefore Stored cards' owners read before validation, used to
   *   detect owner changes made by callbacks.
   * @param attachAction Commit action.
   */
  private _commitCardsAtomically(
    cards: readonly TCard[],
    ownersBefore: ReadonlyArray<{ card: TCard; owner: unknown }>,
    attachAction: () => void,
  ): void {
    this._locked = true;

    try {
      const previousCards = this._cards.slice();
      const previousNextAdmissionSequence = this._nextAdmissionSequence;
      const existingOwners = captureCardOwnerSnapshots(previousCards);
      const states: Array<IncomingCardState<TCard>> = [];

      try {
        for (const card of cards) {
          states.push({
            admission: requireCardAdmissionSequence(card),
            card,
            collection: getCardCollection(card),
            owner: card.owner,
          });
        }
      } catch (error) {
        reconcileCardOwnerSnapshots(existingOwners, this);
        reconcileCardOwnerSnapshots(states, this);
        throw error;
      }

      for (const card of cards) {
        this._assertCardCommutable(card);
      }

      try {
        for (const card of cards) {
          this._claimCard(card);
          this._assertCardCommutable(card);
        }

        this._assertBatchDuplicateInvariant(
          previousCards,
          cards,
          ownersBefore.some((entry): boolean => !sameValue(readOwner(entry.card), entry.owner)),
        );

        for (const card of cards) {
          this._assertCardCommutable(card);
        }

        attachAction();
        this._touch();
      } catch (error) {
        this._cards = previousCards;
        this._nextAdmissionSequence = previousNextAdmissionSequence;

        for (const state of states) {
          this._restoreIncomingCardState(state);
        }

        let nextSequence = previousNextAdmissionSequence;
        let retainedCard = false;

        for (const state of states) {
          const membership = this._readCardMembership(state.card);

          if (membership.readable && membership.collection === (this as unknown as object)) {
            if (this._cards.indexOf(state.card) === -1) {
              this._cards.push(state.card);
              retainedCard = true;
            }

            const sequence = getCardAdmissionSequence(state.card);

            if (sequence !== undefined && sequence >= nextSequence) {
              nextSequence = sequence + 1;
            }
          }
        }

        this._nextAdmissionSequence = nextSequence;

        for (const entry of existingOwners) {
          this._restoreCardOwnerDirect(entry);
          this._restoreCardAdmission(entry);
        }

        for (const state of states) {
          const membership = this._readCardMembership(state.card);

          if (membership.readable && membership.collection === undefined) {
            this._restoreCardOwnerDirect({
              admission: null,
              card: state.card,
              owner: state.owner,
            });
          }
        }

        if (retainedCard) {
          this._touch();
        }

        throw error;
      }
    } finally {
      this._locked = false;
    }
  }

  /**
   * Restores an incoming card's ownership and membership after a failed batch
   * commit without invoking public setters.
   *
   * @param state Saved incoming card state.
   */
  private _restoreIncomingCardState(state: IncomingCardState<TCard>): void {
    const initialMembership = this._readCardMembership(state.card);

    if (!initialMembership.readable) {
      return;
    }

    const currentCollection = initialMembership.collection;

    if (currentCollection !== undefined && currentCollection !== (this as unknown as object)) {
      try {
        if (currentCollection instanceof CardCollection) {
          const holder = currentCollection as CardCollection<TCard, unknown>;

          if (holder.has(state.card)) {
            holder.remove(state.card);
          }
        }
      } catch {
        // Holder state remains; confirm membership below before restoring.
      }

      const postCleanupMembership = this._readCardMembership(state.card);

      if (
        !postCleanupMembership.readable
        || (postCleanupMembership.collection !== undefined
          && postCleanupMembership.collection !== (this as unknown as object))
      ) {
        return;
      }
    }

    try {
      if (canAssignCardOwner(state.card)) {
        setCardOwnerDirect(state.card, state.owner);
      }
    } catch {
      // Continue restoring membership.
    }

    let membershipRestored = true;

    try {
      if (state.collection === undefined) {
        detachCardFromCollection(state.card);
      } else {
        attachCardToCollection(state.card, state.collection);
      }
    } catch {
      membershipRestored = false;
    }

    if (membershipRestored && state.admission !== null) {
      setCardAdmissionSequence(state.card, state.admission);
    }
  }

  /**
   * Reads card membership with one guarded retry for transient failures.
   *
   * @param card Card to inspect.
   * @returns Whether membership was readable and its collection.
   */
  private _readCardMembership(card: TCard): {
    collection: object | undefined;
    readable: boolean;
  } {
    let collection: object | undefined;
    let readable = false;

    for (let attempt = 0; attempt < 2 && !readable; attempt += 1) {
      try {
        collection = getCardCollection(card);
        readable = true;
      } catch {
        readable = false;
      }
    }

    if (readable) {
      return { collection, readable };
    }

    return getCardCollectionDescriptor(card);
  }

  /**
   * Validates the duplicate policy across the admission sequence after
   * ownership callbacks.
   *
   * @param existingCards Cards already stored before the batch.
   * @param incomingCards Incoming cards in admission order.
   * @param recheckExisting Whether a callback changed a stored card's owner, so
   *   stored cards must also be compared with each other.
   */
  private _assertBatchDuplicateInvariant(
    existingCards: readonly TCard[],
    incomingCards: readonly TCard[],
    recheckExisting: boolean,
  ): void {
    if (this._duplicatePolicy === 'allow') {
      return;
    }

    if (this._duplicatePolicy === 'reject-id') {
      const seenIds = Object.create(null) as Record<string, boolean>;

      for (const card of existingCards) {
        if (card.id !== undefined) {
          if (seenIds[card.id] === true) {
            throw new Error('cards-utils: card violates the collection duplicate policy');
          }

          seenIds[card.id] = true;
        }
      }

      for (const card of incomingCards) {
        if (card.id !== undefined) {
          if (seenIds[card.id] === true) {
            throw new Error('cards-utils: card violates the collection duplicate policy');
          }

          seenIds[card.id] = true;
        }
      }

      return;
    }

    const earlier: TCard[] = [];

    for (const index of getAdmissionOrder(existingCards)) {
      const card = existingCards[index];

      if (recheckExisting && this._findDuplicate(card, earlier) !== undefined) {
        throw new Error('cards-utils: card violates the collection duplicate policy');
      }

      earlier.push(card);
    }

    for (const card of incomingCards) {
      if (this._findDuplicate(card, earlier) !== undefined) {
        throw new Error('cards-utils: card violates the collection duplicate policy');
      }

      earlier.push(card);
    }
  }

  /**
   * Restores a single card owner with guarded reads and direct-write fallback.
   *
   * @param entry Saved owner entry.
   */
  private _restoreCardOwner(entry: CardOwnerSnapshot<TCard>): void {
    let needsOwnerRestore: boolean;

    try {
      needsOwnerRestore = !sameValue(entry.card.owner, entry.owner);
    } catch {
      needsOwnerRestore = true;
    }

    if (!needsOwnerRestore) {
      return;
    }

    try {
      setCardOwner(entry.card, entry.owner);
    } catch {
      // Fall through to verification/direct restoration below.
    }

    let ownerRestored: boolean;

    try {
      ownerRestored = sameValue(entry.card.owner, entry.owner);
    } catch {
      ownerRestored = false;
    }

    let ownerWritable: boolean;

    try {
      ownerWritable = canAssignCardOwner(entry.card);
    } catch {
      ownerWritable = false;
    }

    if (!ownerRestored && ownerWritable) {
      try {
        setCardOwnerDirect(entry.card, entry.owner);
      } catch {
        // Keep reconciling membership and remaining entries.
      }
    }
  }

  /**
   * Restores a card's saved admission sequence.
   *
   * @param entry Saved owner/admission entry.
   */
  private _restoreCardAdmission(entry: CardOwnerSnapshot<TCard>): void {
    if (entry.admission !== null) {
      setCardAdmissionSequence(entry.card, entry.admission);
    }
  }

  /**
   * Restores an existing card owner via direct property writes only.
   *
   * @param entry Saved owner entry.
   */
  private _restoreCardOwnerDirect(entry: CardOwnerSnapshot<TCard>): void {
    let needsOwnerRestore: boolean;

    try {
      needsOwnerRestore = !sameValue(entry.card.owner, entry.owner);
    } catch {
      needsOwnerRestore = true;
    }

    if (!needsOwnerRestore) {
      return;
    }

    let ownerWritable: boolean;

    try {
      ownerWritable = canAssignCardOwner(entry.card);
    } catch {
      ownerWritable = false;
    }

    if (ownerWritable) {
      try {
        setCardOwnerDirect(entry.card, entry.owner);
      } catch {
        // Keep restoring remaining entries.
      }
    }
  }

  /**
   * Removes a card from the restored snapshot when it cannot remain there.
   *
   * @param restoredCards Cards currently scheduled for restoration.
   * @param card Card to remove from the restored snapshot.
   */
  private _pruneRestoredCard(restoredCards: TCard[], card: TCard): void {
    const cardIndex = restoredCards.indexOf(card);

    if (cardIndex !== -1) {
      restoredCards.splice(cardIndex, 1);
    }
  }

  /**
   * Rejects mutations while a transfer commit is in progress.
   *
   * @param operation Operation name for the error message.
   */
  private _assertUnlocked(operation: string): void {
    if (this._locked) {
      throw new Error(`cards-utils: collection is locked by another operation (${operation})`);
    }
  }

  /**
   * Normalizes a single card or card list into a fresh array.
   *
   * @param cards Card or card list.
   * @returns New array of cards.
   */
  private _normalizeCardList(cards: readonly TCard[] | TCard): TCard[] {
    if (Array.isArray(cards)) {
      return (cards as readonly TCard[]).slice();
    }

    if (!(cards instanceof Card)) {
      throw new TypeError('cards-utils: cards must be Card instances');
    }

    return [cards as TCard];
  }

  /**
   * Ensures every card in a list belongs to this collection and is not listed
   * more than once.
   *
   * @param cards Card list to validate.
   */
  private _assertListBelongsToCollection(cards: readonly TCard[]): void {
    for (let index = 0; index < cards.length; index += 1) {
      const card = cards[index];

      if (!(card instanceof Card)) {
        throw new TypeError('cards-utils: cards must be Card instances');
      }

      if (!this.has(card)) {
        throw new Error('cards-utils: card does not belong to this collection');
      }

      if (cards.indexOf(card) !== index) {
        throw new Error('cards-utils: a card cannot be listed more than once');
      }
    }
  }

  /**
   * Performs a stable merge sort on a copied array.
   *
   * @param cards Cards to sort.
   * @param compare Comparator.
   * @returns Sorted array.
   */
  private _stableSort(cards: TCard[], compare: CardComparator<TCard>): TCard[] {
    if (cards.length <= 1) {
      return cards;
    }

    const middle = Math.floor(cards.length / 2);
    const left = this._stableSort(cards.slice(0, middle), compare);
    const right = this._stableSort(cards.slice(middle), compare);
    const merged: TCard[] = [];
    let leftIndex = 0;
    let rightIndex = 0;

    while (leftIndex < left.length && rightIndex < right.length) {
      const result = compare(left[leftIndex], right[rightIndex]);

      if (!isFiniteNumber(result)) {
        throw new TypeError('cards-utils: comparator must return a finite number');
      }

      if (result <= 0) {
        merged.push(left[leftIndex]);
        leftIndex += 1;
      } else {
        merged.push(right[rightIndex]);
        rightIndex += 1;
      }
    }

    while (leftIndex < left.length) {
      merged.push(left[leftIndex]);
      leftIndex += 1;
    }

    while (rightIndex < right.length) {
      merged.push(right[rightIndex]);
      rightIndex += 1;
    }

    return merged;
  }

  /**
   * Reads the next random value and validates its range.
   *
   * @returns Random number in `[0, 1)`.
   */
  private _nextRandom(): number {
    const value = this._random();

    if (!isFiniteNumber(value) || value < 0 || value >= 1) {
      throw new RangeError('cards-utils: random source must return a number in [0, 1)');
    }

    return value;
  }

  /**
   * Validates and normalizes the duplicate policy option.
   *
   * @param policy Policy option.
   * @returns Valid policy.
   */
  private _resolveDuplicatePolicy(
    policy: DuplicatePolicy<TCard> | undefined,
  ): DuplicatePolicy<TCard> {
    if (policy === undefined) {
      return DEFAULT_DUPLICATE_POLICY;
    }

    if (typeof policy === 'function') {
      return policy;
    }

    if (policy === 'allow' || policy === 'reject-id' || policy === 'reject-equivalent') {
      return policy;
    }

    throw new TypeError('cards-utils: invalid duplicate policy');
  }

  /**
   * Validates and normalizes the equivalence option.
   *
   * @param areEquivalent Equivalence option.
   * @returns Equivalence predicate.
   */
  private _resolveEquivalence(
    areEquivalent: CardEquivalence<TCard> | undefined,
  ): CardEquivalence<TCard> {
    if (areEquivalent === undefined) {
      return (left, right) => left.isEquivalentTo(right);
    }

    this._assertFunction(areEquivalent, 'areEquivalent');

    return areEquivalent;
  }

  /**
   * Validates an optional function option.
   *
   * @param value Option value.
   * @param name Option name for error messages.
   * @returns The function or `undefined`.
   */
  private _resolveOptionalFunction<TFunction extends (...args: never[]) => unknown>(
    value: TFunction | undefined,
    name: string,
  ): TFunction | undefined {
    if (value === undefined) {
      return undefined;
    }

    this._assertFunction(value, name);

    return value;
  }

  /**
   * Asserts that a runtime value is a function.
   *
   * @param value Value to check.
   * @param name Name for error messages.
   */
  private _assertFunction(value: unknown, name: string): void {
    if (typeof value !== 'function') {
      throw new TypeError(`cards-utils: ${name} must be a function`);
    }
  }
}

/**
 * Internal helper restoring a collection snapshot without re-running admission
 * rules. Used by Deck rollback paths.
 *
 * @param collection Target collection.
 * @param snapshot Cards in their original order.
 * @param owners Saved owner entries for the snapshot cards.
 */
export function restoreCollectionSnapshot<TCard extends AnyCard, TOwner>(
  collection: CardCollection<TCard, TOwner>,
  snapshot: readonly TCard[],
  owners: ReadonlyArray<CardOwnerSnapshot<TCard>>,
): void {
  const restore = (collection as unknown as Record<string, unknown>)[RESTORE_SLOT];

  if (typeof restore !== 'function') {
    throw new TypeError('cards-utils: collection does not support snapshot restoration');
  }

  (
    restore as (
      cards: readonly TCard[],
      savedOwners: ReadonlyArray<CardOwnerSnapshot<TCard>>,
    ) => void
  )(snapshot, owners);
}

/**
 * Internal snapshot captured for a built-in collection or deck recipient.
 */
export interface BuiltInCollectionSnapshot<TCard extends AnyCard> {
  cards: TCard[];
  collection: CardCollection<TCard, unknown>;
  collectionOwner: unknown;
  owners: Array<CardOwnerSnapshot<TCard>>;
}

/**
 * Internal helper returning the underlying collection for built-in collections
 * and decks.
 *
 * @param receiver Candidate receiver.
 * @returns Underlying collection, or `undefined` for custom receivers.
 */
export function getBuiltInCollection<TCard extends AnyCard>(
  receiver: unknown,
): CardCollection<TCard, unknown> | undefined {
  if (receiver instanceof CardCollection) {
    return receiver as CardCollection<TCard, unknown>;
  }

  if (receiver === null || typeof receiver !== 'object') {
    return undefined;
  }

  const core = (receiver as Record<string, unknown>)[INTERNAL_COLLECTION_SLOT];

  return core instanceof CardCollection
    ? (core as unknown as CardCollection<TCard, unknown>)
    : undefined;
}

/**
 * Internal helper creating an empty built-in collection snapshot.
 *
 * @param collection Built-in collection.
 * @returns Snapshot structure to capture owners into.
 */
export function createBuiltInCollectionSnapshot<TCard extends AnyCard>(
  collection: CardCollection<TCard, unknown>,
): BuiltInCollectionSnapshot<TCard> {
  return {
    cards: readStoredCards(collection),
    collection,
    collectionOwner: collection.owner,
    owners: [],
  };
}

/**
 * Internal helper capturing resident card owner/admission snapshots into an
 * existing built-in collection snapshot.
 *
 * @param snapshot Built-in collection snapshot.
 */
export function captureBuiltInCollectionOwners<TCard extends AnyCard>(
  snapshot: BuiltInCollectionSnapshot<TCard>,
): void {
  captureCardOwnerSnapshots(snapshot.cards, snapshot.owners);
}

/**
 * Internal helper capturing card owner/admission state. If reading a later card
 * throws, owners already captured are restored before rethrowing.
 *
 * @param cards Cards to capture.
 * @param entries Array receiving the entries.
 * @returns The entries array.
 */
export function captureCardOwnerSnapshots<TCard extends AnyCard>(
  cards: readonly TCard[],
  entries: Array<CardOwnerSnapshot<TCard>> = [],
): Array<CardOwnerSnapshot<TCard>> {
  try {
    for (const card of cards) {
      entries.push({
        admission: requireCardAdmissionSequence(card),
        card,
        owner: card.owner,
      });
    }
  } catch (error) {
    reconcileCardOwnerSnapshots(entries);
    throw error;
  }

  return entries;
}

/**
 * Reads stored cards without calling the overridable `toArray()`.
 *
 * @param collection Built-in collection.
 * @returns Copy of the stored cards.
 */
function readStoredCards<TCard extends AnyCard>(
  collection: CardCollection<TCard, unknown>,
): TCard[] {
  return (collection as unknown as { _cards: TCard[] })._cards.slice();
}

/**
 * Internal helper repeating source restoration when the first pass could not
 * reclaim every card.
 *
 * @param collection Source collection.
 * @param cards Cards in their original order.
 * @param owners Saved owner entries.
 */
export function restoreMissingCards<TCard extends AnyCard, TOwner>(
  collection: CardCollection<TCard, TOwner>,
  cards: readonly TCard[],
  owners: ReadonlyArray<CardOwnerSnapshot<TCard>>,
): void {
  const stored = readStoredCards(collection as unknown as CardCollection<TCard, unknown>);

  if (cards.some((card): boolean => stored.indexOf(card) === -1)) {
    restoreCollectionSnapshot(collection, cards, owners);
  }
}

/**
 * Lists card positions from the earliest admitted to the latest.
 *
 * @param cards Stored cards.
 * @returns Indexes into `cards` in admission order.
 */
function getAdmissionOrder(cards: readonly AnyCard[]): number[] {
  return cards
    .map((card, index): { index: number; sequence: number } => ({
      index,
      sequence: getCardAdmissionSequence(card) ?? index,
    }))
    .sort((left, right): number => left.sequence - right.sequence || left.index - right.index)
    .map((entry): number => entry.index);
}

function restoreCollectionOwnerDirect<TCard extends AnyCard, TOwner>(
  collection: CardCollection<TCard, TOwner>,
  owner: TOwner | undefined,
): void {
  const restore = (collection as unknown as Record<string, unknown>)[OWNER_RESTORE_SLOT];

  if (typeof restore !== 'function') {
    throw new TypeError('cards-utils: collection does not support owner restoration');
  }

  (restore as (savedOwner: TOwner | undefined) => void)(owner);
}

/**
 * Internal helper restoring a built-in collection snapshot while preserving
 * separate successful operations: cards that arrived stay, and cards that moved
 * to another collection are not taken back.
 *
 * @param snapshot Built-in collection snapshot.
 * @param incomingCards Cards whose removal belongs to the failed operation.
 */
export function restoreBuiltInCollectionSnapshot<TCard extends AnyCard>(
  snapshot: BuiltInCollectionSnapshot<TCard>,
  incomingCards: readonly TCard[] = [],
): void {
  const { collection, collectionOwner } = snapshot;
  const interimOwner = collection.owner;
  const extraCards = readStoredCards(collection).filter(
    (card): boolean => snapshot.cards.indexOf(card) === -1 && incomingCards.indexOf(card) === -1,
  );
  const residents = snapshot.cards.filter((card): boolean => !isHeldElsewhere(card, collection));

  restoreCollectionSnapshot(
    collection,
    residents.concat(extraCards),
    snapshot.owners.filter((entry): boolean => residents.indexOf(entry.card) !== -1),
  );

  if (interimOwner !== undefined && !sameValue(interimOwner, collectionOwner)) {
    // Cards admitted under an owner that is being rolled back follow the
    // collection back to its previous owner.
    reconcileCardOwnerSnapshots(
      extraCards
        .filter((card): boolean => sameValue(readOwner(card), interimOwner))
        .map((card): { card: TCard; owner: unknown } => ({ card, owner: collectionOwner })),
      collection,
    );
  }
}

function isHeldElsewhere(card: AnyCard, collection: object): boolean {
  try {
    const holder = getCardCollection(card);

    return holder !== undefined && holder !== collection;
  } catch {
    return false;
  }
}

function readOwner(card: AnyCard): unknown {
  try {
    return card.owner;
  } catch {
    return undefined;
  }
}

/**
 * Internal helper restoring a built-in collection's owner directly without
 * invoking public ownership callbacks.
 *
 * @param snapshot Built-in collection snapshot.
 */
export function restoreBuiltInCollectionOwner<TCard extends AnyCard>(
  snapshot: BuiltInCollectionSnapshot<TCard>,
): void {
  restoreCollectionOwnerDirect(snapshot.collection, snapshot.collectionOwner);
}

/**
 * Internal helper reconciling saved owners via direct writes after all
 * callback-producing restoration has finished.
 *
 * @param entries Saved owner entries.
 * @param collection Optional collection whose stored cards should be
 *   reconciled.
 */
export function reconcileCardOwnerSnapshots<TCard extends AnyCard>(
  entries: ReadonlyArray<Pick<CardOwnerSnapshot<TCard>, 'card' | 'owner'>>,
  collection?: object,
): void {
  for (const entry of entries) {
    if (collection !== undefined) {
      let membership: object | undefined;

      try {
        membership = getCardCollection(entry.card);
      } catch {
        continue;
      }

      if (membership !== undefined && membership !== collection) {
        continue;
      }
    }

    let needsOwnerRestore: boolean;

    try {
      needsOwnerRestore = !sameValue(entry.card.owner, entry.owner);
    } catch {
      needsOwnerRestore = true;
    }

    if (!needsOwnerRestore) {
      continue;
    }

    let ownerWritable: boolean;

    try {
      ownerWritable = canAssignCardOwner(entry.card);
    } catch {
      ownerWritable = false;
    }

    if (ownerWritable) {
      try {
        setCardOwnerDirect(entry.card, entry.owner);
      } catch {
        // Keep reconciling remaining saved owners.
      }
    }
  }
}
