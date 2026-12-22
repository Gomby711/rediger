# Converts an ESRGAN model (RRDBNet, 23 blocks, old "model.N" weight names) stored as .safetensors to ONNX for
# AI Upscaler, with the same inputs, output and back-projection as convert-esrgan-plus.py, whose graph it reuses.
#
# Usage: python3 scripts/convert-esrgan-safetensors.py MODEL.safetensors NAME OUT_DIR
#   Writes OUT_DIR/NAME.onnx (float32) and OUT_DIR/NAME-fp16.onnx (half precision).
# Pro's earlier model, photo-x4, is 4xNomosWebPhoto_esrgan by Philip Hofmann (CC BY 4.0):
#   https://huggingface.co/Phips/4xNomosWebPhoto_esrgan/resolve/main/4xNomosWebPhoto_esrgan.safetensors
# Needs: pip install onnx numpy
import json, os, re, struct, sys
import numpy as np
_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "convert-esrgan-plus.py")
src = open(_path).read()
ns = {"__file__": _path}
exec(src[: src.index("pth, out = sys.argv")], ns)  # the graph builder only, not its command-line part
build, onnx = ns["build"], ns["onnx"]
def load(p):
    b = open(p, "rb").read(); n = struct.unpack("<Q", b[:8])[0]; h = json.loads(b[8:8 + n]); base = 8 + n
    dt = {"F16": np.float16, "F32": np.float32}
    out = {}
    for k, v in h.items():
        if k == "__metadata__": continue
        a, e = v["data_offsets"]; out[k] = np.frombuffer(b[base + a: base + e], dtype=dt[v["dtype"]]).reshape(v["shape"]).astype(np.float32)
    return out
M = {"model.0": "conv_first", "model.1.sub.23": "conv_body", "model.3": "conv_up1", "model.6": "conv_up2", "model.8": "conv_hr", "model.10": "conv_last"}
def rename(sd):
    r = {}
    for k, v in sd.items():
        m = re.match(r"model\.1\.sub\.(\d+)\.RDB(\d)\.conv(\d)\.0\.(weight|bias)$", k)
        if m: r[f"body.{m[1]}.rdb{m[2]}.conv{m[3]}.{m[4]}"] = v; continue
        pre, suf = k.rsplit(".", 1); r[f"{M[pre]}.{suf}"] = v
    return r
sd = rename(load(sys.argv[1])); name = sys.argv[2]; out = sys.argv[3]
onnx.save(build(sd, False, 2), f"{out}/{name}.onnx"); onnx.save(build(sd, True, 2), f"{out}/{name}-fp16.onnx")
print("ok", name, len(sd))
