# cards-utils

A utilities kit for dealing with cards operations.

## Requirements

- Node.js 20.17 or newer, or Bun 1.1 or newer.
- Running the tests requires Bun 1.4 or newer.

## Install

```bash
bun install
```

## Usage

```javascript
import { Card, Deck, createStandardDeck } from 'cards-utils';

const deck = createStandardDeck();
const card = deck.draw();
const hand = new Deck({ cards: [card, new Card({ symbol: 'hearts', value: 'A' })] });

console.log(deck.size, hand.size);
```

## Scripts

```bash
bun run build        # bundle CJS, ESM, UMD and type declarations into dist/
bun run type-check   # type-check with tsc
bun run lint         # lint with ESLint
bun run lint:fix     # lint and auto-fix
bun run test         # run tests with LCOV coverage in tests/__coverage__/
bun run test:ci      # run tests without coverage
bun run commit       # interactive conventional-commit prompt
bun run prepack      # rebuild dist/ before publishing
bun run release      # run semantic-release
```

## Git hooks

This project uses [Husky](https://typicode.github.io/husky/) for Git hooks. Run `bun install` (or `bun run prepare`) after cloning to activate them. Set `HUSKY=0` to skip installing or running hooks in CI or Docker.

- **pre-commit** — `lint-staged` runs `eslint --fix` on staged `*.{js,cjs,mjs,ts,mts}` files.
- **commit-msg** — `commitlint` validates the message against the Conventional Commits spec.
- **pre-push** — runs `bun run type-check` and `bun run test`.

## Releasing

Releases are automated with [semantic-release](https://semantic-release.org/) from `.github/workflows/release.yml` on every push to `main`. Do not bump `version`, create tags, or write release notes by hand. The release commit is only created after the npm publish succeeds.

Commits follow [Conventional Commits](https://www.conventionalcommits.org/). `feat` produces a minor release, a `BREAKING CHANGE:` footer produces a major release, and every other conventional type (`fix`, `perf`, `refactor`, `style`, `test`, `build`, `ci`, `chore`, `docs`, `revert`) produces a patch release.

Configure `NPM_TOKEN` and `GITHUB_TOKEN` repository secrets before the first release. The first release without an existing tag is `1.0.0`.

## License

MIT
