"""Translation backup validation."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
from verify_backup import verify_directory, verify_file  # noqa: E402


class BackupValidation(unittest.TestCase):
    def write(self, directory, slug="sample", **updates):
        data = {
            "slug": slug,
            "passages": [{
                "ref": "1#1",
                "current": 2,
                "revisions": [
                    {"id": 1, "body": "초벌"},
                    {"id": 2, "body": "검토한 번역"},
                ],
            }],
            "resources": [],
            "sections": [],
        }
        data.update(updates)
        path = Path(directory) / f"{slug}.json"
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return path

    def test_valid_backup_counts_works_passages_and_revisions(self):
        with tempfile.TemporaryDirectory() as directory:
            self.write(directory)
            self.assertEqual(verify_directory(directory), (1, 1, 2))

    def test_legacy_backup_without_current_is_accepted(self):
        with tempfile.TemporaryDirectory() as directory:
            path = self.write(directory)
            data = json.loads(path.read_text(encoding="utf-8"))
            del data["passages"][0]["current"]
            path.write_text(json.dumps(data), encoding="utf-8")
            self.assertEqual(verify_file(path), (1, 2))

    def test_invalid_current_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = self.write(directory)
            data = json.loads(path.read_text(encoding="utf-8"))
            data["passages"][0]["current"] = 99
            path.write_text(json.dumps(data), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "current"):
                verify_file(path)

    def test_boolean_current_is_rejected_even_when_revision_one_exists(self):
        with tempfile.TemporaryDirectory() as directory:
            path = self.write(directory)
            data = json.loads(path.read_text(encoding="utf-8"))
            data["passages"][0]["current"] = True
            path.write_text(json.dumps(data), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "revision id"):
                verify_file(path)

    def test_duplicate_passage_reference_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = self.write(directory)
            data = json.loads(path.read_text(encoding="utf-8"))
            data["passages"].append(data["passages"][0])
            path.write_text(json.dumps(data), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "중복 ref"):
                verify_file(path)

    def test_empty_directory_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError, "백업 파일이 없습니다"):
                verify_directory(directory)


if __name__ == "__main__":
    unittest.main()
