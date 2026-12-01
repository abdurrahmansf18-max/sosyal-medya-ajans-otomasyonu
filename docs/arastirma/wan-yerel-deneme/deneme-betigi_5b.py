import sys, time, json, gc, torch
from diffusers import AutoencoderKLWan, WanPipeline
from diffusers.utils import export_to_video
from diffusers.video_processor import VideoProcessor

model_id, out, w, h, frames, steps, fps = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5]), int(sys.argv[6]), int(sys.argv[7])
prompt = ("A sleek robotic arm in a clean bright laboratory precisely places a small metal gear onto a rotating platform, "
          "smooth camera movement, realistic, cinematic lighting, high detail")
negative = "blurry, low quality, distorted, deformed, static, text, watermark"
res = {"model": model_id, "size": f"{w}x{h}", "frames": frames, "fps": fps, "seconds": round(frames / fps, 2), "steps": steps}

# 1) Metin kodlayıcı tek başına, CPU'da
t = time.time()
tp = WanPipeline.from_pretrained(model_id, transformer=None, vae=None, torch_dtype=torch.bfloat16)
with torch.no_grad():
    pe, npe = tp.encode_prompt(prompt=prompt, negative_prompt=negative, do_classifier_free_guidance=True,
                               device=torch.device("cpu"), dtype=torch.bfloat16)
del tp; gc.collect()
res["t5_cpu_s"] = round(time.time() - t, 1)

# 2) Video modeli: blok blok ekran kartına taşıma (group offload)
t = time.time()
pipe = WanPipeline.from_pretrained(model_id, text_encoder=None, tokenizer=None, torch_dtype=torch.bfloat16)
pipe.transformer.enable_group_offload(onload_device=torch.device("cuda"), offload_device=torch.device("cpu"),
                                      offload_type="block_level", num_blocks_per_group=1, use_stream=True)
res["load_s"] = round(time.time() - t, 1)
torch.cuda.reset_peak_memory_stats()
t = time.time()
latents = pipe(prompt_embeds=pe.to("cuda"), negative_prompt_embeds=npe.to("cuda"), width=w, height=h,
               num_frames=frames, num_inference_steps=steps, guidance_scale=5.0, output_type="latent").frames
res["gen_s"] = round(time.time() - t, 1)
res["peak_vram_gen_gb"] = round(torch.cuda.max_memory_allocated() / 1024**3, 2)
torch.save(latents.cpu(), out + ".latents.pt")
del pipe; gc.collect(); torch.cuda.empty_cache()

# 3) Kod çözme: ekran kartında parça parça, olmazsa CPU
t = time.time()
def decode(device):
    v = AutoencoderKLWan.from_pretrained(model_id, subfolder="vae", torch_dtype=torch.float32).to(device)
    if device == "cuda":
        v.enable_tiling()
    lat = latents.to(device, torch.float32)
    mean = torch.tensor(v.config.latents_mean).view(1, v.config.z_dim, 1, 1, 1).to(device, lat.dtype)
    std = 1.0 / torch.tensor(v.config.latents_std).view(1, v.config.z_dim, 1, 1, 1).to(device, lat.dtype)
    with torch.no_grad():
        vid = v.decode(lat / std + mean, return_dict=False)[0]
    return VideoProcessor(vae_scale_factor=16).postprocess_video(vid.cpu(), output_type="np")[0]
try:
    video = decode("cuda"); res["decode_device"] = "cuda (tiling)"
except torch.OutOfMemoryError:
    gc.collect(); torch.cuda.empty_cache(); video = decode("cpu"); res["decode_device"] = "cpu"
res["decode_s"] = round(time.time() - t, 1)
res["peak_vram_gb"] = round(torch.cuda.max_memory_allocated() / 1024**3, 2)
export_to_video(video, out, fps=fps)
res["total_s"] = round(res["t5_cpu_s"] + res["load_s"] + res["gen_s"] + res["decode_s"], 1)
print(json.dumps(res), flush=True)
json.dump(res, open(out + ".json", "w"))
