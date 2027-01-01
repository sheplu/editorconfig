const EXTENSION_HEADER = /^\[\*\.(?:\{(?<list>[\w.,-]+)\}|(?<single>[\w.-]+))\]$/u;

function extensionsOf(header) {
	const match = EXTENSION_HEADER.exec(header);
	if (match === null) {
		return [];
	}
	return (match.groups.list ?? match.groups.single).split(',');
}

function sameExtension(left, right) {
	return left === right || left.endsWith(`.${right}`) || right.endsWith(`.${left}`);
}

// Only plain extension lists can be told apart. Any other pattern may match the same files.
export function mayOverlap(leftHeader, rightHeader) {
	const left = extensionsOf(leftHeader);
	const right = extensionsOf(rightHeader);
	if (left.length === 0 || right.length === 0) {
		return true;
	}
	return left.some((one) => right.some((other) => sameExtension(one, other)));
}

function sectionsBefore(sections, header, key) {
	const last = sections.findLastIndex((section) => section.header === header && section.body.has(key));
	return sections.slice(0, last).filter((section) => section.header !== header);
}

// Later sections win, so walk back from the child setting to the value that would apply without it.
// The setting is redundant when that value is the same for every file it matches.
export function isRedundant({ inherited, childSections, header, key, value }) {
	const earlier = [...inherited, ...sectionsBefore(childSections, header, key)];
	const source = earlier.findLast((section) => section.body.has(key)
		&& (section.header === header || (section.body.get(key) !== value && mayOverlap(section.header, header))));
	return Boolean(source) && source.header === header && source.body.get(key) === value;
}
