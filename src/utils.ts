/**
 * Shared low-level helpers used across the domain modules.
 */

export type PlainObject = Record<string, unknown>;

/**
 * Checks whether a value is an object.
 *
 * @param value Value to inspect.
 * @returns Whether the value is an object.
 */
export function isObject(value: unknown): value is object {
  return value !== null && value !== undefined && (Object(value) as unknown) === value;
}

/**
 * Checks whether a value is a plain object (created by `{}` or
 * `Object.create(null)`).
 *
 * @param value Value to inspect.
 * @returns Whether the value is a plain object.
 */
export function isPlainObject(value: unknown): value is PlainObject {
  if (!isObject(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return (
    prototype === null
    || prototype === Object.prototype
    // `Object.prototype` of another realm, such as an iframe or a `vm` context.
    || (Object.getPrototypeOf(prototype) === null && hasOwn(prototype, 'isPrototypeOf'))
  );
}

/**
 * Checks whether a value is a date, including dates from another realm.
 *
 * @param value Value to inspect.
 * @returns Whether the value holds a date's internal state.
 */
export function isDate(value: unknown): value is Date {
  if (!(value instanceof Date) && Object.prototype.toString.call(value) !== '[object Date]') {
    return false;
  }

  try {
    // Throws for objects that only look like dates.
    Date.prototype.getTime.call(value);

    return true;
  } catch {
    return false;
  }
}

/**
 * Checks whether a value is a finite number.
 *
 * @param value Value to inspect.
 * @returns Whether the value is a finite number.
 */
export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && value === value && value !== Infinity && value !== -Infinity;
}

/**
 * Checks whether a value is an integer.
 *
 * @param value Value to inspect.
 * @returns Whether the value is an integer.
 */
export function isInteger(value: unknown): value is number {
  return isFiniteNumber(value) && Math.floor(value) === value;
}

/**
 * Checks whether a value is a non-empty string.
 *
 * @param value Value to inspect.
 * @returns Whether the value is a non-empty string.
 */
export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Checks whether an object has an own property.
 *
 * @param object Object to inspect.
 * @param key Property key.
 * @returns Whether the object has the own property.
 */
export function hasOwn(object: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/**
 * Lists own enumerable property keys, including symbol keys when the runtime
 * supports them.
 *
 * @param object Object to inspect.
 * @returns Own enumerable keys in string-then-symbol order.
 */
export function getEnumerableOwnKeys(object: object): PropertyKey[] {
  const keys: PropertyKey[] = Object.keys(object);
  const getOwnPropertySymbols = (
    Object as unknown as {
      getOwnPropertySymbols?: (target: object) => PropertyKey[];
    }
  ).getOwnPropertySymbols;

  if (typeof getOwnPropertySymbols === 'function') {
    const symbols = getOwnPropertySymbols(object);

    for (const symbol of symbols) {
      const descriptor = Object.getOwnPropertyDescriptor(object, symbol);

      if (descriptor !== undefined && descriptor.enumerable) {
        keys.push(symbol);
      }
    }
  }

  return keys;
}

/**
 * Defines an own enumerable data property without invoking inherited setters
 * such as `Object.prototype.__proto__`.
 *
 * @param object Target object.
 * @param key Property key.
 * @param value Property value.
 */
export function defineOwnDataProperty(object: object, key: PropertyKey, value: unknown): void {
  Object.defineProperty(object, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
}

/**
 * Reads an own or inherited property using runtime property-key semantics.
 *
 * @param object Object to read from.
 * @param key Property key.
 * @returns The property value.
 */
function readProperty(object: object, key: PropertyKey): unknown {
  return (object as unknown as Record<string, unknown>)[key as string];
}

/**
 * Clones plain data recursively. Arrays, plain objects and dates are copied;
 * other values (such as `Map`, `Set`, class instances, functions, and symbols
 * themselves) are kept by reference because they cannot be safely cloned.
 *
 * @param value Value to clone.
 * @param ancestors Stack of containers being cloned, used to detect cycles.
 * @returns An independent copy of the value.
 */
export function cloneValue<T>(value: T, ancestors: unknown[] = []): T {
  if (ancestors.indexOf(value) !== -1) {
    throw new TypeError('cards-utils: card data must not contain circular references');
  }

  if (Array.isArray(value)) {
    const copy: unknown[] = [];

    const items = value as unknown[];

    ancestors.push(value);

    for (const item of items) {
      copy.push(cloneValue(item, ancestors));
    }

    ancestors.pop();

    return copy as unknown as T;
  }

  if (isDate(value)) {
    return new Date(value.getTime()) as unknown as T;
  }

  if (isPlainObject(value)) {
    const copy: PlainObject = Object.getPrototypeOf(value) === null ? Object.create(null) : {};
    const keys = getEnumerableOwnKeys(value);

    ancestors.push(value);

    for (const key of keys) {
      defineOwnDataProperty(copy, key, cloneValue(readProperty(value, key), ancestors));
    }

    ancestors.pop();

    return copy as unknown as T;
  }

  return value;
}

/**
 * Compares two values structurally, handling primitives, arrays, dates and
 * plain objects. Object key order is ignored; enumerable symbol keys are
 * compared as well.
 *
 * @param left First value.
 * @param right Second value.
 * @returns Whether the values are deeply equal.
 */
export function deepEqual(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }

  if (typeof left === 'number' && typeof right === 'number' && left !== left && right !== right) {
    return true;
  }

  // `typeof` rather than `isObject()`: grouping compares many primitive keys.
  if (typeof left !== 'object' || typeof right !== 'object') {
    return false;
  }

  if (isDate(left) || isDate(right)) {
    return isDate(left) && isDate(right) && sameValueZero(left.getTime(), right.getTime());
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }

    for (let index = 0; index < left.length; index += 1) {
      if (!deepEqual(left[index], right[index])) {
        return false;
      }
    }

    return true;
  }

  if (isPlainObject(left) && isPlainObject(right)) {
    const leftKeys = getEnumerableOwnKeys(left);
    const rightKeys = getEnumerableOwnKeys(right);

    if (leftKeys.length !== rightKeys.length) {
      return false;
    }

    for (const key of leftKeys) {
      if (!hasOwn(right, key) || !deepEqual(readProperty(left, key), readProperty(right, key))) {
        return false;
      }
    }

    return true;
  }

  return false;
}

/**
 * Compares two keys using the SameValueZero semantics (`NaN` equals `NaN`).
 *
 * @param left First key.
 * @param right Second key.
 * @returns Whether the keys match.
 */
export function sameValueZero(left: unknown, right: unknown): boolean {
  return left === right || (left !== left && right !== right);
}

/**
 * Compares two values using SameValue semantics (`NaN` equals `NaN`, `+0`
 * differs from `-0`), equivalent to `Object.is`.
 *
 * @param left First value.
 * @param right Second value.
 * @returns Whether the values are the same value.
 */
export function sameValue(left: unknown, right: unknown): boolean {
  if (left === right) {
    return left !== 0 || 1 / (left as number) === 1 / (right as number);
  }

  return left !== left && right !== right;
}
