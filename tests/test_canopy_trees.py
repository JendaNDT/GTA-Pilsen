import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))

import build_canopy_trees as canopy
import fetch_canopy
from build_data import write_pack
from build_landscape import read_pack
from coordinates import ORIGIN


def crown(size, row, col, top, radius):
    """Umělá koruna: kužel s vrcholem top a poloměrem radius (metry, 1 m na bod)."""
    rr, cc = np.mgrid[0:size, 0:size]
    distance = np.hypot(rr - row, cc - col)
    return np.clip(top * (1 - 0.5 * distance / radius), 0, None) * (distance <= radius)


GREEN = np.zeros((32, 32, 3), dtype=np.uint8) + np.array([70, 110, 60], dtype=np.uint8)


class TestCanopyTrees(unittest.TestCase):
    def test_finds_peak_height_and_crown_radius(self):
        height = crown(64, 30, 20, 12.0, 5)
        allowed = np.ones(height.shape, dtype=bool)
        peaks = canopy.find_peaks(height, allowed)
        self.assertEqual(len(peaks), 1)
        row, col, top = peaks[0]
        self.assertLessEqual(abs(row - 30) + abs(col - 20), 1)
        self.assertAlmostEqual(top, 12.0, delta=0.8)
        # Výška klesne pod 60 % (7,2 m) ve vzdálenosti 4 m.
        self.assertAlmostEqual(canopy.crown_radius(height, row, col, top), 4, delta=1)

    def test_two_close_crowns_are_two_trees_and_low_bushes_none(self):
        height = np.maximum(crown(64, 30, 20, 14.0, 4), crown(64, 30, 29, 11.0, 4))
        height = np.maximum(height, crown(64, 50, 50, 2.0, 2))  # keř pod 2,5 m
        peaks = canopy.find_peaks(height, np.ones(height.shape, dtype=bool))
        self.assertEqual(len(peaks), 2)
        self.assertGreater(peaks[0][2], peaks[1][2], "nejvyšší první")

    def test_building_forest_water_and_grey_structure_are_skipped(self):
        height = np.maximum(crown(64, 20, 20, 10.0, 4), crown(64, 44, 44, 10.0, 4)).astype(np.float32)
        levels = np.rint(height / canopy.LEVEL).astype(np.uint8)
        rgb2 = np.repeat(np.repeat(GREEN, 1, axis=0), 1, axis=1)
        none = np.zeros((64, 64), dtype=bool)
        building = none.copy()
        building[10:30, 10:30] = True
        found = canopy.detect_block(levels, rgb2, building, none, none, 100, 200)
        self.assertEqual(len(found), 1)
        x, z, top, radius = found[0]
        self.assertAlmostEqual(x, 144.5, delta=1.1)
        self.assertAlmostEqual(z, 244.5, delta=1.1)
        self.assertEqual(len(canopy.detect_block(levels, rgb2, none, building, none, 0, 0)), 1, "les")
        self.assertEqual(len(canopy.detect_block(levels, rgb2, none, none, building, 0, 0)), 1, "voda")
        # Šedá stavba (jeřáb, stožár) není zelená ani ve stínu.
        grey = np.zeros((32, 32, 3), dtype=np.uint8) + 150
        self.assertEqual(len(canopy.detect_block(levels, grey, none, none, none, 0, 0)), 0)
        # Stín koruny o zeleni nerozhoduje.
        shade = np.zeros((32, 32, 3), dtype=np.uint8) + 35
        self.assertEqual(len(canopy.detect_block(levels, shade, none, none, none, 0, 0)), 2)

    def test_polygon_mask_with_hole_and_margin(self):
        outer = [(2, 2), (18, 2), (18, 18), (2, 18)]
        hole = [(8, 8), (12, 8), (12, 12), (8, 12)]
        mask = canopy.polygon_mask([[outer, hole]], 0, 0, 20)
        self.assertTrue(mask[5, 5])
        self.assertFalse(mask[10, 10], "díra")
        self.assertFalse(mask[0, 0])
        wide = canopy.polygon_mask([[outer]], 0, 0, 20, margin=1.5)
        self.assertTrue(wide[0, 0] or wide[1, 1])

    def test_osm_tree_is_not_doubled_and_gets_height(self):
        trees = [(10.0, 10.0, 14.0, 4.0), (40.0, 40.0, 9.0, 3.0), (80.0, 80.0, 6.0, 2.0)]
        kept, heights = canopy.merge_osm(trees, np.array([11.0, 300.0]), np.array([10.5, 300.0]))
        self.assertEqual([tuple(t[:2]) for t in kept], [(40.0, 40.0), (80.0, 80.0)])
        self.assertAlmostEqual(heights[0], 14.0)
        self.assertEqual(heights[1], 0, "daleko od vrcholu výška neznámá")

    def test_layer_round_trip(self):
        trees = [(12.34, 5.67, 13.4, 3.2), (300.5, 10.0, 6.0, 2.0), (-5.0, 1.0, 9.0, 3.0)]
        arrays = canopy.encode(trees, [0.0, 18.2], (0, 0), 2, 1)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "canopy-trees.bin"
            write_pack(path, {"count": 2}, arrays)
            header, read = read_pack(path)
        self.assertEqual(header["count"], 2)
        self.assertEqual(list(read["start"]), [0, 1, 2], "jeden strom v každé dlaždici, třetí mimo mřížku")
        self.assertAlmostEqual(read["lx"][0] / 256, 12.34, delta=0.004)
        self.assertAlmostEqual(read["lz"][0] / 256, 5.67, delta=0.004)
        self.assertAlmostEqual(256 + read["lx"][1] / 256, 300.5, delta=0.004)
        self.assertAlmostEqual(read["height"][0] * canopy.LEVEL, 13.4, delta=0.1)
        self.assertEqual(int(read["crown"][0]), 32)
        self.assertEqual(list(read["osmHeight"]), [0, 91])

    def test_download_grid_matches_game_meters(self):
        request = fetch_canopy.block_request(1024.0, -2048.0)
        self.assertEqual(request["ph"], 1024)
        step = (request["n"] - request["s"]) / request["ph"]
        self.assertAlmostEqual((request["e"] - request["w"]) / request["pw"], step, places=12)
        self.assertGreaterEqual((request["e"] - request["w"]) * ORIGIN["kx"], 1024)
        # Sloupec s lineárním průběhem se převzorkuje na herní metry bez posunu.
        lon = request["w"] + (np.arange(request["pw"]) + 0.5) * step
        values = np.tile((lon - ORIGIN["lon"]) * ORIGIN["kx"], (2, 1)).astype(np.float64)
        resampled = fetch_canopy.resample_columns(values, 1024.0, request)
        self.assertTrue(np.allclose(resampled[0], 1024.0 + np.arange(1024) + 0.5, atol=1e-6))
        levels = fetch_canopy.height_levels(np.array([310.0, -9999.0, 300.0]), np.array([300.0, 300.0, 302.0]))
        self.assertEqual(list(levels), [50, 0, 0])


if __name__ == "__main__":
    unittest.main()
