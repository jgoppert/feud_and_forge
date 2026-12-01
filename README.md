# Feud & Forge

**[Play Feud & Forge](https://jgoppert.github.io/feud_and_forge/)**

Build a lordship and command its army in a 3D real-time strategy game set in the Neckar Valley around 1200. Start a solo skirmish or share a link for a browser-hosted duel.

## Play

- Send laborers to hamlets for silver and to timber stands for wood. Build manors to add muster capacity and bring collection sites closer to your base.
- Research **Armory** at a muster yard to unlock crossbows and siege yards. Research **Estate accounts** at a manor to unlock stables and mounted retinues.
- Use spears against cavalry, crossbows from stand-off range, and covered rams against buildings. Close ranks protect the front from ranged attacks. Use the ford and bridges to maneuver.
- Bring down the rival keep to win. Use **Match → Export replay** to save a match and **Open replay** to watch it again.

### Controls

| Action | Input |
| --- | --- |
| Select troops | Left-click, drag a selection box, or shift-click to add a unit |
| Move, attack, or gather | Right-click the ground, an enemy, or a resource site |
| Attack-move, formation, halt | A, F, S |
| Pan, rotate, zoom | Arrow keys or middle drag, Q/E, mouse wheel |
| Select control group | 1–9 to recall, Ctrl+1–9 to assign |
| Center on your keep | Space |

On touch screens, drag to pan, tap to select, and use the order buttons before tapping the map.

### Multiplayer

Choose **Match → Host a duel** and send the invitation to a friend. Keep the host tab open while playing. The match runs in the host browser. WebRTC carries orders and state between players, and public relays handle connection discovery.

## Run locally

Use Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

`npm test` runs the simulation tests. `npm run build -- --base=./` builds the static site in `dist/`.

The gameplay rules live in [Modelica](models/FeudForge.mo) and run in WebAssembly compiled with Rumoca. Three.js renders the battlefield. To rebuild the engine, install Rumoca 0.10.4 or newer and a WASI C toolchain, then run `npm run build:model`. Set `RUMOCA` or `WASI_CC` if either command has a different name.

## Setting

The two playable lordships are fictional. The landscape draws on the fortified river settlements of the medieval Neckar, and the conflict takes inspiration from the siege of Weinsberg in 1140 and the regional fighting over river crossings. [Weibertreu Museum](https://www.weinsberg.de/freizeit-und-kultur/museen-und-ausstellungen/weibertreumuseum/) · [Heilbronn City Archive](https://stadtarchiv.heilbronn.de/fileadmin/daten/stadtarchiv/online-publikationen/heilbronnica5/online-publikationen-16-qf20-05-knauer-lauffen.pdf)

## License

The original code and procedural artwork are available under [Apache 2.0](LICENSE). See [NOTICE](NOTICE) and the [third-party licenses](public/licenses/) for bundled components.
