"""Yalnızca kurulumda: --indir açıkça verilmedikçe ağ/model indirmesi yapmaz."""
import argparse
import os
from huggingface_hub import snapshot_download

MODELLER = {
    "LTX-2.5-Fast": "Lightricks/LTX-2.5-Diffusers",
    "FastWan2.2-TI2V-5B": "FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers",
    "Wan2.2-TI2V-5B": "Wan-AI/Wan2.2-TI2V-5B-Diffusers",
}

DESENLER = {
    # LTX-2.5-Diffusers içinde transformer/ zaten damıtılmış (Fast, 8 adım) ağırlıktır;
    # transformer_full/* ve diffusion_decoder/* indirilmeyerek ~50 GB disk tasarrufu sağlanır.
    # processor/* ve prompt_enhancer/* da indirilmez; yerel.py bunları None vererek yükler.
    "LTX-2.5-Fast": [
        "model_index.json",
        "scheduler/*",
        "text_encoder/*",
        "tokenizer/*",
        "connectors/*",
        "transformer/*",
        "vae/*",
        "audio_vae/*",
        "vocoder/*",
        "duration_head/*",
        "LICENSE*",
        "README*",
    ],
    "FastWan2.2-TI2V-5B": [
        "model_index.json",
        "scheduler/*",
        "text_encoder/*",
        "tokenizer/*",
        "transformer/*",
        "vae/*",
        "LICENSE*",
    ],
    "Wan2.2-TI2V-5B": [
        "model_index.json",
        "scheduler/*",
        "text_encoder/*",
        "tokenizer/*",
        "transformer/*",
        "vae/*",
        "LICENSE*",
    ],
}

parser = argparse.ArgumentParser()
parser.add_argument("--model", choices=MODELLER, required=True)
parser.add_argument("--indir", action="store_true")
parser.add_argument("--revision", default="main")
args = parser.parse_args()
token = (os.getenv("HF_TOKEN") or "").strip() or None
path = snapshot_download(
    MODELLER[args.model],
    revision=args.revision,
    cache_dir=os.getenv("HF_HUB_CACHE", "/modeller/hub"),
    local_files_only=not args.indir,
    allow_patterns=DESENLER[args.model],
    token=token,
)
print("Model snapshot:", path)
