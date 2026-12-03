#!/usr/bin/env python3
"""Stáhne výšku předmětů nad zemí pro bloky ortofota (E113).

Výška nad zemí = DMP OK (povrch z obrazové korelace, ČÚZK) − DMR 5G (terén, ČÚZK), obojí
CC BY 4.0. Bloky 1 024 m herní mřížky ortofota (public/detail/orthophoto/index.json) se ukládají
v kroku 1 m do data-raw/koruny/ jako 8bitová výška po 0,2 m (0–51 m).

Server vrací čtvercové pixely ve stupních (viz fetch_dem.py). Herní souřadnice jsou k WGS 84
lineární, proto se blok stáhne s krokem 1/ky stupně (1 m od severu k jihu) a sloupce se
převzorkují na 1 m herní osy x.

Použití: python3 tools/fetch_canopy.py [--jobs 8] [--jen 3_9,4_9] [--force]
Vyžaduje: pip install numpy tifffile
"""
import argparse
import io
import json
import math
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import tifffile

from coordinates import ORIGIN, to_wgs84

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data-raw" / "koruny"
INDEX = ROOT / "public" / "detail" / "orthophoto" / "index.json"
BLOCK = 1024
STEP = 0.2  # metrů na jednu úroveň uložené výšky
SERVICES = {"surface": "dmp", "terrain": "dmr5g"}
URL = (
    "https://ags.cuzk.cz/arcgis2/rest/services/{svc}/ImageServer/exportImage"
    "?bbox={w},{s},{e},{n}&bboxSR=4326&imageSR=4326&size={pw},{ph}"
    "&format=tiff&pixelType=F32&noData=-9999"
    "&interpolation=RSP_BilinearInterpolation&f=image"
)
NODATA = -9000


def block_request(x0, z0, size=BLOCK):
    """Výřez a rozměr dotazu pro blok [x0, x0 + size] × [z0, z0 + size] herních metrů.

    Pixel má stranu 1/ky stupně (1 m ve směru z). Ve směru x má 1 m pixel kx / ky m, proto
    sloupců je víc a výřez se zaokrouhlí nahoru na celý pixel.
    """
    step = 1 / ORIGIN["ky"]
    width = math.ceil(size / ORIGIN["kx"] / step)
    north, west = to_wgs84(x0, z0)
    south = north - size * step
    east = west + width * step
    return {"w": west, "s": south, "e": east, "n": north, "pw": width, "ph": size}


def resample_columns(values, x0, request, size=BLOCK):
    """Převzorkuje sloupce stažené mřížky na herní metry: pixel j má střed x0 + j + 0,5."""
    step = (request["e"] - request["w"]) / request["pw"]
    source = ((x0 + np.arange(size) + 0.5) / ORIGIN["kx"] + ORIGIN["lon"] - request["w"]) / step - 0.5
    left = np.clip(np.floor(source).astype(int), 0, values.shape[1] - 1)
    right = np.clip(left + 1, 0, values.shape[1] - 1)
    weight = np.clip(source - left, 0, 1)
    return values[:, left] * (1 - weight) + values[:, right] * weight


def height_levels(surface, terrain):
    """Výška nad zemí v úrovních po STEP (uint8). Chybějící hodnoty a záporná výška dají 0."""
    height = surface - terrain
    height[(surface < NODATA) | (terrain < NODATA) | ~np.isfinite(height)] = 0
    return np.clip(np.rint(height / STEP), 0, 255).astype(np.uint8)


def download(url):
    last = None
    for attempt in range(5):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "plzen-game-data/0.1"})
            with urllib.request.urlopen(request, timeout=300) as response:
                return tifffile.imread(io.BytesIO(response.read()))
        except Exception as error:  # noqa: BLE001
            last = error
            time.sleep(4 * (attempt + 1))
    raise RuntimeError(f"Stažení selhalo: {last}")


def fetch_block(key, origin, force=False):
    path = OUT / f"{key}.npy"
    if path.exists() and not force:
        return key, "už staženo"
    bx, bz = map(int, key.split("_"))
    x0, z0 = origin[0] + bx * BLOCK, origin[1] + bz * BLOCK
    request = block_request(x0, z0)
    layers = {}
    for name, svc in SERVICES.items():
        values = download(URL.format(svc=svc, **request))
        if values.shape != (request["ph"], request["pw"]) or values.dtype != np.float32:
            raise ValueError(f"{key} {svc}: neočekávaný rozměr {values.shape} {values.dtype}")
        layers[name] = resample_columns(values, x0, request)
    levels = height_levels(layers["surface"], layers["terrain"])
    tmp = path.with_suffix(".tmp.npy")
    np.save(tmp, levels)
    tmp.replace(path)
    return key, f"max {levels.max() * STEP:.1f} m, nad 2,5 m {np.mean(levels >= 2.5 / STEP):.1%}"


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--jobs", type=int, default=4)
    parser.add_argument("--jen", default="")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    index = json.loads(INDEX.read_text(encoding="utf-8"))
    keys = sorted(index["blocks"]) if not args.jen else args.jen.split(",")
    OUT.mkdir(parents=True, exist_ok=True)
    started = time.time()
    with ThreadPoolExecutor(args.jobs) as pool:
        for n, (key, note) in enumerate(pool.map(lambda k: fetch_block(k, index["origin"], args.force), keys), 1):
            print(f"{n}/{len(keys)} {key}: {note}", flush=True)
    manifest = {
        "services": SERVICES,
        "url": URL,
        "retrievedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "origin": index["origin"],
        "blockMeters": BLOCK,
        "metersPerPixel": 1,
        "levelMeters": STEP,
        "blocks": sorted(p.stem for p in OUT.glob("*_*.npy") if ".tmp" not in p.name),
    }
    (OUT / "index.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"hotovo za {time.time() - started:.0f} s")


if __name__ == "__main__":
    main()
