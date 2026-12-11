// Copies USADE's gamedata/ into MO2's overwrite folder. Superseded by
// link-mo2-mod.ps1, which links the checkout as a mod so edits are live.
import { cpSync } from "fs";
import { join } from "path";
import { OVERWRITE_DIR, USADE_DIR } from "./lib/gamma-paths.mjs";

const destination = join(OVERWRITE_DIR, "gamedata");
const source = join(USADE_DIR, "gamedata");

cpSync(source, destination, { recursive: true });

console.log(`Done — copied ${source} to ${destination}`);
