import { expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ESLint } from 'eslint';

const root = fileURLToPath(new URL('..', import.meta.url));

// The files and rules the lint errors were reported in: each must still be linted, at error level.
const scopedFiles = [
  'src/components/ui/ExportDialog.tsx',
  'src/features/looper/LoopPad.tsx',
  'src/features/looper/LooperPage.tsx',
  'src/hooks/useWaveform.ts',
];
const scopedRules = [
  'react-hooks/set-state-in-effect',
  'react-hooks/refs',
  '@typescript-eslint/no-unused-vars',
];

function severityOf(entry: unknown): number | undefined {
  const raw = Array.isArray(entry) ? entry[0] : entry;
  if (raw === 'error') return 2;
  if (raw === 'warn') return 1;
  if (raw === 'off') return 0;
  return typeof raw === 'number' ? raw : undefined;
}

// Lint clean
// Given: a clone of the project with its own eslint.config.js (rules on, as the project sets them).
// When: the project's lint runs over the whole tree, as `npm run lint` (`eslint .`) does.
// Then: it exits 0 with no error, because the code passes the rules, not because they are off.
// Clauses:
//  - the project's own config and files: ESLint is started with cwd at the project root, so it
//    loads eslint.config.js and lints `.` exactly as the script does.
//  - not by turning the rules off: each file the Scope names must not be ignored
//    (isPathIgnored false), and each rule the Scope names must stay at error level (2) for it
//    in the computed config; inline `eslint-disable` comments are not honoured
//    (allowInlineConfig: false; the project has none today), so a disable comment leaves the
//    error in place.
//  - exits 0: `eslint .` exits 1 exactly when a result has an error (fatal parse errors included);
//    the assertion lists every error with its file, line and rule, and fails on any one.
//  - warnings (react-hooks/exhaustive-deps) may stay: only severity 2 is counted.
// Cheapest wrong change: disabling the rules inline or in the config, or ignoring the files:
// each is refused by an assertion above.
it('npm run lint reports no error on the project', async () => {
  const eslint = new ESLint({ cwd: root, allowInlineConfig: false });

  for (const file of scopedFiles) {
    const absolute = path.join(root, file);
    expect(await eslint.isPathIgnored(absolute), `${file} is ignored by the lint`).toBe(false);
    const config = await eslint.calculateConfigForFile(absolute);
    for (const rule of scopedRules) {
      expect(severityOf(config?.rules?.[rule]), `${rule} on ${file}`).toBe(2);
    }
  }

  const results = await eslint.lintFiles(['.']);
  const errors = results.flatMap((result) =>
    result.messages
      .filter((message) => message.severity === 2 || message.fatal)
      .map(
        (message) =>
          `${result.filePath.slice(root.length)}:${message.line} ${message.ruleId ?? 'fatal'} ${message.message}`,
      ),
  );
  expect(errors).toEqual([]);
}, 180_000);

// App unchanged
// Given: the same clone.
// When: `npm run build` runs (tsc -b && vite build).
// Then: it still builds: the command exits 0.
// Clauses:
//  - still builds: status 0 asserted, the build output given as the failure message.
// Kept as today: the base builds; the lint fixes must not break the type check or the bundle.
it('npm run build still builds', () => {
  const result = spawnSync('npm', ['run', 'build'], { cwd: root, encoding: 'utf8' });
  expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
}, 300_000);
