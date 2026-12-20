"""Export a deterministic source archive from this project, independent of Git."""
import hashlib
import stat
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "release" / "rewind-1.0.0.zip"
EXAMPLES = ("search", "fibonacci", "references", "vector", "prefix")
FILES = (
    "README.md", ".gitignore", ".github/workflows/check.yml", "requirements.txt", "rewind",
    "scripts/release.py", "examples/prefix.txt", "frontend/index.html", "frontend/record_example.py",
    "frontend/package.json", "frontend/package-lock.json", "frontend/tsconfig.json", "frontend/pack.mjs",
    "frontend/vite.config.ts", "frontend/playwright.config.ts", "frontend/public/rewind.svg",
    "frontend/public/cpp.svg", "docs/recorder.md", "docs/verification.md",
    "docs/measurements/api.json", "docs/measurements/browser.ndjson", "docs/media/search.png",
    "docs/media/lagoon.png", "docs/media/paper.png", "docs/media/calls.png", "docs/media/memory.png", "docs/media/rewind.mp4",
)
SOURCES = ("backend/*.py", "benchmarks/*.py", "tests/test_*.py", "frontend/tests/*.ts",
           "frontend/src/*.ts", "frontend/src/*.tsx", "frontend/src/*.css")


def public_files() -> list[Path]:
    paths = {ROOT / name for name in FILES}
    for name in EXAMPLES:
        paths.add(ROOT / "examples" / f"{name}.cpp")
        paths.add(ROOT / "frontend/src/recordings" / f"{name}.json")
    for pattern in SOURCES:
        matches = list(ROOT.glob(pattern))
        if not matches:
            raise FileNotFoundError(pattern)
        paths.update(matches)
    for path in paths:
        if not path.is_file() or path.resolve() != path or path.name.startswith(".env"):
            raise ValueError(f"Expected a regular project file: {path.name}")
        if path.suffix not in {".png", ".mp4"} and str(Path.home()).encode() in path.read_bytes():
            raise ValueError(f"Contains a local home directory: {path.name}")
    return sorted(paths)


def build() -> None:
    files = public_files()
    OUTPUT.parent.mkdir(exist_ok=True)
    with ZipFile(OUTPUT, "w", compression=ZIP_DEFLATED) as archive:
        for path in files:
            item = ZipInfo("rewind/" + path.relative_to(ROOT).as_posix(), (2026, 12, 19, 0, 0, 0))
            item.create_system = 3
            item.external_attr = (stat.S_IFREG | (0o755 if path.name == "rewind" else 0o644)) << 16
            archive.writestr(item, path.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
    digest = hashlib.sha256(OUTPUT.read_bytes()).hexdigest()
    OUTPUT.with_suffix(".zip.sha256").write_text(f"{digest}  {OUTPUT.name}\n")
    print(f"Exported {len(files)} files to {OUTPUT} ({OUTPUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    build()
