"""python -m unittest discover web/tests"""
import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))
import update_prices as p

T, T2 = "2026-01-02T00:00:00Z", "2026-01-01T00:00:00Z"


class Test(unittest.TestCase):
    def test_currencies(self):
        v = p.build({"egp": (50, T), "eur": (1.1, T2), "sar": (4, T)}, {}, T)["v"]
        self.assertEqual(v["eur"], [55, T2, "Yahoo Finance"])
        self.assertEqual(v["sar"][0], 12.5)

    def test_failed_source_keeps_old_value_and_time(self):
        old = {"v": {"xau": [3000, T2, "x"], "usd": [49, T2, "x"]}, "trend": {"day": "2026-01-01", "rows": [1]}}
        new = p.build({"egp": (50, T)}, old, T)
        self.assertEqual((new["v"]["xau"], new["v"]["usd"][0], new["trend"]), ([3000, T2, "x"], 50, old["trend"]))

    def test_edahab(self):
        c = '<span class="num x">%s</span>'
        page = '<time datetime="2026-01-02T00:00:00Z"> >24</span>' + c % "6,434" + c % "6,411" + ">USD</span>" + c % "53.9" + ">EUR</span>" + c % "57.7"
        self.assertEqual(p.edahab(page), {"edSell": (6434, T), "edBuy": (6411, T), "edUsd": (53.9, T), "edEur": (57.7, T)})
        self.assertNotIn("edBuy", p.edahab(page.replace("6,411", "9,999")))

    def test_banks(self):
        row = "<tr><td>Bank</td><td> %s <span>0.2%%</span></td><td>%s 0%%</td></tr>"
        page = '<table class="banklive-table"><tr><th>x</th></tr>' + "".join(row % (57 + i / 10, 58) for i in range(5)) + row % (99, 58) + "</table>" + row % (1, 1)
        got = p.banks(page, T)
        self.assertEqual(got, (57.2, 58, T, 5))
        self.assertEqual(p.build({"bankEur": got}, {}, T)["v"]["bankEur"], [57.2, T, "middle of 5 Egyptian banks"])
        with self.assertRaises(ValueError):
            p.banks("<html>changed</html>", T)

    def test_trend_fills_missing_days(self):
        t = p.build({"tGold": {"a": 311.034768, "b": 622.069536}, "tEur": {"a": 1.1}, "tUsd": {"a": 50}}, {}, T)["trend"]["rows"]
        self.assertEqual(t, [["a", 500, 55, 50], ["b", 1000, 55, 50]])


if __name__ == "__main__":
    unittest.main()
