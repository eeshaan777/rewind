from pathlib import Path
from unittest import IsolatedAsyncioTestCase

from backend.trace import trace


def locals_by_name(frame):
    return {item["name"]: item for item in frame["locals"]}


def resolve(step, item):
    target = item["link"]["target"]
    frame = next(f for f in step["frames"] if f["callId"] == target["callId"])
    return frame["locals"][target["local"]], target.get("index")


class MemoryTests(IsolatedAsyncioTestCase):
    async def test_scalar_pointer_reference_and_cross_frame_array_cell(self):
        result = await trace(Path("examples/references.cpp").read_text())
        self.assertEqual(result["output"], "Total: 20\n")
        steps = [s for s in result["steps"] if s["frames"][0]["function"] == "add"]
        self.assertGreaterEqual(len(steps), 4)
        for step in steps:
            inner, outer = step["frames"]
            args, values = map(locals_by_name, (inner, outer))
            idx = inner["callId"] - 2
            self.assertIn(idx, (0, 1))
            for ref in (args["total"], values["alias"]):
                self.assertEqual(ref["link"]["kind"], "reference")
                self.assertNotIn("address", ref)
                self.assertEqual(ref["link"]["address"], values["sum"]["address"])
                self.assertEqual(resolve(step, ref), (values["sum"], None))
            for ptr in (args["item"], values["cursor"]):
                self.assertEqual(ptr["link"]["kind"], "pointer")
                a = values["prices"]
                self.assertEqual(resolve(step, ptr), (a, idx))
                self.assertEqual(int(ptr["link"]["address"], 16),
                                 int(a["address"], 16) + idx * a["stride"])
            self.assertEqual(values["spare"]["link"], {"kind": "pointer", "address": "0x0"})
        last = result["steps"][-1]
        values = locals_by_name(last["frames"][0])
        self.assertEqual(resolve(last, values["spare"]), (values["sum"], None))
        self.assertEqual(values["sum"]["value"], "20")

    async def test_no_string_read_or_guess_for_unknown_and_wrong_type_pointers(self):
        result = await trace("""int main() {
    int n = 1337;
    int* p = &n;
    int** pp = &p;
    int a[65] = {};
    int* outside = &a[64];
    char* unknown = reinterpret_cast<char*>(1);
    char* wrong = reinterpret_cast<char*>(&n);
    return 0;
}""")
        step = result["steps"][-1]
        values = locals_by_name(step["frames"][0])
        self.assertEqual(resolve(step, values["pp"]), (values["p"], None))
        self.assertEqual(values["unknown"]["value"], "0x1")
        for name in ("unknown", "wrong", "outside"):
            self.assertNotIn("target", values[name]["link"])

    async def test_vector_string_library_steps_and_heap_element_address(self):
        result = await trace(Path("examples/vector.cpp").read_text())
        self.assertEqual(result["status"], "exited-normally")
        self.assertEqual(result["output"], "Scores sorted: highest = 85\n")
        self.assertTrue(all([f["function"] for f in s["frames"]] == ["main"]
                            for s in result["steps"]))
        step = next(s for s in result["steps"] if s["frames"][0]["line"] == 13)
        values = locals_by_name(step["frames"][0])
        scores = values["scores"]
        self.assertEqual(scores["elements"], ["17", "29", "42", "63", "85"])
        self.assertGreaterEqual(scores["capacity"], 5)
        self.assertNotEqual(scores["dataAddress"], scores["address"])
        self.assertEqual(resolve(step, values["top"]), (scores, 4))
        self.assertEqual(values["label"]["value"], '"Scores sorted"')

    async def test_empty_and_capped_containers(self):
        result = await trace("""#include <array>
#include <string>
#include <vector>
int main() {
    std::vector<int> empty;
    std::array<int, 0> zero{};
    std::vector<int> large(100, 7);
    std::vector<bool> packed(5, true);
    std::string text(400, 'a');
    return 0;
}""")
        values = locals_by_name(next(s["frames"][0] for s in result["steps"]
                                     if s["frames"][0]["line"] == 10))
        for name in ("empty", "zero"):
            self.assertEqual(values[name]["elements"], [])
            self.assertEqual(values[name]["length"], 0)
        self.assertEqual(values["large"]["elements"], ["7"] * 64)
        self.assertEqual(values["large"]["length"], 100)
        self.assertEqual(values["packed"]["status"], "unavailable")
        self.assertEqual(values["text"]["length"], 400)
        self.assertTrue(values["text"]["truncated"])
        self.assertLess(len(values["text"]["value"]), 400)

    async def test_input_and_std_array(self):
        result = await trace(Path("examples/prefix.cpp").read_text(),
                             stdin=Path("examples/prefix.txt").read_text())
        self.assertEqual(result["output"], "Sum = 14\n")
        frame = result["steps"][-1]["frames"][0]
        self.assertEqual(locals_by_name(frame)["sums"]["elements"], ["3", "4", "8", "9", "14"])

    async def test_utf8_and_std_array_reference(self):
        result = await trace(r"""#include <string>
#include <array>
int main() {
    std::string name = "Café\n你好";
    std::array<double, 3> a{1, 2, 3};
    double& r = a[1];
    r += 0.5;
    const auto& item = name;
    return 0;
}""")
        step = next(s for s in result["steps"] if s["frames"][0]["line"] == 9)
        values = locals_by_name(step["frames"][0])
        self.assertEqual(values["name"]["value"], '"Café\\n你好"')
        self.assertEqual(values["name"]["length"], 12)
        self.assertEqual(values["a"]["elements"], ["1", "2.5", "3"])
        self.assertEqual(resolve(step, values["r"]), (values["a"], 1))
        self.assertEqual(resolve(step, values["item"]), (values["name"], None))
