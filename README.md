# Pine Ridge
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
