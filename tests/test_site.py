import base64
import json

from triptool.site import build


def test_photos_become_files_and_are_shared(tmp_path):
    site = tmp_path / "site"
    site.mkdir()
    (site / "index.html").write_text("<p>map</p>")
    pic = "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8photo").decode()
    plan = tmp_path / "plan.json"
    plan.write_text(json.dumps({"reels": [{"place": "A", "photo": pic}, {"place": "B", "photo": pic},
                                          {"place": "C", "photo": ""}, {"place": "D", "photo": "data:text/html;base64,AAAA"}]}))
    out = build(tmp_path / "out", site, plan)
    reels = json.loads((out / "plan.json").read_text())["reels"]
    assert reels[0]["photo"] == reels[1]["photo"] and (out / reels[0]["photo"]).read_bytes() == b"\xff\xd8photo"
    assert reels[2]["photo"] == reels[3]["photo"] == ""
    assert len(list((out / "photos").iterdir())) == 1 and (out / "index.html").exists()
