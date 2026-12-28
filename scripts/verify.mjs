#!/usr/bin/env node
/**
 * Offline verification for dsh-message-nav.
 *
 * Loads the browser bundle with a minimal `window.__ModuleLoader__` +
 * React/ReactDOM stub, drives `apply(ctx)` against a fake slots registry, and
 * checks the turn-list merge helpers. No DSH process is required.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const clientPath = path.join(ROOT, 'client.js');
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function loadBundle() {
  let definition = null;
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(def) {
          definition = def;
        },
      },
      localStorage: { getItem: () => null, setItem: () => {} },
      addEventListener() {},
      removeEventListener() {},
      requestAnimationFrame: (fn) => { fn(); return 1; },
      cancelAnimationFrame() {},
      innerHeight: 900,
    },
    document: {
      getElementById: () => null,
      createElement: () => ({ id: '', textContent: '', remove() {} }),
      head: { appendChild() {} },
      querySelector: () => null,
      querySelectorAll: () => [],
      body: {},
    },
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(clientPath, 'utf8'), sandbox, { filename: 'client.js' });
  assert.ok(definition, 'bundle called window.__ModuleLoader__.load');
  assert.equal(definition.id, pkg.name, 'module id equals package name');

  const stubReact = {
    default: {
      useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
      useEffect: () => {},
      useRef: (v) => ({ current: v }),
      useMemo: (fn) => fn(),
      useCallback: (fn) => fn,
      createElement: () => null,
      Fragment: Symbol('Fragment'),
    },
  };
  const stubReactDom = { default: { createPortal: (node) => node }, createPortal: (node) => node };
  const require = (name) => {
    if (name === 'react') return stubReact;
    if (name === 'react-dom') return stubReactDom;
    throw new Error('unexpected require: ' + name);
  };
  const moduleExports = definition.factory(require);
  return moduleExports;
}

function testPackageManifest() {
  assert.equal(pkg.name, 'dsh-message-nav');
  assert.equal(pkg.main, 'index.js');
  assert.equal(pkg.exports['./client'], './client.js');
  assert.equal(pkg.exports['./cordis.patch.yml'], './cordis.patch.yml');
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  assert.equal(pkg.dsh.client.platform, 'web');
  console.log('PASS package.json declares dsh.bundle.patch + dsh.client.platform=web + ./client export');
}

function testClientEntry() {
  const mod = loadBundle();
  assert.equal(typeof mod.apply, 'function');
  assert.deepEqual(Array.from(mod.inject), ['slots']);
  assert.ok(mod._internals && typeof mod._internals.mergeTurnItems === 'function');
  console.log('PASS client bundle exports apply/inject (named) and loads inside __ModuleLoader__');
}

function testSlotRegistration() {
  const mod = loadBundle();
  const calls = [];
  const registered = [];
  const effects = [];
  const ctx = {
    effect(fn, label) {
      effects.push(label);
      const dispose = fn();
      if (typeof dispose === 'function') calls.push(['dispose', dispose]);
    },
    slots: {
      inject(name, cb) {
        calls.push(['inject', name]);
        return cb();
      },
      register(entry, Component) {
        registered.push({ entry, Component });
        return () => {};
      },
    },
  };
  // installStyles() touches document; stub enough DOM surface for this unit test.
  globalThis.document = {
    getElementById: () => null,
    createElement: () => ({ id: '', textContent: '', remove() {} }),
    head: { appendChild() {} },
  };
  mod.apply(ctx);
  assert.ok(calls.some(([kind, value]) => kind === 'inject' && value === 'conversation.session.header.utilities'));
  assert.equal(registered.length, 1);
  assert.equal(registered[0].entry.name, 'conversation.session.header.utilities');
  assert.equal(registered[0].entry.id, 'dsh-message-nav');
  assert.equal(typeof registered[0].Component, 'function');
  console.log('PASS apply(ctx) injects into conversation.session.header.utilities and registers id=dsh-message-nav');
}

function testMerge() {
  const mod = loadBundle();
  const { mergeTurnItems } = mod._internals;
  const merged = mergeTurnItems(
    [
      { turn: 2, anchorKey: 'k2', prompt: 'loaded two', response: 'ans2' },
      { turn: 3, anchorKey: 'k3', prompt: '', response: '' },
    ],
    [
      { turn: 1, seq: 10, prompt: 'older one', response: 'ans1' },
      { turn: 2, seq: 20, prompt: 'outline two', response: 'outline ans' },
      { turn: 3, seq: 30, prompt: 'outline three', response: '' },
      { turn: 'bad' },
    ],
  );
  assert.deepEqual(Array.from(merged, (item) => item.turn), [1, 2, 3]);
  assert.equal(merged[0].loaded, false);
  assert.equal(merged[0].prompt, 'older one');
  assert.equal(merged[1].loaded, true);
  assert.equal(merged[1].anchorKey, 'k2');
  assert.equal(merged[1].prompt, 'loaded two');
  assert.equal(merged[2].prompt, 'outline three');
  console.log('PASS mergeTurnItems merges loaded window + whole-log outline by turn');
}

function testHostHalf() {
  const host = readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.ok(host.includes("export const name = 'dsh-message-nav'"));
  assert.ok(host.includes('export function apply'));
  assert.ok(!host.includes('export default'));
  console.log('PASS host half uses named exports only');
}

testPackageManifest();
testClientEntry();
testSlotRegistration();
testMerge();
testHostHalf();
console.log('\nAll checks passed.');
