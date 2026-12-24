# Squirrel View, the game

A game about a red squirrel in an autumn oak wood, with the camera close behind her. Climb any tree in a wood 33 metres across, leap from one to the next, and carry eight acorns home to the hollow. A hawk works this wood, and it can take you three times before you stay down.

![She sits up on her limb, the hollow behind her](docs/portrait.jpg)

![Leaping towards the next oak, both forepaws out](docs/leap.jpg)

It is made from the code of [Squirrel View](https://github.com/Zambrini/squirrel-view-opus-5-6) by Zambrini, a 30-second film built with Python and Blender. The oaks, leaves, moss, furred paws, hawk, sounds, lens and sunlight are the film's own, baked down to run live in a browser. The film looks through her eyes and never shows her, so the rest of the squirrel was made for the game.

## Play

You need a desktop browser with WebGL 2 and a reasonably strong graphics card. There is nothing to install and no build step:

    git clone https://github.com/nickdemari/squirrel-view-game
    cd squirrel-view-game
    python3 -m http.server 8000 --bind 127.0.0.1 --directory game

Then open http://127.0.0.1:8000.

| | |
|---|---|
| W A S D | Run and climb. Run straight at a tree to go up it, or past it to slip round |
| Mouse, or left and right arrows | Look and steer: she runs where you look |
| Hold right-click and move the mouse | Look round her while she keeps her course |
| Shift | Sprint |
| Space | Leap. A ring marks the branch or trunk you would land on; with no ring she just jumps |
| E | Pick up, go in, go out |
| Q | Smell for acorns, or for home when you carry one |
| P or Escape | Pause |

When the jays scream, get under a fern, hold still, or leap at the last moment.

## What is here

- `game/`: the game. Plain JavaScript and WebGL 2, no libraries. See [game/README.md](game/README.md) for how it works and how to rebuild its data.
- `src/` and `make.sh`: the film's source, unchanged, which the game's data is baked from. See [FILM.md](FILM.md), the film's own README.

## Privacy

The game sends nothing anywhere. It loads two typefaces from Google Fonts, and keeps your settings and best time in your own browser.

## Licence

[MIT](LICENSE). The film is by Zambrini; the game is a derivative under the same licence.
