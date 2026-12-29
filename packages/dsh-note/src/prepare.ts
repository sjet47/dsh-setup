// Filesystem side of session scratchpad setup, factored out so it can be
// exercised against throwaway directories.
import { chmodSync, mkdirSync } from 'node:fs'

/**
 * Create the session scratchpad dir with mode 0700. Idempotent: re-running is
 * safe — existing dirs are left untouched and permissions stay pinned to 0700
 * regardless of the process umask.
 *
 * The dir MUST be pre-created here: the rules text tells the agent it already
 * exists so it skips mkdir / existence checks on every write.
 */
export function prepareScratchpad(scratchDir: string): void {
  mkdirSync(scratchDir, { recursive: true, mode: 0o700 })
  chmodSync(scratchDir, 0o700)
}
