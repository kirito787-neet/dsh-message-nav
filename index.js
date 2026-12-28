/**
 * dsh-message-nav — Host half.
 *
 * The feature itself lives in the browser half (`./client`, declared through
 * package.json `dsh.client.platform: "web"`). This Node module only gives the
 * Loader a valid Cordis plugin row to mount so `dsh-client-modules` scans the
 * package and ships its client bundle to the Web GUI.
 */

/** Stable Cordis plugin name (also referenced by cordis.patch.yml). */
export const name = 'dsh-message-nav';

/** The host half registers no services. */
export function apply() {}
