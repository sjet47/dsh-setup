// Pure path math for dsh-scratchpad's per-session scratchpad.
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** prefix of the per-user scratchpad root under the tmpdir */
export const SCRATCHPAD_ROOT_PREFIX = 'dsh-scratchpad'

/** Numeric OS user id; 0 when the runtime does not expose it (non-POSIX). */
export function currentUid(): number {
  return typeof process.getuid === 'function' ? process.getuid() : 0
}

/**
 * Scratchpad root under the shared tmpdir. Layout is `/tmp/dsh-scratchpad-<uid>/`
 * where `<uid>` is read as the numeric OS user id (process.getuid): the
 * scratchpad lives in the world-writable /tmp, so per-user isolation keeps
 * different users of one machine from colliding.
 * @param tmpDir - tmp root, defaults to the OS tmpdir.
 * @param uid - numeric user id, defaults to the process's.
 * @returns absolute scratchpad root.
 */
export function scratchpadRoot(
  tmpDir: string = tmpdir(),
  uid: number = currentUid(),
): string {
  return join(tmpDir, `${SCRATCHPAD_ROOT_PREFIX}-${uid}`)
}

/**
 * Session scratchpad dir: <root>/<session-id>. Session ids are global UUIDs.
 * @param sessionId - owning session.
 * @param root - scratchpad root, defaults to scratchpadRoot().
 * @returns absolute scratchpad dir.
 */
export function scratchpadDirFor(sessionId: string, root?: string): string {
  return join(root ?? scratchpadRoot(), sessionId)
}
