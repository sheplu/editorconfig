import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseLanguages } from '../../src/cli/options.js';
import { NO_LANGUAGE_LIST } from '../../src/templates/index.js';

describe('parseLanguages — non-string input', () => {
	it('returns NO_LANGUAGE_LIST when called with no argument (parseArgs result for an absent flag)', () => {
		assert.equal(parseLanguages(), NO_LANGUAGE_LIST);
	});

	it('returns NO_LANGUAGE_LIST for a boolean', () => {
		assert.equal(parseLanguages(true), NO_LANGUAGE_LIST);
	});

	it('returns NO_LANGUAGE_LIST for a number', () => {
		assert.equal(parseLanguages(42), NO_LANGUAGE_LIST);
	});
});

describe('parseLanguages — string input', () => {
	it('splits a comma-separated string and lowercases tokens', () => {
		assert.deepEqual(parseLanguages('JS, MD'), ['js', 'md']);
	});

	it('returns an empty array for an empty string (distinct from NO_LANGUAGE_LIST)', () => {
		const result = parseLanguages('');
		assert.deepEqual(result, []);
		assert.notEqual(result, NO_LANGUAGE_LIST);
	});

	it('drops blank tokens from a string with trailing or empty entries', () => {
		assert.deepEqual(parseLanguages('js,,md, '), ['js', 'md']);
	});
});
