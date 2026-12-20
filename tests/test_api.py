from pathlib import Path
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch

import httpx

from backend.main import app
from backend.trace import trace

SEARCH = Path("examples/search.cpp").read_text()


class ApiTests(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1:8000"
        )
        self.addAsyncCleanup(self.client.aclose)

    async def test_search(self):
        response = await self.client.post(
            "/api/trace", json={"source": SEARCH}, headers={"Origin": "http://127.0.0.1:5173"}
        )
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual(result["output"], "Found at index 5\n")
        self.assertEqual(result["exitCode"], 0)
        checks = []
        for step in result["steps"]:
            frame = step["frames"][0]
            if frame["line"] == 9:
                values = {v["name"]: v.get("value") for v in frame["locals"]}
                checks.append(tuple(values[k] for k in ("low", "mid", "high")))
        self.assertEqual(checks, [("0", "3", "6"), ("4", "5", "6")])

    async def test_compile_error(self):
        response = await self.client.post("/api/trace", json={"source": "int x = missing;"})
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual(result["status"], "compile-error")
        self.assertIn("missing", result["diagnostics"])
        self.assertEqual(result["steps"], [])
        self.assertNotIn("output", result)

    async def test_limit(self):
        response = await self.client.post("/api/trace", json={"source": SEARCH, "limit": 5})
        result = response.json()
        self.assertEqual(result["status"], "step-limit")
        self.assertEqual(len(result["steps"]), 5)

    async def test_standard_input(self):
        source = """#include <cstdio>
int main() {
    int n = 0;
    if (std::scanf("%d", &n) == 1)
        std::printf("%d", 2 * n);
    return 0;
}"""
        for data, expected in [("  21\n", "42"), ("", "")]:
            response = await self.client.post("/api/trace", json={"source": source, "stdin": data})
            self.assertEqual(response.json()["output"], expected)

    async def test_validation(self):
        invalid = [{}, {"source": ""}, {"source": " \n"}, {"source": "é" * 32769},
                   {"source": SEARCH, "extra": True}, {"source": SEARCH, "stdin": 2},
                   {"source": SEARCH, "stdin": "é" * 32769}]
        invalid.extend({"source": SEARCH, "limit": n} for n in (0, 501, True, "5", 1.5))
        with patch("backend.main.trace") as recorder:
            for body in invalid:
                with self.subTest(limit=body.get("limit")):
                    response = await self.client.post("/api/trace", json=body)
                    self.assertEqual(response.status_code, 422)
            recorder.assert_not_awaited()

    async def test_local_only(self):
        with patch("backend.main.trace") as recorder:
            for headers, code in [({"Origin": "https://example.org"}, 403),
                                  ({"Origin": "null"}, 403), ({"Host": "example.org"}, 400)]:
                response = await self.client.post("/api/trace", json={"source": SEARCH},
                                                  headers=headers)
                self.assertEqual(response.status_code, code)
            recorder.assert_not_awaited()

    async def test_recorder_errors(self):
        for error, code, message in [
            (TimeoutError(), 504, "timed out"),
            (FileNotFoundError(2, "Missing", "gdb"), 503, "gdb"),
            (RuntimeError("Stopped outside main.cpp"), 500, "outside main.cpp"),
        ]:
            with patch("backend.main.trace", side_effect=error) as recorder:
                response = await self.client.post("/api/trace", json={"source": "\n" + SEARCH})
                recorder.assert_awaited_once_with("\n" + SEARCH, 500, stdin="")
                self.assertEqual(response.status_code, code)
                self.assertIn(message, response.json()["detail"])

    async def test_compression_preserves_the_trace(self):
        async def record(encoding: str):
            return await self.client.post("/api/trace", json={"source": SEARCH},
                                          headers={"Accept-Encoding": encoding})

        # Compare the same native run. ASLR may relocate storage on another run.
        native = await trace(SEARCH)
        with patch("backend.main.trace", return_value=native):
            compressed = await record("gzip")
            plain = await record("identity")
        self.assertEqual(compressed.headers["content-encoding"], "gzip")
        self.assertNotIn("content-encoding", plain.headers)
        self.assertEqual(compressed.content, plain.content)
        self.assertLess(int(compressed.headers["content-length"]), len(plain.content))
