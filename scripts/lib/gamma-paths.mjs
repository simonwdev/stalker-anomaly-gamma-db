/**
 * The one home for machine-specific paths and the default pack used by scripts/.
 * Every other script imports from here rather than hard-coding a drive path or
 * a pack ID.
 *
 * Override per machine with environment variables:
 *   GAMMA_DIR    the MO2 folder of the GAMMA install (holds mods\, overwrite\, profiles\)
 *   ANOMALY_DIR  the Anomaly install GAMMA runs on (defaults to <GAMMA_DIR>\..\anomaly)
 *   USADE_DIR    the Universal-Stalker-Anomaly-Data-Export checkout (defaults to a
 *                sibling of this repo)
 *
 * Run directly to print the resolved paths as JSON (link-mo2-mod.ps1 reads its
 * defaults this way):
 *   node scripts/lib/gamma-paths.mjs
 */
import { readFileSync } from "fs";
import { join, resolve } from "path";
import { fileURLToPath } from "url";

export const REPO_ROOT = resolve(import.meta.dirname, "..", "..");

export const GAMMA_DIR = process.env.GAMMA_DIR || "C:\\games\\gamma0.9.5.1\\GAMMA";
export const MODS_DIR = join(GAMMA_DIR, "mods");
export const OVERWRITE_DIR = join(GAMMA_DIR, "overwrite");

export const ANOMALY_DIR = process.env.ANOMALY_DIR || resolve(GAMMA_DIR, "..", "anomaly");
// Base-game configs extracted from the .db archives by Anomaly's tools\db_unpacker.
export const ANOMALY_UNPACKED_DIR = join(ANOMALY_DIR, "tools", "_unpacked");

export const USADE_DIR = process.env.USADE_DIR || resolve(REPO_ROOT, "..", "Universal-Stalker-Anomaly-Data-Export");

// The pack the site loads first: the top-level `default` in packs.json. Scripts
// fall back to it when --pack is omitted, so registering a new pack retargets them.
export function defaultPack() {
  const packsPath = join(REPO_ROOT, "site", "public", "data", "packs.json");
  return JSON.parse(readFileSync(packsPath, "utf-8")).default;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify({
    gammaDir: GAMMA_DIR,
    modsDir: MODS_DIR,
    overwriteDir: OVERWRITE_DIR,
    anomalyDir: ANOMALY_DIR,
    anomalyUnpackedDir: ANOMALY_UNPACKED_DIR,
    usadeDir: USADE_DIR,
    defaultPack: defaultPack(),
  }, null, 2));
}
