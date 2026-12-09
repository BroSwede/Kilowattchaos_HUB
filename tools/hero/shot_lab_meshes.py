"""Bake compact shot-lab meshes from the site's existing CAD exports.

Run with numpy and fast-simplification. The output is embedded in the offline lab.
"""
import base64
import gzip
import json
import struct
from pathlib import Path

import fast_simplification
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "public/hub/play/model"
parts = []


def encode(array, dtype):
    return base64.b64encode(np.ascontiguousarray(array, dtype=dtype).tobytes()).decode()


for filename in ["bot", "addons", "field"]:
    data = gzip.decompress((SOURCE / (filename + ".glb.gz.bin")).read_bytes())
    length = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20:20 + length])
    blob = data[28 + length:]

    def accessor(index):
        a = gltf["accessors"][index]
        view = gltf["bufferViews"][a["bufferView"]]
        dims = 3 if a["type"] == "VEC3" else 1
        dtype = {5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}[a["componentType"]]
        return np.frombuffer(blob, dtype=dtype, count=a["count"]*dims,
                             offset=view.get("byteOffset", 0)+a.get("byteOffset", 0)).reshape(-1, dims)

    for node in gltf["nodes"]:
        name = node["name"]
        if name == "hive_blue":
            continue
        for primitive in gltf["meshes"][node["mesh"]]["primitives"]:
            vertices = accessor(primitive["attributes"]["POSITION"]).copy()
            faces = accessor(primitive["indices"]).reshape(-1, 3)
            if name == "static":
                center = vertices[faces].mean(axis=1)
                # Keep the central support underneath the red arm. Other field fixtures sit outside this lab.
                faces = faces[(abs(center[:, 0]+0.324)<0.36) & (abs(center[:, 2])<0.40) & (center[:, 1]>0.02)]
            if not len(faces):
                continue
            ids, inverse = np.unique(faces, return_inverse=True)
            vertices, aliases = np.unique(vertices[ids].round(5), axis=0, return_inverse=True)
            faces = aliases[inverse].reshape(-1, 3).astype(np.int32)
            if name in {"digits","plate"}:
                # Preserve flat letter outlines; aggressive edge collapse can fold them into the sign.
                rounded, remap = np.unique(np.round(vertices/0.00065),axis=0,return_inverse=True)
                vertices = rounded*0.00065
                faces = remap[faces]
                faces = faces[(faces[:,0]!=faces[:,1]) & (faces[:,0]!=faces[:,2]) & (faces[:,1]!=faces[:,2])]
                budget = len(faces)
            else:
                budget = min(len(faces), max(90, min(5000, int(len(faces)*0.075))))
            if len(faces)>budget:
                vertices, faces = fast_simplification.simplify(vertices.astype(np.float64), faces, target_count=budget)
            if not len(faces):
                continue
            material = gltf["materials"][primitive["material"]]
            color = material["pbrMetallicRoughness"].get("baseColorFactor",[1,1,1,1])
            # The kit model uses the wheel axle as Y=0. Team accessories already use ground coordinates.
            if filename=="bot":
                vertices -= [0,-0.052,0.034]
            parts.append(dict(group="field" if filename=="field" else "robot", name=name,
                              color=color, material=material["name"],
                              p=encode(np.round(vertices*10000),"<i2"), i=encode(faces,"<u2")))

target = ROOT / "src/app/shot-lab/cad.json"
target.write_text(json.dumps(parts,separators=(",",":")),encoding="ascii")
print(len(parts),"mesh parts;",target.stat().st_size,"bytes")
