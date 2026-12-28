# Prepares Pro's base model, photo3-x4, for AI Upscaler: 4xNomos2_hq_mosr by Philip Hofmann (CC BY 4.0), from the ONNX
# file its author publishes:
#   https://github.com/Phhofm/models/releases/download/4xNomos2_hq_mosr/4xNomos2_hq_mosr_fp32.onnx
# It keeps the network's arithmetic as it is and changes three things: the batch is fixed at 1 and the sizes are named
# h and w; the final pixel reshuffle (DepthToSpace, which works in six dimensions inside) is rebuilt from reshapes and
# transposes of four dimensions or fewer, which Firefox's graphics support can run; and a half-precision copy is made
# (inputs and output kept in float32).
#
# Usage: python3 scripts/convert-mosr.py SOURCE.onnx OUT_DIR
#   Writes OUT_DIR/photo3-x4.onnx and OUT_DIR/photo3-x4-fp16.onnx.
# Needs: pip install onnx onnxruntime numpy
import os, sys
import numpy as np
import onnx
from onnx import helper, numpy_helper
from onnxruntime.transformers.float16 import convert_float_to_float16

def low_rank(m):
    g = m.graph
    d2s = [n for n in g.node if n.op_type == "DepthToSpace"]
    if len(d2s) != 1: raise SystemExit("expected one DepthToSpace")
    n = d2s[0]
    r = next(a.i for a in n.attribute if a.name == "blocksize")
    mode = next((a.s.decode() for a in n.attribute if a.name == "mode"), "DCR")
    x, y = n.input[0], n.output[0]
    k = [0]
    def nm(s): k[0] += 1; return f"d2s_{s}_{k[0]}"
    def const(v):
        name = nm("c"); g.initializer.append(numpy_helper.from_array(np.array(v, np.int64), name)); return name
    new = []
    def op(t, ins, **kw):
        o = nm(t.lower()); new.append(helper.make_node(t, ins, [o], name=o, **kw)); return o
    shp = op("Shape", [x])
    H = op("Gather", [shp, const(2)], axis=0); W = op("Gather", [shp, const(3)], axis=0)
    H = op("Unsqueeze", [H, const([0])]); W = op("Unsqueeze", [W, const([0])])
    C = 3
    # in: (1, C*r*r, h, w). CRD: channel = c*r*r + i*r + j. DCR: channel = i*r*C + j*C + c.
    if mode == "CRD":
        a = op("Reshape", [x, op("Concat", [const([C * r, r]), H, W], axis=0)])          # (c,i), j, y, x
        a = op("Transpose", [a], perm=[0, 2, 3, 1])                                     # (c,i), y, x, j
        a = op("Reshape", [a, op("Concat", [const([C, r]), H, op("Mul", [W, const([r])])], axis=0)])  # c, i, y, X
        a = op("Transpose", [a], perm=[0, 2, 1, 3])                                     # c, y, i, X
    else:
        a = op("Reshape", [x, op("Concat", [const([r, r * C]), H, W], axis=0)])          # i, (j,c), y, x
        a = op("Reshape", [a, op("Concat", [const([r * r, C]), H, W], axis=0)])          # (i,j), c, y, x
        a = op("Transpose", [a], perm=[1, 2, 3, 0])                                     # c, y, x, (i,j)
        a = op("Reshape", [a, op("Concat", [const([C]), op("Mul", [H, W]), const([r, r])], axis=0)])  # c, (y,x), i, j
        a = op("Reshape", [a, op("Concat", [const([C]), H, W, const([r * r])], axis=0)]) # c, y, x, (i,j)
        a = op("Reshape", [a, op("Concat", [const([C]), op("Mul", [H, W]), const([r, r])], axis=0)])
        a = op("Transpose", [a, ], perm=[0, 2, 1, 3])                                   # c, i, (y,x), j
        a = op("Reshape", [a, op("Concat", [const([C, r]), H, op("Mul", [W, const([r])])], axis=0)])  # c, i, y, X
        a = op("Transpose", [a], perm=[0, 2, 1, 3])
    out = op("Reshape", [a, op("Concat", [const([1, C]), op("Mul", [H, const([r])]), op("Mul", [W, const([r])])], axis=0)])
    new[-1].output[0] = y
    i = list(g.node).index(n)
    nodes = list(g.node); nodes[i:i + 1] = new
    del g.node[:]; g.node.extend(nodes)
    return m

def tidy(m):
    for v, names in ((m.graph.input[0], ("1", "h", "w")), (m.graph.output[0], ("1", "H", "W"))):
        dims = v.type.tensor_type.shape.dim
        dims[0].ClearField("dim_param"); dims[0].dim_value = 1
        dims[2].dim_param, dims[3].dim_param = names[1], names[2]
    # Every node after the ones it reads from (the half-precision conversion appends its casts at the end).
    nodes, have, order = list(m.graph.node), {i.name for i in m.graph.input} | {i.name for i in m.graph.initializer} | {""}, []
    while nodes:
        rest = [n for n in nodes if not all(i in have for i in n.input)]
        for n in nodes:
            if n not in rest: order.append(n); have.update(n.output)
        if len(rest) == len(nodes): raise SystemExit("the graph has a cycle")
        nodes = rest
    del m.graph.node[:]; m.graph.node.extend(order)
    onnx.checker.check_model(m)
    return m

src, out = sys.argv[1], sys.argv[2]
m = tidy(low_rank(onnx.load(src)))
onnx.save(m, os.path.join(out, "photo3-x4.onnx"))
onnx.save(tidy(convert_float_to_float16(onnx.load(os.path.join(out, "photo3-x4.onnx")), keep_io_types=True)), os.path.join(out, "photo3-x4-fp16.onnx"))
