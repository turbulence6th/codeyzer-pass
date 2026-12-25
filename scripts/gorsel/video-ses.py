"""Tanıtım videosunun sesi: Codeyzer Screen'in promokit'iyle (seslendirme, müzik, karışım, altyazı).

Pass'in görsel aracı Node'dadır; ses için Screen'in denenmiş Python araçları yeniden yazılmaz, buradan çağrılır
(MAGAZA_GIRISI.md 10.7 › Tanıtım videosu). video.mjs "ses" adımı iş tanımını JSON olarak standart girişe verir:

  {"promokit": "<Screen/tools/promo>", "out": "<çalışma klasörü>", "duration": 34, "ending": 29.4,
   "voice": {"engine": "chatterbox", "lang": "en", ...}, "music_volume": 0.8,
   "lines": [{"t": 0.3, "text": "...", "tr": "...", "scene": 0}, ...]}

Yazdıkları: ses.wav (48 kHz stereo, -16 LUFS), altyazi.en.srt, altyazi.tr.srt. Satır yoksa (seslendirmesiz video) yalnız
müzik: ses.wav, altyazı yazılmaz. Standart çıkışa rapor (JSON): satırların
yerleştiği zamanlar, uyarılar, altyazı dosyaları. Seslendirme Screen'in önbelleğine (work/voice) girer: aynı metin ve
ayar yeniden üretilmez. Chatterbox Screen'in kendi ortamında (work/tts-venv) koşar; bu betik yalnız standart kütüphane
ve promokit'i ister.
"""

import json
import os
import subprocess
import sys


MOOD = "codeyzer-pass"
FINAL_GAP = 0.1          # son kelimeyle final akoru arası (sn)
RING_OUT = 1.8           # final akorunun çınlaması için videoda kalması gereken süre (sn)


def write_music(musicbed, music, duration, ending, out):
    """Pass'in fonu (video-senaryo.mjs › MUSIC): kendi ruh hâli, bölümlere ayrılmış.

    musicbed bölüm dokularını (SECTION_TEXTURES: sakin giriş, nakarat, ton yükselen son nakarat) yalnız VARIED saniyeden
    uzun fonda kullanır; kısa fon tek dokuyla döner ("müzik çok tekrar ediyor"). Screen'in koduna dokunmadan: fon önden
    uzatılarak üretilir (bölümler kartın başına hizalı olduğu için videodaki kısım değişmez) ve baştaki fazlalık atılır.
    """
    import struct
    import wave

    mood = dict(music["mood"])
    mood["chords"] = tuple(mood["chords"])
    bpm = 240.0 * int(music["bars"]) / ending          # finale tam sayıda ölçü
    mood["bpm"] = bpm
    musicbed.MOODS[MOOD] = mood
    pre = max(0.0, musicbed.VARIED + 1.0 - duration)
    left, right = musicbed.render_bed(duration + pre, bpm, int(music.get("seed", 1)), ending + pre, MOOD)
    skip = int(round(pre * musicbed.SR))
    with wave.open(out, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(musicbed.SR)
        w.writeframes(b"".join(struct.pack("<hh", int(a * 32767), int(b * 32767)) for a, b in zip(left[skip:], right[skip:])))
    return out


def main():
    job = json.load(sys.stdin)
    sys.path.insert(0, job["promokit"])
    from promokit import musicbed
    from promokit.subs import srt
    from promokit.voice import Line, VoiceCfg, audio_graph, check, loudness, prepare

    out = job["out"]
    duration = float(job["duration"])
    ending = job.get("ending")
    cfg = VoiceCfg(**job["voice"])
    lines = [Line(t=float(x["t"]), text=x["text"], src=None, scene=int(x["scene"]), subs={"tr": x["tr"]}, say=x.get("say"),
                  speed=x.get("speed"), tail=x.get("tail")) for x in job["lines"]]
    # Konuşmanın tamamı stderr'e ilerleme yazar (Chatterbox ilk koşuda modelini indirir); stdout rapora ayrılır
    stdout = sys.stdout
    if not lines:
        # Seslendirmesiz video (Türkçe reklam: Türkçe yapay ses yetersiz bulundu): yalnız müzik, final akoru videonun
        # sonundaki kararmayla söner; altyazı yok (yazı zaten ekranda)
        sys.stdout = sys.stderr
        try:
            final = ending or (duration - RING_OUT - 0.2)
            bed = os.path.join(out, "muzik.wav")
            write_music(musicbed, job["music"], duration, final, bed)
            wav = os.path.join(out, "ses.wav")
            fade = max(0.0, duration - 0.8)
            subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", bed, "-t", f"{duration:.3f}", "-af",
                            f"loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=out:st={fade:.3f}:d=0.8", "-ar", "48000", "-ac", "2",
                            "-c:a", "pcm_s16le", wav], check=True)
        finally:
            sys.stdout = stdout
        json.dump({"lines": [], "warnings": [], "final": final, "subs": []}, sys.stdout, ensure_ascii=False)
        return
    sys.stdout = sys.stderr
    try:
        lines = prepare(lines, cfg)
        # Müziğin final akoru son kelimeden hemen sonra: kartın başında çalınca konuşma bitene dek sönmüş oluyordu ve son
        # kelimeyle ses bir anda kesiliyordu (kullanıcı, 19 Aralık 2026: "sonda sesi hemen kesiliyor"). Final çınlayıp
        # videonun sonundaki kararmayla birlikte söner.
        last = max(ln.t + ln.dur for ln in lines)
        final = max(ending or 0.0, last + FINAL_GAP)   # kapanış kartı yoksa (Shorts) yalnız son kelimeye göre
        bed = os.path.join(out, "muzik.wav")
        write_music(musicbed, job["music"], duration, final, bed)
        graph = audio_graph(lines, 0.0, duration, bed, float(job.get("music_volume", 0.8)), cfg.volume, first_input=0,
                            music_lufs=loudness(bed), music_final=final)
        wav = os.path.join(out, "ses.wav")
        cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y"]
        for args in graph.inputs:
            cmd += args
        cmd += ["-filter_complex", graph.filter, "-map", graph.out, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", wav]
        subprocess.run(cmd, check=True)
    finally:
        sys.stdout = stdout

    subs = []
    for lang in ("en", "tr"):
        path = os.path.join(out, f"altyazi.{lang}.srt")
        with open(path, "w", encoding="utf-8") as f:
            f.write(srt(lines, lang, cfg.lang))
        subs.append(path)
    report = {
        "lines": [{"t": ln.t, "dur": ln.dur, "text": ln.text} for ln in sorted(lines, key=lambda x: x.t)],
        "warnings": check(lines, duration) + ([f"müziğin finalinden sonra yalnız {duration - final:.2f} sn kalıyor "
                                                f"(en az {RING_OUT} sn: kapanış sahnesini uzatın)"] if duration - final < RING_OUT else []),
        "final": final,
        "subs": subs,
    }
    json.dump(report, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
