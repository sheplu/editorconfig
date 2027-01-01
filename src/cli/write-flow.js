import { existsSync } from 'node:fs';
import {
	AVAILABLE_LANGUAGES,
	composeEditorConfig,
	EMPTY_OVERRIDES,
} from '../templates/index.js';
import { logger } from '../utils/logger.js';
import { writeFileAtomic } from '../utils/atomic-write.js';
import { NOT_PROVIDED } from './options.js';
import { ask, CANCELLED, isYes } from './prompt.js';

export function createEditorConfig(path = '.editorconfig', languages = [], overrides = EMPTY_OVERRIDES) {
	writeFileAtomic(path, composeEditorConfig(languages, overrides));
}

function resolveToken(token) {
	// Only a full-integer token is an index — '1garbage' or '1.5' must not silently select language 1.
	if (!/^\d+$/u.test(token)) {
		return token;
	}
	const index = Number(token);
	if (index < 1 || index > AVAILABLE_LANGUAGES.length) {
		throw new Error(`language index out of range: '${token}' (valid: 1-${AVAILABLE_LANGUAGES.length})`);
	}
	return AVAILABLE_LANGUAGES[index - 1];
}

export function resolvePromptAnswer(answer) {
	return answer
		.split(',')
		.map((token) => token.trim().toLowerCase())
		.filter((token) => token.length > 0)
		.map((token) => resolveToken(token));
}

async function promptLanguages(output) {
	const numbered = AVAILABLE_LANGUAGES
		.map((name, index) => `  ${index + 1}. ${name}`)
		.join('\n');
	output.write(`Available language sections:\n${numbered}\n`);
	const answer = await ask('Languages? [comma-separated names or indices, blank=base only] ', { output });
	if (answer === CANCELLED) {
		return CANCELLED;
	}
	return resolvePromptAnswer(answer);
}

export function resolveLanguages(parsedLanguages, output) {
	if (parsedLanguages !== NOT_PROVIDED) {
		return Promise.resolve(parsedLanguages);
	}
	if (process.stdin.isTTY) {
		return promptLanguages(output);
	}
	return Promise.resolve([]);
}

export function reportCancelled(path) {
	logger.error(`Cancelled: \`${path}\` was not modified.`);
	process.exitCode = 1;
}

function applyOverwriteAnswer({ answer, path, languages, overrides }) {
	if (answer === CANCELLED) {
		reportCancelled(path);
		return false;
	}
	if (isYes(answer)) {
		createEditorConfig(path, languages, overrides);
		return true;
	}
	logger.log(`Skipped: \`${path}\` was not modified.`);
	return false;
}

async function handleExistingTarget(path, languages, overrides) {
	if (!process.stdin.isTTY) {
		logger.error(`\`${path}\` already exists. Use --overwrite to replace it.`);
		process.exitCode = 1;
		return false;
	}
	const answer = await ask(`\`${path}\` already exists. Overwrite? [y/N] `);
	return applyOverwriteAnswer({ answer, path, languages, overrides });
}

// Returns false when the file exists, even if another process creates it at the same moment.
function createIfMissing(path, languages, overrides) {
	if (existsSync(path)) {
		return false;
	}
	try {
		writeFileAtomic(path, composeEditorConfig(languages, overrides), { createOnly: true });
		return true;
	}
	catch (error) {
		if (error.code === 'EEXIST') {
			return false;
		}
		throw error;
	}
}

// Resolves to true when the file was written.
export async function writeTarget({ path, overwrite, languages, overrides }) {
	if (overwrite) {
		createEditorConfig(path, languages, overrides);
		return true;
	}
	if (createIfMissing(path, languages, overrides)) {
		return true;
	}
	return await handleExistingTarget(path, languages, overrides);
}

function promptOutput(dryRun) {
	// A dry run prints the file content on stdout, so the questions go to stderr.
	if (dryRun) {
		return process.stderr;
	}
	return process.stdout;
}

export async function runWrite({ path, overwrite, dryRun, parsedLanguages, overrides }) {
	const languages = await resolveLanguages(parsedLanguages, promptOutput(dryRun));
	if (languages === CANCELLED) {
		reportCancelled(path);
		return;
	}
	if (dryRun) {
		process.stdout.write(composeEditorConfig(languages, overrides));
		return;
	}
	await writeTarget({ path, overwrite, languages, overrides });
}
