# Toronto Eagles — GTHL U10 A West Dashboard

A lightweight, mobile-friendly web dashboard hosted on your Windows PC that pulls live **U10 A West** standings and game results from **GTHL Canada (Agilex)** and automatically refreshes every night at **11:59 PM**.

## Features
- **Three-Tab Mobile Interface**
  - **Results**: All U10 A West completed results (grouped by date), with Toronto Eagles highlighted, Win/Loss/Tie badges, an **Eagles Only** toggle, a team dropdown filter, and LiveBarn video links when available.
  - **Upcoming**: Dedicated upcoming U10 A West schedule grouped by date, with an **Eagles Only** toggle and a team dropdown filter so you can view any team's upcoming games.
  - **Standings**: Full U10 A West standings table with Toronto Eagles highlighted and sortable columns (`GP`, `PTS`, `WIN%`, `GFA`, `GAA`, plus splits and streaks).
- **Daily 11:59 PM Auto-Refresh** + on-demand **Refresh** button in the top bar.
- **One-Tap Copy Summary** button formatted for pasting into WhatsApp, TeamSnap, or email.
- **Zero external npm dependencies** — runs directly on Node.js (`v20+`).

---

## Quick Start (Local PC)
Double-click **`start.bat`** (or run `npm start` in this folder), then open:
- `http://localhost:3000`

---

## Mobile Access Outside Your Home Wi-Fi (For Team Management)

Because the app runs on your PC, you can give coaches and managers a secure `https://` link that works on any phone over cellular data—without opening ports on your home router.

### Option A: Free Instant Link (Cloudflare Quick Tunnel — 1 minute setup)
1. Open PowerShell once and install `cloudflared`:
   ```powershell
   winget install --id Cloudflare.cloudflared
   ```
2. Double-click **`start-public.bat`**.
3. Copy the `https://....trycloudflare.com` URL printed in the window and text it to team management.

*(Note: A Quick Tunnel generates a new URL each time you restart `start-public.bat`. For a permanent bookmarkable link that never changes, use Option B below.)*

### Option B: Permanent Bookmarkable Link (Tailscale Funnel — Free)
1. Install [Tailscale](https://tailscale.com/download/windows) and sign in.
2. Enable **Funnel** in your Tailscale admin console.
3. Start the dashboard (`start.bat`), then run once in PowerShell:
   ```powershell
   tailscale funnel --bg 3000
   ```
4. Tailscale gives you a permanent HTTPS URL (e.g., `https://your-pc.tailXXXX.ts.net`) that coaches can **Add to Home Screen** on iPhone or Android like a native app.

---

## Manual Refresh from Command Line
To refresh the local cache (`data/cache.json`) at any time without opening the browser:
```powershell
npm run refresh
```
