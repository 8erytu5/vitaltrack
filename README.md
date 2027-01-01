# VitalTrack — Personal Health, Training & Fat-Loss PWA

A zero-build, 100% free, local-first Progressive Web App designed for your **82 kg → 67 kg** cut, with a **12-week 3x/week commercial gym + cardio regimen**, editable **meal plan & macro tracking**, **Xiaomi smart scale** sync, and **Garmin watch** steps/calories integration.

## Running Locally

From this folder, start the included lightweight static server using Ruby (built into macOS):

```bash
ruby scripts/serve.rb 8765
```

Then open `http://localhost:8765` in your browser.

## Accessing on Your Phone (Free)

Because VitalTrack has zero build steps, you can host it for free in under 60 seconds:
1. **Netlify Drop**: Drag and drop this `vitaltrack/` folder onto [app.netlify.com/drop](https://app.netlify.com/drop) — you get an instant HTTPS URL.
2. **GitHub Pages / Cloudflare Pages**: Push this folder to a free repo and enable Pages.
3. **Install as an App**:
   - **iPhone (Safari)**: Open the URL → Tap **Share** → **Add to Home Screen**.
   - **Android (Chrome)**: Open the URL → Tap **Install App** (or Menu → **Add to Home Screen**).

## Syncing Your Devices

### Xiaomi Smart Scale
- **Web Bluetooth (Android Chrome / Desktop Chrome & Edge)**: Go to **Sync** → **Connect via Bluetooth**, step onto your scale barefoot, and weight (+ estimated body fat % via bio-impedance) saves automatically.
- **iOS / Zepp Life / Mi Fitness Export**: Export your body data CSV from Zepp Life or Mi Fitness, then go to **Sync** → **Import Zepp Life CSV / JSON**.

### Garmin Watch (Steps & Calories Burned)
- **Garmin Connect CSV**: Export your daily steps/calories CSV from Garmin Connect and import it in **Sync** → **Import Garmin CSV / JSON**.
- **Automated Python Pull**:
  ```bash
  pip install garminconnect
  python3 scripts/garmin_sync.py --days 14
  ```
  Then import the generated `garmin-export.json` in the **Sync** tab.
