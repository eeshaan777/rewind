from pathlib import Path
from unittest import IsolatedAsyncioTestCase

from backend.trace import trace


class CallTests(IsolatedAsyncioTestCase):
    async def test_identical_siblings_on_one_line(self):
        result = await trace("""int f(int x) {
    return x + 1;
}
int main() {
    return f(1) + f(1);
}""")
        self.assertEqual(result["exitCode"], 4)
        children = []
        for step in result["steps"]:
            stack = step["frames"]
            self.assertEqual(stack[-1]["callId"], 1)
            if len(stack) == 2:
                children.append(stack[0]["callId"])
        self.assertEqual(list(dict.fromkeys(children)), [2, 3])
        self.assertEqual(children, sorted(children))

    async def test_same_call_site_in_a_loop(self):
        result = await trace("""int f(int x) { return x; }
int main() {
    int a = 0;
    for (int i = 0; i < 3; ++i) a += f(2);
    return a;
}""")
        self.assertEqual(result["exitCode"], 6)
        ids = {s["frames"][0]["callId"] for s in result["steps"] if len(s["frames"]) == 2}
        self.assertEqual(ids, {2, 3, 4})

    async def test_fibonacci_tree(self):
        result = await trace(Path("examples/fibonacci.cpp").read_text())
        self.assertEqual(result["output"], "fib(4) = 3\n")
        calls = {}
        retired = set()
        active = set()
        for step in result["steps"]:
            parent = None
            seen = set()
            for frame in reversed(step["frames"]):
                key = frame["callId"]
                self.assertNotIn(key, seen | retired)
                seen.add(key)
                args = [v["value"] for v in frame["locals"] if v.get("argument")]
                signature = (parent, frame["function"], args)
                self.assertEqual(calls.setdefault(key, signature), signature)
                parent = key
            retired.update(active - seen)
            active = seen
        self.assertEqual(len(calls), 10)
        self.assertEqual(calls[1], (None, "main", []))
        self.assertEqual(calls[2], (1, "fib", ["4"]))
        for key, (_, name, args) in calls.items():
            if name == "fib":
                n = int(args[0])
                children = [int(a[0]) for p, _, a in calls.values() if p == key]
                self.assertEqual(children, [n - 1, n - 2] if n >= 2 else [])

    async def test_limit_preserves_active_calls(self):
        result = await trace(Path("examples/fibonacci.cpp").read_text(), limit=8)
        self.assertEqual(result["status"], "step-limit")
        self.assertGreater(len(result["steps"][-1]["frames"]), 1)
        self.assertEqual(result["steps"][-1]["frames"][-1]["callId"], 1)

    async def test_repeated_function_after_exception_unwinds(self):
        result = await trace("""int check(int x) {
    if (x == 1) throw x;
    return x;
}
int main() {
    int n = 0;
    for (int i = 1; i <= 2; ++i) {
        try { n += check(i); }
        catch (int x) { n += x; }
    }
    return n;
}""")
        self.assertEqual(result["exitCode"], 3)
        children = [s["frames"][0] for s in result["steps"] if len(s["frames"]) == 2]
        self.assertEqual({(f["callId"], f["locals"][0]["value"]) for f in children},
                         {(2, "1"), (3, "2")})

    async def test_inline_function_does_not_break_the_recording(self):
        result = await trace("""inline __attribute__((always_inline)) int mul(int x) {
    int y = x * 2;
    return y;
}
int main() {
    int m = mul(2);
    m = mul(m);
    return m;
}""")
        self.assertEqual(result["exitCode"], 8)
        self.assertTrue(all(s["frames"][-1]["function"] == "main" for s in result["steps"]))
