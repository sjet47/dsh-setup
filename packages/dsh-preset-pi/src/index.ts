/**
 * Bundle identity for the pi-flavoured agent preset.
 *
 * The package carries no runtime code: `cordis.patch.yml` inserts one
 * `@deepseek-ai/dsh-agent-preset` declaration, and the Loader mounts the tools
 * named there per Agent. This constant lets tests and tooling assert which
 * preset id the bundle installs without parsing the YAML by hand.
 */
export const PRESET_ID = 'pi'

/** Display name offered in the preset picker; keep in step with `cordis.patch.yml`. */
export const PRESET_NAME = 'Pi'
