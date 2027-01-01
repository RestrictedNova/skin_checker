# CS2 skin rarity checker

Check whether a Counter-Strike skin is rare from its float and pattern seed: low floats, blue gems, fade percentages, Fire & Ice, Doppler gems and other known patterns.

**Open it: https://restrictednova.github.io/skin_checker/**

Paste an inspect link, or pick a skin and type its float and seed. Skins you save stay in your browser.

## Checking your csgo_gc inventory

The "My offline inventory" panel grades every skin in your [csgo_gc](https://github.com/RestrictedNova/csgo_gc) inventory.

1. Start the game with csgo_gc.
2. Open the checker and click **Connect to csgo_gc**.

The default csgo_gc config already allows the page above. The checker only reads your inventory. It never changes it or sends it anywhere.

## Running it locally

The page loads its data with fetch, so double-clicking index.html won't work. Use a local web server:

    python -m http.server 8765

Then open http://localhost:8765. To connect to csgo_gc from there, add the address to `csgo_gc/config.txt`:

    "inventory_editor_origin"	"https://restrictednova.github.io http://localhost:8765"

Older csgo_gc versions accept only one address in that setting.

## Files

- `index.html`, `app.js`: the page
- `inspect.js`: decodes CS2 inspect links (paint index, seed, float)
- `data/skins.json`: every skin with its float range, def index and paint index
- `data/fade.json`: Fade, Amber Fade and Acid Fade percentages per seed
- `data/blue.json`: Case Hardened and Heat Treated blue and gold percentages per seed
- `data/patterns.json`: community tier lists (Marble Fade, Doppler, Gamma Doppler, gloves, special patterns)

Item fields line up with csgo_gc: defIndex is the weapon, attribute 6 the paint index, 7 the seed and 8 the wear.

## Licence

[GPL-3.0](LICENSE). The data comes from several community sources, listed with their licences in [THIRD_PARTY.md](THIRD_PARTY.md).

Not affiliated with Valve.
