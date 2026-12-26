import { describe, expect, it } from 'vitest';
import fr from '../../i18n/locales/fr.json';

type RunExport = (
  setBusy: (busy: boolean) => void,
  task: () => Promise<void>,
) => Promise<void>;

// The helper the Scope adds in src/services/exportTask.ts. It is loaded
// inside each test, so a missing module leaves runExport undefined and
// the test fails on its own assertion about what the scenario says,
// not when the file is imported.
async function loadRunExport(): Promise<RunExport | undefined> {
  try {
    const mod = (await import('../exportTask')) as { runExport?: RunExport };
    return mod.runExport;
  } catch {
    return undefined;
  }
}

// Each page's doExport calls runExport(setBusy, task). It turns the busy
// flag on, awaits the task, turns the flag off in a finally, and passes
// the task's error on to the caller. That caller is the ExportDialog: when
// onExport rejects, it shows "Export failed" with the error's message and
// keeps the dialog open.
describe('runExport', () => {
  // Unreadable file (ringtone and mixer), Try again
  // Given an export task that throws, as decoding a text file named
  // notes.mp3 does
  // When the page's export runs it through runExport
  // Then the promise rejects with that same error, so the dialog shows
  // "Export failed" and its reason and never shows success. The busy flag
  // went on and then off, so the page's own button no longer reads
  // "Exporting..." and the export can be tried again.
  // Clauses:
  // - the promise rejects (a swallowed error resolves instead): caught
  // - with the same error object and its message: toBe(error)
  // - the flag is on while the task runs: busyDuringTask
  // - the flag is off afterwards: calls equal [true, false]
  // Cheapest cheat: catching and logging the error. The promise then
  // resolves, so caught stays 'not rejected' and the test fails.
  it('rejects with the task error and turns the busy flag on, then off', async () => {
    const runExport = await loadRunExport();
    const calls: boolean[] = [];
    let busyDuringTask: boolean | undefined;
    const error = new Error('Unable to decode audio data');
    const task = async () => {
      busyDuringTask = calls[calls.length - 1];
      throw error;
    };

    let caught: unknown = 'not rejected';
    try {
      await runExport?.((busy) => {
        calls.push(busy);
      }, task);
    } catch (e) {
      caught = e;
    }

    expect(caught).toBe(error);
    expect((caught as Error).message).toBe('Unable to decode audio data');
    expect(busyDuringTask).toBe(true);
    expect(calls).toEqual([true, false]);
  });

  // Success unchanged
  // Given an export task that succeeds, as exporting a 30 s selection
  // of a 40 s file as WAV does today
  // When the page's export runs it through runExport
  // Then the promise resolves, so the dialog shows "Export successful!".
  // The task ran to its end, so the file is written. The busy flag went
  // on and then off.
  // Clauses:
  // - the task ran to its end before the promise resolved: finished
  // - the flag is on while the task runs: busyDuringTask
  // - the flag is off afterwards: calls equal [true, false]
  // Cheapest cheat: not awaiting the task. finished is then false when
  // the promise resolves.
  it('resolves after the task and turns the busy flag on, then off', async () => {
    const runExport = await loadRunExport();
    const calls: boolean[] = [];
    let busyDuringTask: boolean | undefined;
    let finished = false;
    const task = async () => {
      busyDuringTask = calls[calls.length - 1];
      await new Promise((resolve) => setTimeout(resolve, 5));
      finished = true;
    };

    await runExport?.((busy) => {
      calls.push(busy);
    }, task);

    expect(finished).toBe(true);
    expect(busyDuringTask).toBe(true);
    expect(calls).toEqual([true, false]);
  });
});

// French
// Given the language set to French and a failed export
// When the dialog shows it (it shows t('ringtone.exportError'))
// Then it reads "Échec de l'export".
// Clauses: the French locale's ringtone.exportError key, the one the
// dialog reads, holds exactly that text. This is a guard: it is true
// today.
describe('French export error text', () => {
  it('reads the French failure text under ringtone.exportError', () => {
    expect((fr as { ringtone: { exportError: string } }).ringtone.exportError).toBe(
      "Échec de l'export",
    );
  });
});
