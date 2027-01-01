import {
	AVAILABLE_LANGUAGES,
	BASE_SECTION_HEADER,
	headerToLanguage,
	languageToHeader,
	parseSections,
} from './index.js';
import { strayPreambleLines } from '../structure.js';
import { readTemplateText } from './template-source.js';

// A web page can be a single line of any length.
const MAX_QUOTED_LENGTH = 80;

function knownHeaders() {
	return [BASE_SECTION_HEADER, ...AVAILABLE_LANGUAGES.map((name) => languageToHeader(name))];
}

function languageForHeader(header) {
	if (header === BASE_SECTION_HEADER) {
		return 'base';
	}
	return headerToLanguage(header);
}

function rejectUnknownHeader(path, header) {
	throw new Error(
		`custom template '${path}' has unknown header '${header}'. Allowed: ${knownHeaders().join(', ')}`,
	);
}

function rejectDuplicate(path, header) {
	throw new Error(
		`custom template '${path}' declares header '${header}' more than once`,
	);
}

function ingestSection({ path, section, accumulator }) {
	const language = languageForHeader(section.header);
	if (!language) {
		rejectUnknownHeader(path, section.header);
		return;
	}
	if (accumulator.seen.has(language)) {
		rejectDuplicate(path, section.header);
		return;
	}
	accumulator.seen.add(language);
	accumulator.bodies.set(language, section.body);
}

function buildBodies(path, sections) {
	const accumulator = { bodies: new Map(), seen: new Set() };
	for (const section of sections) {
		ingestSection({ path, section, accumulator });
	}
	return accumulator.bodies;
}

function rawSectionFor(language, rawBlocks) {
	if (language === 'base') {
		return `root = true\n\n${rawBlocks.get(BASE_SECTION_HEADER)}`;
	}
	return rawBlocks.get(languageToHeader(language));
}

function buildRawSections(bodies, rawBlocks) {
	const rawSections = new Map();
	for (const language of bodies.keys()) {
		rawSections.set(language, rawSectionFor(language, rawBlocks));
	}
	return rawSections;
}

function shorten(text) {
	if (text.length <= MAX_QUOTED_LENGTH) {
		return text;
	}
	return `${text.slice(0, MAX_QUOTED_LENGTH)}…`;
}

function formatLines(lines) {
	return lines.map(({ line, text }) => `line ${line}: '${shorten(text)}'`).join('; ');
}

function rejectInvalidLines(path, diagnostics) {
	if (diagnostics.length > 0) {
		throw new Error(`custom template '${path}' has invalid lines: ${formatLines(diagnostics)}`);
	}
}

// Without this, a web page such as `<html lang="en">` reads as a setting, and passes as an empty template.
function rejectStrayLines(path, lines) {
	if (lines.length > 0) {
		throw new Error(`custom template '${path}' has settings before the first section: ${formatLines(lines)}`);
	}
}

export async function loadCustomTemplate(input) {
	const text = await readTemplateText(input);
	const parsed = parseSections(text);
	rejectInvalidLines(input, parsed.diagnostics);
	rejectStrayLines(input, strayPreambleLines(parsed));
	const bodies = buildBodies(input, parsed.sections);
	if (bodies.has('base') && !parsed.hasRoot) {
		throw new Error(
			`custom template '${input}' redefines [*] but is missing 'root = true' in the preamble`,
		);
	}
	const rawSections = buildRawSections(bodies, parsed.rawBlocks);
	return { bodies, rawSections, hasRoot: parsed.hasRoot };
}
