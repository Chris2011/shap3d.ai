# Third-party software in this plugin package

## occt-import-js and Open CASCADE Technology

- Package: `occt-import-js` (npm), files `occt-import-js.js` and `occt-import-js.wasm`, unmodified
- Project: occt-import-js by Viktor Kovacs – https://github.com/kovacsv/occt-import-js
- It is Open CASCADE Technology (OCCT) compiled to WebAssembly – https://dev.opencascade.org
- License: GNU Lesser General Public License, version 2.1 (LGPL-2.1) – https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html; OCCT under LGPL-2.1 with the Open CASCADE exception

The source code is available at https://github.com/kovacsv/occt-import-js (and OCCT at https://github.com/Open-Cascade-SAS/OCCT); the files in this package are the ones published on npm, version listed under `bundled` in the package's `package.json`. They stay separate files: you may replace them with your own build of the library under the same names.

The plugin's own code (`plugin.js`) is licensed under Apache-2.0 and is a separate work that only loads occt-import-js at run time.
