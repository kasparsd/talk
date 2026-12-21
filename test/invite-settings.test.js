import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, passwordKey, readInvite, save } from '../client/lib/settings.js';

test('reading an invite leaves the remembered password until a join succeeds', () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  globalThis.location = { pathname: '/room/family', search: '?x=1', hash: '#wrong%20password' };
  const replaced = [];
  globalThis.history = { state: null, replaceState: (...args) => replaced.push(args) };
  try {
    save(passwordKey('family'), 'working password');
    assert.deepEqual(readInvite(), { room: 'family', password: 'wrong password' });
    assert.equal(load(passwordKey('family')), 'working password');
    assert.equal(replaced[0][2], '/room/family?x=1');

    // A later hash change in the same room must also leave storage alone.
    location.hash = '#another';
    assert.deepEqual(readInvite(), { room: 'family', password: 'another' });
    assert.equal(load(passwordKey('family')), 'working password');
  } finally {
    delete globalThis.localStorage;
    delete globalThis.location;
    delete globalThis.history;
  }
});
