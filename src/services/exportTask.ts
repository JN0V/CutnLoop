/**
 * Runs an export task with a busy flag around it.
 *
 * The flag goes on before the task and off after it, whether it succeeded
 * or not. A failure is not caught here: it goes on to the caller, so the
 * export dialog can show "Export failed" with its reason.
 */
export async function runExport(
  setBusy: (busy: boolean) => void,
  task: () => Promise<void>,
): Promise<void> {
  setBusy(true);
  try {
    await task();
  } finally {
    setBusy(false);
  }
}
