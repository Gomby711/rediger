# Prepares Pro's model, photo2-x4, for AI Upscaler: 4xNomos2_realplksr_dysample by Philip Hofmann (CC BY 4.0), from
# the ONNX file its author publishes:
#   https://github.com/Phhofm/models/releases/download/4xNomos2_realplksr_dysample/4xNomos2_realplksr_dysample_256_fp32_fullyoptimized.onnx
# It renames the input and output to "input" and "output", as the app's other models have them, and adds a half
# precision copy (inputs and output kept in float32), and rewrites two high-dimensional reshuffles in its upsampler as
# the same moves in fewer dimensions, which Firefox can run. The network's arithmetic is unchanged; it takes 256 × 256 pixels.
#
# Usage: python3 scripts/convert-photo2.py SOURCE.onnx OUT_DIR
#   Writes OUT_DIR/photo2-x4.onnx and OUT_DIR/photo2-x4-fp16.onnx.
# Needs: pip install onnx onnxruntime
import os, sys
import onnx
from onnxruntime.transformers.float16 import convert_float_to_float16

def tidy(m):
    ren = {m.graph.input[0].name: "input", m.graph.output[0].name: "output"}
    for n in m.graph.node:
        n.input[:] = [ren.get(i, i) for i in n.input]
        n.output[:] = [ren.get(o, o) for o in n.output]
    m.graph.input[0].name, m.graph.output[0].name = "input", "output"
    # The half precision conversion appends its casts at the end; put every node after the ones it reads from.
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

def low_rank(m):
    """Firefox's graphics support can't build the shader for a transpose of five or more dimensions. The two in the
    upsampler (one inside DepthToSpace) are rewritten as the same moves in four dimensions or fewer; the batch is 1."""
    from onnx import helper, numpy_helper
    import numpy as np
    g, new, k = m.graph, [], [0]
    def const(v):
        k[0] += 1; name = f"lowrank_shape_{k[0]}"
        g.initializer.append(numpy_helper.from_array(np.array(v, np.int64), name)); return name
    def step(op, x, **kw):
        k[0] += 1; o = f"lowrank_{k[0]}"
        if op == "Reshape": new.append(helper.make_node("Reshape", [x, const(kw["shape"])], [o]))
        else: new.append(helper.make_node("Transpose", [x], [o], perm=kw["perm"]))
        return o
    def finish(last, out):
        new[-1].output[0] = out
    for n in g.node:
        if n.op_type == "DepthToSpace" and n.name == "/to_img/DepthToSpace":
            # [1, 128, 256, 256] -> [1, 8, 1024, 1024], CRD, block 4: out[c, 4h+i, 4w+j] = in[16c+4i+j, h, w]
            x = step("Reshape", n.input[0], shape=[32, 4, 256, 256])        # (c,i) j h w
            x = step("Transpose", x, perm=[0, 2, 3, 1])                    # (c,i) h w j
            x = step("Reshape", x, shape=[8, 4, 256, 1024])                # c i h (w,j)
            x = step("Transpose", x, perm=[0, 2, 1, 3])                    # c h i (w,j)
            step("Reshape", x, shape=[1, 8, 1024, 1024]); finish(None, n.output[0])
        elif n.op_type == "Transpose" and n.name == "/to_img/Transpose_1":
            # [1, 2, 4, 1024, 1024] perm [0, 2, 3, 4, 1] -> [1, 4, 1024, 1024, 2]
            x = step("Reshape", n.input[0], shape=[2, 4 * 1024 * 1024])
            x = step("Transpose", x, perm=[1, 0])
            step("Reshape", x, shape=[1, 4, 1024, 1024, 2]); finish(None, n.output[0])
        else:
            new.append(n)
    if k[0] < 10: raise SystemExit("the upsampler's layers weren't found")
    del g.node[:]; g.node.extend(new)
    return m

src, out = sys.argv[1], sys.argv[2]
m = low_rank(onnx.load(src))
onnx.save(tidy(convert_float_to_float16(low_rank(onnx.load(src)), keep_io_types=True)), os.path.join(out, "photo2-x4-fp16.onnx"))
onnx.save(tidy(m), os.path.join(out, "photo2-x4.onnx"))
