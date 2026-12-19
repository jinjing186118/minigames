"""Offline checks for the single-game builder. Run with python3 tools/test_build.py."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def snapshot(folder):
    return {p.relative_to(folder).as_posix(): p.read_bytes() for p in folder.rglob("*") if p.is_file()}


class SiteBuild(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.src = self.base / "sample-source"
        shutil.copytree(ROOT / "sites/example-game.com", self.src, ignore=shutil.ignore_patterns("out"))
        self.settings = self.src / "site.json"
        self.config = json.loads(self.settings.read_text())
        self.out = self.base / "deploy"

    def build(self, *flags, ok=True):
        self.settings.write_text(json.dumps(self.config))
        proc = subprocess.run(
            [sys.executable, "-B", str(ROOT / "tools/build.py"), "--site", str(self.src),
             "--out", str(self.out), *flags], capture_output=True, text=True, cwd=self.base,
        )
        self.assertEqual(proc.returncode, 0 if ok else 1, proc.stderr + proc.stdout)
        return proc.stderr + proc.stdout

    def test_main_and_local(self):
        subprocess.run([sys.executable, "-B", str(ROOT / "tools/build.py"), "--check"], check=True)
        self.build("--check", ok=False)
        self.assertFalse(self.out.exists())
        self.build()
        before = snapshot(self.out)
        self.assertEqual(before["CNAME"], b"example-game.com\n")
        self.assertIn(b'href="https://example-game.com/"', before["index.html"])
        self.assertIn(b'"path": ""', before["catalog.js"])
        self.assertFalse(any(b"sample-source" in data for data in before.values()))
        self.assertIn("g/fill/main.js", before)
        self.assertNotIn("g/fill/index.html", before)
        self.assertNotIn("g/mine/main.js", before)
        self.assertIn("related/mine.webp", before)
        self.build("--check")
        self.build()
        self.assertEqual(before, snapshot(self.out))
        (self.out / "CNAME").write_bytes(b"example-game.com\r\n")
        self.assertIn("CNAME", self.build("--check", ok=False))
        self.assertEqual((self.out / "CNAME").read_bytes(), b"example-game.com\r\n")

    def test_framed_home_and_local_page(self):
        self.config["origin"] = "https://example.github.io/game"
        home = self.config["homeGame"]
        self.config["games"] = [dict(home, local="interrupt")]
        del home["local"]
        home.update(iframe="https://example.org/embed", slug="frame", aspect="9/16")
        (self.src / "content/games").mkdir()
        (self.src / "content/games/interrupt.en.html").write_text("<p>Example</p>")
        self.build()
        self.build("--check")
        files = snapshot(self.out)
        self.assertNotIn("CNAME", files)
        self.assertIn(b'<iframe src="https://example.org/embed"', files["index.html"])
        self.assertNotIn(b"main.js", files["index.html"])
        self.assertIn(b'"path": "g/interrupt/"', files["catalog.js"])
        self.assertIn(b"https://example.github.io/game/g/interrupt/", files["sitemap.xml"])
        self.assertIn("g/interrupt/index.html", files)
        self.assertNotIn("g/interrupt/prototype.html", files)

    def test_foreign_and_stale_output(self):
        self.build()
        before = snapshot(self.out)
        self.config["origin"] = "https://another.example"
        self.assertIn("different site", self.build(ok=False))
        self.assertEqual(snapshot(self.out), before)
        self.config["origin"] = "https://example-game.com"
        (self.out / "unrelated.txt").write_text("keep")
        before = snapshot(self.out)
        for flags in [(), ("--check",)]:
            self.assertIn("unexpected file", self.build(*flags, ok=False))
            self.assertEqual(snapshot(self.out), before)

    def test_reject_overlap_and_invalid_slugs(self):
        self.out = self.src / "content"
        self.assertIn("site sources", self.build(ok=False))
        self.out = self.base / "deploy"
        self.config["homeGame"]["local"] = "../g/fill"
        self.assertIn("slug", self.build(ok=False))
        self.assertFalse(self.out.exists())


if __name__ == "__main__":
    unittest.main()
