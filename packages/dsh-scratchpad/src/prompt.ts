// System-prompt material for dsh-scratchpad's per-session scratchpad.
//
// Difference from pi-scratchpad: the scratchpad directory is written as an
// absolute path, not `$PI_SCRATCHPAD_DIR`. dsh cannot rewrite tool arguments,
// so a variable would only work in shell calls; an absolute path works in read,
// write, edit and bash alike.

/**
 * Build the byte-exact block appended to the system prompt for one session.
 * @param scratchDir - absolute session scratchpad directory.
 * @returns the block, always starting with a blank separator line.
 */
export function buildPromptAppend(scratchDir: string): string {
  return '\n\n' + RULES_TEXT.split('<SCRATCH_DIR>').join(scratchDir)
}

/**
 * Rules text aimed at the model for the per-session scratchpad.
 */
export const RULES_TEXT = `# Scratchpad

\`<SCRATCH_DIR>\` is this session's workspace for the artifacts it produces and reuses but that do not belong in the project — scripts, temporary files, intermediate results, debug output. Put any script longer than a one-liner, or one you may run more than once, in a file there instead of inline (heredoc, \`python -c\`, long command lines): when it needs a tweak, edit the file and run it again rather than rewriting it from scratch. Use it instead of \`/tmp\` or the working directory. It already exists and is session-specific; it does not carry over to later sessions. It is also exported to shell calls as \`$DSH_SCRATCHPAD_DIR\`; in other tools write the absolute path. Only use \`/tmp\` if the user explicitly asks.`
