# Traffic Dodge

**Status: Finished (v1.1, December 2026).** Playable on desktop and phones, installable, plays offline.

An endless top-down scooter dash. Ride a delivery scooter up a busy street, weaving past cars, vans and cones, grabbing parcels and skidding through puddles. The street speeds up as the day goes from morning to afternoon, sunset and night. One bump ends the ride, unless you've picked up a helmet.

**Play:** https://zach-shirley.github.io/traffic-dodge/ · also in the [Foundry Arcade](https://foundry-arcade.vercel.app)

![Traffic Dodge: the delivery scooter riding past a van and cars, with a parcel ahead](docs/screenshot.png)

## How to play

- Steer left and right with the arrow keys or A/D. On a phone, hold the left or right side of the screen, or the arrow buttons.
- Dodge cars, vans and cones. One bump ends the ride. A helmet ⛑️ saves you from one bump.
- Parcels are +25. Riding right past a car in the next lane is a close shave: +10. Your score is metres ridden plus those bonuses.
- Five parcels fill the turbo. Space, ↑ or the ⚡ button fires it: for 2.6 seconds you go half as fast again and knock cars and cones flying. Use it for distance, or save it for when you're boxed in.
- Puddles make the scooter slide for a moment.
- Every row of traffic leaves at least one lane open, so there is always a way through.
- P or Esc pauses. Enter rides again after a bump. Your best score and farthest ride are saved on this device.

## Run it locally

```
npm install
npm run dev        # http://127.0.0.1:5511
npm test
npm run build      # base "/"
BASE_PATH=/play/traffic-dodge/ npm run build   # or: npx vite build --base=/play/traffic-dodge/
```

On Git Bash for Windows, set `MSYS_NO_PATHCONV=1` before passing `BASE_PATH`. When previewing a base-path build, pass the same `BASE_PATH` to `vite preview`.

## How it works

Vite and TypeScript with no runtime dependencies, drawn on a 2D canvas. `src/engine.ts` holds the rules apart from the drawing: steering (quick, slippery in puddles), rising speed, spawning, collisions, helmets and close shaves. Every row of traffic leaves a "safe lane" open. The safe lane only drifts one lane at a time, and both lanes stay open during the drift, so rows that slide into each other still leave a way through. Rows sit further apart as the speed rises, so there's time to change lanes. On screen, the street and houses take a time-of-day tint, street lamps and the scooter's headlight glow at night, and traffic is drawn on top with only a light tint so it stays easy to see. All music and sound effects are synthesised in code with Web Audio (`src/audio.ts`): an original synth-pop loop whose tempo follows your speed, and parcel blips that climb a scale. The live site is built and published to GitHub Pages by `.github/workflows/pages.yml` (tests, then a build with base path `/traffic-dodge/`). `build/pwa-plugin.ts` writes a service worker that precaches the build relative to its own scope.

## Verification

- `npm test` (7 tests): across 8 seeds and 150 seconds each, no slice of the road ever has all four lanes blocked; a bot rider that plans its lane changes survives the full three minutes on at least 7 of 8 seeds and passes 5 km on all of them; riding straight up the middle crashes; speed rises and caps; parcels score, a helmet saves exactly one bump; puddles make steering slippery; the scooter stays on the road.
- Headless Chromium (Playwright): how-to, menu, riding and night at 1280×720, 390×844 and 844×390 (arrow buttons appear on touch screens); a 25-second ride steered with real arrow-key presses (1,140 m, 9 parcels); pause holds the ride; a crash shows the end screen (Space can't press a button, Enter rides again); touch steering on a phone; best score saved. No console errors.
- A separate AI agent play-tested the live site in a browser (menu and toggles, a real ride, helmet save, parcels, puddles, pause, end screen, saved best, night riding, touch steering on phone portrait and landscape) and found no blocking bugs. Its one fix is in v1.1: a close shave used to need you almost touching a car, so a normal pass in the next lane never scored. Now it does.
- Not tested: real phones and how the music sounds on phone speakers.

## Known limitations

- Best scores are stored per device (localStorage). There's no online leaderboard.
- In landscape on a phone, the road is drawn smaller so enough of the street ahead fits on screen.

## Story

Part of Foundry's Arcade Classics set: quick, original takes on well-known genres for the Foundry Arcade, a hub of browser games aimed at roughly 11 to 13 year olds. Endless dodge-the-traffic games are a familiar idea. Traffic Dodge's own pieces are the delivery scooter and parcels, the helmet save, close shaves, the morning-to-night ride and the music that speeds up with you.

## AI assistance and Zach's role

Claude Code (Anthropic) wrote the code, art, synthesised audio and tests. Zach Shirley chose to build a quick set of original genre games for his arcade, set the rules for originality and publication, and owns the project.

## Attribution

- No third-party assets. Fonts come from the visitor's own system.

## License

All rights reserved; source is public to read.
