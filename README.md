# JellyMoon

Kleines 3D-Spiel im Browser: Sammle als Gelee-Alien 10 Energiekristalle, überquere die wachsende Gelee-Brücke und erreiche das Portal, bevor der Schlinger dich erwischt.

## Starten
```
npm install
npm run dev
```

WASD laufen · Maus umsehen · Leertaste springen · Shift rennen · Esc Pause · M Ton

Handy: links ziehen laufen (weit ziehen = rennen) · rechts ziehen umsehen · Pfeiltaste springen. Nur im Querformat spielbar.

## Werkzeuge
| Befehl | Zweck |
|---|---|
| `npm run build` / `npm run preview` | Produktions-Build / ansehen |
| `npm run assets` | CC0-Assets von Poly Haven neu laden |
| `npm run bake` | Figur, Wesen, Pflanzen, Lavafelsen neu modellieren (`tools/bake.mjs`) |
| `npm run test:play` | Automatischer Spieltest (Dev-Server mit `--port 5199`) |
| `sh tools/mobile-assets.sh` | Kleinere Texturen für Handys erzeugen |
| `node tools/touchtest.mjs <URL>` | Test der Touch-Steuerung |
| `node tools/adapttest.mjs <URL>` | Test der Grafik-Automatik (Ziel: mindestens 50 FPS) |
| `sh tools/deploy.sh` | Auf GitHub Pages veröffentlichen |

## Aufbau
`height.ts` Gelände, Physik, Navigation · `materials.ts` Gel- und Pflanzen-Shader · `alien.ts` Rig und Animation · `stalker.ts` Verfolger mit Bein-IK · `objects.ts` Brücke, Kristalle, Portal · `post.ts` Nebel, Bloom, Farbkorrektur · `main.ts` Spiellogik

## Lizenzen
HDRI `qwantani_night_puresky`, Texturen `moon_01`, `moon_dusted_05`, `dark_rock`, Modelle `moon_rock_02–07`, `rock_face_01`: [Poly Haven](https://polyhaven.com), CC0. Schrift Anybody: SIL OFL. Ton: im Code erzeugt.
