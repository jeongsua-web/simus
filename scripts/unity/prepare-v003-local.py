#!/usr/bin/env python3
"""Create a disposable v003 validation project with its actual asset dependencies."""
import argparse
import filecmp
import sys
import pathlib
import re
import shutil
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[2]
UNITY = ROOT / 'unity'
SCENE = 'Assets/SIMUS/Scenes/city_masterplan_v003/CityMasterplan_v003_EventPlaces.unity'
CHARACTER = 'Assets/SIMUS/Art/characters/modular_hairfix_v001/models/SIMUS_Modular_Character_Happiness_Animations.fbx'
CONTROLLER = 'Assets/SIMUS/Scenes/npc_follow_test/TestNpcWalk.controller'
TEXT_ASSETS = {'.cs', '.unity', '.mat', '.asset', '.shader', '.controller', '.prefab', '.asmdef'}


def copy_file(source, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.is_file() and filecmp.cmp(source, destination, shallow=False):
        return
    # APFS clones avoid duplicate storage while keeping importer writes isolated.
    if sys.platform == 'darwin':
        result = subprocess.run(['cp', '-c', str(source), str(destination)], capture_output=True)
        if result.returncode == 0:
            return
    shutil.copy2(source, destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=pathlib.Path, default=pathlib.Path('/tmp/simus_v003_validation'))
    parser.add_argument('--include-camera-tests', action='store_true')
    args = parser.parse_args()
    destination = args.output.resolve()
    if destination == UNITY.resolve() or destination.is_relative_to(UNITY.resolve()):
        raise SystemExit('Choose a disposable directory outside the source Unity project.')
    index = {}
    for meta in (UNITY / 'Assets').rglob('*.meta'):
        match = re.search(r'^guid: (\w+)', meta.read_text(errors='ignore'), re.M)
        if match:
            index[match[1]] = pathlib.Path(str(meta)[:-5])
    queue = [UNITY / SCENE, UNITY / CHARACTER, UNITY / CONTROLLER, UNITY / 'Assets/Editor/CityMasterplanV003LocalBuild.cs']
    queue.extend(UNITY / name for name in [
        'Assets/Editor/CityMasterplanV003EventStaging.cs',
        'Assets/SIMUS/Scenes/city_rebuild_v002/event_placement/police_idle.controller',
    ])
    # The builder loads encounter models/controllers by string, not serialized GUID.
    for folder, model, controller in [
        ('crying_child_v001', 'SIMUS_NPC_CryingChild', 'CryingChild'),
        ('heavy_carrier_v001', 'SIMUS_NPC_HeavyCarrier', 'HeavyCarrier'),
        ('tuxedo_cat_v001', 'SIMUS_Cat_Tuxedo', 'SIMUS_Cat_Tuxedo'),
    ]:
        base = UNITY / 'Assets/SIMUS/Art/characters' / folder
        queue.extend([base / 'models' / (model + '.fbx'), base / 'animations' / (controller + '.controller')])
    if args.include_camera_tests:
        queue.extend(UNITY / name for name in [
            'Assets/SIMUS/Tests/Editor/Phase8CameraTests.cs',
            'Assets/SIMUS/Tests/Editor/SIMUS.City.Tests.asmdef',
            'Assets/Shaders/NpcReveal.shader',
        ])
    for folder in ['Assets/Scripts', 'Assets/SIMUS/Runtime', 'Assets/Plugins/WebGL', 'Assets/WebGLTemplates']:
        queue.extend(path for path in (UNITY / folder).rglob('*') if path.is_file())
    seen = set()
    while queue:
        source = queue.pop()
        if source in seen or not source.is_file():
            continue
        seen.add(source)
        reference_files = [source] if source.suffix in TEXT_ASSETS else []
        # FBX material remaps and other importer dependencies live in .meta.
        # Following only scene/prefab YAML produces pink encounter characters.
        meta = pathlib.Path(str(source) + '.meta')
        if meta.is_file():
            reference_files.append(meta)
        for reference in reference_files:
            for guid in re.findall(r'guid: ([0-9a-f]{32})', reference.read_text(errors='ignore')):
                if guid in index:
                    queue.append(index[guid])
    for source in seen:
        if source.suffix in {'.fbx', '.blend', '.glb'}:
            with source.open('rb') as stream:
                if stream.read(80).startswith(b'version https://git-lfs.github.com/spec/v1'):
                    raise SystemExit(f'Restore Git LFS asset before importing: {source.relative_to(ROOT)}')
        target = destination / source.relative_to(UNITY)
        copy_file(source, target)
        meta = pathlib.Path(str(source) + '.meta')
        if meta.exists():
            copy_file(meta, pathlib.Path(str(target) + '.meta'))
    for folder in ['Packages', 'ProjectSettings']:
        for source in (UNITY / folder).rglob('*'):
            if source.is_file():
                copy_file(source, destination / source.relative_to(UNITY))
    if args.include_camera_tests:
        copy_file(ROOT / 'web/src/lib/routes/data/v003-event-routes.json', destination / 'Logs/v003-event-routes.json')
    print(f'Prepared {destination} with {len(seen)} dependency files.')
    print('Source scene and source Build Settings are preserved.')


if __name__ == '__main__':
    main()
