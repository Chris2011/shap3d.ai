import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

// Builds the installable plugin folder dist/: plugin.js (src/ and openskp as one ES module, texts included),
// README, notices and a package.json that tells Shap3D.ai which file to start. Install it in Shap3D.ai via Plugins › Load plugin folder… › dist.

const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const openskpVersion = JSON.parse(readFileSync('node_modules/openskp/package.json', 'utf8')).version;

/** files that ship next to plugin.js: docs and the package manifest */
const packageFiles = (): Plugin => ({
  name: 'shap3d-plugin-package',
  generateBundle() {
    // every file of the package, listed in its package.json – so it can also be installed without the folder dialog
    const files = ['plugin.js'];
    const emit = (fileName: string, source: string | Uint8Array) => {
      files.push(fileName);
      this.emitFile({ type: 'asset', fileName, source });
    };
    emit('README.md', readFileSync('README.md'));
    emit('THIRD-PARTY-NOTICES.md', readFileSync('THIRD-PARTY-NOTICES.md'));
    const { name, version, description, license } = manifest;
    // every shap3d field (name, minAppVersion …) goes along – the built script is always plugin.js
    const shap3d = { ...manifest.shap3d, main: 'plugin.js' };
    emit(
      'package.json',
      JSON.stringify(
        { name, version, description, license, shap3d, bundled: { openskp: openskpVersion }, files: [...files, 'package.json'] },
        null,
        2,
      ) + '\n',
    );
  },
});

export default defineConfig({
  publicDir: false,
  plugins: [packageFiles()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    minify: false,
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: () => 'plugin.js' },
  },
});
