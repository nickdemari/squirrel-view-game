# Squirrel View, the game

A game made from the film in this repository, with the camera close behind the squirrel. Carry eight acorns home to the hollow before the hawk has caught you three times.

Almost everything on screen comes from the film's own code: the oaks, leaves, moss, ferns, mushrooms, acorns, furred forelimbs, hawk, sounds, lens, sun and tone curve. Her head, body, hind legs and tail are the game's own. There are no libraries and no build step.

## Play

Serve this folder over HTTP and open it in a desktop browser with WebGL 2:

    python3 -m http.server 8000 --directory game

## How it works

- `js/gl.js`, `js/render.js`, `js/shaders.js`: a small WebGL 2 renderer. The film's 100° fisheye is applied per vertex, so no resolution is lost.
- `js/world.js`: draws the wood from instance tables, with levels of detail chosen every frame. Close to her, every tree gets bark with real relief, borrowed from the two old oaks, and the dressed ground is repeated all through the wood.
- `js/wood.js`: every stem and branch within reach, recovered from the tree meshes as centre lines and radii, in a grid for quick look-ups.
- `js/surfaces.js`, `js/squirrel.js`: one distance field to run on, balance on thin branches, aimed leaps, the camera behind her, and paws set on the exact relief.
- `js/figure.js`, `js/pose.js`: the whole squirrel. Her shape is sculpted in code from soft solids at load, meshed and covered with about 100,000 combed hairs; her spine, legs, ears and tail are posed every frame from how she moves.
- `js/paw.js`, `js/body.js`: the film's forelimbs, and the back and tail seen through her own eyes inside the hollow's scenes.
- `js/game.js`: acorns, hoard, hollow and hawk.
- `assets/`: baked data, about 53 MB.

## Rebuild the assets

Run steps 1 to 4 of `../make.sh` first, so that `../build` exists. Then, with `B` a scratch folder and `PY` the same Python:

    blender -b --factory-startup -P bake/layout.py -- $B
    $PY bake/geometry.py $B
    blender -b --factory-startup -P bake/light.py -- $B sun 0 24
    blender -b --factory-startup -P bake/light.py -- $B sky 0 16
    blender -b --factory-startup -P bake/light.py -- $B probes play 384
    blender -b --factory-startup -P bake/light.py -- $B probes wide 192
    blender -b --factory-startup -P bake/light.py -- $B den
    blender -b --factory-startup -P bake/light.py -- $B pano 8192 48
    $PY bake/textures.py assets
    $PY bake/sounds.py assets/snd
    $PY bake/pack.py $B assets

`node bake/check/leap.mjs` runs the squirrel's body without a picture and checks that every leap lands where the ring promised, that she keeps her balance on every branch, that fifteen minutes of random running never lose the surface, that steering matches the picture, and that the camera never enters wood or soil.

MIT License, like the film.
