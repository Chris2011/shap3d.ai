# Changelog – IFC (BIM) plugin

## [1.2.0] – Shap3D.ai 0.41.0

### Added

- **Export as IFC 2x3** (_Export › IFC 2x3_), for programs that do not read IFC4. Classes IFC 2x3 lacks become their more general one (a pump an `IfcFlowMovingDevice`) with the class as object type; closed groups become breps, so that volumes can be taken off.

### Fixed

- **Spaces** (`IfcSpace`) are imported with their bodies, hidden by their tag as before. Empty ones were left out until now.
- Furniture and other elements inside a space are visible after the import; the hidden tag of the space hid them too.
- Elements of a general class with a more specific type, as IFC 2x3 files have them (`IfcFlowTerminal` of an `IfcSanitaryTerminalType`), keep that type on export.

## [1.1.0] – Shap3D.ai 0.40.0

### Added

- **An imported model is exported at its place**: the coordinates of its file and its place on the map (`IfcMapConversion`, `IfcProjectedCRS`) are kept. Until now every export lay at the origin and did not fit the other models of the building.
- **Further files of a building line up** with the one imported first (up to 2 km apart, on the same map) instead of each being centred.
- **Properties can be edited** in the _IFC properties_ panel: change, add and remove them – text, number, yes/no, length, area or volume. New ones go into the standard set of the class (`Pset_WallCommon` …) unless you name another.
- **`s3d.ifc(group, { class, properties … })`** sets the class, attributes and properties of a group in scripts.
- **Type objects are read** (`IfcWallType`, `IfcDoorStyle` …): the panel shows the type of an element with its property sets and quantities. An element without a material of its own takes its type's – Revit often says it only there.
- **The export writes the types back**, with their GlobalIds, property sets and quantities.
- **Elements that place the same geometry come in as copies of one component** (`IfcMappedItem`): edit one chair and all of them follow. Each copy keeps its own IFC data – GlobalId, class, property sets –, which the panel shows and edits for that copy alone.
- **Copies share their geometry in the IFC export** (`IfcMappedItem`): a chair placed 100 times is written once, so the file is much smaller and other programs see that the parts are the same. Mirrored or stretched copies keep geometry of their own.

### Fixed

- Colours are exported as they are seen. Until now they came out much too dark.
- Mirrored groups are no longer exported inside out.

### Changed

- The IFC panel has a tile in the right-hand bar.
- IFC files are read in a worker and their faces are made in another (`meshes.prepareAll` of the app, where it has it), so a big file does not stop the app. web-ifc is only in memory while a file is read.
- The built package's `package.json` keeps every `shap3d` field (its display name `shap3d.name`, `minAppVersion` …) – for the plugin catalog and the app's version check.
- An icon of its own in the plugin manager.

## [1.0.0] – 2026-10-25 · Shap3D.ai 0.9.0

### Added

- A plugin package of its own (`plugins/ifc`, built with `vite build`, installed via _Plugins › Load plugin folder…_). web-ifc ships in the package (`web-ifc-api.js`, `web-ifc.wasm`) and is loaded on the first import – it is not part of the app. Linting, formatting and type checks run from the package (`npm run lint`, `format`, `typecheck`), with its own `lint-staged` configuration; `npm run i18n` checks the texts. `dist/package.json` lists the package's files.
- Import of `.ifc` files (IFC 2x3, IFC 4, IFC 4.3) with [web-ifc](https://github.com/ThatOpen/engine_web-ifc) as WebAssembly – in the browser, the desktop app and a static deployment, without a converter.
- The spatial structure (project › site › building › storey) and aggregated elements become nested groups; every element is its own group, tagged with its IFC class. Spaces, spatial zones and openings start hidden.
- IFC class, GlobalId, predefined type, object type, description, material name, property sets and quantities are kept on the group (saved with the model). Lengths, areas and volumes are converted from the file's units to metres.
- Materials named after the IFC material, one per colour.
- Export of the whole model as IFC4 (_Export › IFC4_): spatial structure from classified groups (or a default site/building/storey), elements in their IFC class (unknown classes as `IfcBuildingElementProxy`), triangulated geometry with surface styles, `IfcMaterial`, property sets, quantities and tags as presentation layers. GlobalIds of imported elements are written back.
- The _IFC properties_ panel (right-click › _IFC properties…_): shows the IFC data of the selected group, sets or removes its class (the class becomes its tag) and edits predefined type, object type and material.
- Texts in English, German, French, Spanish and Arabic.
