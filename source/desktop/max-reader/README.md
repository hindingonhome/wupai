# Blender MAX reader

The Windows and Linux editions invoke this standalone reader in a separate local Blender process. It reads compatible meshes, UVs, source transforms and supported materials using the Import Autodesk MAX extension. The resulting GLB carries the original MAX coordinate values where physical units are unknown. Scenes depending on live modifiers, external render proxies or unsupported plugins may provide partial geometry.

The files in `io_scene_max/` come from Sebastian Schrand and the upstream contributors, version 1.9.4. The extension and `convert_max.py` are distributed under GNU GPL version 3 or later. See the source headers and extension manifest for authorship and licensing. `COPYING.txt` contains GPL version 3. The upstream repository's separate `io_scene_max/LICENSE` is included verbatim. The ZIP includes all source needed for this separate worker. Users may run it with another compatible Blender installation. No activation or download is performed by Wupai.

[Blender Extensions listing](https://extensions.blender.org/add-ons/io-scene-max/) · [Exact upstream source](https://github.com/nrgsille76/io_scene_max/tree/6030f28430de432cf34354fc62c189d64e271e99)
