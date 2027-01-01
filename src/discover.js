import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { logger } from './utils/logger.js';

export const IGNORED_DIRS = new Set([
	'node_modules',
	'.git',
	'dist',
	'build',
	'coverage',
	'.next',
	'.cache',
]);

const EDITORCONFIG_NAME = '.editorconfig';

function readDir(dir, context) {
	try {
		return readdirSync(dir, { withFileTypes: true });
	}
	catch (error) {
		if (error.code !== 'EACCES' && error.code !== 'EPERM') {
			throw error;
		}
		if (dir === context.startDir) {
			// An unreadable start directory means nothing was validated at all.
			throw new Error(`cannot read start directory '${dir}': ${error.code}`, { cause: error });
		}
		logger.warn(`Skipping unreadable directory: ${dir}`);
		context.skippedDirs.push(dir);
		return [];
	}
}

function pointsToFile(path) {
	try {
		return statSync(path).isFile();
	}
	catch {
		// A broken or circular link: editors ignore it too.
		return false;
	}
}

function isEditorConfig(entry, full) {
	if (entry.name !== EDITORCONFIG_NAME) {
		return false;
	}
	return entry.isFile() || (entry.isSymbolicLink() && pointsToFile(full));
}

// Symlinked directories are never followed: they can form loops.
function classifyEntry(entry, full) {
	if (isEditorConfig(entry, full)) {
		return 'collect';
	}
	if (entry.isDirectory() && !IGNORED_DIRS.has(entry.name)) {
		return 'descend';
	}
	return 'skip';
}

function processDir({ dir, stack, found, context }) {
	for (const entry of readDir(dir, context)) {
		const full = join(dir, entry.name);
		const action = classifyEntry(entry, full);
		if (action === 'descend') {
			stack.push(full);
		}
		else if (action === 'collect') {
			found.push(full);
		}
	}
}

export function discoverEditorConfigs(startDir) {
	const found = [];
	const context = { startDir, skippedDirs: [] };
	const stack = [startDir];
	while (stack.length > 0) {
		processDir({ dir: stack.pop(), stack, found, context });
	}
	return { paths: found.toSorted(), skippedDirs: context.skippedDirs.toSorted() };
}
