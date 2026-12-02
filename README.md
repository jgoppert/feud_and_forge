# Feud & Forge

**[Play Feud & Forge](https://jgoppert.github.io/feud_and_forge/)**

Build a lordship and command its army in a 3D real-time strategy game set in the Neckar Valley around 1200. Start a solo skirmish or share a link for a browser-hosted duel.

## Play

- Send laborers to hamlets for silver and to timber stands for wood. Build manors to add muster capacity and bring collection sites closer to your base.
- Research **Armory** at a muster yard to unlock crossbows and siege yards. Research **Estate accounts** at a manor to unlock stables and mounted retinues.
- Use spears against cavalry, crossbows from high ground, where they shoot farther and hit harder, and covered rams against buildings. Close ranks protect the front from ranged attacks. Ridges can block arrows and line of sight. Use the ford and bridges to maneuver.
- Bring down the rival keep to win. Use **Match → Export replay** to save a match and **Open replay** to watch it again.

### Controls

| Action | Input |
| --- | --- |
| Select troops | Left-click, drag a selection box, or shift-click to add a unit |
| Move, attack, or gather | Right-click the ground, an enemy, or a resource site |
| Attack-move, formation, halt | A, F, S |
| Pan, rotate, zoom | Arrow keys or middle drag, Q/E, mouse wheel |
| Follow one company at close range | Select it and press I or choose Inspect |
| Select control group | 1–9 to recall, Ctrl+1–9 to assign |
| Center on your keep | Space |

On touch screens, drag to pan, pinch to zoom, tap to select, and use the order buttons before tapping the map.

### Audio

Music and sound start after you interact with the game. Open **Match → Audio settings** to adjust music and effects independently or mute both. The game saves your settings in your browser.

### Multiplayer

Open **Match** to browse public rooms. Choose **Host a duel** to list a room or turn off **Show in the public room list** and share the invitation directly. Keep the host tab open while playing. A challenger who reloads can reclaim their seat in the same tab.

The host browser runs the authoritative FMU. WebRTC carries the challenger’s orders and the host’s filtered snapshots. Both browsers include the engine for solo games and replay. Public relays provide discovery and signaling. Deployments can set `VITE_ICE_ENDPOINT` to an HTTPS endpoint serving short-lived TURN credentials as `{ "iceServers": [...] }` for players on restrictive networks.

## Run locally

Use Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

`npm test` runs the simulation tests. `npm run build -- --base=./` builds the static site in `dist/`.

The gameplay rules and terrain live in [Modelica](models/FeudForge.mo). Rumoca builds the stateful FMI 3.0 Co-Simulation model for the browser, and Three.js renders the battlefield. To rebuild the engine, install Rumoca 0.10.4 or newer, a WASI C toolchain, a native C compiler, and Python 3, then run `npm run build:model`. Use `RUMOCA`, `WASI_CC`, `NATIVE_CC`, or `PYTHON` to select commands.

[Download the FMU](public/FeudForge.fmu) for an FMI importer. It includes an x86-64 Linux binary and generated C sources. Start at time zero and step by 0.125 seconds. The first step initializes the board. Set `westOrder` and `eastOrder` before each following step and read `state` afterward. Each order array contains the order code, X, Z, target, item, the 24 seat-local selection flags, and one reserved zero. Send a zero array for a seat with no order. The `terrain` output contains a 31 × 21 height grid at 4 m spacing with X varying fastest. [Order codes and state layout](src/simulation.js).

## Setting

The two playable lordships are fictional. The landscape draws on the fortified river settlements of the medieval Neckar, and the conflict takes inspiration from the siege of Weinsberg in 1140 and the regional fighting over river crossings. [Weibertreu Museum](https://www.weinsberg.de/freizeit-und-kultur/museen-und-ausstellungen/weibertreumuseum/) · [Heilbronn City Archive](https://stadtarchiv.heilbronn.de/fileadmin/daten/stadtarchiv/online-publikationen/heilbronnica5/online-publikationen-16-qf20-05-knauer-lauffen.pdf)

## License

The original code and artwork are available under [Apache 2.0](LICENSE). Bundled [Quaternius models](public/models/README.md) and [OpenGameArt audio](public/audio/CREDITS.txt) retain their CC0 dedication. See [NOTICE](NOTICE) and the [third-party licenses](public/licenses/) for other bundled components.
