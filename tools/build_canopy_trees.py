#!/usr/bin/env python3
"""Stromy podle výšky nad zemí a ortofota (E113).

Vstupy: bloky výšky nad zemí z tools/fetch_canopy.py (data-raw/koruny/, 1 m, po 0,2 m),
mozaika ortofota 2 m z tools/build_orthophoto.py (data-raw/orthophoto/mosaic/) a vrstvy hry
(budovy, plochy, stromy z OSM). Výstup public/data/canopy-trees.bin: stromy, které v OSM nejsou,
s výškou a poloměrem koruny, a výšky stromů z OSM.

Strom = místní maximum vyhlazené výšky koruny. Koruna je aspoň MIN_HEIGHT nad zemí, mimo
budovu rozšířenou o BUILDING_MARGIN, mimo vodu a les a zelená v ortofotu (nebo ve stínu).

Použití: python3 tools/build_canopy_trees.py [--kandidat] [--jen 7_8]
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from build_data import write_pack
from build_landscape import fingerprint, read_pack

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"
CANOPY = ROOT / "data-raw" / "koruny"
MOSAIC = ROOT / "data-raw" / "orthophoto" / "mosaic"
BLOCK = 1024
LEVEL = 0.2
MIN_HEIGHT = 2.5
BUILDING_MARGIN = 1.5
# Index zeleně (2G − R − B) / (R + G + B) jako E112, mírnější práh: koruny bývají tmavší než trávník.
GREEN_INDEX = 0.02
# Jas, pod kterým je bod ve stínu a o zeleni nerozhoduje (stín koruny, stín budovy na koruně).
SHADOW_LUMA = 55
OSM_DUPLICATE = 2.0
OSM_HEIGHT_REACH = 3.0
LAND = {"forest": 10, "water": 16}


def window_max(values, radius):
    """Maximum ve čtverci (2r + 1)² kolem každého bodu (okraje se nerozšiřují)."""
    out = values.copy()
    for axis in (0, 1):
        source = out.copy()
        for shift in range(1, radius + 1):
            ahead = np.roll(source, -shift, axis=axis)
            behind = np.roll(source, shift, axis=axis)
            if axis == 0:
                ahead[-shift:] = source[-shift:]
                behind[:shift] = source[:shift]
            else:
                ahead[:, -shift:] = source[:, -shift:]
                behind[:, :shift] = source[:, :shift]
            np.maximum(out, ahead, out=out)
            np.maximum(out, behind, out=out)
    return out


def smooth(values):
    """Dvakrát rozmazání 3 × 3 (přibližně Gaussovo s σ ≈ 0,8 m)."""
    out = values.astype(np.float32)
    for _ in range(2):
        padded = np.pad(out, 1, mode="edge")
        out = sum(padded[j:j + out.shape[0], i:i + out.shape[1]] for j in range(3) for i in range(3)) / 9
    return out


def peak_radius(height):
    """Poloměr okolí, ve kterém musí být vrchol nejvyšší: 2 m do 8 m výšky, 3 m do 15 m, jinak 4 m."""
    return np.where(height < 8, 2, np.where(height < 15, 3, 4))


def find_peaks(height, allowed):
    """Vrcholy korun: (řada, sloupec, výška) seřazené od nejvyššího.

    height = výška nad zemí v metrech (1 m na bod), allowed = kde smí koruna být.
    Vrchol je nejvyšší bod vyhlazené výšky v okolí podle peak_radius. Stejně vysoké sousední
    body (plošina) dají jeden vrchol: blízké vrcholy se ponechají jen u vyššího.
    """
    canopy = np.where(allowed, height, 0)
    smoothed = smooth(canopy)
    candidates = np.zeros(height.shape, dtype=bool)
    radii = peak_radius(smoothed)
    for radius in (2, 3, 4):
        top = window_max(smoothed, radius)
        candidates |= (radii == radius) & (smoothed >= top - 1e-6)
    candidates &= allowed & (smoothed >= MIN_HEIGHT)
    rows, cols = np.nonzero(candidates)
    order = np.argsort(-smoothed[rows, cols], kind="stable")
    kept = []
    taken = np.zeros(height.shape, dtype=bool)
    for k in order:
        r, c = rows[k], cols[k]
        if taken[r, c]:
            continue
        radius = int(radii[r, c])
        kept.append((int(r), int(c), float(height[r, c])))
        taken[max(0, r - radius):r + radius + 1, max(0, c - radius):c + radius + 1] = True
    return kept


DIRECTIONS = [(np.cos(a), np.sin(a)) for a in np.arange(8) * np.pi / 4]


def crown_radius(height, row, col, top, limit=8):
    """Medián vzdálenosti v osmi směrech, kde výška klesne pod 60 % vrcholu (1–limit m)."""
    reach = []
    for dx, dz in DIRECTIONS:
        distance = limit
        for step in range(1, limit + 1):
            r, c = int(round(row + dz * step)), int(round(col + dx * step))
            if not (0 <= r < height.shape[0] and 0 <= c < height.shape[1]) or height[r, c] < 0.6 * top:
                distance = step - 0.5
                break
        reach.append(distance)
    return float(np.clip(np.median(reach), 1, limit))


def green_mask(rgb):
    """Zeleň nebo stín v ortofotu (RGB uint8): index zeleně nad prahem, nebo jas pod SHADOW_LUMA."""
    r, g, b = (rgb[..., k].astype(np.float32) for k in range(3))
    index = (2 * g - r - b) / np.maximum(1, r + g + b)
    luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
    neutral = (rgb[..., 0] == 128) & (rgb[..., 1] == 128) & (rgb[..., 2] == 128)
    return ((index > GREEN_INDEX) | (luma < SHADOW_LUMA)) & ~neutral


def polygon_mask(rings, x0, z0, size, margin=0.0):
    """Maska bodů 1 m bloku uvnitř mnohoúhelníků (sudý počet okrajů = díra). rings = seznam
    seznamů kruhů [(x, z), …] v herních metrech; margin rozšíří plochu o metry (čtvercově)."""
    mask = np.zeros((size, size), dtype=bool)
    for polygon in rings:
        layer = Image.new("1", (size, size), 0)
        draw = ImageDraw.Draw(layer)
        for ring in polygon:
            ring_mask = Image.new("1", (size, size), 0)
            ImageDraw.Draw(ring_mask).polygon([(x - x0 - 0.5, z - z0 - 0.5) for x, z in ring], fill=1)
            layer = Image.fromarray(np.asarray(layer) ^ np.asarray(ring_mask))
        mask |= np.asarray(layer, dtype=bool)
        del draw
    if margin > 0:
        mask = window_max(mask.astype(np.uint8), int(np.ceil(margin))).astype(bool)
    return mask


def building_rings(buildings, box):
    """Kruhy budov, jejichž obdélník zasahuje do box = (x0, z0, x1, z1)."""
    B = buildings
    out = []
    x0, z0, x1, z1 = box
    for i in range(len(B["ax"])):
        ax, az = B["ax"][i] * 0.1, B["az"][i] * 0.1
        if ax < x0 - 300 or ax > x1 + 300 or az < z0 - 300 or az > z1 + 300:
            continue
        polygon = []
        for rg in range(B["bRing"][i], B["bRing"][i + 1]):
            v0, v1 = B["ringStart"][rg], B["ringStart"][rg + 1]
            xs = (B["ax"][i] + B["vdx"][v0:v1].astype(np.int64)) * 0.1
            zs = (B["az"][i] + B["vdz"][v0:v1].astype(np.int64)) * 0.1
            if xs.max() < x0 or xs.min() > x1 or zs.max() < z0 or zs.min() > z1:
                continue
            polygon.append(list(zip(xs, zs)))
        if polygon:
            out.append(polygon)
    return out


def land_rings(land, classes, box):
    L = land
    out = []
    x0, z0, x1, z1 = box
    for i in np.nonzero(np.isin(L["cls"], list(classes)))[0]:
        polygon = []
        for rg in range(L["pRing"][i], L["pRing"][i + 1]):
            v0, v1 = L["ringStart"][rg], L["ringStart"][rg + 1]
            xs, zs = L["vx"][v0:v1] * 0.1, L["vz"][v0:v1] * 0.1
            polygon.append((xs, zs))
        xs_all = np.concatenate([p[0] for p in polygon])
        zs_all = np.concatenate([p[1] for p in polygon])
        if xs_all.max() < x0 or xs_all.min() > x1 or zs_all.max() < z0 or zs_all.min() > z1:
            continue
        out.append([list(zip(xs, zs)) for xs, zs in polygon])
    return out


def detect_block(levels, rgb2, buildings, forest, water, x0, z0):
    """Stromy bloku: seznam (x, z, výška, poloměr koruny) v herních metrech."""
    height = levels.astype(np.float32) * LEVEL
    green = green_mask(np.repeat(np.repeat(rgb2, 2, axis=0), 2, axis=1))
    allowed = green & ~buildings & ~forest & ~water
    trees = []
    for row, col, top in find_peaks(height, allowed):
        radius = crown_radius(height, row, col, top)
        trees.append((x0 + col + 0.5, z0 + row + 0.5, top, radius))
    return trees


def merge_osm(trees, osm_x, osm_z):
    """Odstraní stromy do OSM_DUPLICATE m (nebo 60 % poloměru) od stromu z OSM a stromům z OSM
    přiřadí výšku nejbližšího vrcholu do OSM_HEIGHT_REACH m. Vrací (nové stromy, výšky OSM; 0 = neznámá)."""
    trees = np.asarray(trees, dtype=np.float64).reshape(-1, 4)
    heights = np.zeros(len(osm_x), dtype=np.float32)
    keep = np.ones(len(trees), dtype=bool)
    if len(trees) and len(osm_x):
        cell = 16.0
        grid = {}
        for k, (x, z) in enumerate(trees[:, :2]):
            grid.setdefault((int(x // cell), int(z // cell)), []).append(k)
        for i, (x, z) in enumerate(zip(osm_x, osm_z)):
            best, best_d = -1, OSM_HEIGHT_REACH
            for gx in range(int(x // cell) - 1, int(x // cell) + 2):
                for gz in range(int(z // cell) - 1, int(z // cell) + 2):
                    for k in grid.get((gx, gz), ()):
                        d = np.hypot(trees[k, 0] - x, trees[k, 1] - z)
                        if d <= max(OSM_DUPLICATE, 0.6 * trees[k, 3]):
                            keep[k] = False
                        if d < best_d:
                            best, best_d = k, d
            if best >= 0:
                heights[i] = trees[best, 2]
    return trees[keep], heights


TILE = 256
# Poloha v dlaždici po 1/256 m (uint16).
LOCAL_STEPS = 256


def encode(trees, osm_heights, origin, cols, rows):
    """Pole vrstvy seřazená po dlaždicích 256 m: start = první strom dlaždice (cols × rows + 1),
    lx, lz = poloha v dlaždici po 1/256 m (uint16), výška po 0,2 m a poloměr po 0,1 m (uint8),
    výšky OSM po 0,2 m (uint8, 0 = neznámá). Stromy mimo mřížku se vynechají."""
    trees = np.asarray(trees, dtype=np.float64).reshape(-1, 4)
    cx = np.floor((trees[:, 0] - origin[0]) / TILE).astype(np.int64)
    cz = np.floor((trees[:, 1] - origin[1]) / TILE).astype(np.int64)
    inside = (cx >= 0) & (cx < cols) & (cz >= 0) & (cz < rows)
    trees, cx, cz = trees[inside], cx[inside], cz[inside]
    cell = cz * cols + cx
    order = np.lexsort((trees[:, 0], trees[:, 1], cell))
    trees, cx, cz, cell = trees[order], cx[order], cz[order], cell[order]
    start = np.searchsorted(cell, np.arange(cols * rows + 1)).astype(np.uint32)
    local = lambda value, corner: np.clip(np.floor((value - corner) * LOCAL_STEPS), 0, 65535).astype(np.uint16)
    return {
        "start": start,
        "lx": local(trees[:, 0], origin[0] + cx * TILE),
        "lz": local(trees[:, 1], origin[1] + cz * TILE),
        "height": np.clip(np.rint(trees[:, 2] / LEVEL), 1, 255).astype(np.uint8),
        "crown": np.clip(np.rint(trees[:, 3] * 10), 10, 80).astype(np.uint8),
        "osmHeight": np.clip(np.rint(np.asarray(osm_heights) / LEVEL), 0, 255).astype(np.uint8),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--kandidat", action="store_true", help="zapsat do data-raw/kandidat/")
    parser.add_argument("--jen", default="")
    args = parser.parse_args()
    index = json.loads((CANOPY / "index.json").read_text(encoding="utf-8"))
    origin = index["origin"]
    grid = json.loads((MOSAIC / "grid.json").read_text(encoding="utf-8"))
    if grid["origin"] != origin or grid["meters"] != 2:
        raise ValueError("Mozaika ortofota má jiný počátek nebo krok než bloky výšky.")
    width, height = grid["size"]
    rgb = np.memmap(MOSAIC / "rgb.bin", dtype=np.uint8, mode="r", shape=(height, width, 3))
    _, buildings = read_pack(DATA / "buildings.bin")
    _, land = read_pack(DATA / "land.bin")
    _, osm = read_pack(DATA / "trees.bin")
    keys = args.jen.split(",") if args.jen else index["blocks"]
    found = []
    for n, key in enumerate(keys, 1):
        bx, bz = map(int, key.split("_"))
        x0, z0 = origin[0] + bx * BLOCK, origin[1] + bz * BLOCK
        box = (x0, z0, x0 + BLOCK, z0 + BLOCK)
        levels = np.load(CANOPY / f"{key}.npy")
        rgb2 = np.array(rgb[bz * 512:(bz + 1) * 512, bx * 512:(bx + 1) * 512])
        masks = (
            polygon_mask(building_rings(buildings, box), x0, z0, BLOCK, BUILDING_MARGIN),
            polygon_mask(land_rings(land, {LAND["forest"]}, box), x0, z0, BLOCK),
            polygon_mask(land_rings(land, {LAND["water"]}, box), x0, z0, BLOCK),
        )
        trees = detect_block(levels, rgb2, *masks, x0, z0)
        found.extend(trees)
        print(f"{n}/{len(keys)} {key}: {len(trees)} stromů", flush=True)
    trees, osm_heights = merge_osm(found, osm["x"] * 0.1, osm["z"] * 0.1)
    cols, rows = width * grid["meters"] // TILE, height * grid["meters"] // TILE
    arrays = encode(trees, osm_heights, origin, cols, rows)
    header = {
        "count": int(len(arrays["lx"])),
        "origin": origin,
        "tile": TILE,
        "cols": int(cols),
        "rows": int(rows),
        "localSteps": LOCAL_STEPS,
        "osmCount": int(len(arrays["osmHeight"])),
        "levelMeters": LEVEL,
        "sources": {name: fingerprint(DATA / f"{name}.bin") for name in ("trees", "buildings", "land")},
        "canopy": {"services": index["services"], "retrievedAt": index["retrievedAt"]},
    }
    target = (ROOT / "data-raw" / "kandidat" if args.kandidat else DATA) / "canopy-trees.bin"
    target.parent.mkdir(parents=True, exist_ok=True)
    write_pack(target, header, arrays)
    known = int(np.count_nonzero(arrays["osmHeight"]))
    print(f"zapsáno {target}: {header['count']} stromů, výška u {known} z {header['osmCount']} stromů OSM, "
          f"{target.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
