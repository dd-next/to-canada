"""Offline receipt, failure isolation and retained-history checks for PEI captures."""
from datetime import datetime
from hashlib import sha256
from pathlib import Path
import io
import json
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import import_pei
from run import refresh
from test_updates import source_inputs, NOW, LATER
from sources import PEI_PAGE

CAPTURED = "2026-12-08T08:00:00Z"
CLOCK = datetime.fromisoformat("2026-12-08T09:00:00Z")


def pei_state(feed):
    return next(s for s in feed["sources"] if s["id"] == import_pei.SOURCE)


class ManualPEI(unittest.TestCase):
    def setUp(self):
        inputs = source_inputs()
        table = inputs[PEI_PAGE]
        self.body = (f'<html><head><link rel="canonical" href="{PEI_PAGE}"></head>'
                     f'<body>{table}</body></html>').encode()
        feed = refresh({}, inputs.__getitem__, NOW)
        inputs[PEI_PAGE] = "<title>Radware Page</title>"
        self.inputs = inputs
        self.failed = refresh(feed, inputs.__getitem__, LATER)

    def test_new_draw_and_receipt_preserve_every_other_feed_and_failed_status(self):
        new = self.body.replace(b"<tr><td>Total", b"<tr><td>12/7/2026</td><td>0</td><td>-</td>"
                                b"<td>40</td><td>40</td></tr><tr><td>Total").replace(b"334", b"374")
        result, receipt = import_pei.preview(self.failed, new, CAPTURED, CLOCK)
        self.assertEqual(receipt["sha256"], sha256(new).hexdigest())
        self.assertEqual(receipt["count"], 4)
        for key in ("status", "lastCheckedAt", "lastSuccessfulCheckAt", "error"):
            self.assertEqual(pei_state(result)[key], pei_state(self.failed)[key])
        self.assertEqual(pei_state(result)["coverageEnd"], "2026-12-07")
        self.assertEqual(pei_state(result)["count"], 4)
        for key, id_key in (("entries", "sourceId"), ("sources", "id")):
            others = lambda feed: [r for r in feed[key] if r[id_key] != import_pei.SOURCE]
            self.assertEqual(others(result), others(self.failed))
        again = refresh(result, self.inputs.__getitem__, "2026-12-08T10:00:00Z")
        self.assertEqual(pei_state(again)["manualCheck"], receipt)
        self.assertEqual(pei_state(again)["lastSuccessfulCheckAt"], NOW)
        self.assertEqual(pei_state(again)["count"], 4)
        pei_state(again)["manualCheck"]["sha256"] = "not-a-digest"
        with self.assertRaisesRegex(ValueError, "receipt"):
            import_pei.validate_feed(again)

    def test_invalid_or_incomplete_capture_cannot_displace_history(self):
        for body in (b"<title>Radware Page</title>", self.body[:-8],
                     self.body.replace(PEI_PAGE.encode(), b"https://example.org/draws"),
                     self.body.replace(b"334", b"335"), self.body.replace(b"11/09", b"11/20"),
                     self.body.replace(b"11/20", b"12/30"), self.body.replace(b"11/09", b"11/10")):
            with self.subTest(body=body[-120:]), self.assertRaises(ValueError):
                import_pei.preview(self.failed, body, CAPTURED, CLOCK)
        for timestamp in (NOW, "2026-12-08T14:00:00Z", "2026-12-08", "2026-12-08T08:00:00"):
            with self.subTest(timestamp=timestamp), self.assertRaises(ValueError):
                import_pei.preview(self.failed, self.body, timestamp, CLOCK)

    def test_automatic_reconciliation_and_year_rollover(self):
        table = source_inputs()[PEI_PAGE]
        for broken in (table.replace("334", "335"), table.replace("for 2026", "for 2027"),
                       table.split("<tr><td>Total")[0] + "</tbody></table>"):
            self.inputs[PEI_PAGE] = broken
            result = refresh(self.failed, self.inputs.__getitem__, CAPTURED)
            self.assertEqual(pei_state(result)["status"], "failed")
            self.assertEqual(pei_state(result)["lastSuccessfulCheckAt"], NOW)
            self.assertEqual(pei_state(result)["count"], 3)
            self.assertEqual(sum(s["status"] == "failed" for s in result["sources"]), 1)
        self.inputs[PEI_PAGE] = table.replace("2026", "2027")
        result = refresh(self.failed, self.inputs.__getitem__, "2027-12-08T08:00:00Z")
        self.assertEqual(pei_state(result)["status"], "ok")
        self.assertEqual(pei_state(result)["count"], 6)
        self.assertEqual(pei_state(result)["coverageStart"], "2026-01-15")

    def test_automated_truncation_is_a_failed_check(self):
        self.inputs[PEI_PAGE] = source_inputs()[PEI_PAGE].replace("11/09/2026", "11/10/2026")
        result = refresh(self.failed, self.inputs.__getitem__, CAPTURED)
        self.assertEqual(pei_state(result)["status"], "failed")
        self.assertIn("missing", pei_state(result)["error"])
        self.assertEqual(pei_state(result)["lastSuccessfulCheckAt"], NOW)

    def test_preview_is_read_only_and_apply_checks_exact_digest(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            file, snapshot = path / "draws.html", path / "updates.json"
            file.write_bytes(self.body)
            before = json.dumps(self.failed)
            snapshot.write_text(before)
            args = ["import_pei", str(file), "--captured-at", CAPTURED]
            with patch.object(import_pei, "OUTPUT", snapshot), patch.object(import_pei, "ROOT", path), \
                    patch.object(sys, "argv", args), patch.object(import_pei, "datetime", wraps=datetime) as clock:
                clock.now.return_value = CLOCK
                import_pei.main()
                self.assertEqual(snapshot.read_text(), before)
                args.extend(["--apply", "bad-digest"])
                with patch.object(sys, "stderr", io.StringIO()), self.assertRaises(SystemExit):
                    import_pei.main()
                self.assertEqual(snapshot.read_text(), before)
                args[-1] = sha256(self.body).hexdigest()
                import_pei.main()
                self.assertEqual(pei_state(json.loads(snapshot.read_text()))["manualCheck"]["sha256"], args[-1])


if __name__ == "__main__":
    unittest.main()
