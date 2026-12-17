# Ridgelines

Turn any place on Earth into a line poster. Move the map until a mountain sits in the frame, and the page draws its real terrain.

**[Open the app](https://ridgelines.coldlabs.app/)**

![Six posters: Mount Fuji, Madeira, the Matterhorn, Serra da Estrela, Mount Everest and Mount Kilimanjaro](images/posters.png)

## What you can do

- **Frame a place.** The frame stays still and the map moves under it. Zoom to choose a width from 6 to 160 km, or search 634 mountains by name.
- **Switch the main view.** Work on the map, or make the poster large and keep the map small beside the controls. Add `?view=poster` before the `#` in a link to open it that way. `?view=full` shows only the poster. To write a link by hand, use `#lat,lon,km,rotation,tilt,lines,height,smoothing,fade`, for example `#35.36,138.73,34,0,60,76,100,15,30`.
- **Choose the view.** Rotation, tilt, number of lines, height and smoothing. The edges can be a square, a circle or a hexagon, and fade out.
- **Style it.** Eight starting styles, your own colours or gradients (with a position for each colour), and lines coloured by altitude. Each text block has its own font, size and colour.
- **Keep it.** Save a 3200 x 4000 PNG or an SVG, or copy a link that reopens the same poster.

![The app, with the map and frame on the left and the poster and its controls on the right](images/app.png)

## How it works

There is no server. The browser reads the terrain straight from public files.

1. [GEM-15](https://developers.google.com/earth-engine/datasets/catalog/projects_climate-and-sustainability_assets_gem-15_v1_1) is a 15 m elevation model published by Google as one cloud-optimized GeoTIFF per 1-degree cell. The page works out which cells touch the frame and reads only the blocks it needs, usually a few MB in total.
2. GEM-15 has holes on steep ground, and no files for most of China and Russia. The page fills those from [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), which are coarser but cover the world, and shifts them to meet the GEM-15 heights around the hole. Land with only coarser data is tinted on the map.
3. Each line is a slice across the frame, drawn from back to front. Each one hides what is behind it.

`docs/terrain.js` reads and joins the terrain, `docs/poster.js` draws it, `docs/fast.js` draws the on-screen preview with WebGL, `docs/style.js` holds the styles, `docs/link.js` packs the links, and `docs/controls.js` and `docs/app.js` are the page.

## Run it

```bash
python3 -m http.server -d docs
```

There is nothing to build or install.

## Limits

- Sharp summits come out lower than they are. The Matterhorn reaches about 4,300 m here, not 4,478 m. "Highest point" on a poster is the highest value in the data, not a survey height.
- Heights are stretched for effect. Flat places are drawn flat on purpose.
- The SVG hides lines by covering them, so a pen plotter would also draw the hidden parts.

## Credit and licences

The code is [MIT](LICENSE). If you share a poster, keep its credit line or put the credit next to it.

| What | Source | Licence |
|---|---|---|
| Terrain | GEM-15 v1.1. This dataset is produced by Google. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Terrain in the holes, map relief | Terrain Tiles (Mapzen), from [many sources](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) | See its attribution page |
| Map | [OpenFreeMap](https://openfreemap.org/), OpenMapTiles, OpenStreetMap contributors | [ODbL](https://www.openstreetmap.org/copyright) |
| Mountains | [Natural Earth](https://www.naturalearthdata.com/), plus three added by hand | Public domain |
| Map library | [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js), in `docs/vendor` | BSD-3-Clause |
| GeoTIFF reader | [geotiff.js](https://github.com/geotiffjs/geotiff.js), in `docs/vendor` | MIT |
| Fonts | Oswald, Bebas Neue, Playfair Display, Cormorant Garamond, Space Mono, Caveat, in `docs/fonts` | [OFL 1.1](https://openfontlicense.org/) |

The live page counts visits with Cloudflare Web Analytics, which uses no cookies.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).
