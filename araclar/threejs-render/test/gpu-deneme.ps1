$ErrorActionPreference='Stop'
$root='veri/b2-kanit/lider-denetimi'
New-Item -ItemType Directory -Force $root | Out-Null
$timer=[Diagnostics.Stopwatch]::StartNew()
$output=& docker run --rm --init --network none --gpus all --cpus 2 --memory 4g --pids-limit 256 --shm-size 512m --user 1000:1000 -e HOME=/tmp -e NVIDIA_DRIVER_CAPABILITIES=graphics,utility,display -v "${PWD}/veri:/app/veri" -v "${PWD}/sozlesme:/app/sozlesme:ro" -v "${PWD}/araclar/threejs-render/test:/opt/threejs-render/test:ro" b2-threejs node /opt/threejs-render/test/backend.mjs 2>&1
$code=$LASTEXITCODE
$timer.Stop()
$output | Tee-Object -FilePath "$root/gpu-deneme.txt"
[ordered]@{docker_exit=$code;toplam_sure_sn=$timer.Elapsed.TotalSeconds;gpu_istendi=$true;cpu_siniri=2} | ConvertTo-Json | Tee-Object -FilePath "$root/gpu-docker.json"
