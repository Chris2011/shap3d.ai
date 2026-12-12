<p align="center">
  <img src="docs/logo.svg" alt="Shap3D.ai" width="560">
</p>

<p align="center">
  <b>Easy 3D modeling in the browser or as a native desktop app – with a local AI copilot.</b><br>
  Sketch, push/pull, script and sculpt terrain – everything runs on your own machine.
</p>

<p align="center">
  pronounced <b>“shaped AI”</b> &nbsp;/ʃeɪpt eɪ aɪ/</sub>
</p>

<p align="center">
  <img alt="Vue 3" src="https://img.shields.io/badge/Vue-3.5-42b883">
  <img alt="three.js" src="https://img.shields.io/badge/three.js-r186-black">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6-3178c6">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-8-646cff">
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-4-38bdf8">
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-2-24c8db">
  <img alt="Local AI" src="https://img.shields.io/badge/AI-100%25%20local-5fd4e6">
  <a href="https://chris2011.github.io/shap3d.ai/"><img alt="Plugin portal" src="https://img.shields.io/badge/Plugin_portal-GitHub_Pages-8957e5"></a>
  <a href="LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/License-Apache%202.0-blue"></a>
</p>

![Shap3D.ai – house on a sculpted terrain](docs/screenshots/hero.png)

> **Inspired by SketchUp – not affiliated with it.** Shap3D.ai is an independent project written from scratch.
> Its push/pull workflow and the look of its interface are inspired by SketchUp, but it contains no SketchUp code
> or assets. See [Legal notice](docs/wiki/credits-and-legal.md#legal-notice).

## Highlights

- **Push/pull modeling** in the browser or as a [native desktop app](docs/wiki/getting-started.md#desktop-app-tauri) – faces, edges, groups, components, inference snapping and solid tools. [More features](docs/wiki/features.md)
- **AI that runs on your machine** – Ollama, LM Studio or LiteLLM write modeling scripts or generate meshes. No cloud, no API keys. [Local AI copilot](docs/wiki/ai.md)
- **Scriptable** – the `s3d` JavaScript API with 44 commands, 52 materials, code completion and an in-app reference. [Scripting](docs/wiki/scripting.md)
- **Terrain sculpting, polygon inspector and measuring aids** – brushes for landscapes, segment counts for round shapes, zoom-dependent rulers and grid. [Features](docs/wiki/features.md)
- **Command palette** – <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> finds every tool, command, material, scene and object. [Command palette](docs/wiki/features.md#command-palette)
- **Import from SketchUp, Blender, 3ds Max and more** – SKP, BLEND, FBX, DAE, OBJ, STL, glTF, 3MF, USD … and IFC with a plugin. [Importing](docs/wiki/import.md)
- **Plugins** – commands, tools, panels, script commands, file formats and whole workspaces, plus packages for OpenSCAD, IFC, LayOut sheets, a room planner, shader materials, procedural generation and a level editor. Browse and install them on the [**plugin portal**](https://chris2011.github.io/shap3d.ai/) or in _Plugins › Discover_. [Writing plugins](docs/wiki/plugins.md) · [Plugin packages](docs/wiki/plugin-packages.md)
- **Remote control** – REST API, Swagger UI and an MCP server for AI agents such as Claude Code. [Remote API](docs/wiki/remote-api.md)
- **Dark mode with a night scene** and the interface in English, German, French, Spanish or Arabic. [Languages](docs/wiki/languages.md)

## In pictures

<table>
  <tr>
    <td width="50%"><a href="docs/wiki/ai.md"><img src="docs/screenshots/night.png" alt="The local AI assistant builds a house from one sentence – in the night scene"></a><br><b>Local AI copilot</b> – one sentence, a model, the script behind it</td>
    <td width="50%"><a href="docs/wiki/features.md"><img src="docs/screenshots/place.png" alt="Munich's Marienplatz: real ground heights, the OpenStreetMap map and its buildings as blocks"></a><br><b>Add location</b> – real ground, map or satellite picture and the buildings of any place</td>
  </tr>
  <tr>
    <td><a href="plugins/noise"><img src="plugins/noise/docs/noise-hillcity.png" alt="A procedural hill town with streets, façades, trees and terrain"></a><br><b>Procedural generation</b> – terrain, nature, whole towns with façades</td>
    <td><a href="plugins/layout"><img src="plugins/layout/docs/layout.png" alt="A LayOut sheet with perspective, elevations and plan of a garden house and a title block"></a><br><b>Plan sheets</b> – live views, dimensions and a title block, printed as PDF</td>
  </tr>
  <tr>
    <td><a href="docs/wiki/scripting.md"><img src="docs/screenshots/scripts.png" alt="The script editor with the s3d API reference next to the model"></a><br><b>Scripting</b> – the <code>s3d</code> API with code completion and a reference</td>
    <td><a href="docs/wiki/features.md#command-palette"><img src="docs/screenshots/palette.png" alt="The command palette over a landscape, finding views"></a><br><b>Command palette</b> – every tool, command, material and object one search away</td>
  </tr>
</table>

## Quick start

Requirements: **Node.js 20.19+ or 22.12+** and a current Chromium, Firefox or Safari.

```bash
npm ci
npm run dev
```

Open <http://localhost:5173>. On the first start the welcome tour opens.

```bash
npm run build     # production build in dist/
npm run preview   # serve the build locally
```

Docker, the desktop app and more: [Getting started](docs/wiki/getting-started.md).

## Documentation

The details live in the [wiki](docs/wiki/README.md):

|                                                            |                                                                                      |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [Getting started](docs/wiki/getting-started.md)            | install, Docker, desktop app (Tauri)                                                 |
| [Features](docs/wiki/features.md)                          | modeling, terrain, polygon inspector, command palette, measuring, keyboard shortcuts |
| [Local AI copilot](docs/wiki/ai.md)                        | code and mesh models, connecting a local AI server                                   |
| [Scripting](docs/wiki/scripting.md)                        | script editor and the `s3d` API                                                      |
| [Importing](docs/wiki/import.md)                           | SketchUp, Blender, 3ds Max, BIM and other formats                                    |
| [Languages and translations](docs/wiki/languages.md)       | language switch, translation editor, language files                                  |
| [Remote control](docs/wiki/remote-api.md)                  | REST API, Swagger UI and MCP                                                         |
| [Writing plugins](docs/wiki/plugins.md)                    | plugin modules, the `context` API, built-in plugins                                  |
| [Plugin packages](docs/wiki/plugin-packages.md)            | OpenSCAD, IFC, LayOut, room planner, shader materials                                |
| [Plugin portal](https://chris2011.github.io/shap3d.ai/)    | every plugin of this repository and the community, with install buttons              |
| [Contributing](CONTRIBUTING.md)                            | where changes belong, code style, texts, versions, checks                            |
| [Development](docs/wiki/development.md)                    | linting, releases, project structure, screenshots                                    |
| [Credits and legal notice](docs/wiki/credits-and-legal.md) | third-party code and assets, trademarks                                              |

Changes are listed in the [CHANGELOG](CHANGELOG.md).

## Security

What can be attacked, what counts as code and how to report a problem: [SECURITY.md](SECURITY.md).

## License

Shap3D.ai is licensed under the **Apache License 2.0** – see [LICENSE](LICENSE) and [NOTICE](NOTICE).

Bundled third-party assets keep their own licenses (fonts: MgOpen license, reference people: CC0), as listed in [NOTICE](NOTICE) and under [Credits](docs/wiki/credits-and-legal.md#credits).
