#!/usr/bin/env python3
"""Safety check for the Mazey Blazey link page.

Runs on every proposed change (pull request) and every update to the live page.
Fails if anything would look broken to a visitor:
  - a picture, song clip or other file the page points to is missing
  - a file is too big to load quickly on a phone
Also lists (without failing) files nobody uses and outside links that didn't answer,
because some sites like X and Suno block automatic checks.

Usage: python3 scripts/check_site.py [--skip-links]
"""
import pathlib
import re
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
LIMITS = {  # biggest size allowed, in kilobytes
    ".html": 200,
    ".jpg": 400, ".jpeg": 400, ".png": 400, ".webp": 400, ".gif": 400, ".svg": 200,
    ".mp3": 7000,  # room for a full song (previews are about 500 KB)
    ".m4a": 1500,
}
LOCAL = re.compile(r"""(?:src|href)\s*=\s*["']([^"'#?]+)|["']((?:\./)?(?:img|audio|fonts?)/[^"'#?]+)["']""")
OUTSIDE = re.compile(r"""href\s*=\s*["'](https?://[^"']+)["']""")
SKIP_HOSTS = ("fonts.googleapis.com", "fonts.gstatic.com")

problems, notes = [], []
pages = sorted(ROOT.glob("*.html"))
if not pages:
    problems.append("No page found (index.html is missing).")

used, outside = set(), set()
for page in pages:
    text = page.read_text(encoding="utf-8")
    for a, b in LOCAL.findall(text):
        ref = (a or b).strip()
        if not ref or ref.startswith(("http:", "https:", "mailto:", "tel:", "data:", "//", "javascript:")):
            continue
        target = (page.parent / ref.lstrip("./")).resolve()
        used.add(target)
        if not target.exists():
            problems.append(f"{page.name} points to '{ref}', but that file is missing.")
    outside.update(u for u in OUTSIDE.findall(text) if not any(h in u for h in SKIP_HOSTS))

for f in ROOT.rglob("*"):
    if not f.is_file() or ".git" in f.parts or ".github" in f.parts or "scripts" in f.parts:
        continue
    limit = LIMITS.get(f.suffix.lower())
    size_kb = f.stat().st_size / 1024
    rel = f.relative_to(ROOT)
    if limit and size_kb > limit:
        problems.append(f"{rel} is {size_kb:.0f} KB, over the {limit} KB limit. Shrink it so phones load it fast.")
    if f.suffix.lower() in LIMITS and f.suffix.lower() != ".html" and f.resolve() not in used:
        notes.append(f"{rel} isn't used on the page (fine, just tidy-up).")

if "--skip-links" not in sys.argv:
    for url in sorted(outside):
        try:
            req = urllib.request.Request(url, method="GET", headers={"User-Agent": "Mozilla/5.0 (link check)"})
            with urllib.request.urlopen(req, timeout=15) as r:
                if r.status >= 400:
                    notes.append(f"Link may be broken ({r.status}): {url}")
        except Exception as e:
            notes.append(f"Couldn't confirm link (check by hand): {url} ({getattr(e, 'code', '') or type(e).__name__})")

print(f"Checked {len(pages)} page(s), {len(used)} local file(s), {len(outside)} outside link(s).")
for n in notes:
    print("NOTE:", n)
for p in problems:
    print("PROBLEM:", p)
if problems:
    print(f"\n{len(problems)} problem(s) found. Fix these before going live.")
    sys.exit(1)
print("\nAll good: every picture and song clip is there and sized for phones.")
