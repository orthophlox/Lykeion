import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import ingest
import tgl


def line(ref, text):
    return {"label": f"Level-Z {ref}", "blocks": [{"type": "paragraph", "text": text}], "children": []}


class TglTest(unittest.TestCase):
    def test_lines_become_sentences_without_titles(self):
        data = {"sections": [{"label": "Level-Y 2", "blocks": [], "children": [
            line("t1", "{ΤΙΤΛΟΣ"), line("t2", "ΔΕΥΤΕΡΟΣ}"), line(1, "τὸ πᾶν <ζῷ->"),
            line(2, "ἄλλο νοητ-"), line(3, "όν. καὶ ἄλλο.")]}]}
        found = tgl.parse(data, {}, ingest.split_sentences)
        self.assertEqual([(p["ref"], p["text"]) for p in found],
                         [("2.1#1", "τὸ πᾶν ⟨ζῷ-⟩ ἄλλο νοητόν."), ("2.3#1", "καὶ ἄλλο.")])

    def test_references_in_brackets_are_not_split(self):
        data = {"sections": [line(1, "ὥς φησι [Pl. Tim. 34 c] ὁ δια- λεκτικός. ἄλλο.")]}
        found = tgl.parse(data, {}, ingest.split_sentences)
        self.assertEqual([p["text"] for p in found], ["ὥς φησι [Pl. Tim. 34 c] ὁ διαλεκτικός.", "ἄλλο."])

    def test_verse_keeps_one_passage_per_line(self):
        data = {"sections": [{"label": "Poem 1", "blocks": [
            {"type": "line", "ref": "1", "text": "Κλῦθι"}, {"type": "line", "ref": "2", "text": "ἄναξ"}]}]}
        found = tgl.parse(data, {"verse": True}, ingest.split_sentences)
        self.assertEqual([p["ref"] for p in found], ["1.1", "1.2"])


if __name__ == "__main__":
    unittest.main()
