import json
from pathlib import Path
from unittest import IsolatedAsyncioTestCase

from backend.trace import trace
from benchmarks.trace_api import fingerprint
from frontend.record_example import DEST, EXAMPLES


class ExampleTests(IsolatedAsyncioTestCase):
    async def test_bundles_match_source_input_and_observed_results(self):
        for name in EXAMPLES:
            with self.subTest(name=name):
                bundle = json.loads((DEST / f"{name}.json").read_text())
                source = Path(f"examples/{name}.cpp").read_text()
                path = Path(f"examples/{name}.txt")
                stdin = path.read_text() if path.exists() else ""
                self.assertEqual((bundle["source"], bundle["stdin"]), (source, stdin))
                native = await trace(source, stdin=stdin)
                saved = bundle["result"]
                self.assertEqual(native["status"], "exited-normally")
                self.assertEqual(native["output"], saved["output"])
                self.assertEqual(native["exitCode"], saved["exitCode"])
                for step in saved["steps"]:
                    stack = step["frames"]
                    self.assertTrue(stack)
                    for frame in stack:
                        self.assertIn(frame["line"], range(1, len(source.splitlines()) + 1))
                        for item in frame["locals"]:
                            target = item.get("link", {}).get("target")
                            if target:
                                owner = next(f for f in stack if f["callId"] == target["callId"])
                                cell = owner["locals"][target["local"]]
                                if "index" in target:
                                    self.assertIn(target["index"], range(len(cell["elements"])))
                # Source-level stops can vary by GCC/GDB version. When the stops
                # agree, compare the values and relationships at each one too.
                def locations(result):
                    return [[(f["function"], f["line"]) for f in s["frames"]] for s in result["steps"]]

                if locations(native) == locations(saved):
                    self.assertEqual(fingerprint(native), fingerprint(saved))
