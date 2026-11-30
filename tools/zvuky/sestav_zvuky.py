#!/usr/bin/env python3
"""Sestaví zvukové balíky aut z nahrávek stažených z Freesoundu.

Čte tools/zvuky/balicky.json a soubory v data-raw/zvuky/freesound/. Z každé nahrávky
vystřihne úsek, sjednotí hlasitost, udělá z něj plynulou smyčku a změří výšku tónu.
Výstup jde nejdřív do data-raw/kandidat/zvuky/ a s --prevzit do public/audio/auta/.

Balík je jeden soubor MP3. Na jeho začátku je krátký značkovací impulz: hra podle něj
zjistí, o kolik kodér MP3 posunul zvuk, a přesně tak posune všechny smyčky.
"""
import argparse
import json
from pathlib import Path
import shutil
import subprocess

import numpy as np

RATE = 44100
MARK_AT = 0.1  # s, poloha značkovacího impulzu
GAP = 0.25  # s ticha mezi úseky
TARGET_RMS = 10 ** (-20 / 20)
PEAK = 10 ** (-1 / 20)
ROOT = Path(__file__).resolve().parents[2]


def ffmpeg():
    path = shutil.which("ffmpeg")
    if path:
        return path
    import imageio_ffmpeg  # záloha, pokud systém ffmpeg nemá

    return imageio_ffmpeg.get_ffmpeg_exe()


def decode(path):
    """Dekóduje libovolný zvukový soubor na mono float32 při RATE."""
    raw = subprocess.run(
        [ffmpeg(), "-loglevel", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"],
        check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def fundamental(signal, rate=RATE, low=18.0, high=320.0):
    """Základní kmitočet (Hz) podle autokorelace. Pro motor je to kmitočet zážehů."""
    x = signal - np.mean(signal)
    n = 1 << int(np.ceil(np.log2(len(x) * 2)))
    spectrum = np.fft.rfft(x * np.hanning(len(x)), n)
    ac = np.fft.irfft(np.abs(spectrum) ** 2)[: len(x)]
    if ac[0] <= 0:
        return None
    ac = ac / ac[0]
    lo, hi = int(rate / high), min(len(ac) - 2, int(rate / low))
    if hi <= lo:
        return None
    lag = lo + int(np.argmax(ac[lo:hi]))
    best = ac[lag]
    # Kratší perioda se srovnatelnou korelací je správnější (vyhnout se oktávové chybě).
    for divisor in (4, 3, 2):
        short = lag / divisor
        if short >= lo:
            i = int(round(short))
            window = ac[max(lo, i - 2): i + 3]
            if len(window) and window.max() > 0.85 * best:
                lag = max(lo, i - 2) + int(np.argmax(window))
                break
    # Parabolické zpřesnění vrcholu.
    if 0 < lag < len(ac) - 1:
        a, b, c = ac[lag - 1], ac[lag], ac[lag + 1]
        denom = a - 2 * b + c
        lag = lag + (0.5 * (a - c) / denom if denom else 0)
    return rate / lag


def rpm_from_frequency(frequency, cylinders=4):
    """Čtyřdobý motor zažehne každý válec jednou za dvě otáčky."""
    return frequency * 120 / cylinders


def normalize(signal, target=TARGET_RMS):
    rms = np.sqrt(np.mean(signal ** 2))
    if rms <= 1e-6:
        raise ValueError("Úsek je tichý.")
    out = signal * (target / rms)
    peak = np.max(np.abs(out))
    if peak > PEAK:
        out *= PEAK / peak
    return out


def make_loop(signal, start, end, fade, rate=RATE):
    """Smyčka délky end-start. Úsek za koncem se prolne do začátku, takže šev je plynulý."""
    a, b, f = int(start * rate), int(end * rate), int(fade * rate)
    if f <= 0 or a < 0 or b + f > len(signal) or b - a <= 2 * f:
        raise ValueError(f"Výřez {start}–{end} s s prolnutím {fade} s se do nahrávky nevejde.")
    loop = signal[a:b].copy()
    t = (np.arange(f) + 0.5) / f
    fade_in, fade_out = np.sin(t * np.pi / 2), np.cos(t * np.pi / 2)
    loop[:f] = signal[a:a + f] * fade_in + signal[b:b + f] * fade_out
    return loop


def seam_jump(loop):
    """Skok na švu smyčky ve srovnání s běžným rozdílem sousedních vzorků."""
    steps = np.abs(np.diff(loop))
    typical = np.percentile(steps, 99) + 1e-9
    return abs(loop[0] - loop[-1]) / typical


def one_shot(signal, start, end, rate=RATE, fade=0.01):
    a, b = int(start * rate), min(len(signal), int(end * rate))
    clip = signal[a:b].copy()
    f = min(int(fade * rate), len(clip) // 4)
    if f:
        clip[:f] *= np.linspace(0, 1, f)
        clip[-f:] *= np.linspace(1, 0, f)
    return clip


def build_pack(config, sources_dir, rate=RATE):
    """Vrátí (pcm, index). Index obsahuje časy v sekundách od začátku dekódovaného balíku."""
    pieces = [np.zeros(int(MARK_AT * rate))]
    mark = np.zeros(int((GAP + MARK_AT) * rate))
    mark[0] = 0.9
    mark[1] = -0.9
    pieces.append(mark)
    position = sum(len(piece) for piece in pieces)
    index = {"znacka": MARK_AT, "vrstvy": {}, "jednorazove": {}}
    cache = {}
    for item in config["vrstvy"]:
        source = item["zdroj"]
        if source not in cache:
            cache[source] = decode(Path(sources_dir) / f"{source}.mp3")
        signal = cache[source]
        start, end = item["vyrez"]
        if item.get("smycka", True):
            fade = item.get("prolnuti", 0.06)
            clip = normalize(make_loop(signal, start, end, fade, rate), item.get("uroven", TARGET_RMS))
            jump = seam_jump(clip)
            if jump > 1.5:
                raise ValueError(f"{item['nazev']}: skok na švu smyčky {jump:.2f}")
            entry = {"zacatek": position / rate, "konec": (position + len(clip)) / rate, "zdroj": source}
            if item.get("druh") == "motor":
                f0 = fundamental(clip, rate)
                entry["f0"] = round(f0, 2)
                entry["otacky"] = round(rpm_from_frequency(f0, item.get("valce", 4)))
                entry["plyn"] = item.get("plyn", "both")
            for key in ("pohled", "povrch", "druh", "profil"):
                if key in item:
                    entry[key] = item[key]
            index["vrstvy"][item["nazev"]] = entry
        else:
            clip = normalize(one_shot(signal, start, end), item.get("uroven", TARGET_RMS))
            index["jednorazove"][item["nazev"]] = {
                "zacatek": position / rate, "konec": (position + len(clip)) / rate, "zdroj": source,
                **{key: item[key] for key in ("pohled", "profil", "druh") if key in item}}
        pieces += [clip, np.zeros(int(GAP * rate))]
        position += len(clip) + int(GAP * rate)
    pcm = np.concatenate(pieces).astype(np.float32)
    for entry in [*index["vrstvy"].values(), *index["jednorazove"].values()]:
        entry["zacatek"] = round(entry["zacatek"], 5)
        entry["konec"] = round(entry["konec"], 5)
    return pcm, index


def encode_mp3(pcm, path, rate=RATE, bitrate="128k"):
    subprocess.run(
        [ffmpeg(), "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
         "-codec:a", "libmp3lame", "-b:a", bitrate, str(path)],
        input=pcm.tobytes(), check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--zdroje", default=ROOT / "data-raw/zvuky/freesound")
    parser.add_argument("--balicky", default=ROOT / "tools/zvuky/balicky.json")
    parser.add_argument("--prevzit", action="store_true", help="zapsat do public/audio/auta/")
    args = parser.parse_args()
    packs = json.loads(Path(args.balicky).read_text(encoding="utf-8"))["balicky"]
    out_dir = ROOT / ("public/audio/auta" if args.prevzit else "data-raw/kandidat/zvuky")
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest = {}
    for name, config in packs.items():
        pcm, index = build_pack(config, args.zdroje)
        file = f"{name}.mp3"
        encode_mp3(pcm, out_dir / file)
        manifest[name] = {"soubor": file, **index}
        size = (out_dir / file).stat().st_size
        print(f"{file}: {len(pcm) / RATE:.1f} s, {size / 1024:.0f} kB")
        for layer, entry in index["vrstvy"].items():
            if "otacky" in entry:
                print(f"  {layer}: {entry['f0']} Hz ≈ {entry['otacky']} ot./min")
    (out_dir / "index.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
