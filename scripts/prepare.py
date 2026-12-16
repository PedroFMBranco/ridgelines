"""Build docs/data: the coverage overlay and the mountain list.
   python3 scripts/prepare.py elevation_points.geojson   (Natural Earth 10m, public domain)
   docs/data/cells.json is the list of GEM-15 v1.1 cells [lon, lat] in Google's bucket."""
import json, sys
from pathlib import Path
D = Path(__file__).resolve().parent.parent / 'docs/data'
cells = {tuple(c) for c in json.loads((D / 'cells.json').read_text())}
# One rectangle per run of neighbouring cells without data, merged down rows that share the same run.
runs, done = {}, []
for lat in range(-85, 85):
    row, lon = set(), -180
    while lon < 180:
        if (lon, lat) in cells: lon += 1; continue
        a = lon
        while lon < 180 and (lon, lat) not in cells: lon += 1
        row.add((a, lon))
    for r in [r for r in runs if r not in row]: done.append((*r, runs.pop(r), lat))
    for r in row: runs.setdefault(r, lat)
done += [(*r, s, 85) for r, s in runs.items()]
(D / 'nodata.json').write_text(json.dumps({'type': 'MultiPolygon', 'coordinates': [[[[a, s], [b, s], [b, n], [a, n], [a, s]]] for a, b, s, n in done]}, separators=(',', ':')))
P = []
for f in json.load(open(sys.argv[1]))['features']:
    p = f['properties']; name = p.get('name_en') or p.get('name')
    if not name or p['featurecla'] not in ('mountain', 'spot elevation') or 'Station' in name: continue
    x, y = f['geometry']['coordinates'][:2]; alt = {p.get(k) for k in ('name', 'name_alt', 'name_pt', 'name_es', 'name_fr', 'name_de', 'name_it')} - {None, name}
    P.append([name, round(x, 4), round(y, 4), int(p['elevation'] or 0), p['scalerank'], ' '.join(sorted(alt))])
P += [['Serra da Estrela', -7.6128, 40.3219, 1993, 4, 'Torre Portugal'], ['Mount Pico', -28.3993, 38.4685, 2351, 4, 'Pico Açores Azores'], ['Madeira', -16.943, 32.759, 1862, 4, 'Pico Ruivo']]
seen = {}
for p in sorted(P, key=lambda p: p[4]): seen.setdefault((p[0], round(p[1]), round(p[2])), p)
(D / 'peaks.json').write_text(json.dumps(sorted(seen.values()), ensure_ascii=False, separators=(',', ':')))
print(len(done), 'rectangles,', len(seen), 'mountains')
