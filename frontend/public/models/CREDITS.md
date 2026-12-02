# 3D Character Model Credits

All rigged humanoid `.glb` character models in this directory come from the **VALID (Validated Avatar Library for Inclusion and Diversity)** glTF/GLB conversion repository:

- **Source:** [c-frame/valid-avatars-glb](https://github.com/c-frame/valid-avatars-glb) (commit `c539a28`)
- **Original Authors:** Tiffany Do et al. (University of Central Florida & Google — VALID Avatar Library)
- **License:** **MIT License** (commercial and open-source use permitted; copyright notice retained)

## Included Models (8 distinct characters, ~14.1 MB total)

| Local file | Upstream VALID asset | Outfit | Morph targets |
| --- | --- | --- | --- |
| `avatar-01-asian-f.glb` | `avatars/Asian/Asian_F_1_Busi.glb` | Business | 65 face + 31 teeth |
| `avatar-02-asian-m.glb` | `avatars/Asian/Asian_M_1_Busi.glb` | Business | 65 face + 31 teeth |
| `avatar-03-black-f.glb` | `avatars/Black/Black_F_1_Casual.glb` | Casual | 65 face + 31 teeth |
| `avatar-04-black-m.glb` | `avatars/Black/Black_M_1_Busi.glb` | Business | 65 face + 31 teeth |
| `avatar-05-hispanic-f.glb` | `avatars/Hispanic/Hispanic_F_1_Busi.glb` | Business | 65 face + 31 teeth |
| `avatar-06-mena-m.glb` | `avatars/MENA/MENA_M_1_Casual.glb` | Casual | 65 face + 31 teeth |
| `avatar-07-white-f.glb` | `avatars/White/White_F_1_Casual.glb` | Casual | 65 face + 31 teeth |
| `avatar-08-white-m.glb` | `avatars/White/White_M_1_Busi.glb` | Business | 65 face + 31 teeth |

All models use `EXT_meshopt_compression`, `KHR_mesh_quantization`, and `EXT_texture_webp` and are decoded at runtime via Three.js's built-in `MeshoptDecoder`.

