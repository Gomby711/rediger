# Converts Real-ESRGAN's realesr-general-x4v3.pth (SRVGGNetCompact) to ONNX for AI Upscaler, without PyTorch:
# reads the zip-pickle checkpoint directly, then writes the graph with the onnx helper API.
# Usage: python3 scripts/convert-esrgan.py realesr-general-x4v3.pth apps-src/ai-upscaler/public/models/realesr-general-x4v3.onnx [fp16]
# Needs: pip install onnx numpy. The weights are the official release:
#   https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesr-general-x4v3.pth
import io, pickle, sys, zipfile
import numpy as np
import onnx
from onnx import helper, TensorProto, numpy_helper

src, dst = sys.argv[1], sys.argv[2]
fp16 = len(sys.argv) > 3 and sys.argv[3] == "fp16"
zf = zipfile.ZipFile(src)
root = zf.namelist()[0].split("/")[0]
DT = {"FloatStorage": np.float32, "HalfStorage": np.float16}

class Storage:
    def __init__(self, dtype, key): self.dtype, self.key = dtype, key

def rebuild(storage, offset, size, stride, *a):
    buf = np.frombuffer(zf.read(f"{root}/data/{storage.key}"), dtype=storage.dtype)
    return np.lib.stride_tricks.as_strided(buf[offset:], shape=size, strides=[s * buf.itemsize for s in stride]).copy()

class U(pickle.Unpickler):
    def find_class(self, mod, name):
        if name == "_rebuild_tensor_v2": return rebuild
        if mod == "collections" and name == "OrderedDict":
            import collections; return collections.OrderedDict
        if name.endswith("Storage"): return name
        return super().find_class(mod, name)
    def persistent_load(self, pid):
        _, stype, key, loc, numel = pid
        return Storage(DT[stype if isinstance(stype, str) else stype.__name__], key)

sd = U(io.BytesIO(zf.read(f"{root}/data.pkl"))).load()
sd = sd.get("params", sd.get("params_ema", sd))
keys = sorted({int(k.split(".")[1]) for k in sd}, key=int)
print(len(keys), "layers;", {k: v.shape for k, v in list(sd.items())[:4]})

nodes, inits = [], []
dt = np.float16 if fp16 else np.float32
def init(name, a): inits.append(numpy_helper.from_array(a.astype(dt), name)); return name
x = "input"
for i in keys:
    w = sd.get(f"body.{i}.weight")
    if w.ndim == 4:
        out = f"conv{i}"
        nodes.append(helper.make_node("Conv", [x, init(f"w{i}", w), init(f"b{i}", sd[f"body.{i}.bias"])], [out], pads=[1, 1, 1, 1], kernel_shape=[3, 3]))
    else:  # PReLU, one slope per channel
        out = f"act{i}"
        nodes.append(helper.make_node("PRelu", [x, init(f"a{i}", w.reshape(-1, 1, 1))], [out]))
    x = out
nodes.append(helper.make_node("DepthToSpace", [x], ["ps"], blocksize=4, mode="CRD"))
nodes.append(helper.make_node("Resize", ["input", "", init("scales", np.array([1, 1, 4, 4], np.float32)) if not fp16 else "scales"], ["up"], mode="nearest", coordinate_transformation_mode="asymmetric", nearest_mode="floor"))
if fp16: inits.append(numpy_helper.from_array(np.array([1, 1, 4, 4], np.float32), "scales"))
nodes.append(helper.make_node("Add", ["ps", "up"], ["output"]))
T = TensorProto.FLOAT16 if fp16 else TensorProto.FLOAT
g = helper.make_graph(nodes, "realesr-general-x4v3", [helper.make_tensor_value_info("input", T, [1, 3, "h", "w"])], [helper.make_tensor_value_info("output", T, [1, 3, "H", "W"])], inits)
m = helper.make_model(g, opset_imports=[helper.make_opsetid("", 17)], producer_name="rediger")
m.ir_version = 8
onnx.checker.check_model(m)
onnx.save(m, dst)
print("saved", dst)
