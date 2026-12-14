"""Extract the v003 plaza pilot once, then export each editable module.

Run with Blender in background mode. Initial extraction keeps the original
QualityPass hierarchy and mesh-local coordinates. Later exports load only the
chosen module's .blend so a small edit does not rewrite the whole city FBX.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
import sys

import bpy

ROOT = Path(__file__).resolve().parents[2]
BUNDLE = ROOT / "assets/library/maps/city_masterplan_v003_modular"
UNITY = ROOT / "unity/Assets/SIMUS/Art/maps/city_masterplan_v003_modular"
ORIGINAL = ROOT / "assets/library/maps/city_masterplan_v003/exchange/SIMUS_City_Masterplan_v003_QualityPass.fbx"
MODULES = {
    "plaza_ground": "PLAZA01_Paving",
    "booth_info": "K01_WRAPPER",
    "booth_food": "K02_WRAPPER",
    "booth_game": "K03_WRAPPER",
}
TOLERANCE = 0.00005


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def relative(path):
    return path.relative_to(ROOT).as_posix()


def snapshot():
    result = {}
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        result[obj.name] = {
            "vertices": [list(vertex.co) for vertex in obj.data.vertices],
            "polygons": [list(polygon.vertices) for polygon in obj.data.polygons],
            "material_indices": [polygon.material_index for polygon in obj.data.polygons],
            "materials": [slot.material.name if slot.material else None for slot in obj.material_slots],
            "matrix_world": [value for row in obj.matrix_world for value in row],
        }
    return result


def extract(module, source):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(ORIGINAL))
    root = bpy.data.objects.get(MODULES[module])
    if root is None:
        raise RuntimeError(f"Missing source object {MODULES[module]}")
    keep = {root, *root.children_recursive}
    ancestor = root.parent
    while ancestor is not None:
        keep.add(ancestor)
        ancestor = ancestor.parent
    for obj in list(bpy.data.objects):
        if obj not in keep:
            bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0
    bpy.context.scene["simus_extracted_from"] = relative(ORIGINAL)
    bpy.context.scene["simus_extracted_from_sha256"] = digest(ORIGINAL)
    bpy.context.preferences.filepaths.save_version = 0
    source.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(source))


def verify(expected, exported):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(exported))
    actual = snapshot()
    if set(actual) != set(expected):
        raise RuntimeError("FBX object names changed during export")
    max_vertex_error = 0.0
    max_transform_error = 0.0
    for name, before in expected.items():
        after = actual[name]
        for field in ("polygons", "material_indices", "materials"):
            if before[field] != after[field]:
                raise RuntimeError(f"{name}: {field} changed during export")
        if len(before["vertices"]) != len(after["vertices"]):
            raise RuntimeError(f"{name}: vertex count changed")
        vertex_error = max(
            (abs(a - b) for old, new in zip(before["vertices"], after["vertices"])
             for a, b in zip(old, new)), default=0.0)
        transform_error = max(abs(a - b) for a, b in zip(before["matrix_world"], after["matrix_world"]))
        max_vertex_error = max(max_vertex_error, vertex_error)
        max_transform_error = max(max_transform_error, transform_error)
    if max(max_vertex_error, max_transform_error) > TOLERANCE:
        raise RuntimeError(f"FBX round-trip exceeded {TOLERANCE}: {max_vertex_error}, {max_transform_error}")
    return {
        "mesh_count": len(actual),
        "vertex_count": sum(len(row["vertices"]) for row in actual.values()),
        "max_local_vertex_error_m": max_vertex_error,
        "max_world_matrix_component_error": max_transform_error,
        "polygons_material_slots_and_indices_equal": True,
        "object_names": sorted(actual),
    }


def run(module, args):
    source = BUNDLE / "source" / f"{module}.blend"
    exported = UNITY / f"{module}.fbx"
    if args.extract:
        if source.exists() and not args.replace:
            raise FileExistsError(f"Refusing to replace editable source {source}. Pass --replace explicitly.")
        extract(module, source)
    else:
        bpy.ops.wm.open_mainfile(filepath=str(source))
    expected = snapshot()
    if not expected:
        raise RuntimeError(f"{module} has no meshes")
    provenance = {key: bpy.context.scene[key] for key in ("simus_extracted_from", "simus_extracted_from_sha256")}
    exported.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="simus-plaza-export-") as temporary_dir:
        staged = Path(temporary_dir) / exported.name
        result = export_and_verify(staged, expected)
        with tempfile.NamedTemporaryFile(dir=exported.parent, prefix=".simus-export-", suffix=".tmp", delete=False) as destination:
            replacement = Path(destination.name)
        try:
            shutil.copyfile(staged, replacement)
            os.replace(replacement, exported)
        finally:
            replacement.unlink(missing_ok=True)
    report = {
        "module": module, "blender_version": bpy.app.version_string,
        "extracted_from": provenance["simus_extracted_from"],
        "extracted_from_sha256": provenance["simus_extracted_from_sha256"],
        "source": relative(source), "source_sha256": digest(source),
        "export": relative(exported), "export_sha256": digest(exported),
        "export_bytes": exported.stat().st_size,
        "verification": result,
        "coordinate_contract": "Original mesh-local coordinates and ancestor transforms. Unity retains existing scene transforms and material references.",
    }
    report_path = BUNDLE / "reports" / f"{module}.json"
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print("V003_MODULE_EXPORTED", module, report["export_bytes"], result["mesh_count"])


def export_and_verify(staged, expected):
    bpy.ops.export_scene.fbx(
        filepath=str(staged), use_selection=False, object_types={"MESH", "EMPTY"},
        global_scale=1.0, apply_unit_scale=True, apply_scale_options="FBX_SCALE_NONE",
        use_space_transform=True, bake_space_transform=False,
        axis_forward="-Z", axis_up="Y", use_mesh_modifiers=False,
        mesh_smooth_type="OFF", bake_anim=False, path_mode="RELATIVE",
        embed_textures=False, use_custom_props=False,
    )
    return verify(expected, staged)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--module", choices=MODULES, action="append", help="Export only the named module. May be repeated.")
    parser.add_argument("--extract", action="store_true", help="Create editable .blend files from the original QualityPass FBX.")
    parser.add_argument("--replace", action="store_true", help="Allow extraction to overwrite existing editable sources.")
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(argv)
    for module in args.module or MODULES:
        run(module, args)


if __name__ == "__main__":
    main()
