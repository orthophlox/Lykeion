import io
import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch, MagicMock
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import budget
import openai_api


@patch.dict(os.environ, {"EXARCHIVO_BUDGET_REQUIRED": "1", "EXARCHIVO_BUDGET_DB": ""})
class BudgetTest(unittest.TestCase):
    def test_missing_settings_stop_before_http(self):
        with patch("urllib.request.urlopen") as send, self.assertRaises(RuntimeError):
            openai_api.post("https://example.invalid", {}, {"model": "test"})
        send.assert_not_called()

    def test_retry_reserves_again_and_caps_output(self):
        response = io.BytesIO(json.dumps({"usage": {"prompt_tokens": 33, "completion_tokens": 42}}).encode())
        error = HTTPError("https://example.invalid", 503, "", {}, None)
        with patch.object(budget, "rpc", side_effect=[{"id": "a", "max_output": 100},
                {"id": "b", "max_output": 80}, {"usd": 0.4}]) as meter, patch("time.sleep"), \
                patch("urllib.request.urlopen", side_effect=[error, response]) as send:
            openai_api.post("https://example.invalid", {}, {"model": "test"})
        self.assertEqual(meter.call_count, 3)
        meter.assert_called_with("openai:test", p_id="b", p_input=33, p_output=42)
        self.assertEqual(json.loads(send.call_args.args[0].data)["max_completion_tokens"], 80)

    def test_ledger_failure_redacts_credentials(self):
        result = MagicMock(returncode=1, stderr="secret daily_budget_exceeded")
        with patch.dict(os.environ, {"EXARCHIVO_BUDGET_DB": "postgres://bot:secret@localhost/db"}), \
                patch("subprocess.run", return_value=result) as run, self.assertRaisesRegex(RuntimeError, "daily_budget_exceeded") as e:
            budget.Reservation("claude:test")
        self.assertNotIn("secret", str(e.exception))
        self.assertNotIn("secret", str(run.call_args.args))
        self.assertNotIn("OPENAI_API_KEY", run.call_args.kwargs["env"])

    def test_no_usage_does_not_release_reservation(self):
        with patch.object(budget, "rpc", return_value={"id": "a", "max_output": 8}) as meter:
            budget.Reservation("openai:test").finish(None, None)
        meter.assert_called_once()
