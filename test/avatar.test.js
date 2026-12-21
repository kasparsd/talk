import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLOURS, avatar, FACES } from '../client/lib/avatar.js';

test('a name always gets the same face, however its letters are composed', () => {
	assert.deepEqual(avatar('Elīza'), avatar('Elīza'));
	assert.deepEqual(avatar('Elīza'.normalize('NFD')), avatar('Elīza'.normalize('NFC')));
});

test('faces differ well between names, also similar ones', () => {
	const names = ['Anna', 'Anne', 'anna', 'Bob', 'Rob', 'Zane', 'Lote', 'Ģirts'];
	for (let i = 0; i < 500; i++) names.push(`Kid ${i}`);
	const faces = names.map((name) => avatar(name));
	assert.ok(new Set(faces.map((face) => JSON.stringify(face))).size > names.length * 0.9);
	assert.equal(new Set(faces.map((face) => face.colour)).size, COLOURS);
	assert.equal(new Set(names.slice(0, 8).map((name) => JSON.stringify(avatar(name)))).size, 8);
	for (const face of faces) {
		for (const [kind, d] of face.shapes) assert.ok(kind && d.startsWith('M') && !/NaN|undefined/.test(d), d);
	}
});

test('each pick is a different face of its own kind', () => {
	const faces = Array.from({ length: FACES }, (_, face) => JSON.stringify(avatar('Anna', face).shapes));
	assert.equal(new Set(faces).size, FACES);
	assert.deepEqual(avatar('Anna'), avatar('Anna', 0));
	for (const face of faces) assert.doesNotMatch(face, /NaN|undefined/);
});

test('talking changes only the mouth', () => {
	for (let face = 0; face < FACES; face++) {
		const rest = avatar('Anna', face);
		const shapes = [1, 2, 3].map((level) => JSON.stringify(avatar('Anna', face, level).shapes));
		assert.equal(new Set([JSON.stringify(rest.shapes), ...shapes]).size, 4, `face ${face}`);
		assert.deepEqual(avatar('Anna', face, 3).shapes[0], rest.shapes[0]);
		for (const drawn of shapes) assert.doesNotMatch(drawn, /NaN|undefined/);
	}
});
