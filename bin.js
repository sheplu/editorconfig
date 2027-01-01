#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Npm installs this file as a symlink. With --preserve-symlinks-main, a static import would be looked up next to that symlink.
const packageUrl = pathToFileURL(realpathSync(import.meta.filename));
const { main } = await import(new URL('src/cli/main.js', packageUrl).href);

await main(process.argv.slice(2));
