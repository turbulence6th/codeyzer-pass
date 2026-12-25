# video-ses.py'yi bu makinede çalıştırır, Chatterbox'ı başka bir makinenin ekran kartında (SSH) koşturur; gerisi (kırpma,
# müzik, karıştırma) burada. İşler ve çıktılar scp ile taşınır. video.mjs, CZ_SES_SSH verilince bunu kullanır
# (MAGAZA_GIRISI.md 10.7 › Shorts › Ağır adımlar Windows'ta). Windows'taki ortam: C:\Users\turbu\cz-tts (venv, tts_chatterbox.py).
import json, os, runpy, subprocess, sys, io
HOST = os.environ["CZ_SES_SSH"]
WDIR = "C:/Users/turbu/cz-tts/is"
job = sys.stdin.read()
sys.path.insert(0, json.loads(job)["promokit"])
from promokit import voice
def remote(cmd, **kw):
    jp = cmd[-1]
    jobs = json.load(open(jp, encoding="utf-8"))
    local = [j["out"] for j in jobs]
    # Ses klonlama kaydı (prompt) bu makinenin yolu: uzak makinede bulunmaz, işlerle birlikte taşınır
    prompts = sorted({j["prompt"] for j in jobs if j.get("prompt")})
    for i, j in enumerate(jobs):
        j["out"] = f"{WDIR}/{i:03d}.wav"
        if j.get("prompt"):
            j["prompt"] = f"{WDIR}/prompt{prompts.index(j['prompt'])}{os.path.splitext(j['prompt'])[1]}"
    rj = os.path.join(os.path.dirname(jp), "jobs-win.json")
    json.dump(jobs, open(rj, "w", encoding="utf-8"), ensure_ascii=False)
    subprocess.run(["ssh", HOST, 'rmdir /s /q C:\\Users\\turbu\\cz-tts\\is 2>nul & mkdir C:\\Users\\turbu\\cz-tts\\is'])
    subprocess.run(["scp", "-q", rj, f"{HOST}:/{WDIR}/jobs.json"], check=True)
    for k, prompt in enumerate(prompts):
        subprocess.run(["scp", "-q", prompt, f"{HOST}:/{WDIR}/prompt{k}{os.path.splitext(prompt)[1]}"], check=True)
    r = subprocess.run(["ssh", HOST, "set PYTHONIOENCODING=utf-8&& set PYTHONUTF8=1&& C:\\Users\\turbu\\cz-tts\\venv\\Scripts\\python.exe C:\\Users\\turbu\\cz-tts\\tts_chatterbox.py C:\\Users\\turbu\\cz-tts\\is\\jobs.json"], capture_output=True, text=True)
    print(r.stdout[-2000:], file=sys.stderr); print(r.stderr[-2000:], file=sys.stderr)
    if r.returncode != 0:
        return r
    for i, out in enumerate(local):
        for ext in ("", ".json"):
            subprocess.run(["scp", "-q", f"{HOST}:/{WDIR}/{i:03d}.wav{ext}", out + ext], check=(ext == ""))
    return r
voice._run_chatterbox = remote
# promokit önce bu makinedeki Chatterbox ortamını arar (voice.CHATTERBOX_PY), yoksa "Chatterbox ortamı yok" der: model uzak
# makinede koştuğu için burada ortam gerekmez. Komutun ilk parçası (yorumlayıcı) remote'ta kullanılmaz
if not os.path.exists(voice.CHATTERBOX_PY):
    voice.CHATTERBOX_PY = sys.executable
sys.stdin = io.StringIO(job)
sys.argv = sys.argv[1:]
runpy.run_path(sys.argv[0], run_name="__main__")
