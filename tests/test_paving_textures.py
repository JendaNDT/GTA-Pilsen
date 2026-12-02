"""Atlas dlažby (E107): rozměr, neutrální průměr barev, normály a seznam podkladů."""
import json
import re
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ATLAS = ROOT / 'public' / 'textures' / 'paving'
SOURCES = json.loads((ROOT / 'tools' / 'paving-textures.json').read_text())


def tiles(name):
    pixels = np.asarray(Image.open(ATLAS / name).convert('RGB')).astype(np.float32)
    return [pixels[r * 512:(r + 1) * 512, c * 512:(c + 1) * 512] for r in range(2) for c in range(3)]


class PavingTextures(unittest.TestCase):
    def test_seznam_podkladu(self):
        self.assertEqual(
            [v['vrstva'] for v in SOURCES.values()],
            ['mozaika', 'betonova_dlazba', 'zulove_kostky', 'asfaltovy_chodnik', 'mlat', 'hlina'],
        )
        for asset, entry in SOURCES.items():
            self.assertGreater(entry['rozmer_mm'], 500, asset)
            for channel in ('Diffuse', 'nor_gl'):
                row = entry[channel]
                self.assertTrue(row['url'].startswith('https://dl.polyhaven.org/'), asset)
                self.assertIn(asset, row['url'])
                self.assertRegex(row['sha256'], re.compile(r'^[0-9a-f]{64}$'))
                self.assertGreater(row['bytes'], 0)

    def test_rozmer_a_neutralni_barva(self):
        for name in ('barva.webp', 'normaly.webp'):
            with Image.open(ATLAS / name) as image:
                self.assertEqual(image.size, (1536, 1024), name)
        # Barvu určuje hra; z fotografie se přenáší jen odchylka od průměru 128.
        for index, tile in enumerate(tiles('barva.webp')):
            mean = tile.reshape(-1, 3).mean(axis=0)
            self.assertTrue(np.all(np.abs(mean - 128) < 1.5), f'vrstva {index}: {mean}')
            self.assertGreater(tile.std(), 3, f'vrstva {index} nemá strukturu')

    def test_normaly_jednotkove(self):
        for index, tile in enumerate(tiles('normaly.webp')):
            normals = tile / 127.5 - 1
            length = np.linalg.norm(normals, axis=2)
            self.assertLess(abs(float(np.median(length)) - 1), 0.02, f'vrstva {index}')
            self.assertGreater(float(normals[..., 2].mean()), 0.5, f'vrstva {index} míří dolů')

    def test_otisky_v_manifestu(self):
        manifest = json.loads((ROOT / 'public' / 'graphics-manifest.json').read_text())['files']
        for name in ('barva.webp', 'normaly.webp'):
            row = manifest['textures/paving/' + name]
            self.assertEqual(row['bytes'], (ATLAS / name).stat().st_size)


if __name__ == '__main__':
    unittest.main()
