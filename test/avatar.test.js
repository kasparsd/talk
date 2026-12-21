import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLOURS, avatar } from '../client/lib/avatar.js';

test('a name always gets the same face, however its letters are composed', () => {
	assert.deepEqual(avatar('Elīza'), avatar('Elīza'));
	assert.deepEqual(avatar('Elīza'.normalize('NFD')), avatar('Elīza'.normalize('NFC')));
});

test('faces differ well between names, also similar ones', () => {
	const names = ['Anna', 'Anne', 'anna', 'Bob', 'Rob', 'Zane', 'Lote', 'Ģirts'];
	for (let i = 0; i < 500; i++) names.push(`Kid ${i}`);
	const faces = names.map(avatar);
	assert.ok(new Set(faces.map((face) => JSON.stringify(face))).size > names.length * 0.9);
	assert.equal(new Set(faces.map((face) => face.colour)).size, COLOURS);
	assert.equal(new Set(names.slice(0, 8).map((name) => JSON.stringify(avatar(name)))).size, 8);
	for (const face of faces) {
		for (const [kind, d] of face.shapes) assert.ok(kind && d.startsWith('M') && !/NaN|undefined/.test(d), d);
	}
});
