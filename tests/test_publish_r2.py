import hashlib
from io import BytesIO
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock

from scripts.publish_r2 import publish


class PublishTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.objects = []
        self.client = Mock(spec=["put_object", "get_object"])
        for key in ("index.json", "book.json"):
            (self.root / key).write_bytes(b"[]")
            self.objects.append(dict(key=key, size=2, sha256=hashlib.sha256(b"[]").hexdigest()))

    def run_upload(self):
        publish(self.client, "bucket", "releases/test", self.root, {"objects": self.objects})

    def test_round_trip(self):
        self.client.get_object.side_effect = lambda **kw: {"Body": BytesIO(b"[]")}
        self.run_upload()
        self.assertEqual([c.kwargs["Key"] for c in self.client.put_object.call_args_list],
                         ["releases/test/data/index.json", "releases/test/data/book.json"])
        self.assertEqual(self.client.get_object.call_count, 2)

    def test_bad_download_stops_release(self):
        self.client.get_object.return_value = {"Body": BytesIO(b"wrong")}
        with self.assertRaisesRegex(ValueError, "R2 mismatch"):
            self.run_upload()
        self.client.put_object.assert_called_once()

    def test_bad_build_stops_before_upload(self):
        self.objects[0]["sha256"] = "bad"
        with self.assertRaisesRegex(ValueError, "Build mismatch"):
            self.run_upload()
        self.client.put_object.assert_not_called()
