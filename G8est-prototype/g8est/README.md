# G8est

A ranking site where people pick their eight favourite games (the G-EIGHT 2026 key visual fills the centre, or a picture the player uploads) and share them as an image.

Inspired by [my9games.net](https://my9games.net/en) (shareable 3x3 picks) and [stash.games](https://stash.games/) (big game database).

## How it works

- **Landing page**: shown before the app on each visit (solid colour for now, `--landing-bg` in `styles.css`), with the title text and the 用 Steam 登入 button; a small 不登入繼續 link in the top-right corner skips it for the rest of the tab session. A Steam sign-in, or arriving signed in, goes straight to 我的G8est; share links skip the landing page.
- **Game list (遊戲列表)**: every game in catalog order (newest year first, then booth). There is no ranking and no score.
- **My Top 8**: click a box to pick a game from the popup, reorder with the arrows. Games not in the catalog can be added on the spot.
- **Share**: download the picture as a JPEG of at most 1 MB, or copy a link that carries your list in the URL hash (no server needed).
  Facebook, X, LINE and Threads share that link; Instagram gets the picture. Link previews use the fixed card `assets/og.jpg` (1200x630) set in the `og:` tags of `index.html`, because the list after `#` never reaches the server.

## Prototype limits

- Static site; the only server part is the Steam link. Your list lives in `localStorage` in your own browser.
- `data/games.js` holds the G-EIGHT exhibitor games of 2022–2026 (708 titles), built by `tools/build_catalog.py` from the public exhibitor posts on geight.io. There is one entry per game: a game shown in several years keeps its newest post (title, developer, booth, key visual, intro) and `years` lists every year it was shown. Posts of the same year stay separate unless their titles match exactly, so an all-ages and an 18+ edition are two entries. Rated games are hidden by default: the game list shows them only when the 分級遊戲 zone is picked, and the picker only when searching. To refresh it, run `python3 tools/build_catalog.py` (behind a TLS-intercepting proxy, set `SSL_CERT_FILE` to its CA bundle).
- **Steam account link** (`api/steam/`, PHP): visitors sign in through Steam OpenID. The server verifies the sign-in with Steam, reads the profile (name, avatar) with the Steam Web API and stores it in SQLite. The wishlist is read on every sign-in (Steam only returns it when it is public) and kept on the server; the page does not show it. Nothing else uses the link yet. The settings (including the Steam Web API key) and the database live outside `public_html`: the deploy workflow writes `config.php` from the `STEAM_API_KEY` secret (template: `deploy/g8est-private/config.example.php`).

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
| `app.js` | Game list, editor, sharing, image export |
| `data/games.js` | G-EIGHT 2022–2026 exhibitor game catalog (generated) |
| `tools/build_catalog.py` | Rebuilds `data/games.js` from geight.io (not deployed) |
| `api/steam/*.php` | Steam sign-in, account data, sign-out / delete |
| `../../deploy/g8est-private/config.example.php` | Server settings template (Steam API key, database path) |
