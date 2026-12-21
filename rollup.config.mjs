import babelPlugin from '@rollup/plugin-babel';
import nodeResolvePlugin from '@rollup/plugin-node-resolve';
import terserPlugin from '@rollup/plugin-terser';
import typeScriptPlugin from '@rollup/plugin-typescript';
import { defineConfig } from 'rollup';
import deletePlugin from 'rollup-plugin-delete';
import declarationsPlugin from 'rollup-plugin-dts';

import packageMeta from './package.json' with { type: 'json' };

const bannerTitle = 'Lacus Solutions :: cards-utils';
const creationYear = 2026;
const entryPoint = 'src/index.ts';
const umdDistFileName = 'cards-utils';
const umdGlobalName = 'cardsUtils';

const { author, license, version, ...packageMetaRest } = packageMeta;

if (!author?.name || !license || !version) {
  throw new Error('Missing build params in `package.json`.');
}

const currentYear = new Date().getFullYear();
const licenseCoveragePeriod =
  currentYear === creationYear ? currentYear : `${creationYear}-${currentYear}`;

const banner = `/**
 * ${bannerTitle} v${version}
 *
 * @author ${author.name}.
 * @license ${license} - ${licenseCoveragePeriod}
 */
`;

const externalDependencies = [
  ...Object.keys(packageMetaRest.dependencies || {}),
  ...Object.keys(packageMetaRest.peerDependencies || {}),
];

export default defineConfig([
  // UMD for legacy browsers (bundled, no external dependencies)
  {
    input: entryPoint,
    output: [
      {
        file: `dist/${umdDistFileName}.js`,
        format: 'umd',
        sourcemap: 'inline',
        name: umdGlobalName,
        banner,
      },
      {
        file: `dist/${umdDistFileName}.min.js`,
        format: 'umd',
        name: umdGlobalName,
        banner,
        plugins: [
          terserPlugin({
            keep_classnames: true,
            keep_fnames: true,
          }),
        ],
      },
    ],
    plugins: [
      deletePlugin({ targets: 'dist/' }),
      nodeResolvePlugin(),
      typeScriptPlugin(),
      babelPlugin({
        babelHelpers: 'bundled',
        extensions: ['.ts', '.js'],
        inputSourceMap: false,
        presets: [
          [
            '@babel/preset-env',
            {
              targets: { ie: '11' },
              modules: false,
            },
          ],
        ],
      }),
    ],
  },

  // CommonJS
  {
    input: entryPoint,
    output: {
      file: 'dist/index.cjs',
      format: 'cjs',
      sourcemap: 'inline',
      exports: 'named',
      banner,
    },
    plugins: [typeScriptPlugin()],
    external: externalDependencies,
  },
  {
    input: entryPoint,
    output: {
      file: 'dist/index.d.cts',
      format: 'es',
      banner,
    },
    plugins: [declarationsPlugin()],
  },

  // ES Module
  {
    input: entryPoint,
    output: {
      file: 'dist/index.mjs',
      format: 'es',
      sourcemap: 'inline',
      exports: 'auto',
      banner,
    },
    plugins: [typeScriptPlugin()],
    external: externalDependencies,
  },
  {
    input: entryPoint,
    output: {
      file: 'dist/index.d.ts',
      format: 'es',
      banner,
    },
    plugins: [declarationsPlugin()],
  },
]);
