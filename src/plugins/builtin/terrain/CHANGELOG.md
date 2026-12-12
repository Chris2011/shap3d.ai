# Changelog – Terrain

## [1.23.0] – Unreleased · after Shap3D.ai 0.17.1

### Added

- **Add location by address**: type an address – „Marienplatz, München; 500m“ – instead of latitude and longitude; it is looked up with OpenStreetMap's Nominatim (one request, the address is sent there), and the place found is named when the ground has come.
- **Scripts**: `s3d.terrainAt('address', { size, name })`.

## [1.22.1] – 2026-12-12

### Fixed

- Ground heights and pictures of a place: a tile the server drops is asked for up to twice more instead of failing the whole place.

## [1.22.0] – 2026-12-12

### Added

- **Buildings of the place** (context menu of a terrain made with Add location): the buildings on its square from OpenStreetMap (© OpenStreetMap contributors, ODbL) as simple blocks – each outline pushed up to its height tag, else 3 m a level, else 6 m, standing on the ground with its foot sunk in. One group of groups, named like the buildings. Buildings across the terrain's edge and those made of several outlines are left out. Needs the internet; the square's bounds are sent to the Overpass API.
- **Scripts**: `s3d.terrainBuildings(terrain)`.

## [1.21.0] – 2026-12-11

### Added

- **Satellite picture / map of the place** (context menu of a terrain made with Add location): the satellite picture (Sentinel-2 cloudless 2016 by EOX, CC BY 4.0, about 10 m a pixel) or the OpenStreetMap map (© OpenStreetMap contributors, ODbL) of its square, laid on from above. The source is named when it has come. Needs the internet; the place's tiles are fetched from those servers.
- **Scripts**: `s3d.terrainMap(terrain, 'photo' | 'map')`.

## [1.20.0] – 2026-12-11

### Added

- **Add location** (command palette): type a latitude and longitude as copied from a map, and the size of the square – the ground there comes in as a terrain from the open Terrain Tiles (Mapzen, AWS Open Data: SRTM, Copernicus DEM and national surveys), its centre on the origin, north along green, the model's latitude set for the sun. The terrain keeps where it is on earth. Needs the internet; the place's coordinates are sent to the tile server.
- **Scripts**: `s3d.terrainAt(lat, lon, { size, name })`.

## [1.19.0] – 2026-12-11

### Added

- **Aerial photo / material onto terrain** (context menu of a terrain): a picture file is laid on from straight above, stretched over the whole terrain; a picture selected together with the terrain lies where it lies over it, cut in as an area of the site plan, and is hidden; any other thing selected with it gives its material to the ground. One undo step – the ground's own layers come back with auto texture in its settings.
- **Scripts**: `s3d.terrainPhoto(terrain, source)`.

## [1.18.0] – 2026-12-11

### Added

- **Plan from above** (context menu of a terrain, also in the command palette): the terrain from straight above, parallel, as a plan – the same entry goes back to the view before.
- **Fly around** (context menu of a terrain): the camera flies round and round it; the seconds for a round are typed. A click stays where it is, Esc goes back to the view before.
- **Scripts**: `s3d.terrainView(terrain, { view: 'top' | 'around', angle })`.

## [1.17.0] – 2026-12-11 · after Shap3D.ai 0.16.1

### Added

- **Scatter brush** (context menu of a terrain): paint simple trees over it – or the groups and components selected with it – turned and sized a little at random, thinning out towards the brush's rim; Shift wipes them away. The brush's radius and the distance between things are typed (`5; 4`). Nothing stands under water or beyond the terrain's boundary. They are kept in a group beside the terrain, can be painted on later, and stay on the ground when that changes.
- **Scripts**: `s3d.terrainScatter(terrain, group | [groups] | null, { at, radius, spacing, seed })`.

## [1.16.0] – 2026-12-11 · after Shap3D.ai 0.16.1

### Added

- **Slope brush** (sculpt window, key 7): drag a line from one height to another – it shows the slope in percent – and paint: the ground comes to slope evenly between the two. Shift and drag gives another line.
- **Fence** (sculpt window, key 8): lines drawn on the ground that no brush reaches across; edges selected together with the terrain when it is opened are a fence too. The brush can ignore it, and it can be taken down.
- **Scripts**: `s3d.terrainSlope(terrain, from, to, { width, side, fence })`.

## [1.15.0] – 2026-12-10 · after Shap3D.ai 0.16.1

### Added

- **Refine brush** (sculpt window, key 6): the grid gets twice as fine only where you paint, so details cost faces only there. The ground keeps its shape; all terrain tools work on it, and _Add detail_ makes the rest fine too. For terrains of up to 120 cells per side.
- **Scripts**: `s3d.terrainRefine(terrain, { at, radius })` refines around a point.

## [1.14.0] – 2026-12-10 · after Shap3D.ai 0.16.1

### Added

- **Embed site plan** (context menu with a terrain and faces, edges or a group over it selected): the plan's faces become areas of the ground in their own materials, with a hard edge around each, and its loose edges lines on it. They are kept with the terrain – sculpting, stamping and bounding keep them – and _Remove site plan_ takes them out. A length typed right after joins the plan's corners that lie closer together.
- **Scripts**: `s3d.terrainEmbed(terrain, group | null, { join })`.

## [1.13.0] – 2026-12-10 · after Shap3D.ai 0.16.1

### Added

- **Make plateau** (context menu of a selected terrain): two clicks span a rectangle, level at the height of the ground under the first one, with a slope beside it. Height and slope are typed into the measurements box (`1; 2`), before or right after.
- **Vary at random** (context menu of a selected terrain): the ground moves up and down at random. How far and how far apart its bumps are is typed (`0.5; 5`); every Enter is a new try, still one undo step.
- **Scripts**: `s3d.terrainPlateau(terrain, corner, opposite, { height, side, mode })` and `s3d.terrainQuake(terrain, amount, { size, seed })`.

## [1.12.0] – 2026-12-10 · after Shap3D.ai 0.16.0

### Added

- **Build road** (context menu with a terrain and the edges of a path selected): the ground is graded along the path – level across the road, evened out along it, and sloping back to its own height beside it – and a roadway with a kerb lies on it, its bends rounded. Width and slope are typed into the measurements box right after (`6; 2`), as often as wanted, still one undo step. A road crossing another takes its height from it.
- **Scripts**: `s3d.terrainRoad(terrain, [p1, p2, …], { width, side, material, name })`.

## [1.11.0] – 2026-12-10 · after Shap3D.ai 0.16.0

### Added

- **Bound terrain to outline** (context menu with a terrain and a closed loop of edges, faces or a group selected): the terrain, its water and its side walls end at the outline seen from above; loops inside it become holes, islands in them ground again. Draped lines end there too. The heights beyond stay with the terrain: _Remove boundary_ makes it whole again, and sculpting shows the cells inside.
- **Scripts**: `s3d.terrainMask(terrain, [p1, p2, …] | [[p1, …], …] | group | null)`.

## [1.10.0] – 2026-12-09 · after Shap3D.ai 0.16.0

### Added

- **Terrain from selection** (replaces _Terrain from mesh_): groups, faces, contour lines – also a group of them, as a DXF brings – and several together become one terrain; with nothing selected, the guide points do. Two terrains become one.
- **Grid size**: typed into the measurements box right after making a terrain, as often as wanted, still one undo step; _Change grid size…_ on a terrain does the same.
- **Point clouds**: _Import…_ opens `.xyz` and `.pts` files as a terrain, moved to the origin.
- **Scripts**: `s3d.terrainFromPoints(points, { cell, skirt, name })`.

### Changed

- A terrain made from lines or a mesh stands on its lowest point: a site 500 m above sea level no longer gets a block down to 0.

### Fixed

- Terrain from a big mesh failed with "Maximum call stack size exceeded", and opening the context menu on one was slow.
- _Raise / lower exactly_ and _Flip edges_ no longer work on a stale terrain after an undo.

## [1.9.0] – 2026-12-09 · after Shap3D.ai 0.16.0

### Added

- **Terrain from mesh** (context menu of one group or of selected faces): any mesh – an imported site, a scan, a TIN from a DXF – is sampled from above onto a height grid over its outline; where several faces lie over a point, the top one counts, walls are left out. The result is a terrain that can be sculpted, stamped, raised, draped and flipped; the mesh is hidden in the same undo step.
- **Scripts**: `s3d.terrainFromMesh(group, { cell, skirt, name })`.

## [1.8.0] – 2026-12-09 · after Shap3D.ai 0.16.0

### Added

- **Flip edges** (as SketchUp's Sandbox _Flip Edge_; context menu of a selected terrain): each cell of the terrain is two triangles – the cell under the pointer shows its diagonal in red and the other one in green, and a click turns it, so a saddle becomes a ridge or a valley. Turned cells are kept with the terrain; sculpting, stamping, raising and draping follow them, adding detail keeps their shape. One undo step per click, Esc ends.
- **Scripts**: `s3d.terrainFlip(terrain, point | [p1, p2, …])`.

## [1.7.0] – 2026-12-08 · Shap3D.ai 0.16.0

### Added

- **Add detail** (as SketchUp's Sandbox _Add Detail_; context menu of a selected terrain): the terrain gets twice the cells on each side, up to 240 – the new points lie on the old triangles, so its shape stays exactly the same, but the brush, stamping, raising and draping work finer. One undo step.
- **Scripts**: `s3d.terrainRefine(terrain)`.

## [1.6.0] – 2026-12-08 · Shap3D.ai 0.16.0

### Added

- **Raise / lower exactly** (as SketchUp's Sandbox _Smoove_ with a typed value; context menu of a selected terrain): asks for a radius, then every click on the terrain asks how far to move the ground there – the point by exactly that amount, the ground around it in a smooth bell out to the radius. A ring shows the radius on the ground; one undo step per click, Esc ends.
- **Scripts**: `s3d.terrainRaise(terrain, point, amount, { radius })`.

### Fixed

- Flat terrains are built in a fraction of the time: a new flat terrain, or applying the sculpting of a mostly flat one, took several seconds before (all flat triangles are now merged at once).

## [1.5.0] – 2026-12-08 · Shap3D.ai 0.16.0

### Added

- **Drape onto terrain** (as SketchUp's Sandbox _Drape_; context menu with a terrain and edges selected): the edges are laid onto the terrain as new edges – seen from above where they are, cut at every triangle so a path, a plot border or a road follows the ground. Parts beside the terrain are left out; the selected edges stay.
- **Scripts**: `s3d.terrainDrape(terrain, [[p1, p2, …], …])` returns the draped lines.

## [1.4.0] – 2026-12-08 · Shap3D.ai 0.16.0

### Added

- **Stamp into terrain** (as SketchUp's Sandbox _Stamp_, with Landshape's transitions; context menu with a terrain and a group or face selected): the footprint – the group's faces lying flat at its bottom, else its outline seen from above – is pressed flat into the terrain at its bottom, and around it the terrain goes back to its own height over a typed width: _slope_ as a straight embankment, _smooth_ eased in and out. 0 gives a hard edge. One undo step; the terrain stays sculptable.
- **Scripts**: `s3d.terrainStamp(terrain, groupOrOutline, { offset, mode: 'flare' | 'blend', height })`.

## [1.3.0] – 2026-12-07 · Shap3D.ai 0.16.0

### Added

- **Terrain from contour lines** (as SketchUp's Sandbox _From Contours_; context menu of selected edges, or the command palette): edges at different heights – contour lines from a survey, an import, drawn by hand – are triangulated (Delaunay) and laid onto a height grid over their outline, standing where the lines are. The lines stay; the terrain can be sculpted further with the brush. Slopes show earth, no rock by height.
- **Scripts**: `s3d.terrainFromContours([[p1, p2, …], …], { cell, skirt, name })`.

## [1.2.0]

### Changed

- The terrain window is split into parts (new terrain, brush, surfaces, extras) with the session limits in `useTerrainSession` – it looks and works as before. The values of the surface and water sliders now follow while dragging.
- An icon of its own in the plugin manager.

### Security

- Texts from language files no longer run as markup in the panel: only simple emphasis stays.

### Added

- The height grid is a data format of the app (`terrain.grid`, version 1): other plugins read and write it through the plugin API, and hear when a terrain was sculpted.

## [1.1.0] – 2026-10-20 · Shap3D.ai 0.6.0

### Added

- All texts in English, German, French, Spanish and Arabic.

## [1.0.0] – 2026-10-19 · Shap3D.ai 0.5.0

### Added

- The terrain editor moved from the core into a built-in plugin: the terrain tool with its floating window, the context-menu entries _Edit terrain_ and _Terrain from face_, the command and `s3d.terrain()`.
- Terrains in a model stay intact while the plugin is off; they can be sculpted again once it is on.
