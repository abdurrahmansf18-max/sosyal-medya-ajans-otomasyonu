import sys, time, json, torch
from diffusers import AutoencoderKLWan, WanPipeline
from diffusers.utils import export_to_video

model_id, out, w, h, frames, steps = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5]), int(sys.argv[6])
prompt = ("A sleek robotic arm in a clean bright laboratory precisely places a small metal gear onto a rotating platform, "
          "smooth camera movement, realistic, cinematic lighting, high detail")
negative = "blurry, low quality, distorted, deformed, static, text, watermark"
t0 = time.time()
vae = AutoencoderKLWan.from_pretrained(model_id, subfolder="vae", torch_dtype=torch.float32)
pipe = WanPipeline.from_pretrained(model_id, vae=vae, torch_dtype=torch.bfloat16)
t_load = time.time() - t0
# Metin kodlayıcı (T5) ekran kartına sığmadığı için CPU'da çalışır (resmî --t5_cpu yaklaşımı)
t_enc0 = time.time()
with torch.no_grad():
    pe, npe = pipe.encode_prompt(prompt=prompt, negative_prompt=negative, do_classifier_free_guidance=True,
                                 device=torch.device("cpu"), dtype=torch.bfloat16)
t_enc = time.time() - t_enc0
import gc
pipe.text_encoder = None
gc.collect()
pipe.enable_model_cpu_offload()
torch.cuda.reset_peak_memory_stats()
t1 = time.time()
latents = pipe(prompt_embeds=pe.to("cuda"), negative_prompt_embeds=npe.to("cuda"), width=w, height=h, num_frames=frames,
               num_inference_steps=steps, guidance_scale=5.0, output_type="latent").frames
t_gen = time.time() - t1
torch.save(latents.cpu(), out + ".latents.pt")
peak_gen = torch.cuda.max_memory_allocated() / 1024**3
del pipe; gc.collect(); torch.cuda.empty_cache()
# Kod çözme: önce ekran kartında parça parça (tiling), olmazsa CPU'da
t2 = time.time()
from diffusers.video_processor import VideoProcessor
def decode(device):
    v = AutoencoderKLWan.from_pretrained(model_id, subfolder="vae", torch_dtype=torch.float32).to(device)
    if device == "cuda":
        v.enable_tiling()
    lat = latents.to(device, torch.float32)
    mean = torch.tensor(v.config.latents_mean).view(1, v.config.z_dim, 1, 1, 1).to(device, lat.dtype)
    std = 1.0 / torch.tensor(v.config.latents_std).view(1, v.config.z_dim, 1, 1, 1).to(device, lat.dtype)
    lat = lat / std + mean
    with torch.no_grad():
        vid = v.decode(lat, return_dict=False)[0]
    return VideoProcessor(vae_scale_factor=8).postprocess_video(vid.cpu(), output_type="np")[0]
try:
    video = decode("cuda"); decode_dev = "cuda (tiling)"
except torch.OutOfMemoryError:
    torch.cuda.empty_cache(); video = decode("cpu"); decode_dev = "cpu"
t_dec = time.time() - t2
fps = 16
export_to_video(video, out, fps=fps)
res = {"model": model_id, "size": f"{w}x{h}", "frames": frames, "fps": fps, "seconds": frames / fps,
       "steps": steps, "load_s": round(t_load, 1), "t5_cpu_s": round(t_enc, 1), "gen_s": round(t_gen, 1), "decode_s": round(t_dec, 1), "decode_device": decode_dev, "peak_vram_gen_gb": round(peak_gen, 2),
       "peak_vram_gb": round(torch.cuda.max_memory_allocated() / 1024**3, 2)}
print(json.dumps(res), flush=True)
json.dump(res, open(out + ".json", "w"))
