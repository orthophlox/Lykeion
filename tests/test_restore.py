"""Restore preflight validation tests; no Supabase connection is used."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import call, patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import restore  # noqa: E402


class RestorePreflight(unittest.TestCase):
    def write(self, directory, data):
        path = Path(directory) / "sample.json"
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return path

    def test_invalid_backup_stops_before_any_database_write(self):
        with tempfile.TemporaryDirectory() as directory:
            self.write(directory, {
                "slug": "sample",
                "passages": [{
                    "ref": "1#1",
                    "current": 99,
                    "revisions": [{"id": 1, "body": "번역"}],
                }],
                "resources": [],
                "sections": [],
            })
            with patch.object(restore, "push") as push:
                with self.assertRaisesRegex(ValueError, "current"):
                    restore.restore(directory)
                push.assert_not_called()

    def test_valid_backup_runs_preflight_before_restore(self):
        with tempfile.TemporaryDirectory() as directory:
            self.write(directory, {
                "slug": "sample",
                "passages": [],
                "resources": [],
                "sections": [],
            })
            with patch.object(restore, "push") as push, patch.object(restore, "api") as api:
                restore.restore(directory)
                push.assert_has_calls([call(drafts=False), call()])
                api.assert_not_called()

    def test_legacy_backup_uses_last_revision_as_current(self):
        self.assertEqual(restore.current_of({
            "revisions": [{"id": 2}, {"id": 8}, {"id": 5}],
        }), 8)


if __name__ == "__main__":
    unittest.main()
