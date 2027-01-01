#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import { parseCliArgs, printHelp, printVersion } from './src/cli/options.js';
import { dispatchValues } from './src/cli/dispatch.js';

export { compareEditorConfig } from './src/compare.js';
export { runFix } from './src/cli/fix-flow.js';
export { createEditorConfig } from './src/cli/write-flow.js';

async function main() {
	const parsed = parseCliArgs(process.argv.slice(2));
	if (!parsed) {
		return;
	}
	if (parsed.values.help) {
		printHelp();
		return;
	}
	if (parsed.values.version) {
		printVersion();
		return;
	}
	await dispatchValues(parsed.values);
};

export function isCliInvocation() {
	// Npm installs the bin as a symlink, and --preserve-symlinks-main keeps the module URL unresolved.
	// Realpath both sides so every invocation style compares equal.
	try {
		return realpathSync(process.argv[1]) === realpathSync(import.meta.filename);
	}
	catch {
		return false;
	}
}

if (isCliInvocation()) {
	await main();
}
