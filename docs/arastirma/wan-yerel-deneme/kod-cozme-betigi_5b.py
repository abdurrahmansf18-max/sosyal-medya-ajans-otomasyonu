import sys, time, json, gc, torch
from diffusers import AutoencoderKLWan
from diffusers.utils import export_to_video
from diffusers.video_processor import VideoProcessor
model_id, lat_path, out, fps, tile = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
latents = torch.load(lat_path)
t = time.time()
v = AutoencoderKLWan.from_pretrained(model_id, subfolder="vae", torch_dtype=torch.bfloat16).to("cuda")
v.enable_tiling(tile_sample_min_height=tile, tile_sample_min_width=tile,
                tile_sample_stride_height=tile * 3 // 4, tile_sample_stride_width=tile * 3 // 4)
lat = latents.to("cuda", torch.bfloat16)
mean = torch.tensor(v.config.latents_mean).view(1, v.config.z_dim, 1, 1, 1).to("cuda", lat.dtype)
std = 1.0 / torch.tensor(v.config.latents_std).view(1, v.config.z_dim, 1, 1, 1).to("cuda", lat.dtype)
torch.cuda.reset_peak_memory_stats()
with torch.no_grad():
    vid = v.decode(lat / std + mean, return_dict=False)[0]
peak = torch.cuda.max_memory_allocated() / 1024**3
vid = vid.float().cpu(); del v, lat; gc.collect(); torch.cuda.empty_cache()
video = VideoProcessor(vae_scale_factor=16).postprocess_video(vid, output_type="np")[0]
export_to_video(video, out, fps=fps)
print(json.dumps({"decode_s": round(time.time() - t, 1), "decode_peak_vram_gb": round(peak, 2), "tile": tile, "frames": len(video)}), flush=True)
