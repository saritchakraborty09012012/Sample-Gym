# Second Attached Video — Analysis

Original: `refs/source_videos/second_attached_video_original.mp4` (supplied as `Video-17866.mp4`).
Probe: H.264 720×1280, 30 fps, 905 video frames, 30.292 s, AAC, 4,023,220 bytes.
Frames: `refs/technique_video/frames_30fps/` (905). Contact sheet: `contact_sheets/sheet_1fps_6x5.jpg`.

## What it shows (from inspected contact sheet)
- 0–4 s: title "Real Tokyo in Blender. Guess how long it took." over a pre-rendered dense Tokyo cityscape.
- 4–14 s: a web map (road-map style, looks like a standard consumer tile map) with a dark floating "Generate Real City" panel; user selects/draws an area and the panel shows settings (e.g., building height, roads, "Generate city" button).
- 14–21.6 s: Blender UI; geometry tiles pop into the viewport in a spiral/fill pattern with a timer overlay ("1.9s … 19.9s", 7,500–22,500 tiles) and a modal/panel.
- 21.6 s: "21.6 seconds. Shibuya, 198k tiles, street-level, no API key." over an oblique low-poly/textured city render.
- Closing cards: "CONCEPT Studio" and "One plugin, nine programs. No API key. Blender, SketchUp, Unreal Engine, Cinema 4D, Maya, 3ds Max, Unity, Rhino, Houdini. Comment CONCEPT".

## Findings
1. The video is a promotional ad for a third-party city-generator plugin by "CONCEPT Studio"; it does not show licence terms, price, data source or legality of the tile source in the inspected frames.
2. The map shown resembles consumer web mapping tiles; generating mesh from such tiles may conflict with mapping-provider terms. No licence or permission evidence is present.
3. **Not used in this project.** No add-on was downloaded, installed or purchased. No Google Maps / Google 3D / Street View data was extracted or traced.
4. City geometry strategy: OpenStreetMap data under ODbL (with attribution), optional open elevation, procedural infill, and manual modelling of the hero block. See D-004.
