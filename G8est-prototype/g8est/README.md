# G8est

A ranking site where people pick their eight favourite games (霸姬 fills the centre of the 3x3) and the combined lists produce the leaderboard.

Inspired by [my9games.net](https://my9games.net/en) (shareable 3x3 picks) and [stash.games](https://stash.games/) (big game database).

## How it works

- **Rankings**: every list awards 8 points to slot 1 down to 1 point for slot 8. Games are ordered by total points.
- **My Top 8**: click a box to pick a game from the popup, reorder with the arrows. Games not in the catalog can be added on the spot.
- **Share**: download a 3x3 PNG, or copy a link that carries your list in the URL hash (no server needed).

## Prototype limits

- Static site, no backend. Your list lives in `localStorage`, so it only affects the leaderboard in your own browser.
- `data/games.js` holds the G-EIGHT 2026 exhibitor games (250 titles), read from the public 2026 exhibitor posts on geight.io: Chinese and English titles, developer, booth, the post link (opened from the ranking) and the key visual URL (linked straight from geight.io). Rated (HH-) games are hidden unless "顯示 18+" is ticked. Every game starts at 0 points: there are no shared votes yet.
- No cover art yet. Tiles are generated gradients.

## Run it

No build step. Open `index.html`, or serve the folder:

```sh
python3 -m http.server 8000
```

## Deploy

`.github/workflows/pages.yml` publishes the repo root to GitHub Pages on every push to `main`. Enable it once under Settings → Pages → Source: GitHub Actions.

## Next steps

1. Backend (Supabase, Cloudflare D1 or similar) so submissions from everyone feed one real leaderboard.
2. Regenerate `data/games.js` from the geight.io REST API (categories 602 / 609) automatically instead of by hand.
3. Accounts or at least one-list-per-device protection against vote stuffing.
4. Period filters (all time, this year) and per-genre leaderboards.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `styles.css` | Styling |
| `app.js` | Rankings, editor, sharing, image export |
| `data/games.js` | G-EIGHT 2026 exhibitor game catalog |
