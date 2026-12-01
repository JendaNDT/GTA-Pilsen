"""Vybrat samostatné sloupy osvětlení z otevřených dat města Plzně (DGN) a OpenStreetMap."""
import argparse
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import struct

from coordinates import to_xz
from osm_source import read_pbf_timestamp

# Samostatné stojící stožáry v technické mapě města Plzně (SVSMP – Světelná místa):
# LA = standardní stožár, LAPR = stožár u přechodu pro chodce, LATAB = stožár s tabulí/značkou.
# LAO = nástěnné nebo podhledové svítidlo na fasádě / pod mostem, LAP = převěsové svítidlo na lanku.
# Vynecháváme LAZE (zemní), SVO a LAONEV.
POLE_CELLS = frozenset({"LA", "LAPR", "LATAB"})
WALL_CELLS = frozenset({"LAO"})
WIRE_CELLS = frozenset({"LAP"})

_RAD50 = " ABCDEFGHIJKLMNOPQRSTUVWXYZ$.%0123456789"
_PYPROJ_TRANSFORMER = None
_PYPROJ_CHECKED = False


def decode_rad50(word):
    """Dekódovat trojici znaků z 16bitového slova RAD-50 (MicroStation DGN v7)."""
    c1 = word // 1600
    rem = word % 1600
    c2 = rem // 40
    c3 = rem % 40
    return _RAD50[c1] + _RAD50[c2] + _RAD50[c3]


def _me32(buf, offset):
    """Přečíst 32bitové znaménkové celé číslo ve formátu middle-endian (PDP-11/VAX DGN v7)."""
    hi, lo = struct.unpack_from("<HH", buf, offset)
    val = (hi << 16) | lo
    return val - 0x100000000 if val >= 0x80000000 else val


def sjtsk_to_wgs84_pure(x_jtsk, y_jtsk, height=320.0):
    """Převod S-JTSK / Krovak East North (EPSG:5514) -> WGS 84 (lat, lon) bez externích knihoven."""
    # Krovak East North (EPSG:9819): vstup x_jtsk < 0 (východ), y_jtsk < 0 (sever).
    x = -y_jtsk  # jih (Křovák X > 0)
    y = -x_jtsk  # západ (Křovák Y > 0)

    # Bessel 1841
    a = 6377397.155
    f = 1.0 / 299.1528128
    e2 = 2 * f - f * f
    e = math.sqrt(e2)

    # Parametry Křovákova zobrazení (EPSG:9819)
    phi0 = math.radians(49.5)
    l0 = math.radians(24.833333333333332)  # 24°50' východně od Ferra
    ad = math.radians(30.0 + 17.0 / 60.0 + 17.3031 / 3600.0)
    phi_c = math.radians(78.5)
    k0 = 0.9999

    sin_phi0 = math.sin(phi0)
    cos_phi0 = math.cos(phi0)
    alpha = math.sqrt(1.0 + (e2 * (cos_phi0 ** 4)) / (1.0 - e2))
    u0 = math.asin(sin_phi0 / alpha)
    g = ((1.0 + e * sin_phi0) / (1.0 - e * sin_phi0)) ** (alpha * e / 2.0)
    k_const = math.tan(u0 / 2.0 + math.pi / 4.0) / (math.tan(phi0 / 2.0 + math.pi / 4.0) ** alpha) * g

    n0 = math.sqrt(1.0 - e2) / (1.0 - e2 * sin_phi0 * sin_phi0)
    r0 = a * n0 * k0 / math.tan(phi_c)
    n = math.sin(phi_c)

    rho = math.hypot(x, y)
    eps = math.atan2(y, x)
    d = eps / n
    s = 2.0 * math.atan(((r0 / rho) ** (1.0 / n)) * math.tan(phi_c / 2.0 + math.pi / 4.0)) - math.pi / 2.0

    sin_u = math.cos(ad) * math.sin(s) - math.sin(ad) * math.cos(s) * math.cos(d)
    u = math.asin(max(-1.0, min(1.0, sin_u)))
    sin_dv = math.cos(s) * math.sin(d) / math.cos(u)
    dv = math.asin(max(-1.0, min(1.0, sin_dv)))

    lon_bessel = l0 - dv / alpha
    phi = u
    for _ in range(12):
        sin_p = math.sin(phi)
        factor = ((1.0 + e * sin_p) / (1.0 - e * sin_p)) ** (e / 2.0)
        phi_next = 2.0 * math.atan((math.tan(u / 2.0 + math.pi / 4.0) / k_const) ** (1.0 / alpha) * factor) - math.pi / 2.0
        if abs(phi_next - phi) < 1e-13:
            phi = phi_next
            break
        phi = phi_next

    # Geocentrické souřadnice na Besselovi 1841
    sin_p, cos_p = math.sin(phi), math.cos(phi)
    sin_l, cos_l = math.sin(lon_bessel), math.cos(lon_bessel)
    nu = a / math.sqrt(1.0 - e2 * sin_p * sin_p)
    xb = (nu + height) * cos_p * cos_l
    yb = (nu + height) * cos_p * sin_l
    zb = (nu * (1.0 - e2) + height) * sin_p

    # Helmertova transformace S-JTSK -> WGS 84 (EPSG:5239, Position Vector podle PROJ +towgs84)
    dx, dy, dz = 570.8, 85.7, 462.8
    arcsec = math.pi / (180.0 * 3600.0)
    rx, ry, rz = 4.998 * arcsec, 1.587 * arcsec, 5.261 * arcsec
    m = 1.0 + 3.56e-6
    xw = dx + m * (xb - rz * yb + ry * zb)
    yw = dy + m * (rz * xb + yb - rx * zb)
    zw = dz + m * (-ry * xb + rx * yb + zb)

    # Zpět na WGS 84 elipsoid
    aw = 6378137.0
    fw = 1.0 / 298.257223563
    ew2 = 2 * fw - fw * fw
    p = math.hypot(xw, yw)
    lon = math.atan2(yw, xw)
    lat = math.atan2(zw, p * (1.0 - ew2))
    for _ in range(10):
        sin_lat = math.sin(lat)
        nu_w = aw / math.sqrt(1.0 - ew2 * sin_lat * sin_lat)
        lat_next = math.atan2(zw + ew2 * nu_w * sin_lat, p)
        if abs(lat_next - lat) < 1e-13:
            lat = lat_next
            break
        lat = lat_next
    return math.degrees(lat), math.degrees(lon)


def sjtsk_to_wgs84(x_jtsk, y_jtsk):
    """Převést souřadnice S-JTSK (EPSG:5514) na WGS 84 (lat, lon)."""
    global _PYPROJ_TRANSFORMER, _PYPROJ_CHECKED
    if not _PYPROJ_CHECKED:
        _PYPROJ_CHECKED = True
        try:
            from pyproj import Transformer
            _PYPROJ_TRANSFORMER = Transformer.from_crs(5514, 4326, always_xy=True)
        except ImportError:
            _PYPROJ_TRANSFORMER = None
    if _PYPROJ_TRANSFORMER is not None:
        lon, lat = _PYPROJ_TRANSFORMER.transform(x_jtsk, y_jtsk)
        return lat, lon
    return sjtsk_to_wgs84_pure(x_jtsk, y_jtsk)


def read_dgn_cells(path, allowed_cells=POLE_CELLS):
    """Načíst 2D buňky z MicroStation DGN v7 a vrátit seznam (cell_name, x_jtsk, y_jtsk)."""
    buf = Path(path).read_bytes()
    pos = 0
    total = len(buf)
    scale = 1000.0  # výchozí 1000 UOR na metr (mm)
    origin_x = 0.0
    origin_y = 0.0
    cells = []
    while pos + 4 <= total:
        b0, b1 = buf[pos], buf[pos + 1]
        if b0 == 0xFF and b1 == 0xFF:
            break
        etype = b1 & 0x7F
        deleted = bool(b1 & 0x80)
        wtf = struct.unpack_from("<H", buf, pos + 2)[0]
        rec_len = 4 + wtf * 2
        if pos + rec_len > total:
            break
        if not deleted:
            if etype == 9 and rec_len >= 1140:
                sub_per_master = _me32(buf, pos + 1112)
                uor_per_sub = _me32(buf, pos + 1116)
                if sub_per_master > 0 and uor_per_sub > 0:
                    scale = float(sub_per_master * uor_per_sub)
            elif etype == 2 and rec_len >= 92:
                w1, w2 = struct.unpack_from("<HH", buf, pos + 38)
                name = (decode_rad50(w1) + decode_rad50(w2)).strip()
                if allowed_cells is None or name in allowed_cells:
                    ox = _me32(buf, pos + 84) / scale + origin_x
                    oy = _me32(buf, pos + 88) / scale + origin_y
                    cells.append((name, ox, oy))
        pos += rec_len
    return cells


def _ring_contains(ring, x, z):
    hit = False
    n = len(ring)
    j = n - 2
    for i in range(0, n, 2):
        a = ring[i + 1]
        b = ring[j + 1]
        if (a > z) != (b > z) and x < ring[i] + ((ring[j] - ring[i]) * (z - a)) / (b - a):
            hit = not hit
        j = i
    return hit


def prepare_districts(entries):
    """Připravit obalové obdélníky pro rychlý test bodu v městských obvodech Plzně."""
    areas = []
    for _id, rings in entries or []:
        outer = rings[0]
        holes = rings[1:]
        xs = outer[0::2]
        zs = outer[1::2]
        areas.append((min(xs), max(xs), min(zs), max(zs), outer, holes))
    return areas


def in_districts(x, z, areas):
    for x0, x1, z0, z1, outer, holes in areas:
        if x0 <= x <= x1 and z0 <= z <= z1 and _ring_contains(outer, x, z):
            if not any(_ring_contains(hole, x, z) for hole in holes):
                return True
    return False


def pole_row(node, bounds):
    x, z = to_xz(node.location.lat, node.location.lon)
    if not (bounds["minX"] <= x <= bounds["maxX"] and bounds["minZ"] <= z <= bounds["maxZ"]):
        return None
    if node.tags.get("lamp_mount") == "wall" or node.tags.get("support") == "wall_mounted":
        return None
    if node.tags.get("layer", "0") != "0":
        return None
    return [node.id, round(x, 2), round(z, 2)]


def _in_bounds(x, z, bounds):
    return bounds["minX"] <= x <= bounds["maxX"] and bounds["minZ"] <= z <= bounds["maxZ"]


def dedup_dgn_rows(dgn_xz, bounds, dedup=1.2):
    """Vyfiltrovat a deterministicky deduplikovat zaměřené body DGN uvnitř mezí mapy."""
    cell_size = max(dedup, 1.0)
    grid = {}
    rows = []
    r2 = dedup * dedup
    for x, z in sorted((round(x, 2), round(z, 2)) for x, z in dgn_xz if _in_bounds(x, z, bounds)):
        gx, gz = math.floor(x / cell_size), math.floor(z / cell_size)
        dup = False
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                for px, pz in grid.get((gx + dx, gz + dz), ()):
                    if (px - x) ** 2 + (pz - z) ** 2 < r2:
                        dup = True
                        break
                if dup:
                    break
            if dup:
                break
        if dup:
            continue
        grid.setdefault((gx, gz), []).append((x, z))
        rows.append([len(rows) + 1, x, z])
    return rows


def merge_lamp_sources(dgn_xz, osm_rows, bounds, districts=None, dgn_dedup=1.2, osm_dedup=3.0):
    """Sloučit zaměřené sloupy Plzně (DGN) s mapovanými sloupy OSM mimo Plzeň."""
    areas = prepare_districts(districts)
    cell_size = max(dgn_dedup, osm_dedup, 1.0)
    dgn_rows = dedup_dgn_rows(dgn_xz, bounds, dedup=dgn_dedup)
    grid = {}
    used_ids = set()
    for lamp_id, x, z in dgn_rows:
        grid.setdefault((math.floor(x / cell_size), math.floor(z / cell_size)), []).append((x, z))
        used_ids.add(lamp_id)

    osm_r2 = osm_dedup * osm_dedup
    osm_kept = []
    next_fallback_id = max(len(dgn_rows) + 1, 1_000_000)
    for row in sorted(osm_rows):
        lamp_id, x, z = int(row[0]), round(float(row[1]), 2), round(float(row[2]), 2)
        if not _in_bounds(x, z, bounds):
            continue
        if areas and in_districts(x, z, areas):
            continue
        gx, gz = math.floor(x / cell_size), math.floor(z / cell_size)
        dup = False
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                for px, pz in grid.get((gx + dx, gz + dz), ()):
                    if (px - x) ** 2 + (pz - z) ** 2 < osm_r2:
                        dup = True
                        break
                if dup:
                    break
            if dup:
                break
        if dup:
            continue
        if lamp_id <= 0 or lamp_id in used_ids:
            while next_fallback_id in used_ids:
                next_fallback_id += 1
            lamp_id = next_fallback_id
            next_fallback_id += 1
        used_ids.add(lamp_id)
        grid.setdefault((gx, gz), []).append((x, z))
        osm_kept.append([lamp_id, x, z])

    return sorted(dgn_rows + osm_kept, key=lambda item: item[0])


def _read_osm_pbf(pbf_path, bounds, expected_timestamp):
    import osmium
    timestamp = read_pbf_timestamp(pbf_path)
    if timestamp != expected_timestamp:
        raise ValueError("Datum zdroje se liší od herní mapy.")
    nodes = osmium.FileProcessor(str(pbf_path), osmium.osm.NODE).with_filter(
        osmium.filter.TagFilter(("highway", "street_lamp"))
    )
    return sorted(row for n in nodes if (row := pole_row(n, bounds)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", nargs="?", type=Path, help="Výřez OpenStreetMap (.osm.pbf)")
    parser.add_argument("output", type=Path, help="Výstupní soubor lamp-survey.json")
    parser.add_argument("--meta", type=Path, default=Path("public/data/meta.json"))
    parser.add_argument("--dgn", type=Path, help="Soubor světelné sítě města Plzně (MicroStation DGN v7)")
    parser.add_argument("--plzen-date", default=None, help="Datum aktualizace plzeňského DGN (YYYY-MM-DD)")
    parser.add_argument("--existing-osm", type=Path, help="Stávající lamp-survey.json jako zdroj OSM sloupů mimo Plzeň")
    parser.add_argument("--districts", type=Path, default=Path("public/detail/city/index.json"),
                        help="JSON s hranicemi 10 městských obvodů Plzně")
    args = parser.parse_args()

    meta = json.loads(args.meta.read_text(encoding="utf-8"))
    timestamp = meta["osmTimestamp"]
    bounds = meta["bounds"]

    osm_rows = []
    if args.pbf:
        try:
            osm_rows = _read_osm_pbf(args.pbf, bounds, timestamp)
        except ValueError as err:
            parser.error(str(err))
    elif args.existing_osm:
        existing = json.loads(args.existing_osm.read_text(encoding="utf-8"))
        if existing.get("osm") != timestamp:
            parser.error("Datum stávajícího lamp-survey.json se liší od herní mapy.")
        osm_rows = existing.get("lamps", [])
    elif not args.dgn:
        parser.error("Zadejte buď soubor OSM PBF, nebo --dgn (případně --existing-osm).")

    if args.dgn:
        all_cells = read_dgn_cells(args.dgn, POLE_CELLS | WALL_CELLS | WIRE_CELLS)
        pole_xz = [to_xz(*sjtsk_to_wgs84(ox, oy)) for name, ox, oy in all_cells if name in POLE_CELLS]
        wall_xz = [to_xz(*sjtsk_to_wgs84(ox, oy)) for name, ox, oy in all_cells if name in WALL_CELLS]
        wire_xz = [to_xz(*sjtsk_to_wgs84(ox, oy)) for name, ox, oy in all_cells if name in WIRE_CELLS]
        districts = None
        if args.districts and args.districts.exists():
            districts = json.loads(args.districts.read_text(encoding="utf-8")).get("districts")
        lamps = merge_lamp_sources(pole_xz, osm_rows, bounds, districts=districts)
        wall_lamps = dedup_dgn_rows(wall_xz, bounds)
        wire_lamps = dedup_dgn_rows(wire_xz, bounds)
        plzen_date = args.plzen_date
        if not plzen_date:
            mtime = datetime.fromtimestamp(args.dgn.stat().st_mtime, tz=timezone.utc)
            plzen_date = mtime.strftime("%Y-%m-%d")
        payload = {
            "osm": timestamp,
            "plzen": plzen_date,
            "coverage": "plzen",
            "lamps": lamps,
            "wallLamps": wall_lamps,
            "wireLamps": wire_lamps,
        }
        summary = f"{len(lamps)} sloupů, {len(wall_lamps)} nástěnných/podhledových, {len(wire_lamps)} převěsných"
    else:
        lamps = osm_rows
        payload = {"osm": timestamp, "lamps": lamps}
        summary = f"{len(lamps)} samostatných sloupů"

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    print(summary)


if __name__ == "__main__":
    main()
