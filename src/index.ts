/**
 * Greets someone.
 *
 * @param name Person or thing to greet. Defaults to `'World'`.
 * @returns Greeting message.
 */
export function sayHi(name = 'World'): string {
  return `Hello, ${name}!`;
}
