# Cinder Wake

Top-down TypeScript space shooter. Strafe with WASD or the left stick, aim with the pointer, and hold fire. Tri-shot, ion shell, and afterburn drop in the ash. Every fourth wave the Ash Warden closes the gate.

Scores stay in this browser.

## Play

The GitHub Actions workflow builds the game, plays a short round (strafe left, strafe right, fire), then publishes it to GitHub Pages.

After the first green run the game is at:

https://t91a60.github.io/cinder-wake/

Run it again any time from the **Actions** tab with **Play** → **Run workflow**.

## Local

```bash
npm install
npx playwright install chromium
npm run dev
```

Open http://127.0.0.1:8080/

```bash
npm run typecheck
PAGES_BASE=/cinder-wake/ npm run build
PAGES_BASE=/cinder-wake/ npm run preview
PLAY_URL=http://127.0.0.1:8080/cinder-wake/ npm run play
```
