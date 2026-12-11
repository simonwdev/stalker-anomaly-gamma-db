import { cpSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { OVERWRITE_DIR } from './lib/gamma-paths.mjs';

const src = join(import.meta.dirname, 'zzz_gamma_map_entities.script');
const dest = join(OVERWRITE_DIR, 'gamedata', 'scripts', 'zzz_gamma_map_entities.script');

mkdirSync(dirname(dest), { recursive: true });
cpSync(src, dest);
console.log(`Copied to ${dest}`);
