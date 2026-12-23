import {
  type AnyCard,
  Card,
  type CardData,
  requireCardAdmissionSequence,
  setCardOwner,
} from './card';
import {
  type BuiltInCollectionSnapshot,
  captureBuiltInCollectionOwners,
  type CardCallback,
  CardCollection,
  type CardCollectionOptions,
  type CardComparator,
  type CardEquivalence,
  type CardGroup,
  type CardOwnerSnapshot,
  type CardPredicate,
  type CardReceiver,
  type CardValidator,
  type CollectionCloneOptions,
  createBuiltInCollectionSnapshot,
  type DuplicatePolicy,
  getBuiltInCollection,
  INTERNAL_COLLECTION_SLOT,
  type RandomSource,
  reconcileCardOwnerSnapshots,
  restoreBuiltInCollectionOwner,
  restoreBuiltInCollectionSnapshot,
  restoreCollectionSnapshot,
} from './collection';
import { isInteger, isObject } from './utils';

/**
 * Options for constructing a deck.
 */
export interface DeckOptions<
  TCard extends AnyCard = AnyCard,
  TOwner = unknown,
> extends CardCollectionOptions<TCard, TOwner> {
  /**
   * Factory used to build the initial deck and to repopulate it on `reset()`.
   */
  factory?: () => readonly TCard[];
}

/**
 * Options for dealing cards.
 */
export interface DealOptions {
  /**
   * Distribution strategy. Defaults to `'round-robin'`.
   */
  strategy?: DealStrategy;
}

/**
 * Distribution strategy for dealing cards.
 */
export type DealStrategy = 'block' | 'round-robin';

/**
 * An ordered deck of cards with drawing, peeking, dealing, and reset support.
 * Cards are drawn from and peeked at the front (index `0`).
 *
 * The deck delegates collection storage and configuration to an internal
 * `CardCollection` through composition rather than inheritance.
 */
export class Deck<TCard extends AnyCard = Card, TOwner = unknown> {
  private readonly _collection: CardCollection<TCard, TOwner>;

  private readonly _factory: (() => readonly TCard[]) | undefined;

  private _locked: boolean;

  /**
   * Creates a deck.
   *
   * @param options Deck options.
   */
  public constructor(options: DeckOptions<TCard, TOwner> = {}) {
    if (!isObject(options) || Array.isArray(options)) {
      throw new TypeError('cards-utils: deck options must be an object');
    }

    const factory = options.factory;

    if (factory !== undefined && typeof factory !== 'function') {
      throw new TypeError('cards-utils: deck factory must be a function');
    }

    let initialCards: readonly TCard[] = [];

    if (options.cards !== undefined) {
      if (!Array.isArray(options.cards)) {
        throw new TypeError('cards-utils: initial cards must be an array');
      }

      initialCards = options.cards;
    } else if (factory !== undefined) {
      const generated = factory();

      if (!Array.isArray(generated)) {
        throw new TypeError('cards-utils: deck factory must return an array of cards');
      }

      initialCards = generated;
    }

    const collectionOptions: CardCollectionOptions<TCard, TOwner> = {
      cards: initialCards,
      owner: options.owner,
      duplicatePolicy: options.duplicatePolicy,
      areEquivalent: options.areEquivalent,
      comparator: options.comparator,
      random: options.random,
      validator: options.validator,
    };

    this._collection = new CardCollection<TCard, TOwner>(collectionOptions);
    this._factory = factory;
    this._locked = false;

    Object.defineProperty(this, INTERNAL_COLLECTION_SLOT, {
      configurable: false,
      enumerable: false,
      value: this._collection,
      writable: false,
    });
  }

  /**
   * Number of cards in the deck.
   *
   * @returns Current card count.
   */
  public get size(): number {
    return this._collection.size;
  }

  /**
   * Whether the deck has no cards.
   *
   * @returns Whether the deck is empty.
   */
  public get isEmpty(): boolean {
    return this._collection.isEmpty;
  }

  /**
   * Deck owner, if any.
   *
   * @returns Current owner.
   */
  public get owner(): TOwner | undefined {
    return this._collection.owner;
  }

  /**
   * Active duplicate policy.
   *
   * @returns Duplicate policy.
   */
  public get duplicatePolicy(): DuplicatePolicy<TCard> {
    return this._collection.duplicatePolicy;
  }

  /**
   * Default comparator, if configured.
   *
   * @returns Comparator or `undefined`.
   */
  public get comparator(): CardComparator<TCard> | undefined {
    return this._collection.comparator;
  }

  /**
   * Logical equivalence predicate.
   *
   * @returns Equivalence predicate.
   */
  public get areEquivalent(): CardEquivalence<TCard> {
    return this._collection.areEquivalent;
  }

  /**
   * Configured random source.
   *
   * @returns Random source.
   */
  public get random(): RandomSource {
    return this._collection.random;
  }

  /**
   * Configured validator, if any.
   *
   * @returns Validator or `undefined`.
   */
  public get validator(): CardValidator<TCard> | undefined {
    return this._collection.validator;
  }

  /**
   * Returns a defensive shallow copy of the card array.
   *
   * @returns A new array containing the same card instances.
   */
  public toArray(): TCard[] {
    return this._collection.toArray();
  }

  /**
   * Retrieves the card at an index.
   *
   * @param index Zero-based index.
   * @returns The card at the index.
   */
  public get(index: number): TCard {
    return this._collection.get(index);
  }

  /**
   * Returns the first card, if any.
   *
   * @returns The first card or `undefined`.
   */
  public first(): TCard | undefined {
    return this._collection.first();
  }

  /**
   * Returns the last card, if any.
   *
   * @returns The last card or `undefined`.
   */
  public last(): TCard | undefined {
    return this._collection.last();
  }

  /**
   * Iterates over cards in order.
   *
   * @param callback Callback receiving each card and index.
   */
  public forEach(callback: CardCallback<TCard>): void {
    this._collection.forEach(callback);
  }

  /**
   * Maps cards to a new array.
   *
   * @param callback Transformation callback.
   * @returns Array of mapped values.
   */
  public map<TResult>(callback: (card: TCard, index: number) => TResult): TResult[] {
    return this._collection.map(callback);
  }

  /**
   * Filters cards into a new array.
   *
   * @param predicate Predicate receiving each card and index.
   * @returns Matching card instances.
   */
  public filter(predicate: CardPredicate<TCard>): TCard[] {
    return this._collection.filter(predicate);
  }

  /**
   * Finds the first card matching a predicate.
   *
   * @param predicate Predicate receiving each card and index.
   * @returns The matching card or `undefined`.
   */
  public find(predicate: CardPredicate<TCard>): TCard | undefined {
    return this._collection.find(predicate);
  }

  /**
   * Finds a card by physical identifier.
   *
   * @param id Non-empty card identifier.
   * @returns The matching card or `undefined`.
   */
  public findById(id: string): TCard | undefined {
    return this._collection.findById(id);
  }

  /**
   * Checks whether a card instance is in the deck.
   *
   * @param card Card instance.
   * @returns Whether the exact instance is present.
   */
  public has(card: TCard): boolean {
    return this._collection.has(card);
  }

  /**
   * Checks whether a card with a physical identifier is in the deck.
   *
   * @param id Non-empty card identifier.
   * @returns Whether a matching card is present.
   */
  public hasId(id: string): boolean {
    return this._collection.hasId(id);
  }

  /**
   * Checks whether any card matches a predicate.
   *
   * @param predicate Predicate receiving each card and index.
   * @returns Whether at least one card matches.
   */
  public some(predicate: CardPredicate<TCard>): boolean {
    return this._collection.some(predicate);
  }

  /**
   * Checks whether every card matches a predicate.
   *
   * @param predicate Predicate receiving each card and index.
   * @returns Whether all cards match.
   */
  public every(predicate: CardPredicate<TCard>): boolean {
    return this._collection.every(predicate);
  }

  /**
   * Checks whether a card can be added without mutating the deck.
   *
   * @param card Card to test.
   * @returns Whether the card would be accepted.
   */
  public canAdd(card: TCard): boolean {
    return this._collection.canAdd(card);
  }

  /**
   * Checks whether a batch of cards can be added without mutating the deck.
   *
   * @param cards Cards to test.
   * @returns Whether all cards would be accepted.
   */
  public canAddMany(cards: readonly TCard[]): boolean {
    return this._collection.canAddMany(cards);
  }

  /**
   * Adds a card to the end of the deck.
   *
   * @param card Card instance.
   * @returns This deck for chaining.
   */
  public add(card: TCard): this {
    this._assertUnlocked('add');
    this._collection.add(card);

    return this;
  }

  /**
   * Adds multiple cards atomically.
   *
   * @param cards Card instances.
   * @returns This deck for chaining.
   */
  public addMany(cards: readonly TCard[]): this {
    this._assertUnlocked('addMany');
    this._collection.addMany(cards);

    return this;
  }

  /**
   * Inserts a card at a specific position.
   *
   * @param index Insertion index from `0` through the deck size.
   * @param card Card instance.
   * @returns This deck for chaining.
   */
  public insert(index: number, card: TCard): this {
    this._assertUnlocked('insert');
    this._collection.insert(index, card);

    return this;
  }

  /**
   * Inserts multiple cards at a specific position atomically.
   *
   * @param index Insertion index from `0` through the deck size.
   * @param cards Card instances.
   * @returns This deck for chaining.
   */
  public insertMany(index: number, cards: readonly TCard[]): this {
    this._assertUnlocked('insertMany');
    this._collection.insertMany(index, cards);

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

    return this._collection.remove(card);
  }

  /**
   * Removes a card by physical identifier.
   *
   * @param id Non-empty card identifier.
   * @returns The removed card or `undefined` when absent.
   */
  public removeById(id: string): TCard | undefined {
    this._assertUnlocked('removeById');

    return this._collection.removeById(id);
  }

  /**
   * Removes the card at an index.
   *
   * @param index Zero-based index.
   * @returns The removed card.
   */
  public removeAt(index: number): TCard {
    this._assertUnlocked('removeAt');

    return this._collection.removeAt(index);
  }

  /**
   * Removes every card matching a predicate.
   *
   * @param predicate Predicate receiving each card and index.
   * @returns Removed card instances in their original order.
   */
  public removeWhere(predicate: CardPredicate<TCard>): TCard[] {
    this._assertUnlocked('removeWhere');

    return this._collection.removeWhere(predicate);
  }

  /**
   * Removes cards from the deck and clears their ownership.
   *
   * @param cards Card instance or list of card instances.
   * @returns The discarded cards in the provided order.
   */
  public discard(cards: readonly TCard[] | TCard): TCard[] {
    this._assertUnlocked('discard');

    return this._collection.discard(cards);
  }

  /**
   * Removes all cards and releases their ownership.
   *
   * @returns This deck for chaining.
   */
  public clear(): this {
    this._assertUnlocked('clear');
    this._collection.clear();

    return this;
  }

  /**
   * Assigns an owner to the deck and claims every card in it.
   *
   * @param owner New owner.
   * @returns This deck for chaining.
   */
  public assignOwner(owner: TOwner): this {
    this._assertUnlocked('assignOwner');
    this._collection.assignOwner(owner);

    return this;
  }

  /**
   * Clears the deck owner and releases cards previously claimed by it.
   *
   * @returns This deck for chaining.
   */
  public clearOwner(): this {
    this._assertUnlocked('clearOwner');
    this._collection.clearOwner();

    return this;
  }

  /**
   * Shuffles cards in place using Fisher-Yates and the configured random
   * source.
   *
   * @returns This deck for chaining.
   */
  public shuffle(): this {
    this._assertUnlocked('shuffle');
    this._collection.shuffle();

    return this;
  }

  /**
   * Sorts cards in place using a stable merge sort.
   *
   * @param comparator Comparator overriding the configured default.
   * @returns This deck for chaining.
   */
  public sort(comparator?: CardComparator<TCard>): this {
    this._assertUnlocked('sort');
    this._collection.sort(comparator);

    return this;
  }

  /**
   * Reverses the current card order in place.
   *
   * @returns This deck for chaining.
   */
  public reverse(): this {
    this._assertUnlocked('reverse');
    this._collection.reverse();

    return this;
  }

  /**
   * Cuts the deck by moving the first `position` cards to the end.
   *
   * @param position Number of cards to move, from `0` through the size.
   * @returns This deck for chaining.
   */
  public cut(position: number): this {
    this._assertUnlocked('cut');
    this._collection.cut(position);

    return this;
  }

  /**
   * Groups cards by a custom key.
   *
   * @param keySelector Function extracting a group key from each card.
   * @returns Groups with their keys.
   */
  public groupBy<TKey>(
    keySelector: (card: TCard, index: number) => TKey,
  ): Array<CardGroup<TKey, TCard>> {
    return this._collection.groupBy(keySelector);
  }

  /**
   * Groups cards by their symbol.
   *
   * @returns Groups keyed by symbol.
   */
  public groupBySymbol(): Array<CardGroup<TCard['symbol'], TCard>> {
    return this._collection.groupBySymbol();
  }

  /**
   * Groups cards by their value.
   *
   * @returns Groups keyed by value.
   */
  public groupByValue(): Array<CardGroup<TCard['value'], TCard>> {
    return this._collection.groupByValue();
  }

  /**
   * Groups cards by their category.
   *
   * @returns Groups keyed by category.
   */
  public groupByCategory(): Array<CardGroup<TCard['category'], TCard>> {
    return this._collection.groupByCategory();
  }

  /**
   * Moves cards atomically to another collection.
   *
   * @param target Destination collection.
   * @param cards Card instance or list of instances present in this deck.
   * @returns The moved cards in the provided order.
   */
  public transferTo(target: CardReceiver<TCard>, cards: readonly TCard[] | TCard): TCard[] {
    this._assertUnlocked('transferTo');

    return this._collection.transferTo(target, cards);
  }

  /**
   * Serializes all cards as plain definitions.
   *
   * @returns Array of serializable card snapshots.
   */
  public toJSON(): Array<CardData<unknown, unknown, Record<string, unknown>>> {
    return this._collection.toJSON();
  }

  /**
   * Draws the top card.
   *
   * @returns The drawn card.
   */
  public draw(): TCard;

  /**
   * Draws multiple cards from the top.
   *
   * @param count Positive number of cards to draw.
   * @returns The drawn cards in deck order.
   */
  public draw(count: number): TCard[];

  /**
   * Draws one or more cards from the top of the deck.
   *
   * @param count Number of cards to draw.
   * @returns A card or array of cards depending on the overload.
   */
  public draw(count?: number): TCard | TCard[] {
    this._assertUnlocked('draw');

    if (count === undefined) {
      if (this._collection.isEmpty) {
        throw new RangeError('cards-utils: cannot draw from an empty deck');
      }

      return this._collection.removeAt(0);
    }

    if (!isInteger(count) || count < 1) {
      throw new RangeError('cards-utils: draw count must be a positive integer');
    }

    if (count > this._collection.size) {
      throw new RangeError(
        `cards-utils: cannot draw ${count} card(s) from a deck with ${this._collection.size} card(s)`,
      );
    }

    const drawn: TCard[] = [];

    for (let index = 0; index < count; index += 1) {
      drawn.push(this._collection.removeAt(0));
    }

    return drawn;
  }

  /**
   * Peeks at the top card without removing it.
   *
   * @returns The top card or `undefined` when the deck is empty.
   */
  public peek(): TCard | undefined;

  /**
   * Peeks at multiple cards from the top without removing them.
   *
   * @param count Non-negative number of cards to inspect.
   * @returns The top cards in deck order.
   */
  public peek(count: number): TCard[];

  /**
   * Peeks at one or more cards from the top without removing them.
   *
   * @param count Number of cards to inspect.
   * @returns A card, array of cards, or `undefined`.
   */
  public peek(count?: number): TCard | TCard[] | undefined {
    if (count === undefined) {
      return this._collection.first();
    }

    if (!isInteger(count) || count < 0) {
      throw new RangeError('cards-utils: peek count must be a non-negative integer');
    }

    if (count > this._collection.size) {
      throw new RangeError(
        `cards-utils: cannot peek ${count} card(s) in a deck with ${this._collection.size} card(s)`,
      );
    }

    const cards: TCard[] = [];

    for (let index = 0; index < count; index += 1) {
      cards.push(this._collection.get(index));
    }

    return cards;
  }

  /**
   * Deals a number of cards to each recipient using the selected strategy. The
   * operation is preflight-validated so it does not mutate the deck or
   * recipients when a recipient rejects the cards.
   *
   * @param countPerRecipient Cards to deal to each recipient.
   * @param recipients Distinct target collections.
   * @param options Deal options.
   * @returns Cards dealt to each recipient in recipient order.
   */
  public deal(
    countPerRecipient: number,
    recipients: ReadonlyArray<CardReceiver<TCard>>,
    options: DealOptions = {},
  ): TCard[][] {
    this._assertUnlocked('deal');

    if (!isInteger(countPerRecipient) || countPerRecipient < 0) {
      throw new RangeError('cards-utils: cards per recipient must be a non-negative integer');
    }

    if (!Array.isArray(recipients)) {
      throw new TypeError('cards-utils: recipients must be an array of card collections');
    }

    if (recipients.length === 0) {
      throw new RangeError('cards-utils: at least one recipient is required');
    }

    if (!isObject(options) || Array.isArray(options)) {
      throw new TypeError('cards-utils: deal options must be an object');
    }

    const strategy = options.strategy === undefined ? 'round-robin' : options.strategy;

    if (strategy !== 'round-robin' && strategy !== 'block') {
      throw new TypeError('cards-utils: deal strategy must be "round-robin" or "block"');
    }

    for (let index = 0; index < recipients.length; index += 1) {
      const recipient = recipients[index];
      const receiver = recipient as unknown as {
        addMany?: unknown;
        canAddMany?: unknown;
        remove?: unknown;
      };

      if (
        (Object(recipient) as unknown) !== recipient
        || typeof receiver.canAddMany !== 'function'
        || typeof receiver.addMany !== 'function'
        || typeof receiver.remove !== 'function'
      ) {
        throw new TypeError('cards-utils: recipients must be card receivers');
      }

      if (recipients.indexOf(recipient) !== index) {
        throw new Error('cards-utils: recipients must be distinct collections');
      }
    }

    const total = countPerRecipient * recipients.length;

    if (total > this._collection.size) {
      throw new RangeError(
        `cards-utils: cannot deal ${total} card(s) from a deck with ${this._collection.size} card(s)`,
      );
    }

    this._locked = true;

    try {
      const previousCards = this._collection.toArray();
      const previousOwners: Array<CardOwnerSnapshot<TCard>> = [];
      const recipientSnapshots: Array<BuiltInCollectionSnapshot<TCard> | undefined> = [];
      let hands: TCard[][] = [];
      let completed = 0;
      let recipientStarted = false;

      try {
        for (const card of previousCards) {
          previousOwners.push({
            admission: requireCardAdmissionSequence(card),
            card,
            owner: card.owner,
          });
        }

        for (const recipient of recipients) {
          const collection = getBuiltInCollection<TCard>(recipient);

          if (collection === undefined) {
            recipientSnapshots.push(undefined);
            continue;
          }

          const snapshot = createBuiltInCollectionSnapshot(collection);

          recipientSnapshots.push(snapshot);
          captureBuiltInCollectionOwners(snapshot);
        }

        const dealtCards = previousCards.slice(0, total);

        hands = recipients.map((): TCard[] => []);

        if (countPerRecipient > 0) {
          if (strategy === 'round-robin') {
            for (let index = 0; index < dealtCards.length; index += 1) {
              hands[index % recipients.length].push(dealtCards[index]);
            }
          } else {
            for (let recipientIndex = 0; recipientIndex < recipients.length; recipientIndex += 1) {
              const start = recipientIndex * countPerRecipient;

              for (let offset = 0; offset < countPerRecipient; offset += 1) {
                hands[recipientIndex].push(dealtCards[start + offset]);
              }
            }
          }
        }

        for (let index = 0; index < recipients.length; index += 1) {
          if (!recipients[index].canAddMany(hands[index])) {
            throw new Error(`cards-utils: recipient ${index} cannot accept the dealt cards`);
          }
        }

        this._collection.removeWhere((_card, index): boolean => index < total);

        recipientStarted = true;

        for (let index = 0; index < recipients.length; index += 1) {
          recipients[index].addMany(hands[index]);
          completed += 1;
        }
      } catch (error) {
        if (recipientStarted) {
          for (let index = 0; index <= completed && index < recipients.length; index += 1) {
            if (recipientSnapshots[index] === undefined) {
              this._rollbackRecipient(recipients[index], hands[index]);
            }
          }
        }

        restoreCollectionSnapshot(this._collection, previousCards, previousOwners);

        for (let index = 0; index < recipientSnapshots.length; index += 1) {
          const snapshot = recipientSnapshots[index];

          if (snapshot !== undefined) {
            restoreBuiltInCollectionSnapshot(snapshot, hands[index] ?? []);
            restoreBuiltInCollectionOwner(snapshot);
          }
        }

        reconcileCardOwnerSnapshots(previousOwners, this._collection);

        for (const snapshot of recipientSnapshots) {
          if (snapshot !== undefined) {
            reconcileCardOwnerSnapshots(snapshot.owners, snapshot.collection);
            restoreBuiltInCollectionOwner(snapshot);
          }
        }

        throw error;
      }

      return hands;
    } finally {
      this._locked = false;
    }
  }

  /**
   * Deals cards to a single recipient.
   *
   * @param recipient Target collection.
   * @param countPerRecipient Cards to deal.
   * @param options Deal options.
   * @returns Cards dealt to the recipient.
   */
  public dealTo(
    recipient: CardReceiver<TCard>,
    countPerRecipient: number,
    options: DealOptions = {},
  ): TCard[] {
    return this.deal(countPerRecipient, [recipient], options)[0];
  }

  /**
   * Clears the deck and rebuilds it from the configured factory, if any.
   *
   * @returns This deck for chaining.
   */
  public reset(): this {
    this._assertUnlocked('reset');
    this._locked = true;

    try {
      if (this._factory === undefined) {
        this._collection.clear();

        return this;
      }

      const generated = this._factory();

      if (!Array.isArray(generated)) {
        throw new TypeError('cards-utils: deck factory must return an array of cards');
      }

      const nextCards = generated as TCard[];
      const previousCards = this._collection.toArray();
      const previousOwners: Array<CardOwnerSnapshot<TCard>> = [];

      try {
        for (const card of previousCards) {
          previousOwners.push({
            admission: requireCardAdmissionSequence(card),
            card,
            owner: card.owner,
          });
        }
      } catch (error) {
        restoreCollectionSnapshot(this._collection, previousCards, previousOwners);
        throw error;
      }

      this._collection.clear();

      try {
        this._collection.addMany(nextCards);
      } catch (error) {
        try {
          this._collection.clear();
        } catch {
          // Restoration retains any undetachable replacement card left in storage.
        }

        restoreCollectionSnapshot(this._collection, previousCards, previousOwners);
        throw error;
      }

      return this;
    } finally {
      this._locked = false;
    }
  }

  /**
   * Creates an independent copy of the deck with cloned cards and the same
   * configuration.
   *
   * @param options Clone options.
   * @returns A new deck.
   */
  public clone(options: CollectionCloneOptions = {}): Deck<TCard, TOwner> {
    if (!isObject(options)) {
      throw new TypeError('cards-utils: clone options must be an object');
    }

    const preserveId = options.preserveId === true;
    const preserveOwner = options.preserveOwner === true;
    const clonedCards: TCard[] = [];
    const cardOwners: unknown[] = [];
    const currentCards = this._collection.toArray();

    for (const card of currentCards) {
      cardOwners.push(card.owner);
      clonedCards.push(
        card.clone({
          preserveId,
          preserveOwner: false,
        }) as unknown as TCard,
      );
    }

    const deckOptions: DeckOptions<TCard, TOwner> = {
      cards: clonedCards,
      duplicatePolicy: this._collection.duplicatePolicy,
      areEquivalent: this._collection.areEquivalent,
      comparator: this._collection.comparator,
      random: this._collection.random,
      validator: this._collection.validator,
      factory: this._factory,
    };

    if (preserveOwner && this._collection.owner !== undefined) {
      deckOptions.owner = this._collection.owner;
    }

    const clone = new Deck<TCard, TOwner>(deckOptions);

    if (preserveOwner) {
      for (let index = 0; index < clonedCards.length; index += 1) {
        setCardOwner(clonedCards[index], cardOwners[index]);
      }
    }

    return clone;
  }

  /**
   * Attempts to remove cards that a recipient may have accepted before failure.
   *
   * @param recipient Target receiver.
   * @param cards Cards to roll back.
   */
  private _rollbackRecipient(recipient: CardReceiver<TCard>, cards: readonly TCard[]): void {
    for (let index = cards.length - 1; index >= 0; index -= 1) {
      const card = cards[index];
      let present = true;

      try {
        const has = recipient.has;

        if (typeof has === 'function') {
          present = has.call(recipient, card);
        }
      } catch {
        present = true;
      }

      if (!present) {
        continue;
      }

      try {
        recipient.remove(card);
      } catch {
        continue;
      }
    }
  }

  /**
   * Rejects deck mutations while a deal transaction is in progress.
   *
   * @param operation Operation name for the error message.
   */
  private _assertUnlocked(operation: string): void {
    if (this._locked) {
      throw new Error(`cards-utils: deck is locked during deal commit (${operation})`);
    }
  }

  /**
   * Rebuilds a deck from serialized card definitions.
   *
   * @param data Serialized card snapshots.
   * @param options Deck options.
   * @returns A new deck.
   */
  public static fromJSON<TCard extends AnyCard = Card, TOwner = unknown>(
    data: readonly CardData[],
    options: DeckOptions<TCard, TOwner> = {},
  ): Deck<TCard, TOwner> {
    if (!Array.isArray(data)) {
      throw new TypeError('cards-utils: serialized cards must be an array');
    }

    if (!isObject(options)) {
      throw new TypeError('cards-utils: deck options must be an object');
    }

    const cards: TCard[] = [];

    for (const snapshot of data) {
      cards.push(Card.fromJSON(snapshot) as unknown as TCard);
    }

    return new Deck<TCard, TOwner>({
      cards,
      owner: options.owner,
      duplicatePolicy: options.duplicatePolicy,
      areEquivalent: options.areEquivalent,
      comparator: options.comparator,
      random: options.random,
      validator: options.validator,
      factory: options.factory,
    });
  }
}
