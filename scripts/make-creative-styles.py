# Builds AI Upscaler's Creative style files (apps-src/ai-upscaler/public/models/creative-{realistic,artistic}.bin):
# each Style description run through SD-Turbo's text encoder once, saved as 77 × 1024 half-precision floats, so the
# browser never has to download the 680 MB text encoder.
#
#   pip install onnxruntime numpy tokenizers
#   python3 scripts/make-creative-styles.py SD_TURBO_DIR OUT_DIR
#
# SD_TURBO_DIR holds text_encoder/model.onnx and tokenizer/{vocab.json,merges.txt} from
# https://huggingface.co/schmuell/sd-turbo-ort-web (revision ace89b7d2cd849f9a73914cdbb8a3ea60c853dd1, the one the app uses).
import sys, json
import numpy as np, onnxruntime as ort
from tokenizers import Tokenizer, Regex, models, pre_tokenizers

PROMPTS = {
    "realistic": "a high quality photograph, highly detailed, sharp focus, crisp fine texture, natural lighting, 8k",
    "artistic": "a detailed digital illustration, crisp clean lines, rich colours, intricate detail, sharp, high quality",
}

def tokenize(d, text):
    vocab = json.load(open(f"{d}/tokenizer/vocab.json"))
    merges = [tuple(l.split()) for l in open(f"{d}/tokenizer/merges.txt").read().split("\n")[1:] if l.strip()]
    tok = Tokenizer(models.BPE(vocab=vocab, merges=merges, end_of_word_suffix="</w>", unk_token="<|endoftext|>"))
    tok.pre_tokenizer = pre_tokenizers.Sequence([pre_tokenizers.Split(Regex(r"""'s|'t|'re|'ve|'m|'ll|'d|[\p{L}]+|[\p{N}]|[^\s\p{L}\p{N}]+"""), "removed", invert=True)])
    ids = tok.encode(text.lower().strip()).ids
    ids = [vocab["<|startoftext|>"]] + ids[:75] + [vocab["<|endoftext|>"]]
    return ids + [0] * (77 - len(ids))   # SD-Turbo's tokenizer pads with "!" (id 0)

if __name__ == "__main__":
    d, out = sys.argv[1], sys.argv[2]
    enc = ort.InferenceSession(f"{d}/text_encoder/model.onnx", providers=["CPUExecutionProvider"])
    for name, text in PROMPTS.items():
        ids = np.array([tokenize(d, text)], dtype=np.int32)
        emb = enc.run(["last_hidden_state"], {"input_ids": ids})[0][0].astype(np.float16)
        emb.tofile(f"{out}/creative-{name}.bin")
        print(name, emb.shape)
