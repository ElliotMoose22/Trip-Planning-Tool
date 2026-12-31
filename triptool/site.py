"""Build the public map: site/ + reports/plan.json -> an output folder.

    python -m triptool.site _site

plan.json carries every reel photo inside it as text (the claude.ai dashboard needs that), and repeats a photo
for each spot in the reel. That's ~1 MB before the map can draw. Here each photo becomes one small file
that loads only when it's shown. Standard library only, so publishing needs no installs.
"""
from __future__ import annotations

import base64
import hashlib
import json
import shutil
import sys
from pathlib import Path

EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}


def split_photos(plan: dict, out: Path) -> dict:
    """Write each distinct embedded photo to out/photos/ and point the reels at the files."""
    for r in plan.get("reels") or []:
        head, _, b64 = (r.get("photo") or "").partition(";base64,")
        ext = EXT.get(head.removeprefix("data:"))
        r["photo"] = ""
        if not ext:
            continue
        try:
            raw = base64.b64decode(b64, validate=True)
        except ValueError:
            continue
        name = f"photos/{hashlib.sha256(raw).hexdigest()[:12]}.{ext}"
        path = out / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
        r["photo"] = name
    return plan


def build(out: str | Path = "_site", site: str | Path = "site", plan: str | Path = "reports/plan.json") -> Path:
    out = Path(out)
    shutil.copytree(site, out, dirs_exist_ok=True)
    data = split_photos(json.loads(Path(plan).read_text(encoding="utf-8")), out)
    (out / "plan.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return out


if __name__ == "__main__":
    out = build(*sys.argv[1:2])
    print(f"Built {out}: plan.json is {(out / 'plan.json').stat().st_size / 1024:.0f} KB")
