# Converts Real-ESRGAN's general model (SRVGGNetCompact) to ONNX for AI Upscaler, without PyTorch: reads the zip-pickle
# checkpoints directly, then writes the graph with the onnx helper API.
#
# Usage: python3 scripts/convert-esrgan.py realesr-general-x4v3.pth realesr-general-wdn-x4v3.pth OUT_DIR [denoise] [back-projection steps]
#   Writes OUT_DIR/realesr-general-x4v3.onnx (float32) and OUT_DIR/realesr-general-x4v3-fp16.onnx (half-precision
#   weights and maths for graphics cards with shader-f16). Both take float32 RGB (0 to 1, planar) and "faithful"; the
#   output is planar RGB in the model's own precision.
#   denoise (default 0.5, Real-ESRGAN's own default) blends the two official weight sets as its inference script does
#   (deep network interpolation): 1 is the strong-denoise model alone, which smooths real texture into a painted look;
#   0 is the weak-denoise model alone, which keeps the original's grain.
#   Back-projection steps (default 3) are built into the graph so they run on the graphics card with the model.
# Needs: pip install onnx numpy. The weights are the official release:
#   https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesr-general-x4v3.pth
#   https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesr-general-wdn-x4v3.pth
import io, os, pickle, sys, zipfile, collections
import numpy as np
import onnx
from onnx import helper, TensorProto, numpy_helper


def read_pth(path):
    zf = zipfile.ZipFile(path)
    root = zf.namelist()[0].split("/")[0]
    dtypes = {"FloatStorage": np.float32, "HalfStorage": np.float16}

    class Storage:
        def __init__(self, dtype, key): self.dtype, self.key = dtype, key

    def rebuild(storage, offset, size, stride, *_):
        buf = np.frombuffer(zf.read(f"{root}/data/{storage.key}"), dtype=storage.dtype)
        return np.lib.stride_tricks.as_strided(buf[offset:], shape=size, strides=[s * buf.itemsize for s in stride]).copy()

    class U(pickle.Unpickler):
        def find_class(self, mod, name):
            if name == "_rebuild_tensor_v2": return rebuild
            if mod == "collections" and name == "OrderedDict": return collections.OrderedDict
            if name.endswith("Storage"): return name
            return super().find_class(mod, name)

        def persistent_load(self, pid):
            _, stype, key, _loc, _n = pid
            return Storage(dtypes[stype if isinstance(stype, str) else stype.__name__], key)

    sd = U(io.BytesIO(zf.read(f"{root}/data.pkl"))).load()
    return sd.get("params", sd.get("params_ema", sd))


def build(sd, fp16):
    dt = np.float16 if fp16 else np.float32
    T = TensorProto.FLOAT16 if fp16 else TensorProto.FLOAT
    nodes, inits = [], []

    def init(name, a):
        inits.append(numpy_helper.from_array(a.astype(dt), name))
        return name

    x = "input"
    if fp16:
        nodes.append(helper.make_node("Cast", ["input"], ["in16"], to=TensorProto.FLOAT16))
        x = "in16"
    src = x
    for i in sorted({int(k.split(".")[1]) for k in sd}):
        w = sd[f"body.{i}.weight"]
        if w.ndim == 4:
            out = f"conv{i}"
            nodes.append(helper.make_node("Conv", [x, init(f"w{i}", w), init(f"b{i}", sd[f"body.{i}.bias"])], [out], pads=[1, 1, 1, 1], kernel_shape=[3, 3]))
        else:  # PReLU, one slope per channel
            out = f"act{i}"
            nodes.append(helper.make_node("PRelu", [x, init(f"a{i}", w.reshape(-1, 1, 1))], [out]))
        x = out
    nodes.append(helper.make_node("DepthToSpace", [x], ["ps"], blocksize=4, mode="CRD"))
    inits.append(numpy_helper.from_array(np.array([1, 1, 4, 4], np.float32), "scales"))
    nodes.append(helper.make_node("Resize", [src, "", "scales"], ["up"], mode="nearest", coordinate_transformation_mode="asymmetric", nearest_mode="floor"))
    nodes.append(helper.make_node("Add", ["ps", "up"], ["y0"]))
    # Back-projection: shrink the result back to the input's size, compare, and spread the difference back over the
    # result, so detail the model invents (stripes on a fine weave, say) is pulled back to what the original shows.
    inits.append(numpy_helper.from_array(np.array([1, 1, 4, 4], np.float32), "up4"))
    # "faithful" (0 to 1) scales the correction, so one model gives both the faithful and the clean look.
    fw = "faithful"
    if fp16:
        nodes.append(helper.make_node("Cast", ["faithful"], ["f16"], to=TensorProto.FLOAT16))
        fw = "f16"
    y = "y0"
    for k in range(BP):
        nodes.append(helper.make_node("AveragePool", [y], [f"dn{k}"], kernel_shape=[4, 4], strides=[4, 4]))
        nodes.append(helper.make_node("Sub", [src, f"dn{k}"], [f"err{k}"]))
        nodes.append(helper.make_node("Resize", [f"err{k}", "", "up4"], [f"eu{k}"], mode="linear", coordinate_transformation_mode="half_pixel"))
        nodes.append(helper.make_node("Mul", [f"eu{k}", fw], [f"ew{k}"]))
        nodes.append(helper.make_node("Add", [y, f"ew{k}"], [f"y{k + 1}"]))
        y = f"y{k + 1}"
    # The half-precision model also hands back half-precision numbers: half the bytes to read back from the card.
    nodes.append(helper.make_node("Identity", [y], ["output"]))
    g = helper.make_graph(nodes, "realesr-general-x4v3", [helper.make_tensor_value_info("input", TensorProto.FLOAT, [1, 3, "h", "w"]), helper.make_tensor_value_info("faithful", TensorProto.FLOAT, [1])],
                          [helper.make_tensor_value_info("output", T, [1, 3, "H", "W"])], inits)
    m = helper.make_model(g, opset_imports=[helper.make_opsetid("", 17)], producer_name="rediger")
    m.ir_version = 8
    onnx.checker.check_model(m)
    return m


strong, weak, out = sys.argv[1], sys.argv[2], sys.argv[3]
dn = float(sys.argv[4]) if len(sys.argv) > 4 else 0.5
BP = int(sys.argv[5]) if len(sys.argv) > 5 else 3
a, b = read_pth(strong), read_pth(weak)
sd = {k: dn * a[k] + (1 - dn) * b[k] for k in a}
os.makedirs(out, exist_ok=True)
onnx.save(build(sd, False), f"{out}/realesr-general-x4v3.onnx")
onnx.save(build(sd, True), f"{out}/realesr-general-x4v3-fp16.onnx")
print(f"saved denoise {dn} to {out}")
