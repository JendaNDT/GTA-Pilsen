"""Povrch cest a chodníky z OSM (E108): převod štítků, párování se silnicemi a směr stran."""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))

from build_road_surfaces import (  # noqa: E402
    encode, footway_kind, match_roads, sidewalk_sides, surface_code, width_dm)


class Tags(unittest.TestCase):
    def test_povrch(self):
        self.assertEqual(surface_code({}), 0)
        self.assertEqual(surface_code({'surface': 'asphalt'}), 1)
        self.assertEqual(surface_code({'surface': 'paving_stones'}), 3)
        self.assertEqual(surface_code({'surface': 'sett'}), 4)
        self.assertEqual(surface_code({'surface': 'fine_gravel'}), 5)
        self.assertEqual(surface_code({'surface': 'dirt'}), 6)
        self.assertEqual(surface_code({'surface': 'asphalt;sett'}), 1)
        self.assertEqual(surface_code({'surface': 'paved'}), 10)
        self.assertEqual(surface_code({'surface': 'neco_neznameho'}), 11)

    def test_chodniky_po_stranach(self):
        self.assertEqual(sidewalk_sides({}), (0, 0))
        self.assertEqual(sidewalk_sides({'sidewalk': 'both'}), (1, 1))
        self.assertEqual(sidewalk_sides({'sidewalk': 'left'}), (1, 2))
        self.assertEqual(sidewalk_sides({'sidewalk': 'right'}), (2, 1))
        self.assertEqual(sidewalk_sides({'sidewalk': 'separate'}), (3, 3))
        self.assertEqual(sidewalk_sides({'sidewalk': 'no'}), (2, 2))
        # Podrobnější štítky stran mají přednost.
        self.assertEqual(sidewalk_sides({'sidewalk': 'both', 'sidewalk:right': 'separate'}), (1, 3))
        self.assertEqual(sidewalk_sides({'sidewalk:both': 'no', 'sidewalk:left': 'yes'}), (1, 2))

    def test_druh_pesiny_a_sirka(self):
        self.assertEqual(footway_kind({'footway': 'sidewalk'}), 1)
        self.assertEqual(footway_kind({'footway': 'crossing'}), 2)
        self.assertEqual(footway_kind({'footway': 'traffic_island'}), 3)
        self.assertEqual(footway_kind({}), 0)
        self.assertEqual(width_dm({'width': '2.5'}), 25)
        self.assertEqual(width_dm({'width': '3 m'}), 30)
        self.assertEqual(width_dm({'width': '1,8'}), 18)
        self.assertEqual(width_dm({'width': '0.1'}), 0)
        self.assertEqual(width_dm({'width': '45'}), 0)
        self.assertEqual(width_dm({'width': 'široká'}), 0)

    def test_obracena_silnice_prohodi_strany(self):
        tags = {'surface': 'asphalt', 'sidewalk:left': 'yes', 'sidewalk:right': 'separate'}
        self.assertEqual(encode(tags, False), (1, 1 | (3 << 2), 0, 0))
        self.assertEqual(encode(tags, True), (1, 3 | (1 << 2), 0, 0))


class Matching(unittest.TestCase):
    ways = {
        10: (11, [(0, 0), (10, 0.03), (20, 0), (30, 0)], {}),
        11: (16, [(0, 3), (30, 3)], {}),
        12: (11, [(0, 50), (10, 50), (20, 50)], {}),
    }

    def test_parovani_podle_uzlu(self):
        roads = [
            (11, [(0, 0), (10, 0), (30, 0)]),       # zjednodušená cesta 10
            (11, [(30, 0), (20, 0), (0, 0)]),       # obrácená (oneway=-1)
            (16, [(0, 3), (30, 3)]),                # pěšina 11
            (16, [(0, 0), (30, 0)]),                # jiná třída: nepřiřadí se cestě 10
            (11, [(5, 50), (10, 50), (20, 50)]),    # oříznutý začátek na hranici mapy
            (11, [(100, 100), (110, 100)]),         # cesta už v mapě není
        ]
        self.assertEqual(match_roads(roads, self.ways),
                         [(10, False), (10, True), (11, False), (None, False), (12, False), (None, False)])

    def test_vrstva_v_public(self):
        data = json.loads((ROOT / 'public' / 'data' / 'road-surfaces.json').read_text())
        self.assertEqual(data['version'], 1)
        lengths = {len(data[name]) for name in ('surface', 'sidewalk', 'footway', 'width')}
        self.assertEqual(len(lengths), 1)
        self.assertLessEqual((ROOT / 'public' / 'data' / 'road-surfaces.json').stat().st_size, 400_000)


if __name__ == '__main__':
    unittest.main()
