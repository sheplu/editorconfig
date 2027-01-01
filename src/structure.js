import { BASE_SECTION_HEADER, headerToLanguage, isCommentLine } from './templates/index.js';

export function pairFromLine(line) {
	const equalsAt = line.indexOf('=');
	if (equalsAt === -1) {
		return { key: '', value: '' };
	}
	return { key: line.slice(0, equalsAt).trim().toLowerCase(), value: line.slice(equalsAt + 1).trim() };
}

function preamblePairLines(parsed) {
	return (parsed.preamble ?? [])
		.map((rawLine, index) => ({ line: index + 1, text: rawLine.trim() }))
		.filter(({ text }) => !isCommentLine(text) && pairFromLine(text).key.length > 0);
}

// Settings above the first section, from the source lines: the parsed Map would hide repeated keys.
export function strayPreambleLines(parsed) {
	return preamblePairLines(parsed).filter(({ text }) => pairFromLine(text).key !== 'root');
}

export function rootDeclarations(parsed) {
	return preamblePairLines(parsed)
		.map(({ text }) => text)
		.filter((text) => pairFromLine(text).key === 'root');
}

// The declarations that a later `root = true` replaces.
export function supersededRoots(parsed) {
	if (!parsed.hasRoot) {
		return [];
	}
	return rootDeclarations(parsed).slice(0, -1);
}

// Unknown headers are left out: they are reported as unknown, whatever their number.
export function duplicatedHeaders(sections) {
	const seen = new Set();
	const duplicated = new Set();
	for (const { header } of sections) {
		if (seen.has(header) && (header === BASE_SECTION_HEADER || headerToLanguage(header))) {
			duplicated.add(header);
		}
		seen.add(header);
	}
	return duplicated;
}
