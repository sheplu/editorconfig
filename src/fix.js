import { existsSync, readFileSync } from 'node:fs';
import {
	BASE_SECTION_HEADER,
	EMPTY_OVERRIDES,
	fromFirstHeader,
	isCommentLine,
	joinSections,
	languageToHeader,
	parseSections,
	stripInvalidLines,
	templateSectionText,
} from './templates/index.js';
import { writeFileAtomic } from './utils/atomic-write.js';
import { NOT_PROVIDED } from './cli/options.js';
import { buildSectionDiffs, hasChanges, resolveTargetLanguages } from './fix-diffs.js';

function preservedPreambleBlock(preambleLines) {
	const comments = preambleLines.filter((line) => isCommentLine(line));
	return [...comments, 'root = true'].join('\n');
}

function sectionBlock({ header, language, diffsByHeader, rawBlocks, overrides }) {
	const diff = diffsByHeader.get(header);
	if (diff && diff.bodyMatches && rawBlocks.has(header)) {
		// The body already matches: keep the user's raw section (with its comments), dropping only invalid lines.
		return stripInvalidLines(rawBlocks.get(header));
	}
	return fromFirstHeader(templateSectionText(language, overrides));
}

function countMatches(text, pattern) {
	const matches = text.match(pattern);
	if (matches === null) {
		return 0;
	}
	return matches.length;
}

// The rewrite must not silently change the file's line endings: the dominant ending of the original wins.
export function dominantLineEnding(text) {
	const crlf = countMatches(text, /\r\n/gu);
	const lf = countMatches(text, /(?<!\r)\n/gu);
	if (crlf > lf) {
		return '\r\n';
	}
	return '\n';
}

export function composeFixedContent({ parsed, diffs, targetLanguages, overrides, lineEnding = '\n' }) {
	const { rawBlocks } = parsed;
	const diffsByHeader = new Map(diffs.map((diff) => [diff.header, diff]));
	const blocks = [
		preservedPreambleBlock(parsed.preamble),
		sectionBlock({ header: BASE_SECTION_HEADER, language: 'base', diffsByHeader, rawBlocks, overrides }),
		...targetLanguages.map((name) => sectionBlock({
			header: languageToHeader(name),
			language: name,
			diffsByHeader,
			rawBlocks,
			overrides,
		})),
	];
	const content = joinSections(blocks);
	if (lineEnding === '\n') {
		return content;
	}
	return content.replaceAll('\n', lineEnding);
}

// Reads the file and lists what a fix would change, without writing anything.
export function planFix({ path, parsedLanguages = NOT_PROVIDED, overrides = EMPTY_OVERRIDES }) {
	if (!existsSync(path)) {
		throw new Error(`'${path}' does not exist. Use --mode=write to create it.`);
	}
	const text = readFileSync(path, 'utf8');
	const parsed = parseSections(text);
	const targetLanguages = resolveTargetLanguages(parsed, parsedLanguages);
	const diffs = buildSectionDiffs(parsed, targetLanguages, overrides);
	return { path, overrides, text, parsed, targetLanguages, diffs, needsFix: hasChanges(diffs) };
}

export function applyFix({ path, overrides, text, parsed, targetLanguages, diffs }) {
	writeFileAtomic(path, composeFixedContent({
		parsed,
		diffs,
		targetLanguages,
		overrides,
		lineEnding: dominantLineEnding(text),
	}));
}

function fixFile({ path = '.editorconfig', overwrite = false, parsedLanguages, overrides }) {
	const fix = planFix({ path, parsedLanguages, overrides });
	const written = fix.needsFix && overwrite;
	if (written) {
		applyFix(fix);
	}
	const changes = fix.diffs
		.filter(({ status }) => status !== 'match')
		.map(({ header, status }) => ({ header, status }));
	return { needsFix: fix.needsFix, written, changes };
}

// Library entry point: no output, no questions and no exit code. Errors reject the promise.
export function runFix(settings = {}) {
	return Promise.try(fixFile, settings);
}
