import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const source = readFileSync(new URL('../src/components/CombinationDetails.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    esModuleInterop: true,
  },
});
const componentModule = { exports: {} };
new Function('require', 'module', 'exports', outputText)(
  createRequire(import.meta.url), componentModule, componentModule.exports,
);
const CombinationDetails = componentModule.exports.default;

function renderCartonCount(bundle, boxCount = 72) {
  const html = renderToStaticMarkup(React.createElement(CombinationDetails, {
    data: {
      box: {},
      bundle,
      carton: { boxesOrBundlesPerCarton: boxCount },
      pallet: { utilization: 69.5 },
    },
  }));
  return html.match(/Koli İçi Adet:<\/span><span[^>]*>([^<]*)<\/span>/)?.[1];
}

test('72 boxes with 12 boxes per bundle shows 6 bundles without multiplying the total again', () => {
  assert.equal(renderCartonCount({ enabled: true, count: 12 }), '72 kutu (6 bundle)');
});

test('unbundled products show only the total box count', () => {
  assert.equal(renderCartonCount({ enabled: false, count: 12 }), '72 kutu');
});

test('bundle box dimensions supply the count when bundle.count is absent', () => {
  assert.equal(renderCartonCount({ enabled: true, numBoxX: 2, numBoxY: 3, numBoxZ: 2 }), '72 kutu (6 bundle)');
});

test('a carton with a single bundle preserves its box count', () => {
  assert.equal(renderCartonCount({ enabled: true, count: 12 }, 12), '12 kutu (1 bundle)');
});
