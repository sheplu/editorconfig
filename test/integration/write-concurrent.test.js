import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cliEntry, useWorkspace } from '../helpers/workspace.js';

const ROUNDS = 10;

const { state } = useWorkspace();
function writeLanguage(language, target) {
	return new Promise((resolve) => {
		execFile(process.execPath, [cliEntry, '--mode=write', `--path=${target}`, `--languages=${language}`], (error, _stdout, stderr) => {
			resolve({ language, ok: !error, stderr });
		});
	});
}

describe('write mode — two commands at the same time', () => {
	it('lets exactly one of them create the file', async () => {
		for (let round = 0; round < ROUNDS; round += 1) {
			const target = join(state.workdir, `${round}.editorconfig`);
			// eslint-disable-next-line no-await-in-loop
			const results = await Promise.all([writeLanguage('go', target), writeLanguage('py', target)]);
			const winners = results.filter(({ ok }) => ok);
			assert.equal(winners.length, 1, `round ${round}: ${winners.length} commands succeeded`);
			assert.match(results.find(({ ok }) => !ok).stderr, /already exists/u);
			assert.ok(readFileSync(target, 'utf8').includes(`[*.${winners[0].language}]`), 'the file is the one of the winner');
		}
		assert.equal(readdirSync(state.workdir).length, ROUNDS, 'no temp file may remain');
	});
});
