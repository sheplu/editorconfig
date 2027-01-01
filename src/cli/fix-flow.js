import { readFileSync } from 'node:fs';
import { logger } from '../utils/logger.js';
import { applyFix, planFix } from '../fix.js';
import { ask, CANCELLED, isYes } from './prompt.js';

function formatKeyDiff(keys) {
	const lines = [];
	for (const { key, from, to } of keys.changed) {
		lines.push(`    - ${key} = ${from}`, `    + ${key} = ${to}`);
	}
	for (const { key, value } of keys.added) {
		lines.push(`    + ${key} = ${value}`);
	}
	for (const { key, value } of keys.removed) {
		lines.push(`    - ${key} = ${value}`);
	}
	return lines;
}

const STATUS_LABELS = {
	mismatch: 'mismatch',
	missing: 'missing (will be added)',
	invalid: 'invalid (will be removed)',
	stray: 'stray pairs outside any section (will be removed)',
	unknown: 'unknown (will be removed)',
};

const STATUS_GLYPHS = {
	mismatch: '❌',
	missing: '➕',
	invalid: '❌',
	stray: '⚠️ ',
	unknown: '⚠️ ',
};

function rootNoteLines(diff) {
	const notes = [];
	if (diff.rootMissing) {
		for (const declaration of diff.discardedRoots ?? []) {
			notes.push(`    - ${declaration} (will be replaced by root = true)`);
		}
		notes.push("    + root = true (missing preamble)");
	}
	if (diff.normalizedRoot) {
		for (const declaration of diff.discardedRoots) {
			notes.push(`    - ${declaration} (superseded by the last root declaration)`);
		}
	}
	return notes;
}

function flagNoteLines(diff) {
	const notes = rootNoteLines(diff);
	if (diff.outOfOrder) {
		notes.push('    ~ section order will be normalized ([*] first)');
	}
	if (diff.duplicate) {
		notes.push('    ~ duplicate header (will be consolidated into one canonical section)');
	}
	return notes;
}

function formatInvalidLines(invalidLines) {
	return invalidLines.map(({ line, text }) => `    - line ${line}: ${text}`);
}

function formatDroppedComments(comments) {
	return comments.map((comment) => `    - ${comment.trim()} (comment will be removed)`);
}

function sectionNoteLines(diff) {
	const notes = flagNoteLines(diff);
	if (diff.lines) {
		notes.push(...formatInvalidLines(diff.lines));
	}
	if (diff.keys) {
		notes.push(...formatKeyDiff(diff.keys));
	}
	if (diff.droppedComments) {
		notes.push(...formatDroppedComments(diff.droppedComments));
	}
	return notes;
}

function appendSectionLines(diff, lines) {
	const glyph = STATUS_GLYPHS[diff.status];
	const label = STATUS_LABELS[diff.status];
	lines.push(`  ${glyph} ${diff.header} — ${label}`, ...sectionNoteLines(diff), '');
}

export function formatDiff(diffs, displayPath) {
	const lines = [`Fixing ${displayPath}`, ''];

	for (const diff of diffs) {
		if (diff.status !== 'match') {
			appendSectionLines(diff, lines);
		}
	}

	return lines.join('\n');
}

function confirmFix() {
	return ask('Apply these changes? [y/N] ');
}

function requireConfirmation() {
	if (process.stdin.isTTY) {
		return true;
	}
	logger.error(`Differences found. Use --overwrite to apply without confirmation.`);
	process.exitCode = 1;
	return false;
}

function fileChangedSince(path, text) {
	try {
		return readFileSync(path, 'utf8') !== text;
	}
	catch {
		return true;
	}
}

function writeConfirmed(fix) {
	if (fileChangedSince(fix.path, fix.text)) {
		logger.error(`'${fix.path}' changed while waiting for confirmation; no changes were applied. Re-run fix.`);
		process.exitCode = 1;
		return;
	}
	applyFix(fix);
}

function applyFixAnswer(answer, fix) {
	if (answer === CANCELLED) {
		logger.error(`Cancelled: \`${fix.path}\` was not modified.`);
		process.exitCode = 1;
		return;
	}
	if (!isYes(answer)) {
		logger.log(`Skipped: \`${fix.path}\` was not modified.`);
		return;
	}
	writeConfirmed(fix);
}

async function confirmAndWrite(fix) {
	if (!requireConfirmation()) {
		return;
	}
	const answer = await confirmFix();
	applyFixAnswer(answer, fix);
}

export async function runFixCommand({ path, overwrite, parsedLanguages, overrides }) {
	const fix = planFix({ path, parsedLanguages, overrides });
	if (!fix.needsFix) {
		logger.log('Nothing to fix.');
		return;
	}
	logger.log(formatDiff(fix.diffs, path));
	if (overwrite) {
		applyFix(fix);
		return;
	}
	await confirmAndWrite(fix);
}
