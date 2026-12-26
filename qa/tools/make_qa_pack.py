"""Create a QA iteration pack under qa/assets/<asset>/iter_###/.

Usage: python qa/tools/make_qa_pack.py <asset_id> [iter=001]
Copies the iteration's renders into the pack folder and writes pack.json
(render list + sha256, reference image paths, rubric reminder).
References stay in their original folders (internal QA only; never shipped).
"""
import hashlib
import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RENDERS = ROOT / "blender" / "renders"
OUT = ROOT / "qa" / "assets"

GYM_SEL = "refs/gym_video/selected/"
REFERENCES = {
    "T3_CITY_ShreeMansion_v01": {
        "primary": "refs/building/real/clubt3_ext_02.png",
        "extra": ["refs/building/real/clubt3_ext_01.jpg", "refs/building/real/_analysis_mid_bright.png",
                  "refs/building/real/_analysis_ground.png", "refs/building/real/_analysis_street.png"],
        "note": "Night street photo of the real Shree Mansion block (parity target; reference only, never shipped). "
                "Tenant names are owner-requested typographic approximations; car plate is a placeholder.",
    },
    "T3_CITY_BokaroDistrict_v01": {
        "primary": None,
        "extra": ["refs/city/osm_bokaro_sector4_600m.json"],
        "note": "APPROXIMATE district massing from OpenStreetMap data (no photographic reference); judge as a stylised city kit.",
    },
    "T3_CITY_SkyAtmosphere_v01": {
        "primary": None,
        "extra": [],
        "note": "ORIGINAL procedural golden-hour sky deck; no reference image - judge against a generic sunset cloudscape as mental reference.",
    },
    "T3_ENTRY_StairDoors_v01": {
        "primary": GYM_SEL + "03_entry_turf_lighting_f0256.jpg",
        "extra": [GYM_SEL + "04_entry_turf_lighting_f0265.jpg"],
        "note": "Gym entrance / stair doors seen at the end of the supplied walkthrough video (APPROXIMATE).",
    },
    "T3_GYM_Shell_v01": {"primary": GYM_SEL + "03_entry_turf_lighting_f0256.jpg", "extra": [GYM_SEL + "10_studio_wide_wood_floor_chandelier_f0790.jpg"], "note": "Interior shell (walls/floor/ceiling) from supplied video."},
    "T3_GYM_FloorSet_v01": {"primary": GYM_SEL + "10_studio_wide_wood_floor_chandelier_f0790.jpg", "extra": [GYM_SEL + "06_cardio_spin_bikes_treadmills_f0520.jpg"], "note": "Wood studio floor + rubber cardio strip from supplied video."},
    "T3_GYM_CeilingLights_v01": {"primary": GYM_SEL + "03_entry_turf_lighting_f0256.jpg", "extra": [GYM_SEL + "04_entry_turf_lighting_f0265.jpg"], "note": "Black ceiling, blue LED coves, warm coves from supplied video."},
    "T3_GYM_FansChandelier_v01": {"primary": GYM_SEL + "08_studio_woodfloor_chandelier_mirror_f0721.jpg", "extra": [GYM_SEL + "03_entry_turf_lighting_f0256.jpg"], "note": "White ceiling fans + starburst chandelier from supplied video."},
    "T3_GYM_TurfLane_v01": {"primary": GYM_SEL + "03_entry_turf_lighting_f0256.jpg", "extra": [GYM_SEL + "04_entry_turf_lighting_f0265.jpg"], "note": "Green turf sprint lane from supplied video."},
    "T3_GYM_WallSignage_v01": {"primary": GYM_SEL + "03_entry_turf_lighting_f0256.jpg", "extra": [GYM_SEL + "10_studio_wide_wood_floor_chandelier_f0790.jpg"], "note": "Text wall / logo wall from supplied video."},
    "T3_GYM_Treadmill_v01": {"primary": GYM_SEL + "06_cardio_spin_bikes_treadmills_f0520.jpg", "extra": [GYM_SEL + "07_cardio_spin_bikes_f0535.jpg"], "note": "Generic treadmill approximation from video."},
    "T3_GYM_SpinBike_v01": {"primary": GYM_SEL + "07_cardio_spin_bikes_f0535.jpg", "extra": [GYM_SEL + "06_cardio_spin_bikes_treadmills_f0520.jpg"], "note": "Red-body spin bikes from video."},
    "T3_GYM_Rower_v01": {"primary": GYM_SEL + "03_entry_turf_lighting_f0256.jpg", "extra": [GYM_SEL + "06_cardio_spin_bikes_treadmills_f0520.jpg"], "note": "Rower beside the turf lane (generic)."},
    "T3_GYM_BenchDumbbell_v01": {"primary": GYM_SEL + "09_studio_rig_mirror_f0760.jpg", "extra": [GYM_SEL + "10_studio_wide_wood_floor_chandelier_f0790.jpg"], "note": "Bench + dumbbell rack (generic, video context)."},
    "T3_GYM_SquatRack_v01": {"primary": GYM_SEL + "08_studio_woodfloor_chandelier_mirror_f0721.jpg", "extra": [GYM_SEL + "09_studio_rig_mirror_f0760.jpg"], "note": "Squat rack + lifting platform + plates from video."},
    "T3_GYM_CableMachine_v01": {"primary": GYM_SEL + "10_studio_wide_wood_floor_chandelier_f0790.jpg", "extra": [GYM_SEL + "09_studio_rig_mirror_f0760.jpg"], "note": "Selectorised cable station (generic)."},
    "T3_GYM_YogaProps_v01": {"primary": GYM_SEL + "10_studio_wide_wood_floor_chandelier_f0790.jpg", "extra": [], "note": "Yoga props placed on the wood studio zone (no props clearly visible in video; APPROXIMATE)."},
    "T3_GYM_ArtworkPanel_v01": {"primary": None, "extra": [GYM_SEL + "02_mural_copyrighted_do_not_reproduce_f0190.jpg"], "note": "ORIGINAL artwork replacing the copyrighted anime mural seen in the video (do NOT compare content to the mural; judge quality as a brand illustration)."},
}


def sha(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()[:16]


def main():
    asset = sys.argv[1]
    it = sys.argv[2] if len(sys.argv) > 2 else "001"
    src = RENDERS / asset
    if not src.is_dir():
        raise SystemExit(f"no renders for {asset}")
    dst = OUT / asset / f"iter_{it}"
    rdir = dst / "renders"
    rdir.mkdir(parents=True, exist_ok=True)
    renders = []
    for f in sorted(src.glob("*.png")):
        shutil.copy2(f, rdir / f.name)
        renders.append({"file": f"qa/assets/{asset}/iter_{it}/renders/{f.name}", "view": f.stem,
                        "bytes": f.stat().st_size, "sha256_16": sha(f)})
    sheet = ROOT / "qa" / "contact_sheets" / f"{asset}.jpg"
    if sheet.exists():
        shutil.copy2(sheet, dst / "contact_sheet.jpg")
    ref = REFERENCES.get(asset, {"primary": None, "extra": [], "note": "no reference recorded"})
    pack = {
        "asset": asset,
        "iteration": f"iter_{it}",
        "created_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "renders": renders,
        "reference": ref,
        "rubric": {
            "silhouette_and_proportions": 25, "parts_and_detail_completeness": 20,
            "materials_and_texture_realism": 25, "lighting_response": 10,
            "scale_and_fit_in_scene": 10, "web_version_fidelity_and_cleanliness": 10,
        },
        "hard_fails": ["wrong object", "floating or intersecting geometry", "missing textures", "stretched UVs",
                       "wrong brand colours", "GLB over budget", "copyrighted character or unconsented real person"],
        "pass_rule": "total >= 86 and hard_fails empty; confirmed by a second fresh judge",
        "judge_prompt": "You are a brutally honest, impartial 3D art critic. Compare each render with its reference. "
                        "Do not be kind. Score each rubric line with visible evidence. 90+ means a viewer could mistake it "
                        "for a photo at web size; 70 means clearly CG; below 50 means wrong object. Return JSON: "
                        "{scores:{}, total, hard_fails:[], flaws:[{where, problem, fix, priority}]}.",
    }
    (dst / "pack.json").write_text(json.dumps(pack, indent=2), encoding="utf-8")
    print(f"pack {asset} iter_{it}: {len(renders)} renders -> {dst}")


if __name__ == "__main__":
    main()
