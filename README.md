# ChPlans

A personal planner: a locked weekly program, to-dos with work days and deadlines, and a week/month calendar that shows both. Plain HTML, CSS and JavaScript, no build step. Works on Windows and as a home-screen app on iPhone.

Live: https://ckatsambas.github.io/ChPlans/

## How it works
- **Weekly program**: fixed blocks (title, days, start/end, category, color) that repeat every week. Locked by default; press and hold the lock to edit.
- **To-dos**: title, explanation, priority, and a day to work on it and/or a deadline.
- **Calendar**: shows only. Each day lists its fixed blocks, then the number of tasks planned and deadlines due. Tap a count to open that day's list.
- **Sync**: Supabase (email + password). Works offline; changes upload when you're back online.

## Files
| File | What it does |
|---|---|
| `index.html` | App shell |
| `css/tokens.css` | Colors and fonts (ETW27 palette) |
| `css/app.css` | Layout, components, animation |
| `js/app.js` | Views and interactions |
| `js/store.js` | Local storage + Supabase sync |
| `js/dates.js` | Date helpers (weeks start Monday) |
| `js/config.js` | Supabase URL and publishable key |
| `sw.js` | Offline cache. Bump `VERSION` after changes |
| `supabase/setup.sql` | Tables and row-level security |

## Run locally
`npx serve .` (or any static server) and open the printed address.
