"""Batched multilingual encoder, no network, GPU or model-server dependency."""
import os, sys, json, base64
from pathlib import Path
root = Path(__file__).resolve().parents[1] / ".qset-local" / "v14"
sys.path.insert(0, str(root / "python"))
os.environ.update(TOKENIZERS_PARALLELISM="false", OPENBLAS_NUM_THREADS="1", OMP_NUM_THREADS="1")
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

data = json.load(sys.stdin.buffer)
tok = Tokenizer.from_file(str(root/"tokenizer.json"))
tok.enable_truncation(max_length=128, stride=12)
opts = ort.SessionOptions()
opts.intra_op_num_threads = min(4, max(1, int(data["threads"])))
opts.inter_op_num_threads = 1
opts.enable_cpu_mem_arena = False
sess = ort.InferenceSession(str(root/"model_quantized.onnx"), opts, providers=["CPUExecutionProvider"])
names = [i.name for i in sess.get_inputs()]
batch = min(12, max(1,int(data["batch"])))
vecs = np.zeros((len(data["texts"]),384),dtype="float32")
def unit(x):
    return x/np.maximum(np.linalg.norm(x,axis=1,keepdims=True),1e-8)
def encode(group):
    pad = max(len(e.ids) for i,e in group)
    inputs = {}
    for name in names:
        field = {"input_ids":"ids","attention_mask":"attention_mask","token_type_ids":"type_ids"}[name]
        inputs[name] = np.asarray([getattr(e,field)+[0]*(pad-len(e.ids)) for i,e in group],dtype=np.int64)
    output = sess.run(None,inputs)[0]
    mask = inputs["attention_mask"][:,:,None].astype("float32")
    embeddings = unit((output*mask).sum(1)/np.maximum(mask.sum(1),1))
    for (index,_),v in zip(group,embeddings):
        vecs[index]+=v
group=[]
for index,text in enumerate(data["texts"]):
    first=tok.encode(text)
    for e in [first]+first.overflowing:
        group.append((index,e))
        if len(group)>=batch:
            encode(group)
            group=[]
if group:
    encode(group)
print(json.dumps([base64.b64encode(v.astype("<f4").tobytes()).decode("ascii") for v in unit(vecs)]))
