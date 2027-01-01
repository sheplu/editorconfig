# editorconfig

[![npm version](https://img.shields.io/npm/v/@sheplu/editorconfig.svg)](https://www.npmjs.com/package/@sheplu/editorconfig)
[![Quality gates](https://github.com/sheplu/editorconfig/actions/workflows/quality-gates.yaml/badge.svg)](https://github.com/sheplu/editorconfig/actions/workflows/quality-gates.yaml)
[![Node.js](https://img.shields.io/node/v/@sheplu/editorconfig.svg)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A small CLI to manage a **consistent `.editorconfig`** across your projects.

- ✅ Generate a sane default `.editorconfig` in seconds
- ✅ Check if your existing file matches the target setup
- ✅ Pick a built-in preset (`default` or `minimal`) via `--preset` — used by write, check, and fix alike
- ✅ Confirm before overwriting an existing `.editorconfig` (or pass `--overwrite` to skip the prompt)
- ✅ Override the built-in template with a team-shared file via `--template` (local path or `https://` URL)
- ✅ Validate every `.editorconfig` in a monorepo at once with `--recursive`

## Why?

Keeping `.editorconfig` aligned across multiple repositories is boring and error-prone:

- Some repos have no `.editorconfig`
- Some have outdated or partial settings
- People copy–paste from “somewhere” and drift over time

This CLI aims to provide a **single source of truth** for your preferred `.editorconfig`, and a few helpers to keep it in sync.

## Installation

You can use it **without installing**, via `npx`:

```bash
npx @sheplu/editorconfig --mode=write
```

Or install it globally:

```bash
npm install -g @sheplu/editorconfig
editorconfig
```

Or as a dev dependency:

```bash
npm install -D @sheplu/editorconfig
```

## Quick Start

From the root of your project:

```bash
npx @sheplu/editorconfig --mode=write
```

This will:

- Create a `.editorconfig` file if it doesn’t exist
- Write the default template
- Ask before overwriting an existing file (or fail in non-interactive contexts unless `--overwrite` is passed)

## Current Features

### `init`

```bash
npx @sheplu/editorconfig --mode=init
```

Asks for the indentation (tabs or spaces), the indent size, the charset and the languages, then creates a custom `.editorconfig`. Press Enter to keep the default shown in brackets. Pass `--languages` to skip the language question, and `--preset=minimal` to start from the smaller template.

- The indentation applies to `[*]` and JavaScript. The other languages keep their own conventions, such as tabs for Go and spaces for YAML.
- An existing file is only replaced after confirmation, or with `--overwrite`.
- It needs an interactive terminal. In CI, use `--mode=write`.

`check` and `fix` compare with the built-in defaults, so they reject custom settings. To use them, save a copy of the file as your template:

```bash
cp .editorconfig team.editorconfig
npx @sheplu/editorconfig --mode=check --template=team.editorconfig
```

### `write`

```bash
npx @sheplu/editorconfig --mode=write
```

Creates a base `.editorconfig` file in the current directory.

If a `.editorconfig` already exists at the target path, the CLI will:

- Prompt for confirmation in an interactive terminal (`y` / `yes` to overwrite, anything else keeps the file).
- Exit non-zero in non-interactive contexts (CI, redirected stdin) so a script never silently destroys an existing config.

Pass `--overwrite` (or `-o`) to bypass the prompt and force a rewrite:

```bash
npx @sheplu/editorconfig --mode=write --overwrite
```

You can also point at a custom path:

```bash
npx @sheplu/editorconfig --mode=write --path=path/to/.editorconfig
```

Pass `--dry-run` to print the content instead of writing it. No file is created or changed, even if a `.editorconfig` already exists:

```bash
npx @sheplu/editorconfig --mode=write --languages=js,md --dry-run
```

Only the content goes to stdout, so it can be redirected or piped. Without `--languages` in an interactive terminal, the language question is still asked, on stderr.

Typical content (example):

```ini
root = true

[*]
indent_style = tab
indent_size = 4
tab_width = 4
end_of_line = lf
charset = utf-8
spelling_language = en
trim_trailing_whitespace = true
insert_final_newline = true
max_line_length = 120
quote_type = single
spaces_around_operators = true
```

### `check`

```bash
npx @sheplu/editorconfig --mode=check
```

Validates your existing `.editorconfig` and reports any drift from the target configuration.

This command will:

- Read your existing .editorconfig
- Compare it against the tool’s canonical template
- Exit with:
  - `0` if everything matches
  - `1` if differences are found

Beyond per-section bodies, `check` also enforces:

- **Syntax**: lines that are neither a comment, a `[header]`, nor a `key = value` pair fail the check (regardless of `--strict`) and are reported with their line number. `--strict` additionally fails on unknown-but-well-formed section headers.
- **Section order**: `[*]` must come before the language sections. EditorConfig gives later matching sections precedence, so a base section declared after `[*.md]` would silently override the markdown settings.
- **Root precedence**: the last `root` declaration in the preamble wins (`root = true` followed by `root = false` is *not* a root file).
- **Structure**: a section declared twice, a setting above the first section, or more than one `root` line fails the check, because `fix` would change it. In `--recursive` mode this applies to root files only.
- **Value casing**: values of the standard keys (`indent_style`, `indent_size`, `end_of_line`, `charset`, `trim_trailing_whitespace`, `insert_final_newline`) are compared case-insensitively, like the EditorConfig core parsers read them — `indent_style = TAB` matches `tab`.

### `fix`

```bash
npx @sheplu/editorconfig --mode=fix              # show the diff and prompt before applying
npx @sheplu/editorconfig --mode=fix --overwrite  # apply without prompting
```

Compares the existing file the same way `check` does, prints the differences, and rewrites the file to the canonical layout after confirmation. Language sections are auto-detected from the file; `--languages` adds sections on top of the detected set, and `--template` / `--preset` change the baseline being enforced.

What a fix does to the file:

- Sections whose body already matches are kept **verbatim**, comments included; only drifted or missing sections are regenerated from the template.
- Preamble comments are preserved above the (single) `root = true` line; stray `key = value` pairs sitting outside any section (which editors ignore) are removed and listed in the preview.
- Unknown sections are removed, invalid lines are dropped, duplicated headers are consolidated into one canonical section, and `[*]` is moved first — all of it shown in the preview.
- Language sections keep their order, because later sections take precedence. Missing sections are added at the end.
- Comments inside a regenerated section cannot be kept; the preview lists each one as `- # … (comment will be removed)` before you confirm.
- Line endings are preserved: a CRLF file is rewritten as CRLF, an LF file as LF.

Safety: the preview is re-validated before writing — if the file changed while the confirmation prompt was open, the fix aborts with exit 1 instead of overwriting the concurrent edit. Writes are atomic (temp file + rename, flushed before the rename), so a failed write never destroys the previous configuration. Ctrl-D or Ctrl-C at the prompt cancels cleanly with exit 1.

### `--recursive` (monorepo check)

```bash
npx @sheplu/editorconfig --mode=check --recursive
```

Walks the current directory (or the directory passed via `--path`) and validates **every** `.editorconfig` it finds. Useful for monorepos where a top-level file sets defaults and sub-packages add narrower overrides.

How files are classified:

- The shortest-path `.editorconfig` in each subtree is treated as the **root** and validated with the same rules as `--mode=check` (must declare `root = true`, must have `[*]`, sections must match the canonical template).
- Deeper `.editorconfig` files are treated as **children**. Children must NOT declare `root = true`, may omit `[*]`, and may legitimately override individual keys.
- Sibling subtrees with no shared ancestor `.editorconfig` are each validated as their own root.

Cross-file checks emitted on top of per-file validation:

- `child-root` — a child declared `root = true` (**fail**).
- `redundant` — a child repeats a value that it already inherits, so removing it changes nothing (**warn**). Nothing is reported when a config in between, or another section that may match the same files, sets a different value.
- `contradiction` — a child reuses the same header as its root (e.g. both `[*]`) with a different value (**warn**). Different globs like child `[*.js]` overriding root `[*]` are silent — they are legitimate per spec.

Skipped during the walk: `node_modules`, `.git`, `dist`, `build`, `coverage`, `.next`, `.cache`, and symlinked directories. A symlinked `.editorconfig` file is checked like any other.

Unreadable directories: a permission error on the **start directory** is a hard error (exit 1) — an empty result must not pass as a successful validation. Unreadable descendants are skipped with a warning on stderr, counted in the summary, and listed in the `skippedDirs` field of the `--json` payload so consumers can tell complete validation from partial coverage. An unreadable `.editorconfig` file is reported as failed, and the other files are still checked.

`--languages` is validated up front: a typo like `--languages=typoscript` fails with exit 1 even when the walk finds no files.

Flag interactions in recursive mode:

- `--path` becomes the start directory for the walk (default: cwd).
- `--languages` is enforced on the root file only — children may add or omit language sections freely.
- `--template` overrides apply to the root section comparison.
- `--preset` selects the built-in baseline the root file is compared against.
- `--strict` fails on unknown headers in any file.

Exit codes: `0` on pass (warnings allowed), `1` if any file fails or any cross-file failure (e.g. child-root) is detected.

```bash
# Validate everything under cwd
npx @sheplu/editorconfig --mode=check --recursive

# Validate only one subtree
npx @sheplu/editorconfig --mode=check --recursive --path=./packages/web

# CI: enforce js/md sections on the root, anywhere else may add what they need
npx @sheplu/editorconfig --mode=check --recursive --languages=js,md
```

### `--preset` (built-in presets)

`write`, `check` (including `--recursive`), and `fix` accept a `--preset` flag selecting which built-in template set to generate and validate against. When the flag is omitted, the `default` preset is used.

Available presets:

- `default` — the full opinionated template shown above (including editor-specific keys like `quote_type` and a `max_line_length = 120` baseline).
- `minimal` — universal keys only. The `[*]` section keeps `indent_style`, `indent_size`, `tab_width`, `end_of_line`, `charset`, `trim_trailing_whitespace`, and `insert_final_newline`; language sections are trimmed to indent/whitespace basics (no `quote_type`, no `max_line_length`).

```bash
# generate a trimmed-down .editorconfig
npx @sheplu/editorconfig --mode=write --preset=minimal --languages=js,py

# validate against the same baseline (a minimal file fails a default check, and vice versa)
npx @sheplu/editorconfig --mode=check --preset=minimal
```

An unknown preset name exits non-zero and lists the available presets. `--preset` combines with `--template`: the preset picks the built-in baseline, and any section defined in the custom template overrides it on top.

### `--template` (custom team template)

Both `write` and `check` accept a `--template` (or `-t`) flag pointing at a custom `.editorconfig`-syntax file. Sections in that file override the built-in defaults; languages it doesn't redefine still come from the built-ins. This lets a team host a single source of truth and reference it from every repo.

The flag accepts either a local path or an `https://` URL:

```bash
# local file
npx @sheplu/editorconfig --mode=write --template=./team.editorconfig

# remote URL
npx @sheplu/editorconfig --mode=check --template=https://raw.githubusercontent.com/example/team-config/main/.editorconfig
```

The custom template must follow the same semantics as the built-ins:

- Use only known section headers (`[*]`, `[*.md]`, `[*.{js,jsx,...}]`, etc.). Unknown headers (like `[*.proto]`) are rejected.
- Include `root = true` in the preamble whenever the template redefines `[*]`.
- Each header may appear at most once.
- Only comments, blank lines and `root` are allowed above the first section, so that a web page (such as a login page) is never accepted as a template.

URL fetching is constrained for safety: `https://` only (`http://` is rejected before any network call), redirects must stay on https (max 5 hops), 10-second timeout, 1 MB response cap. Templates are fetched on every invocation — there is no local cache.

### `--json` (machine-readable check output)

`check` accepts a `--json` flag that swaps the human-readable report for a structured JSON document on stdout. The exit code is unchanged (`0` pass, `1` fail), so it stays drop-in for CI while letting dashboards and scripts parse the result.

```bash
npx @sheplu/editorconfig --mode=check --json
npx @sheplu/editorconfig --mode=check --recursive --json
```

Single-file shape:

```json
{
  "mode": "check",
  "path": ".editorconfig",
  "ok": true,
  "summary": { "total": 1, "matched": 1, "failed": 0, "unknown": 0 },
  "sections": [
    { "header": "[*]", "status": "match", "detail": "" }
  ]
}
```

`unknown` counts the sections that the tool doesn't know. With `--strict` they fail the check, so they are also counted in `failed`.

In `--recursive` mode the payload instead carries `recursive: true`, a `files` array (each with its `role`, `summary`, and `sections`), a `crossFileIssues` array describing `child-root` / `redundant` / `contradiction` findings, and a `skippedDirs` array listing directories the walk could not read (empty on a fully readable scan). When no JSON output is requested, the human-readable report is printed exactly as before.

`--json` is only meaningful for `check`; combining it with `--mode=write` is rejected with a non-zero exit.

### `--version`

```bash
npx @sheplu/editorconfig --version
```

Prints the installed package version (also available as `-v`).

### `--help`

```bash
npx @sheplu/editorconfig --help
```

Prints the full usage, the available commands, and every supported option.

## Planned / Upcoming Features

### 1. Compare with target setup

```bash
npx @sheplu/editorconfig --mode=diff
```

## Roadmap

- [ ] Add diff logic and `diff` command
- [x] Add interactive `fix` command
- [x] Expose presets or configuration options

Additional properties can be found on the [editorconfig wiki](https://github.com/editorconfig/editorconfig/wiki/editorconfig-properties).

## Tests

Tests live under `test/` and are split by scope:

- `test/unit/` — fast, in-process tests of exported functions (no spawning, no I/O beyond a tmp dir).
- `test/integration/` — full CLI runs. The interactive prompt path is exercised in a real pseudoterminal via [`node-pty`](https://github.com/microsoft/node-pty); the rest go through `child_process.spawnSync` with a closed stdin.

`node-pty` ships a native binding that npm normally compiles via a postinstall script. This repo sets `ignore-scripts=true` in `.npmrc`, so after `npm install` you need to build it once:

```bash
node --run rebuild:native
```

Run them with:

```bash
node --run test             # everything
node --run test:unit        # unit only — runs in ~50ms
node --run test:integration # integration only — spawns the CLI
node --run test:coverage    # coverage with 95% threshold
node --run lint             # oxlint
```

CI checks the commit messages and runs lint, audit, and the full suite on every PR across Node 24 / 26.

## Documentation

[Editorconfig documentation](https://github.com/editorconfig/editorconfig/wiki/editorconfig-properties)
