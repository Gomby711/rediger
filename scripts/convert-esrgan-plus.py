# Converts Real-ESRGAN's large photo model (RealESRGAN_x4plus, an RRDBNet of 23 blocks) to ONNX for AI Upscaler's
# Ultra mode, without PyTorch. It reads the checkpoint with convert-esrgan.py's reader and gives the graph the same
# inputs and output as the general model, so the app runs both the same way.
#
# Usage: python3 scripts/convert-esrgan-plus.py RealESRGAN_x4plus.pth OUT_DIR [back-projection steps]
#   Writes OUT_DIR/realesrgan-x4plus.onnx (float32) and OUT_DIR/realesrgan-x4plus-fp16.onnx (half precision).
#   Inputs: "input" float32 RGB (0 to 1, planar) and "faithful" (0 to 1, how strongly back-projection pulls the
#   result toward the original); output: planar RGB in the model's own precision.
# Needs: pip install onnx numpy. The weights are the official release:
#   https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth
import os, sys
import numpy as np
import onnx
from onnx import helper, TensorProto, numpy_helper

_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "convert-esrgan.py")
_code = open(_path).read()
ns: dict = {}
exec(_code[: _code.index("def build(")], ns)  # only the imports and read_pth, not the command-line part
read_pth = ns["read_pth"]


def build(sd, fp16, bp):
    dt = np.float16 if fp16 else np.float32
    T = TensorProto.FLOAT16 if fp16 else TensorProto.FLOAT
    nodes, inits = [], []
    n = [0]

    def name(p):
        n[0] += 1
        return f"{p}_{n[0]}"

    def const(a, p="c"):
        k = name(p)
        inits.append(numpy_helper.from_array(np.asarray(a).astype(dt), k))
        return k

    def conv(x, key):
        out = name(key.replace(".", "_"))
        nodes.append(helper.make_node("Conv", [x, const(sd[f"{key}.weight"], "w"), const(sd[f"{key}.bias"], "b")], [out],
                                      pads=[1, 1, 1, 1], kernel_shape=[3, 3]))
        return out

    def lrelu(x):
        out = name("lr")
        nodes.append(helper.make_node("LeakyRelu", [x], [out], alpha=0.2))
        return out

    def op(t, ins, **kw):
        out = name(t.lower())
        nodes.append(helper.make_node(t, ins, [out], **kw))
        return out

    k02 = const(0.2, "k02")

    def rdb(x, p):
        feats = [x]
        for i in range(1, 6):
            inp = feats[0] if len(feats) == 1 else op("Concat", feats, axis=1)
            y = conv(inp, f"{p}.conv{i}")
            if i < 5:
                feats.append(lrelu(y))
        return op("Add", [op("Mul", [y, k02]), x])

    x = "input"
    if fp16:
        x = op("Cast", ["input"], to=TensorProto.FLOAT16)
    src = x
    feat = conv(x, "conv_first")
    h = feat
    blocks = sorted({int(k.split(".")[1]) for k in sd if k.startswith("body.")})
    for b in blocks:
        r = h
        for j in (1, 2, 3):
            r = rdb(r, f"body.{b}.rdb{j}")
        h = op("Add", [op("Mul", [r, k02]), h])
    feat = op("Add", [feat, conv(h, "conv_body")])
    inits.append(numpy_helper.from_array(np.array([1, 1, 2, 2], np.float32), "up2"))
    for c in ("conv_up1", "conv_up2"):
        u = op("Resize", [feat, "", "up2"], mode="nearest", coordinate_transformation_mode="asymmetric", nearest_mode="floor")
        feat = lrelu(conv(u, c))
    y = conv(lrelu(conv(feat, "conv_hr")), "conv_last")

    # Back-projection, as in the general model: shrink the result, compare it with the input and spread the
    # difference back, scaled by "faithful".
    inits.append(numpy_helper.from_array(np.array([1, 1, 4, 4], np.float32), "up4"))
    fw = "faithful" if not fp16 else op("Cast", ["faithful"], to=TensorProto.FLOAT16)
    for _ in range(bp):
        dn = op("AveragePool", [y], kernel_shape=[4, 4], strides=[4, 4])
        eu = op("Resize", [op("Sub", [src, dn]), "", "up4"], mode="linear", coordinate_transformation_mode="half_pixel")
        y = op("Add", [y, op("Mul", [eu, fw])])
    nodes.append(helper.make_node("Identity", [y], ["output"]))
    g = helper.make_graph(nodes, "realesrgan-x4plus",
                          [helper.make_tensor_value_info("input", TensorProto.FLOAT, [1, 3, "h", "w"]),
                           helper.make_tensor_value_info("faithful", TensorProto.FLOAT, [1])],
                          [helper.make_tensor_value_info("output", T, [1, 3, "H", "W"])], inits)
    m = helper.make_model(g, opset_imports=[helper.make_opsetid("", 17)], producer_name="rediger")
    m.ir_version = 8
    onnx.checker.check_model(m)
    return m


pth, out = sys.argv[1], sys.argv[2]
bp = int(sys.argv[3]) if len(sys.argv) > 3 else 2
sd = read_pth(pth)
os.makedirs(out, exist_ok=True)
onnx.save(build(sd, False, bp), f"{out}/realesrgan-x4plus.onnx")
onnx.save(build(sd, True, bp), f"{out}/realesrgan-x4plus-fp16.onnx")
print(f"saved {len(sd)} tensors, back-projection {bp}, to {out}")
