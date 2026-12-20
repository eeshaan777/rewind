from pathlib import Path
from unittest import IsolatedAsyncioTestCase

from backend.trace import trace


class TraceTests(IsolatedAsyncioTestCase):
    async def test_search(self):
        source = Path("examples/search.cpp").read_text()
        result = await trace(source)
        self.assertEqual(result["exitCode"], 0)
        self.assertEqual(result["output"], "Found at index 5\n")
        frames = [step["frames"][0] for step in result["steps"]]
        self.assertEqual(frames[0]["locals"], [])
        checks = [f for f in frames if "if (a[mid] ==" in source.splitlines()[f["line"] - 1]]
        values = [{v["name"]: v for v in f["locals"]} for f in checks]
        self.assertEqual([v["mid"]["value"] for v in values], ["3", "5"])
        self.assertEqual(values[0]["a"]["elements"], "2 5 8 12 16 23 38".split())

    async def test_recursion(self):
        result = await trace("""int count(int n) {
    if (n == 0) return 0;
    return count(n - 1);
}
int main() {
    return count(2);
}""")
        stack = max((step["frames"] for step in result["steps"]), key=len)
        self.assertEqual([f["function"] for f in stack], ["count"] * 3 + ["main"])
        self.assertEqual([f["locals"][0]["value"] for f in stack[:-1]], ["0", "1", "2"])

    async def test_limit(self):
        result = await trace("int main() {\n int n = 0;\n while (n < 100)\n ++n;\n}", limit=5)
        self.assertEqual(result["status"], "step-limit")
        self.assertEqual(len(result["steps"]), 5)

    async def test_compile_error(self):
        result = await trace("int main() { return missing; }")
        self.assertEqual(result["status"], "compile-error")
        self.assertIn("missing", result["diagnostics"])

    async def test_limit_does_not_resume_after_last_snapshot(self):
        # This one-line program exits if the recorder steps once more.
        result = await trace("int main() { return 42; }", limit=1)
        self.assertEqual(result["status"], "step-limit")
        self.assertEqual(len(result["steps"]), 1)

    async def test_output_boundary(self):
        for count in (65536, 65537):
            with self.subTest(count=count):
                result = await trace(f"""#include <cstdio>
int main() {{
    std::printf("%0{count}d", 0);
    return 0;
}}""")
                self.assertEqual(result["output"], "0" * 65536)
                self.assertEqual(result.get("outputTruncated", False), count > 65536)

    async def test_nonzero_exit(self):
        result = await trace("int main() { return 42; }")
        self.assertEqual(result["status"], "exited")
        self.assertEqual(result["exitCode"], 42)
        self.assertIsNone(result["signal"])

    async def test_snapshot_encoding_and_integer_boundaries(self):
        result = await trace(r"""int main() {
    int café = 8;
    char text[] = {'"', '\\', '\n', '\t', '\0'};
    unsigned int u[] = {0, 4294967295U};
    int a[] = {-2147483647 - 1, 0, 2147483647};
    return 0;
}""")
        frame = result["steps"][-1]["frames"][0]
        values = {item["name"]: item for item in frame["locals"]}
        self.assertIsInstance(frame["line"], int)
        self.assertEqual(values["café"]["value"], "8")
        self.assertEqual(values["a"]["length"], 3)
        self.assertEqual(values["a"]["elements"], ["-2147483648", "0", "2147483647"])
        self.assertEqual(values["u"]["elements"], ["0", "4294967295"])
        self.assertEqual(values["text"]["elements"][:3], ["34 '\"'", r"92 '\\'", r"10 '\n'"])

    async def test_large_output_does_not_block_or_reorder_streams(self):
        result = await trace("""#include <cstdio>
int main() {
    std::fputs("first", stdout);
    std::fflush(stdout);
    std::fputs("second", stderr);
    std::printf("%02097152d", 0);
    return 42;
}""")
        self.assertEqual(result["exitCode"], 42)
        self.assertEqual(result["output"], "firstsecond".ljust(65536, "0"))
        self.assertTrue(result["outputTruncated"])

    async def test_deep_recursion_keeps_only_whole_snapshots(self):
        result = await trace("""int count(int n) {
    if (!n) return 0;
    return count(n - 1);
}
int main() {
    return count(250);
}""")
        self.assertEqual(result["status"], "trace-limit")
        self.assertEqual(len(result["steps"][-1]["frames"]), 128)
        for step in result["steps"]:
            self.assertEqual(step["frames"][-1]["function"], "main")
            self.assertEqual(set(step), {"frames"})
