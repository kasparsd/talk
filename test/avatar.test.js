import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roomIcon } from '../client/lib/room-icon.js';
import { COLOURS, avatar, FACES, ANIMAL_NAMES } from '../client/lib/avatar.js';

test('a name always gets the same face, however its letters are composed', () => {
	assert.deepEqual(avatar('Elīza'), avatar('Elīza'));
	assert.deepEqual(avatar('Elīza'.normalize('NFD')), avatar('Elīza'.normalize('NFC')));
});

test('names spread over the animals, and over many robots and pixel heads', () => {
	const names = ['Anna', 'Anne', 'anna', 'Bob', 'Rob', 'Zane', 'Lote', 'Ģirts'];
	for (let i = 0; i < 500; i++) names.push(`Kid ${i}`);
	assert.equal(new Set(names.map((name) => avatar(name).paint)).size, ANIMAL_NAMES.length);
	for (const face of [3, 6]) {
		const drawn = names.map((name) => avatar(name, face));
		assert.ok(new Set(drawn.map((each) => JSON.stringify(each))).size > 250);
		assert.equal(new Set(drawn.map((each) => each.paint)).size, COLOURS);
	}
});

test('the three animal choices are different animals', () => {
	for (const name of ['Anna', 'Bob', 'Lote']) assert.equal(new Set([0, 1, 2].map((face) => avatar(name, face).paint)).size, 3);
	for (const name of ['Anna', 'Bob', 'Lote', 'Zane', 'Kid 1', 'Kid 2', 'Kid 3', 'Kid 4']) {
		for (const face of [0, 1, 2]) {
			for (const level of [0, 1, 2, 3, 4]) {
				for (const [kind, d] of avatar(name, face, level).shapes) assert.ok(kind && d.startsWith('M') && !/NaN|undefined/.test(d), d);
			}
		}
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
		const shapes = [1, 2, 3, 4].map((level) => JSON.stringify(avatar('Anna', face, level).shapes));
		assert.equal(new Set([JSON.stringify(rest.shapes), ...shapes]).size, 5, `face ${face}`);
		assert.deepEqual(avatar('Anna', face, 4).shapes[0], rest.shapes[0]);
		for (const drawn of shapes) assert.doesNotMatch(drawn, /NaN|undefined/);
	}
});

test('a room always gets the same shape, however its letters are composed, and rooms differ', () => {
	assert.deepEqual(roomIcon('ēka'), roomIcon('ēka'));
	assert.deepEqual(roomIcon('ēka'.normalize('NFD')), roomIcon('ēka'.normalize('NFC')));
	const names = ['test', 'ēka', 'maja', 'klase', 'Anna', 'room 1', 'room 2', 'room 3', 'room 4', 'room 5'];
	assert.ok(new Set(names.map((name) => JSON.stringify(roomIcon(name)))).size >= 9);
	for (const name of names) for (const [kind, d] of roomIcon(name).shapes) assert.ok(kind && d.startsWith('M') && !/NaN|undefined/.test(d), d);
});
