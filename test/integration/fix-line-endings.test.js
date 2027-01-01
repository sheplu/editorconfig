import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { BUILTIN_BASE_FILE } from '../fixtures/editorconfig.js';
import { useWorkspace } from '../helpers/workspace.js';

const { runCli, state } = useWorkspace();
describe('fix mode — line endings', () => {
	it('preserves CRLF line endings when fixing a drifted CRLF file', () => {
		const tampered = BUILTIN_BASE_FILE.replace('indent_size = 4', 'indent_size = 2').replaceAll('\n', '\r\n');
		writeFileSync(state.target, tampered, 'utf8');
		const result = runCli(['--mode=fix', `--path=${state.target}`, '--overwrite']);
		assert.equal(result.status, 0, result.stderr);

		const fixed = readFileSync(state.target, 'utf8');
		assert.doesNotMatch(fixed, /(?<!\r)\n/u, 'every line break must stay CRLF');
		assert.match(fixed, /indent_size = 4\r\n/u, 'the drift is fixed');

		const checked = runCli(['--mode=check', `--path=${state.target}`]);
		assert.equal(checked.status, 0, checked.stderr);
	});
});
