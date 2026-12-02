#!/usr/bin/env python3
"""Přiřadí silnicím z public/data/roads.bin povrch, chodníky po stranách a druh pěšiny z OSM (E108).

Zdrojem je výtah OpenStreetMap (stejný soubor jako pro build_data.py). Silnice v roads.bin vznikly
zjednodušením cest OSM, které zachovává původní uzly; silnice proto patří cestě stejné třídy, jejíž
uzly leží na jejích bodech. Nepřiřazené silnice dostanou „neznámo“ (0).
"""
import argparse
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from build_data import ROAD_CLASS  # noqa: E402  (stejné třídy jako sestavení silnic)
from build_landscape import fingerprint, read_pack  # noqa: E402
from coordinates import to_xz  # noqa: E402

# Kódy povrchu (shodné se src/world/road-surfaces.js).
SURFACE = {
    'asphalt': 1,
    'concrete': 2, 'concrete:plates': 2, 'concrete:lanes': 2,
    'paving_stones': 3, 'paving_stones:lanes': 3,
    'sett': 4, 'cobblestone': 4, 'unhewn_cobblestone': 4, 'cobblestone:flattened': 4,
    'gravel': 5, 'fine_gravel': 5, 'compacted': 5, 'pebblestone': 5,
    'dirt': 6, 'earth': 6, 'ground': 6, 'mud': 6,
    'grass': 7, 'grass_paver': 7,
    'sand': 8,
    'wood': 9,
    'paved': 10, 'metal': 10, 'bricks': 10, 'rubber': 10, 'tartan': 10, 'artificial_turf': 10,
    'unpaved': 11, 'rock': 11, 'stone': 11, 'woodchips': 11,
}
SIDE = {'yes': 1, 'no': 2, 'none': 2, 'separate': 3}
FOOTWAY = {'sidewalk': 1, 'crossing': 2, 'traffic_island': 3, 'access_aisle': 3}
TAGS = ('highway', 'surface', 'sidewalk', 'sidewalk:both', 'sidewalk:left', 'sidewalk:right',
        'footway', 'width', 'oneway')
MATCH = 0.15  # m: bod silnice leží na uzlu cesty (roads.bin ukládá po 0,1 m)


def surface_code(tags):
    value = (tags.get('surface') or '').strip().lower()
    if not value:
        return 0
    return SURFACE.get(value, SURFACE.get(value.split(';')[0], 10 if 'paved' in value else 11))


def sidewalk_sides(tags):
    """(vlevo, vpravo) podle směru cesty OSM: 0 neznámo, 1 ano, 2 ne, 3 zvlášť."""
    left = right = 0
    main = (tags.get('sidewalk') or '').strip().lower()
    if main in ('both', 'yes'):
        left = right = 1
    elif main == 'left':
        left, right = 1, 2
    elif main == 'right':
        left, right = 2, 1
    elif main in SIDE:
        left = right = SIDE[main]
    both = (tags.get('sidewalk:both') or '').strip().lower()
    if both in SIDE:
        left = right = SIDE[both]
    for key, index in (('sidewalk:left', 0), ('sidewalk:right', 1)):
        value = (tags.get(key) or '').strip().lower()
        if value in SIDE:
            if index:
                right = SIDE[value]
            else:
                left = SIDE[value]
    return left, right


def footway_kind(tags):
    return FOOTWAY.get((tags.get('footway') or '').strip().lower(), 0)


def width_dm(tags):
    """Šířka z mapy v decimetrech; nesmyslné hodnoty (pod 0,3 m a nad 30 m) dají 0."""
    text = (tags.get('width') or '').strip().lower().replace(',', '.').removesuffix('m').strip()
    try:
        value = float(text)
    except ValueError:
        return 0
    return round(value * 10) if 0.3 <= value <= 30 else 0


def road_points(pack, i):
    start, end = pack['start'][i:i + 2]
    x = [int(pack['x0'][i])]
    z = [int(pack['z0'][i])]
    for dx, dz in zip(pack['dx'][start:end], pack['dz'][start:end]):
        x.append(x[-1] + int(dx))
        z.append(z[-1] + int(dz))
    return [(a / 10, b / 10) for a, b in zip(x, z)]


def match_roads(roads, ways):
    """roads = [(třída, [(x, z), …])], ways = {id: (třída, [(x, z), …], tags)}.

    Vrací pro každou silnici (id cesty nebo None, obrácený směr). Silnice patří cestě stejné třídy,
    na jejíchž uzlech leží aspoň dva její body a víc než polovina bodů; krajní body oříznuté na
    hranici mapy uzly být nemusí.
    """
    cell = 1.0
    grid = defaultdict(list)
    for wid, (cls, pts, _tags) in ways.items():
        for index, (x, z) in enumerate(pts):
            grid[(math.floor(x / cell), math.floor(z / cell))].append((wid, index, x, z))
    result = []
    for cls, pts in roads:
        hits = defaultdict(list)
        for k, (x, z) in enumerate(pts):
            gx, gz = math.floor(x / cell), math.floor(z / cell)
            seen = set()
            for a in (gx - 1, gx, gx + 1):
                for b in (gz - 1, gz, gz + 1):
                    for wid, index, wx, wz in grid.get((a, b), ()):
                        if wid in seen or ways[wid][0] != cls:
                            continue
                        if abs(wx - x) <= MATCH and abs(wz - z) <= MATCH:
                            seen.add(wid)
                            hits[wid].append((k, index))
        best = None
        for wid, pairs in hits.items():
            if len(pairs) >= 2 and len(pairs) * 2 > len(pts) and (best is None or len(pairs) > len(hits[best])):
                best = wid
        if best is None:
            result.append((None, False))
            continue
        pairs = hits[best]
        result.append((best, pairs[-1][1] < pairs[0][1]))
    return result


def encode(tags, reversed_):
    left, right = sidewalk_sides(tags)
    if reversed_:
        left, right = right, left
    return surface_code(tags), left | (right << 2), footway_kind(tags), width_dm(tags)


def read_ways(pbf):
    import osmium

    ways = {}
    for way in osmium.FileProcessor(str(pbf)).with_locations():
        if not way.is_way() or 'highway' not in way.tags:
            continue
        tags = {key: way.tags.get(key) for key in TAGS if key in way.tags}
        cls = ROAD_CLASS.get(tags.get('highway'))
        if cls is None:
            continue
        try:
            pts = [to_xz(node.lat, node.lon) for node in way.nodes]
        except osmium.InvalidLocationError:
            continue
        ways[way.id] = (cls, pts, tags)
    return ways


def build(pbf, roads_path, output):
    from osm_source import read_pbf_timestamp

    header, pack = read_pack(roads_path)
    count = header['count']
    roads = [(int(pack['cls'][i]), road_points(pack, i)) for i in range(count)]
    ways = read_ways(pbf)
    matches = match_roads(roads, ways)
    arrays = {'surface': [], 'sidewalk': [], 'footway': [], 'width': []}
    for wid, reversed_ in matches:
        values = encode(ways[wid][2], reversed_) if wid is not None else (0, 0, 0, 0)
        for name, value in zip(arrays, values):
            arrays[name].append(value)
    data = {
        'version': 1,
        'osm': read_pbf_timestamp(pbf),
        'sources': {'roads': fingerprint(roads_path)},
        **arrays,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(data, separators=(',', ':')) + '\n')
    return data, roads, matches


def report(data, roads, matches):
    """Pokrytí: přiřazená délka podle tříd, podíl délky s povrchem, štítky chodníků."""
    length = lambda pts: sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))  # noqa: E731
    total, matched, surfaced = Counter(), Counter(), Counter()
    sides = Counter()
    for i, (cls, pts) in enumerate(roads):
        size = length(pts)
        total[cls] += size
        if matches[i][0] is not None:
            matched[cls] += size
        if data['surface'][i]:
            surfaced[cls] += size
        code = data['sidewalk'][i]
        if code:
            sides[(code & 3, code >> 2)] += 1
    lines = ['třída · km · přiřazeno · s povrchem']
    for cls in sorted(total):
        lines.append(f'{cls:2d} · {total[cls] / 1000:7.1f} · {100 * matched[cls] / total[cls]:5.1f} % · '
                     f'{100 * surfaced[cls] / total[cls]:5.1f} %')
    all_total, all_matched = sum(total.values()), sum(matched.values())
    lines.append(f'celkem přiřazeno {100 * all_matched / all_total:.1f} % délky')
    unmatched = sum(1 for wid, _ in matches if wid is None)
    lines.append(f'silnice: přiřazeno {len(matches) - unmatched}, nepřiřazeno {unmatched}')
    kinds = Counter(data['surface'])
    lines.append('povrch (kód: silnic): ' + ', '.join(f'{k}: {v}' for k, v in sorted(kinds.items())))
    lines.append('chodníky (vlevo, vpravo): ' + ', '.join(f'{k}: {v}' for k, v in sides.most_common()))
    lines.append(f'pěšiny footway=sidewalk: {sum(1 for v in data["footway"] if v == 1)}')
    return '\n'.join(lines)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pbf', type=Path, default=Path('data-raw/e108/plzensky.osm.pbf'))
    parser.add_argument('--roads', type=Path, default=Path('public/data/roads.bin'))
    parser.add_argument('--output', type=Path, default=Path('data-raw/kandidat/data/road-surfaces.json'))
    arguments = parser.parse_args()
    print(report(*build(arguments.pbf, arguments.roads, arguments.output)))
