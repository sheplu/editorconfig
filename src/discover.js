import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isPermissionError } from './utils/errors.js';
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
		if (!isPermissionError(error)) {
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

function isEditorConfig(entry, dir) {
	if (entry.name !== EDITORCONFIG_NAME) {
		return false;
	}
	return entry.isFile() || (entry.isSymbolicLink() && pointsToFile(join(dir, entry.name)));
}

// Symlinked directories are never followed: they can form loops.
function classifyEntry(entry, dir) {
	if (isEditorConfig(entry, dir)) {
		return 'collect';
	}
	if (entry.isDirectory() && !IGNORED_DIRS.has(entry.name)) {
		return 'descend';
	}
	return 'skip';
}

function processDir({ dir, stack, found, context }) {
	for (const entry of readDir(dir, context)) {
		// Most entries are ordinary files: only build the paths that are needed.
		const action = classifyEntry(entry, dir);
		if (action === 'descend') {
			stack.push(join(dir, entry.name));
		}
		else if (action === 'collect') {
			found.push(join(dir, entry.name));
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
