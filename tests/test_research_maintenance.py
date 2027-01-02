import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"pipeline"))
from check_references import inspect_link


class References(unittest.TestCase):
    @patch("check_references.HTTPSConnection")
    def test_only_approved_destinations(self, connect):
        for url in ["http://doi.org/", "https://foo@doi.org/", "https://doi.org:8080/",
                    "https://doi.org.evil.invalid/", "https://127.0.0.1/"]:
            self.assertIn(inspect_link(url,True), ("manual","invalid"))
        connect.assert_not_called()

    @patch("check_references.HTTPSConnection")
    def test_redirects_are_not_followed(self, connect):
        client = connect.return_value
        for code, expected in [(301,"redirect"),(403,"review-403"),(404,"missing"),(200,"ok")]:
            client.getresponse.return_value.status = code
            self.assertEqual(inspect_link("https://doi.org/10.1/test",True),expected)
        self.assertEqual(client.request.call_count,4)
