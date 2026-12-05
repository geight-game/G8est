# G8est

A ranking site where people pick their eight favourite games (霸姬 fills the centre of the 3x3) and the combined lists produce the leaderboard.

Inspired by [my9games.net](https://my9games.net/en) (shareable 3x3 picks) and [stash.games](https://stash.games/) (big game database).

## How it works

- **Rankings**: every list awards 8 points to slot 1 down to 1 point for slot 8. Games are ordered by total points.
- **My Top 8**: click a box to pick a game from the popup, reorder with the arrows. Games not in the catalog can be added on the spot.
- **Share**: download a 3x3 PNG, or copy a link that carries your list in the URL hash (no server needed).

## Prototype limits

- Static site, no backend. Your list lives in `localStorage`, so it only affects the leaderboard in your own browser.
- `data/games.js` holds the G-EIGHT exhibitor games of 2022–2026 (708 titles), built by `tools/build_catalog.py` from the public exhibitor posts on geight.io. There is one entry per game: a game shown in several years keeps its newest post (title, developer, booth, key visual, intro) and `years` lists every year it was shown. Posts of the same year stay separate unless their titles match exactly, so an all-ages and an 18+ edition are two entries. Rated games are hidden unless "顯示 18+" is ticked. Every game starts at 0 points: there are no shared votes yet. To refresh it, run `python3 tools/build_catalog.py` (behind a TLS-intercepting proxy, set `SSL_CERT_FILE` to its CA bundle).
- **Steam account link** (`api/steam/`, PHP): visitors sign in through Steam OpenID. The server verifies the sign-in with Steam, reads the profile (name, avatar) with the Steam Web API and stores it in SQLite. Reading the wishlist is optional and needs the visitor's consent. Scoring does not use it yet: the plan is that only lists from linked accounts count. The settings and the database live outside `public_html` (see `deploy/g8est-private/config.example.php`). See the Steam 說明文件 for setup.

## Run it

No build step. Open `index.html`, or serve the folder:

```sh
python3 -m http.server 8000
```

## Deploy

`.github/workflows/pages.yml` publishes the repo root to GitHub Pages on every push to `main`. Enable it once under Settings → Pages → Source: GitHub Actions.

## Next steps

1. Backend (Supabase, Cloudflare D1 or similar) so submissions from everyone feed one real leaderboard.
2. Run `tools/build_catalog.py` on a schedule (for example in the deploy workflow) instead of by hand.
3. Accounts or at least one-list-per-device protection against vote stuffing.
4. Period filters (all time, this year) and per-genre leaderboards.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `styles.css` | Styling |
| `app.js` | Rankings, editor, sharing, image export |
| `data/games.js` | G-EIGHT 2022–2026 exhibitor game catalog (generated) |
| `tools/build_catalog.py` | Rebuilds `data/games.js` from geight.io (not deployed) |
| `api/steam/*.php` | Steam sign-in, account data, wishlist consent, sign-out / delete |
| `../../deploy/g8est-private/config.example.php` | Server settings template (Steam API key, database path) |
