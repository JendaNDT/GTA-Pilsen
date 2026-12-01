from pathlib import Path
import struct
import sys
import tempfile
from types import SimpleNamespace
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from build_lamp_survey import (
    WALL_CELLS,
    WIRE_CELLS,
    decode_rad50,
    dedup_dgn_rows,
    merge_lamp_sources,
    pole_row,
    read_dgn_cells,
    sjtsk_to_wgs84,
    sjtsk_to_wgs84_pure,
)


def _encode_me32(val):
    u = val & 0xFFFFFFFF
    return struct.pack("<HH", (u >> 16) & 0xFFFF, u & 0xFFFF)


def _encode_rad50_3(text):
    alphabet = " ABCDEFGHIJKLMNOPQRSTUVWXYZ$.%0123456789"
    padded = (text + "   ")[:3]
    a, b, c = (alphabet.index(ch) for ch in padded)
    return a * 1600 + b * 40 + c


def _build_test_dgn(cells):
    # Type 9 (TCB): 1000 sub/master (m -> mm), 1 uor/sub
    tcb = bytearray(1140)
    tcb[0] = 0
    tcb[1] = 9
    struct.pack_into("<H", tcb, 2, (len(tcb) - 4) // 2)
    tcb[1112:1116] = _encode_me32(1000)
    tcb[1116:1120] = _encode_me32(1)
    chunks = [bytes(tcb)]
    for name, x_m, y_m, deleted in cells:
        rec = bytearray(96)
        rec[0] = 1
        rec[1] = 2 | (0x80 if deleted else 0)
        struct.pack_into("<H", rec, 2, (len(rec) - 4) // 2)
        struct.pack_into("<HH", rec, 38, _encode_rad50_3(name[:3]), _encode_rad50_3(name[3:6]))
        rec[84:88] = _encode_me32(round(x_m * 1000))
        rec[88:92] = _encode_me32(round(y_m * 1000))
        chunks.append(bytes(rec))
    chunks.append(b"\xff\xff")
    return b"".join(chunks)


class LampSurveyTest(unittest.TestCase):
    def test_samostatny_sloup_uvnitr_mapy(self):
        node = SimpleNamespace(id=7, location=SimpleNamespace(lat=49.7475, lon=13.3776), tags={})
        bounds = dict(minX=-10, maxX=10, minZ=-10, maxZ=10)
        self.assertEqual(pole_row(node, bounds), [7, 0, 0])
        for tags in [{"lamp_mount": "wall"}, {"support": "wall_mounted"}, {"layer": "1"}]:
            node.tags = tags
            self.assertIsNone(pole_row(node, bounds))
        node.tags = {}
        node.location.lon += 1
        self.assertIsNone(pole_row(node, bounds))

    def test_rad50_a_cteni_dgn_bunek(self):
        self.assertEqual((decode_rad50(_encode_rad50_3("LAP")) + decode_rad50(_encode_rad50_3("R"))).strip(), "LAPR")
        payload = _build_test_dgn([
            ("LA", -821900.5, -1070500.25, False),
            ("LAPR", -821910.0, -1070510.0, False),
            ("LAO", -821920.0, -1070520.0, False),
            ("LATAB", -821930.0, -1070530.0, True),  # smazaný záznam
        ])
        with tempfile.TemporaryDirectory() as tmp:
            dgn_path = Path(tmp) / "test.dgn"
            dgn_path.write_bytes(payload)
            cells = read_dgn_cells(dgn_path)
        self.assertEqual(len(cells), 2)
        self.assertEqual(cells[0][0], "LA")
        self.assertAlmostEqual(cells[0][1], -821900.5, places=3)
        self.assertAlmostEqual(cells[0][2], -1070500.25, places=3)
        self.assertEqual(cells[1][0], "LAPR")

    def test_prevod_sjtsk_na_wgs84(self):
        # Náměstí Republiky v Plzni (přibližně 49.7475° N, 13.3776° E)
        lat_pure, lon_pure = sjtsk_to_wgs84_pure(-821810.0, -1070435.0)
        self.assertTrue(49.74 < lat_pure < 49.76)
        self.assertTrue(13.37 < lon_pure < 13.39)
        lat, lon = sjtsk_to_wgs84(-821810.0, -1070435.0)
        # Shoda s pyproj (pokud je nainstalovaný) musí být pod 1 cm
        self.assertAlmostEqual(lat, lat_pure, places=5)
        self.assertAlmostEqual(lon, lon_pure, places=5)

    def test_slouceni_dgn_a_osm_mimo_plzen(self):
        bounds = dict(minX=-1000, maxX=1000, minZ=-1000, maxZ=1000)
        # Čtvercový městský obvod Plzně [-100..100, -100..100]
        districts = [[1, [[-100, -100, 100, -100, 100, 100, -100, 100, -100, -100]]]]
        dgn_xz = [
            (10.0, 20.0),
            (10.5, 20.2),   # duplicita < 1,2 m -> vynechat
            (105.0, 0.0),   # okrajový DGN sloup těsně za hranicí
            (2000.0, 0.0),  # mimo mapu -> vynechat
        ]
        osm_rows = [
            [5001, 50.0, 50.0],    # uvnitř Plzně -> vynechat (platí plzeňský pasport)
            [5002, 106.0, 0.5],    # blíž než 3 m k okrajovému DGN sloupu -> vynechat
            [5003, 500.0, 500.0],  # mimo Plzeň -> zachovat
        ]
        merged = merge_lamp_sources(dgn_xz, osm_rows, bounds, districts=districts)
        self.assertEqual(merged, [
            [1, 10.0, 20.0],
            [2, 105.0, 0.0],
            [5003, 500.0, 500.0],
        ])

    def test_nastenne_a_prevesne_bunky_z_dgn(self):
        payload = _build_test_dgn([
            ("LA", -821900.0, -1070500.0, False),
            ("LAO", -821910.0, -1070510.0, False),
            ("LAP", -821920.0, -1070520.0, False),
            ("LAZE", -821930.0, -1070530.0, False),
        ])
        with tempfile.TemporaryDirectory() as tmp:
            dgn_path = Path(tmp) / "test.dgn"
            dgn_path.write_bytes(payload)
            wall_cells = read_dgn_cells(dgn_path, WALL_CELLS)
            wire_cells = read_dgn_cells(dgn_path, WIRE_CELLS)
        self.assertEqual([c[0] for c in wall_cells], ["LAO"])
        self.assertEqual([c[0] for c in wire_cells], ["LAP"])
        bounds = dict(minX=-100, maxX=100, minZ=-100, maxZ=100)
        deduped = dedup_dgn_rows([(5.0, 5.0), (5.5, 5.4), (20.0, -10.0), (500.0, 0.0)], bounds)
        self.assertEqual(deduped, [[1, 5.0, 5.0], [2, 20.0, -10.0]])
