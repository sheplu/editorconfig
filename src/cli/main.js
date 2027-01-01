import { parseCliArgs, printHelp, printVersion } from './options.js';

// Loaded on demand, so that --help and --version stay fast.
async function runCommand(values) {
	const { dispatchValues } = await import('./dispatch.js');
	await dispatchValues(values);
}

export async function main(args) {
	const parsed = parseCliArgs(args);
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
	await runCommand(parsed.values);
}
