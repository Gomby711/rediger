# Makes Pro's model (photo2-x4, as scripts/convert-photo2.py writes it) take any window size, and run faster on WebGPU.
# Every size-dependent constant (reshapes, the upsampler's grid of pixel centres and the size it is normalised by) is
# computed from the input's shape instead, so one file takes any window; the app makes its session for the window it
# uses, which runs as fast as a file built for that size. Each ScatterND (the first 16 channels overwritten by the
# large-kernel convolution's result) becomes the same thing as Slice + Concat, about a fifth faster on WebGPU.
# The arithmetic is unchanged: at 256 x 256 the result is identical to the bit.
#
# Usage: python3 scripts/photo2-any-size.py IN.onnx OUT.onnx   (once for photo2-x4.onnx, once for photo2-x4-fp16.onnx)
# Needs: pip install onnx numpy
import sys, onnx, numpy as np
from onnx import numpy_helper as nh, helper, TensorProto
src, dst = sys.argv[1], sys.argv[2]
m = onnx.load(src); g = m.graph
init = {i.name: i for i in g.initializer}
inp = g.input[0].name
pre, extra = [], []
def C(v, name, dt=np.int64):
    extra.append(nh.from_array(np.array(v, dt), name)); return name
def N(op, ins, out, **kw): pre.append(helper.make_node(op, ins, [out], **kw)); return out
N("Shape", [inp], "dyn_shape")
H = N("Slice", ["dyn_shape", C([2], "dyn_2"), C([3], "dyn_3"), C([0], "dyn_0")], "dyn_H")
W = N("Slice", ["dyn_shape", "dyn_3", C([4], "dyn_4"), "dyn_0"], "dyn_W")
H4 = N("Mul", [H, C([4], "dyn_k4")], "dyn_H4"); W4 = N("Mul", [W, "dyn_k4"], "dyn_W4")
k = [0]
def shape_of(vals):
    parts, seen = [], 0
    for v in vals:
        if v in (256, 1024):
            big = v == 1024; nm = (H4 if big else H) if seen == 0 else (W4 if big else W); seen += 1; parts.append(nm)
        elif v == 4 * 1024 * 1024: parts.append(C([-1], f"dyn_c{len(extra)}"))
        else: parts.append(C([v], f"dyn_c{len(extra)}"))
    return parts
used_as_shape = {n.input[1] for n in g.node if n.op_type == "Reshape"}
for name in list(used_as_shape):
    if name not in init: continue
    a = nh.to_array(init[name])
    if not any(int(v) in (256, 1024, 4194304) for v in a): continue
    parts = shape_of([int(v) for v in a])
    g.initializer.remove(init[name]); N("Concat", parts, name, axis=0)
# The sampling grid's pixel centres and its normalising size.
gname = [n for n in init if init[n].dims == [1, 2, 1, 256, 256]][0]; ga = nh.to_array(init[gname]); fdt = ga.dtype
dname = [n for n in init if init[n].dims == [1, 2, 1, 1, 1] and np.all(nh.to_array(init[n]) == 256)][0]
Hs = N("Squeeze", [N("Cast", [H], "dyn_Hf", to=TensorProto.FLOAT), "dyn_0"], "dyn_Hs")
Ws = N("Squeeze", [N("Cast", [W], "dyn_Wf", to=TensorProto.FLOAT), "dyn_0"], "dyn_Ws")
half = C(0.5, "dyn_half", np.float32); one = C(1.0, "dyn_one", np.float32)
xs = N("Range", [half, N("Add", [Ws, half], "dyn_wl"), one], "dyn_xs")
ys = N("Range", [half, N("Add", [Hs, half], "dyn_hl"), one], "dyn_ys")
full = N("Concat", [C([1, 1, 1], "dyn_111"), H, W], "dyn_full", axis=0)
gx = N("Expand", [N("Reshape", [xs, C([1, 1, 1, 1, -1], "dyn_rx")], "dyn_xr"), full], "dyn_gx")
gy = N("Expand", [N("Reshape", [ys, C([1, 1, 1, -1, 1], "dyn_ry")], "dyn_yr"), full], "dyn_gy")
grid = N("Concat", [gx, gy], "dyn_grid32", axis=1)
wh = N("Reshape", [N("Concat", ["dyn_Wf", "dyn_Hf"], "dyn_wh", axis=0), C([1, 2, 1, 1, 1], "dyn_r5")], "dyn_wh5")
to = TensorProto.FLOAT16 if fdt == np.float16 else TensorProto.FLOAT
g.initializer.remove(init[gname]); g.initializer.remove(init[dname])
N("Cast", [grid], gname, to=to); N("Cast", [wh], dname, to=to)
# ScatterND -> Slice + Concat.
C([16], "sc_start"); C([1 << 40], "sc_end"); C([1], "sc_axis"); body = []; s = 0
for n in g.node:
    if n.op_type == "ScatterND":
        idx = nh.to_array(init[n.input[1]]); assert idx.shape == (1, 16, 2) and (idx[0, :, 1] == np.arange(16)).all()
        s += 1; rest = f"sc_rest_{s}"
        body.append(helper.make_node("Slice", [n.input[0], "sc_start", "sc_end", "sc_axis"], [rest]))
        body.append(helper.make_node("Concat", [n.input[2], rest], [n.output[0]], axis=1))
    else: body.append(n)
g.initializer.extend(extra)
del g.node[:]; g.node.extend(pre + body)
for v, (a, b) in [(g.input[0], ("h", "w")), (g.output[0], ("H", "W"))]:
    d = v.type.tensor_type.shape.dim; d[2].dim_param = a; d[3].dim_param = b
del g.value_info[:]
used = {i for n in g.node for i in n.input}
for i in list(g.initializer):
    if i.name not in used: g.initializer.remove(i)
onnx.checker.check_model(m); onnx.save(m, dst); print("ok", s, "scatters")
