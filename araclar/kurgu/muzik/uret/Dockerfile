# Yalnızca müzikleri yeniden üretmek içindir; servis imajına girmez, Compose'da yer almaz.
FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fluidsynth musescore-general-soundfont python3-numpy \
 && rm -rf /var/lib/apt/lists/*
COPY bestele.py /bestele.py
ENTRYPOINT ["python3", "/bestele.py", "/cikti"]
