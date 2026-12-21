import { describe, expect, test } from 'bun:test';

import { sayHi } from '../src/index';

describe('sayHi', () => {
  test('greets the default name', () => {
    expect(sayHi()).toBe('Hello, World!');
  });

  test('greets a given name', () => {
    expect(sayHi('Ada')).toBe('Hello, Ada!');
  });
});
