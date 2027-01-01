import { dirname, sep } from 'node:path';
import { isRedundant } from './redundancy.js';

function depthOf(path) {
	return path.split(sep).length;
}

function comparePaths(left, right) {
	const dl = depthOf(left);
	const dr = depthOf(right);
	if (dl !== dr) {
		return dl - dr;
	}
	return left.localeCompare(right);
}

// Walks the ancestor chain of `dir` against an index of classified root directories.
// Depth-sorted processing keeps tree roots pairwise non-nested, so at most one ancestor can match.
// Exact-path lookups also handle the filesystem root, which prefix matching gets wrong ('//').
function findAncestorTree(rootsByDir, dir) {
	let current = dirname(dir);
	for (;;) {
		const tree = rootsByDir.get(current);
		if (tree) {
			return tree;
		}
		const parent = dirname(current);
		if (parent === current) {
			return false;
		}
		current = parent;
	}
}

function placePath(path, trees, rootsByDir) {
	const ancestor = findAncestorTree(rootsByDir, dirname(path));
	if (ancestor) {
		ancestor.children.push(path);
		return;
	}
	const tree = { root: path, children: [] };
	trees.push(tree);
	rootsByDir.set(dirname(path), tree);
}

export function classify(paths) {
	const sorted = paths.toSorted(comparePaths);
	const trees = [];
	const rootsByDir = new Map();
	for (const path of sorted) {
		placePath(path, trees, rootsByDir);
	}
	return trees;
}

// The configs between the root and a child, closest last: the child inherits from each of them.
export function parentConfigs(parsedByDir, childPath, rootDir) {
	const parents = [];
	let dir = dirname(dirname(childPath));
	while (dir !== rootDir) {
		if (parsedByDir.has(dir)) {
			parents.unshift(parsedByDir.get(dir));
		}
		dir = dirname(dir);
	}
	return parents;
}

function buildSectionMap(parsed) {
	const map = new Map();
	for (const section of parsed.sections) {
		if (!map.has(section.header)) {
			map.set(section.header, new Map());
		}
		const target = map.get(section.header);
		for (const [key, value] of section.body) {
			target.set(key, value);
		}
	}
	return map;
}

// The root is compared with every child: index it once. The entry goes away together with the parsed file.
const sectionMaps = new WeakMap();

function sectionMapOf(parsed) {
	if (!sectionMaps.has(parsed)) {
		sectionMaps.set(parsed, buildSectionMap(parsed));
	}
	return sectionMaps.get(parsed);
}

function diffKey({ childPath, header, key, childValue, rootValue }) {
	if (rootValue === childValue) {
		return {
			kind: 'redundant',
			severity: 'warn',
			file: childPath,
			header,
			key,
			value: childValue,
		};
	}
	return {
		kind: 'contradiction',
		severity: 'warn',
		file: childPath,
		header,
		key,
		rootValue,
		childValue,
	};
}

function compareChildKeys({ childPath, header, childBody, rootSections, isNeeded }) {
	const rootSameHeader = rootSections.get(header);
	if (!rootSameHeader) {
		return [];
	}
	const issues = [];
	for (const [key, value] of childBody) {
		const rootValue = rootSameHeader.get(key);
		if (rootSameHeader.has(key) && !(rootValue === value && isNeeded({ header, key, value }))) {
			issues.push(diffKey({ childPath, header, key, childValue: value, rootValue }));
		}
	}
	return issues;
}

function compareKeyIssues(left, right) {
	if (left.header !== right.header) {
		return left.header.localeCompare(right.header);
	}
	return left.key.localeCompare(right.key);
}

function neededCheck({ rootParsed, parents, childParsed }) {
	const inherited = [rootParsed, ...parents].flatMap((parsed) => parsed.sections);
	return ({ header, key, value }) => !isRedundant({ inherited, childSections: childParsed.sections, header, key, value });
}

function collectKeyIssues({ rootParsed, parents, childParsed, childPath }) {
	const isNeeded = neededCheck({ rootParsed, parents, childParsed });
	const rootSections = sectionMapOf(rootParsed);
	const childSections = buildSectionMap(childParsed);
	const issues = [];
	for (const [header, childBody] of childSections) {
		issues.push(...compareChildKeys({ childPath, header, childBody, rootSections, isNeeded }));
	}
	return issues.toSorted(compareKeyIssues);
}

export function crossFileIssues({ rootParsed, parents = [], childParsed, childPath }) {
	const issues = [];
	if (childParsed.hasRoot) {
		issues.push({ kind: 'child-root', severity: 'fail', file: childPath });
	}
	issues.push(...collectKeyIssues({ rootParsed, parents, childParsed, childPath }));
	return issues;
}
