import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import ingest
import ogc


class OgcTest(unittest.TestCase):
    def test_bilingual_ocr_keeps_greek_only(self):
        rows = [{"locus": "t", "text": "ΤΙΤΛΟΣ"},
                {"locus": "1", "text": "Πᾶν πλῆθος | cum ex 5 μετέχει <note>ipsi</note> ἑνός."}]
        found = ogc.parse(rows, {"bilingual": True}, ingest.split_sentences)
        self.assertEqual(found, [{"ref": "1", "seq": 1, "text": "Πᾶν πλῆθος μετέχει ἑνός."}])

    def test_printed_pages_drop_headers_and_apparatus(self):
        def row(page, line, text):
            return {"locus": f"x_v1_{page:04d}.{line}", "text": text}

        rows = [row(1, 1, "praefatio"), row(2, 1, "ΠΡΟΚΛΟΥ ΕΙΣ ΤΟΝ ΤΙΜΑΙΟΝ Α"), row(2, 2, "τὸ πᾶν ἐστι ζῷ-"),
                row(2, 10, "3 μὲν del. Kroll"), row(3, 2, "ον νοητόν. ἄλλο."), row(4, 1, "κείμενον.")]
        found = ogc.parse(rows, {"volumes": {"1": [2, 3]}}, ingest.split_sentences)
        self.assertEqual([(p["ref"], p["text"]) for p in found],
                         [("1.2#1", "τὸ πᾶν ἐστι ζῷον νοητόν."), ("1.3#1", "ἄλλο.")])


if __name__ == "__main__":
    unittest.main()
