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

  return prototype === Object.prototype || prototype === null;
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
export function hasOwn(object: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/**
 * Clones plain data recursively. Arrays, plain objects and dates are copied;
 * other values are kept by reference because they cannot be safely cloned.
 *
 * @param value Value to clone.
 * @returns An independent copy of the value.
 */
export function cloneValue<T>(value: T): T {
  if (Array.isArray(value)) {
    const copy: unknown[] = [];

    const items = value as unknown[];

    for (const item of items) {
      copy.push(cloneValue(item));
    }

    return copy as unknown as T;
  }

  if (value instanceof Date) {
    return new Date(value.getTime()) as unknown as T;
  }

  if (isPlainObject(value)) {
    const copy: PlainObject = {};
    const keys = Object.keys(value);

    for (const key of keys) {
      copy[key] = cloneValue(value[key]);
    }

    return copy as unknown as T;
  }

  return value;
}

/**
 * Compares two values structurally, handling primitives, arrays, dates and
 * plain objects. Object key order is ignored.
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

  if (left instanceof Date || right instanceof Date) {
    return left instanceof Date && right instanceof Date && left.getTime() === right.getTime();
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
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);

    if (leftKeys.length !== rightKeys.length) {
      return false;
    }

    for (const key of leftKeys) {
      if (!hasOwn(right, key) || !deepEqual(left[key], right[key])) {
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
