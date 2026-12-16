<div align="center">

<img src="icons/icon-512.png" alt="slyr" width="120">

# slyr

A library of nearly 300 browser games that run instantly, with no downloads, installs or accounts.

[Website](https://slyr.pages.dev/) · [Mirror](https://kalakaritzu.github.io/slyr/) · [Discord](https://discord.gg/m3xdMUfa4Z)

![Games](https://img.shields.io/badge/games-299-111113?style=flat-square)
![Hosted](https://img.shields.io/badge/hosted%20on%20slyr-220%2B-111113?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Cloudflare%20Pages-111113?style=flat-square)
[![Discord](https://img.shields.io/badge/discord-join-5865F2?style=flat-square&logo=discord&logoColor=white)](https://discord.gg/m3xdMUfa4Z)

</div>

## Overview

slyr collects web ports of PC, console and mobile games in one place. Browse the library, search by name or
keyword, filter by category, and start a game in the same tab. It works on Chromebooks, Windows, macOS, Linux
and phones, and it can be installed as an app from the browser.

Featured titles include Mario Kart Wii, Geometry Dash, Subnautica, Minion Rush, Pixel Gun 3D, Garfield Kart,
Nidhogg, The Battle Cats, Quake, Half-Life, Minecraft, Hollow Knight, Stardew Valley, Balatro, Cuphead, ULTRAKILL,
Five Nights at Freddy's, Sonic and Undertale.

<table>
  <tr>
    <td><a href="https://slyr.pages.dev/ports/mariokartwii/"><img src="thumbs/mariokartwii.jpg" alt="Mario Kart Wii" width="260"></a></td>
    <td><a href="https://slyr.pages.dev/ports/geometrydash/"><img src="thumbs/geometrydash.jpg" alt="Geometry Dash" width="260"></a></td>
    <td><a href="https://slyr.pages.dev/ports/subnautica/"><img src="thumbs/subnautica.jpg" alt="Subnautica" width="260"></a></td>
  </tr>
  <tr>
    <td><a href="https://slyr.pages.dev/ports/minionrush/"><img src="thumbs/minionrush.jpg" alt="Minion Rush" width="260"></a></td>
    <td><a href="https://slyr.pages.dev/ports/pixelgun3d/"><img src="thumbs/pixelgun3d.jpg" alt="Pixel Gun 3D" width="260"></a></td>
    <td><a href="https://slyr.pages.dev/ports/garfieldkart/"><img src="thumbs/garfieldkart.jpg" alt="Garfield Kart" width="260"></a></td>
  </tr>
</table>

## Features

- **Search and categories.** Results update as you type and match names, abbreviations and keywords. Categories
  include Horror, Action, Shooter, Simulation, Platformer, Multiplayer, Strategy and RPG.
- **Hosted on slyr.** Most games are served from slyr itself rather than linking out to third-party sites, so
  they keep working when another site goes down or is blocked.
- **Separate saves.** Each game keeps its own storage, so progress in one game never overwrites another.
- **Installable.** slyr can be added to a Chromebook shelf, desktop or phone home screen as a standalone app.
- **Built-in proxy.** Other websites can be opened from inside slyr.

## Architecture

slyr is a static site deployed on Cloudflare Pages, with a mirror on GitHub Pages. There is no application
server or database.

Most games are hosted from other people's GitHub repositories. Each game has a folder under `ports/` holding a
small page and a service worker. The service worker serves every file the game requests from that game's
repository, pinned to a specific commit. All of these workers are generated from one template, which handles:

- files split into numbered parts, Git LFS pointers, and games shipped as a release archive
- large downloads, which are streamed and resumed when the connection drops
- cross-origin isolation headers for games that need `SharedArrayBuffer`
- a fallback host for when the primary one cannot be reached
- small patches to paths and loader settings, applied without forking the game

| Path | Purpose |
|---|---|
| `index.html` | Front end: start menu, library, search, proxy and credits |
| `ports/<game>/` | One folder per hosted game |
| `thumbs/` | Library artwork (924×520) |
| `functions/` | Cloudflare Pages Functions for the relay and proxy |
| `px/` | Proxy service worker and transport |
| `manifest.webmanifest`, `icons/` | App manifest and icons |

## Running locally

```bash
git clone https://github.com/kalakaritzu/slyr
cd slyr
python -m http.server 8000
```

Then open http://localhost:8000. Games still load from GitHub. The relay and proxy use Pages Functions, so test
those with `npx wrangler pages dev .`.

## Community and support

Join the [slyr Discord](https://discord.gg/m3xdMUfa4Z) to request games, report broken ones, hear about new
additions and talk with other players. Bug reports are also welcome as GitHub issues. Please include the game's
name, your browser and device, and any error shown on screen.

## Credits

slyr is maintained by [kalakaritzu](https://github.com/kalakaritzu) and [Down1oads](https://github.com/Down1oads).

All games are the property of their developers and publishers. The web ports belong to the people who made them,
who are credited in each port's own repository. slyr does not claim ownership of any game. It gathers existing
ports into a single library.
