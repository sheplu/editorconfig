import { spawn } from 'node-pty';
import { cliEntry } from './workspace.js';

const TIMEOUT_MS = 5000;

function typeReplies(proc, pending, output) {
	while (pending.length > 0 && output.includes(pending[0][0])) {
		const [[, reply]] = pending.splice(0, 1);
		if (typeof reply === 'function') {
			proc.write(reply());
		}
		else {
			proc.write(reply);
		}
	}
}

// Runs a program in a real terminal. `replies` lists [question, answer] pairs in the order they are expected.
// An answer can be a function that returns the text to type.
export function runInTerminal({ command = process.execPath, args, cwd, replies = [] }) {
	return new Promise((resolve, reject) => {
		const proc = spawn(command, args, { cols: 200, cwd });
		const pending = [...replies];
		let output = '';
		const timer = setTimeout(() => {
			proc.kill();
			reject(new Error(`timed out after ${TIMEOUT_MS}ms. Output so far:\n${output}`));
		}, TIMEOUT_MS);
		proc.onData((chunk) => {
			output += chunk;
			typeReplies(proc, pending, output);
		});
		proc.onExit(({ exitCode }) => {
			clearTimeout(timer);
			resolve({ exitCode, output: output.replaceAll('\r', ''), unasked: pending.length });
		});
	});
}

export function runCliInTerminal(args, { cwd, replies }) {
	return runInTerminal({ args: [cliEntry, ...args], cwd, replies });
}
