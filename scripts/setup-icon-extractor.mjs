// Installs the MO2 icon-extractor plugin and stages its CSV.
//
// Usage: node scripts/setup-icon-extractor.mjs [--pack <pack-id>]
import { cpSync, existsSync, mkdirSync } from "fs";
import { dirname, join } from "path";
import { GAMMA_DIR, REPO_ROOT, USADE_DIR, defaultPack } from "./lib/gamma-paths.mjs";

const packIdx = process.argv.indexOf("--pack");
const pack = packIdx !== -1 && process.argv[packIdx + 1] ? process.argv[packIdx + 1] : defaultPack();

// The MO2 icon-extractor plugin (PyQt6 port) lives in the USADE repo.
const pluginSource = join(USADE_DIR, "scripts", "extract-weapon-and-outfit-icons.py");
const pluginDest = join(GAMMA_DIR, "plugins", "extract-weapon-and-outfit-icons.py");

// The deployed plugin resolves repo_root = <plugin dir>\.. = <GAMMA>,
// then reads its CSV from repo_root\data\export_item_icons.csv — so the CSV must land there.
const csvSource = join(REPO_ROOT, "data", pack, "export_item_icons.csv");
const csvDest = join(GAMMA_DIR, "data", "export_item_icons.csv");

mkdirSync(dirname(pluginDest), { recursive: true });
cpSync(pluginSource, pluginDest);
console.log(`Done — copied ${pluginSource} to ${pluginDest}`);

// The CSV comes from the in-game "Export item icons" command. Until it has been
// imported, install the plugin alone: import-game-exports.mjs stages the CSV later.
if (!existsSync(csvSource)) {
  console.log(`Skipped CSV — ${csvSource} not found. Run "Export item icons" in game, then import-game-exports.mjs (it stages the CSV).`);
} else {
  mkdirSync(dirname(csvDest), { recursive: true });
  cpSync(csvSource, csvDest);
  console.log(`Done — copied ${csvSource} to ${csvDest}`);
}
