# Fieldwork • Orienteering simulator

Two game frontends share the same world data and navigation map. The image editor and the Three.js game run in a current desktop browser. The Unity frontend is a set of scripts and resources for a Unity 6 URP project.

| Open | Purpose |
| --- | --- |
| [Fieldwork.html](Fieldwork.html) | Convert a raster map, correct the result, set a course and explore it |
| [PineRidge.html](PineRidge.html) | Play the original generated course with actual hills |
| [Hosting guide](deploy/README.md) | Serve both pages and an optional Unity Web build using HTTPS |

## Try an image

1. Download and open Fieldwork.html in desktop Chrome or Edge. It contains all runtime code. Use **Open map** or drop an image. Supported inputs include PNG, JPEG, WebP, browser-decodable images, single TIFF pages and the first page of a PDF. Use an unmarked, north-up map. The default Pine Ridge example has known scale and boulders.
2. **Crop area** by dragging a rectangle inside the map border to avoid titles, legends and margins. Cropping keeps the current metres per pixel and regenerates suggested controls. Undo restores the previous crop.
3. Enter the width of the cropped area **in metres**, or click **Measure two points**, click both ends of a known distance, enter its metres and click **Set scale**. A scale ratio by itself cannot determine ground distances without the image's print dimensions. Until calibrated a new upload uses one metre per working pixel.
4. Compare **Original** with **Detected**. Choose a terrain brush and drag to correct areas. Paint forest or another class over a false trail to remove it. Switch off automatic trails to trace paths yourself. Use **Boulder** to place rocks. Zoom with the wheel and hold Shift while dragging to pan. Undo reverses edits. A source colour estimate is available on hover over each brush.
5. Check every suggested marker. Drag a marker in **Pan** mode, or select **New course** and click start, then each control and finally the finish. Upload a clean map to avoid duplicate printed controls. The generator cannot identify forbidden areas reliably.
6. Select **Run 3D** to open Three.js next to the map. Click Start course inside the game. Use M to open the map, the wheel to zoom and drag to pan. Close 3D to return to the full editor. Editing invalidates the run.
7. **Export** downloads either a standalone Three.js HTML game, a Unity ZIP containing World.json and Map.png, or an editable .fieldwork session. Open the latter through Open map. Save before closing or switching maps. Sessions contain the entire resized sheet, including pixels outside the crop. HTML and Unity exports contain the cropped map. Only share maps you have rights to publish.

For Unity, extract both ZIP files into the project's Assets/Resources folder alongside TrailLit.mat. Keep the texture's original aspect ratio (Non Power of 2 set to None, max size at least 2048). The Unity map supports wheel or +/- zoom, dragging or WASD to pan and 0 to reset. See setup below.

### Accuracy and limits

- The conversion uses colour thresholds adjusted for paper and green ink, followed by dark-line thinning, dashed-line linking and manual corrections. Black fences, north lines or text can become trails. Symbols, building footprints, olive restricted areas and contour heights are not automatically reconstructed. Blue ink can represent marshes or lines. Check the classifications.
- The source is flattened on white and resized to at most 1600 px along the longer edge. Inputs are limited to 48 MB, with a 48 megapixel check on decoded bitmaps. Some TIFF encodings, encrypted PDFs and PDFs requiring external fonts may fail. Work on small map sections for best results.
- **Image-based worlds are flat.** Brown lines remain visible on the paper map. The separately generated Pine Ridge game uses its original elevation grid. Map-up is game north. There is no geographic registration or automatic LiDAR download.
- Both exports use the same metre coordinates, paths, trees, control points, boulders and land cells. Land row 0 is south. The six codes are forest, open, light green, dense, water and trail (0–5). Movement multipliers are 1, 1, 0.78, 0.48, 0.35 and 1. Water can be crossed. Trees are seeded with a capped sample budget and thin out on very large maps. Land cells are limited to 512 per side. Different renderers use their own meshes and lighting.
- Editor sessions store editable state and recompute detections on load. The ZIP and standalone HTML freeze the result for a particular version. No map data is sent to a server by the editor.

### Rebuild both web frontends

Use Node 22.13+ and Python with requirements.txt. Run these commands from the repository root.

```sh
npm --prefix web ci
npm --prefix web test
npm --prefix web run studio
python -m unittest discover -s tools
python tools/build.py --out generated-demo --html PineRidge.html
```

The studio command rebuilds the preview bundle and embeds the game in Fieldwork.html. The last command builds the separate Pine Ridge demo without changing your imported Unity resources. For optional browser checks install the Python playwright package and Chromium, then run `python web/test-studio.py`. Set CHROMIUM to a specific browser executable if desired.

## Pine Ridge
A first-person orienteering prototype for a desktop browser and Unity 6. The supplied 320 × 320 m forest is original. Its four numbered controls are on boulders and the double circle is a trail junction. Terrain and contours come from one grid with 2.5 m contour spacing. The map stays north up and hides the player.

## Play the standalone preview
Open PineRidge.html in a desktop browser supporting WebGL 2. The file is self-contained. Click Start course. Use WASD to move, Shift to run, drag to look or turn with the left/right arrows. M shows the map. F punches the next flag within 5 metres. R restarts. The compass bearing increases clockwise from north. The time includes map reading.

The preview uses Three.js. Unity and the preview use the same positions, landforms and course, with different meshes, lighting, speed and camera handling.

## Use in Unity
1. Create a fresh Unity 6 Universal 3D (URP) project. Use the Input System package with Active Input Handling set to Input System Package (New) or Both.
2. Copy the contents of the supplied Assets folder into the project's Assets folder. Use an empty 3D scene, optionally with a main camera and a directional light. No prefab setup is required. Explore creates the runtime scene on entering Play Mode.
3. Press Play and click to capture the mouse. Move the mouse to turn. Esc releases it and pauses. Close the map with M to move and punch. The fifth control is the finish.
4. For Web, install Unity Web Build Support, save and add the scene to a Web build profile, then use Build And Run. Compilation and Web export still need verification on a machine with Unity installed.

## Generate a map
Use Python 3.11 or newer from the directory containing this file. The default destination overwrites the generated World.json and Map.png. Keep both files together.

```sh
python -m pip install -r requirements.txt
python -m unittest discover -s tools
python tools/build.py --html PineRidge.html
python tools/build.py my-map.ocd --out imported --html imported.html
```

Replace my-map.ocd with your authorized OCAD 9 file. Inspect imported.html, then copy imported/World.json and imported/Map.png into Unity's Assets/Resources to use that course. Large maps may require cropping beforehand for browser performance. The browser preview is embedded at build time. After changing web/preview.js run npm ci and npm run build inside web, then regenerate the HTML with Python. The bundled Three.js license appears in the HTML and web/THREE-LICENSE.txt.

## Import limits
- Only OCAD 9 point, line and area geometry is imported. Hidden symbols are filtered after computing bounds. Styles approximate a subset of older ISOM symbols. Text, original courses and page furniture are omitted. Inspect custom symbol IDs before using a new map.
- Coordinates are in local metres. The lower left of the imported geometry is (0,0), x points right and z up the map. Compass north follows map up. Geographic projection and magnetic rotation are not applied. The area extends over the full rectangular bounds.
- OCAD contours alone do not supply ground heights. Imported scenes are flat by default even though their map displays contours. To supply terrain, add --heights ground.npy with a prealigned rectangular NumPy array of finite metre heights, 2–512 samples along each axis. Row zero is the southern edge and the last row the northern edge. Columns run west to east. Edge samples lie on the exact bounds. Check alignment before navigation.
- Trails, rocks, trees and flags are modelled in 3D. Vegetation areas affect tree placement. Other features such as streams and buildings can appear only on the map. Tree positions and test courses are generated. Inspect route feasibility before using a new course.
- No third-party orienteering map files are bundled. Confirm reuse rights before publishing any imported map.
