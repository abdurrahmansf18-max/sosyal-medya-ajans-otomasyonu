"""Yalnızca lider: --indir açıkça verilmedikçe ağ/model indirmesi yapmaz."""
import argparse
import os
from huggingface_hub import snapshot_download

MODELLER = {
    "FastWan2.2-TI2V-5B": "FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers",
    "Wan2.2-TI2V-5B": "Wan-AI/Wan2.2-TI2V-5B-Diffusers",
}
parser = argparse.ArgumentParser()
parser.add_argument("--model", choices=MODELLER, required=True)
parser.add_argument("--indir", action="store_true")
parser.add_argument("--revision", default="main")
args = parser.parse_args()
path = snapshot_download(MODELLER[args.model], revision=args.revision,
    cache_dir=os.getenv("HF_HUB_CACHE","/modeller/hub"), local_files_only=not args.indir,
    allow_patterns=["model_index.json","scheduler/*","text_encoder/*","tokenizer/*","transformer/*","vae/*","LICENSE*"])
print("Model snapshot:", path)
