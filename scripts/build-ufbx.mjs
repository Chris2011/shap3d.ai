// Builds src/plugins/builtin/imports/ufbx/ufbx.wasm from ufbx.c (ufbx v0.25.0, MIT) and glue.c with Zig's C compiler.
// The wasm is kept in the repo, so this only runs when ufbx or the glue change:
//   node scripts/build-ufbx.mjs <path to zig.exe>   (or ZIG=<path> node scripts/build-ufbx.mjs)
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const zig = process.argv[2] ?? process.env.ZIG ?? 'zig';
const folder = fileURLToPath(new URL('../src/plugins/builtin/imports/ufbx/', import.meta.url));
execFileSync(
  zig,
  [
    'cc',
    '-target',
    'wasm32-wasi',
    '-mexec-model=reactor',
    '-Os',
    '-Wl,--strip-all',
    '-DUFBX_NO_STDIO',
    '-Wl,--export-dynamic',
    '-o',
    'ufbx.wasm',
    'ufbx.c',
    'glue.c',
  ],
  { cwd: folder, stdio: 'inherit' },
);
console.log(`ufbx.wasm: ${Math.round(statSync(`${folder}ufbx.wasm`).size / 1024)} KB`);
