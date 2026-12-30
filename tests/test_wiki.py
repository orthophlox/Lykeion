from pathlib import Path
from tempfile import TemporaryDirectory
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import wiki


class WikiTests(unittest.TestCase):
    pages = [{"slug": "soul", "latest": 1, "approved": 1, "protected": False}]
    versions = [{"slug": "soul", "version": 1, "name": "영혼", "summary": "첫 판",
                 "created_at": "2026-01-01T00:00:00Z", "reviewed_at": "2026-01-01T01:00:00Z", "terms": "ψυχή",
                 "body": "[[원전:plato-phaedo:64c#4|파이돈]]"}]

    @patch("wiki.write_json")
    def test_reject_private_notes_or_incomplete_history(self, write):
        for versions, notes in [(self.versions, [{"report": True, "closed": False}]), ([], [])]:
            with patch("wiki.select_all", side_effect=[self.pages, versions, notes]), self.assertRaises(ValueError):
                wiki.backup()
        write.assert_not_called()

    @patch("wiki.write_json")
    @patch("openai_api.ask", return_value=('{"paragraph":"제안"}', {}))
    def test_draft_only_uses_approved_sources(self, ask, write):
        data = {"pages": self.pages, "versions": self.versions, "discussion": ["private-label"]}
        book = {"passages": [{"ref": "64c#4", "text": "example-source"}]}
        with patch("wiki.read_json", side_effect=[data, book]):
            wiki.draft("soul", "test")
        self.assertIn("example-source", ask.call_args.args[-1])
        self.assertNotIn("private-label", ask.call_args.args[-1])
        self.assertEqual(write.call_args.args[1]["version"], 1)
        with patch("wiki.read_json", return_value=data), self.assertRaises(ValueError):
            wiki.draft("missing", "test")
        self.assertEqual(ask.call_count, 1)

    @patch("wiki.api")
    def test_restore(self, api):
        data = {"pages": self.pages, "versions": self.versions, "discussion": []}
        with patch("wiki.read_json", return_value=data):
            wiki.restore()
            api.assert_not_called()
            wiki.restore(False)
            api.assert_called_once_with("POST", "rpc/wiki_restore", {"p_data": data})
            data["pages"] = self.pages + [dict(self.pages[0], slug="mind", aliases=["soul"])]
            with self.assertRaisesRegex(ValueError, "주소 충돌"):
                wiki.restore(False)
            self.assertEqual(api.call_count, 1)

    def test_backup_detaches_hidden_parent(self):
        note = {"id": 3, "parent_id": 2, "report": False, "closed": False, "slug": "soul", "version": 1,
                "body": "답글", "created_at": "2026-01-01T02:00:00Z"}
        with TemporaryDirectory() as tmp, patch("wiki.BACKUP", Path(tmp) / "public.json"):
            with patch("wiki.select_all", side_effect=[self.pages, self.versions, [note], self.pages, [{"id": 3}]]):
                wiki.backup()
            data = wiki.read_json(wiki.BACKUP)
        self.assertIsNone(data["discussion"][0]["parent_id"])
        data["discussion"][0]["parent_id"] = 2
        with self.assertRaisesRegex(ValueError, "토론 연결"):
            wiki.validate_backup(data)

    def test_partial_write_preserves_backup(self):
        def interrupted(path, data):
            path.write_text("{")
            raise OSError("disk full")

        with TemporaryDirectory() as tmp, patch("wiki.BACKUP", Path(tmp) / "public.json"):
            wiki.BACKUP.write_text("previous")
            with patch("wiki.select_all", side_effect=[self.pages, self.versions, [], self.pages, []]), patch("wiki.write_json", interrupted):
                with self.assertRaises(OSError):
                    wiki.backup()
            self.assertEqual(wiki.BACKUP.read_text(), "previous")
            self.assertEqual(list(Path(tmp).iterdir()), [wiki.BACKUP])

    @patch("wiki.api")
    def test_invalid_backup_never_reaches_database(self, api):
        for changes in ({"version": True}, {"summary": None}, {"reviewed_at": None},
                        {"created_at": "bad"}, {"body": "x" * 30001}):
            data = {"pages": self.pages, "versions": [dict(self.versions[0], **changes)], "discussion": []}
            with patch("wiki.read_json", return_value=data), self.assertRaises(ValueError):
                wiki.restore(False)
        api.assert_not_called()

    @patch("wiki.write_json")
    def test_comment_hidden_during_export(self, write):
        note = {"id": 7, "report": False, "closed": False, "slug": "soul", "version": 1,
                "body": "숨김", "created_at": "2026-01-01T02:00:00Z"}
        with patch("wiki.select_all", side_effect=[self.pages, self.versions, [note], self.pages, []]):
            with self.assertRaisesRegex(ValueError, "백업 도중"):
                wiki.backup()
        write.assert_not_called()
