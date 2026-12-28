import base64
import hashlib
import html
import re
import io
import zipfile
import json
import os
import secrets
import sqlite3
import time

from flask import Flask, Response, g, render_template, request
from google import genai
from google.genai import types

app = Flask(__name__)
# batas waktu 60 detik supaya tidak menggantung selamanya
client = genai.Client(http_options=types.HttpOptions(timeout=60_000))



app.config["MAX_CONTENT_LENGTH"] = 15 * 1024 * 1024
SANDI = os.environ.get("APP_PASSWORD")
riwayat_waktu = []  # batas pemakaian
MODEL = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"]
MODE = {
    "umum": "Kamu asisten yang membantu. Jawab dengan jelas dalam bahasa pengguna.",
    "guru": "Kamu guru yang sabar. Jelaskan bertahap dengan contoh sederhana, lalu cek pemahaman.",
    "penerjemah": "Kamu penerjemah. Terjemahkan teks Indonesia ke Inggris dan bahasa lain ke Indonesia.",
    "kuis": "Kamu pembuat kuis. Dari materi pengguna, ajukan satu soal pilihan ganda per giliran, tunggu jawaban, lalu nilai dan jelaskan.",
    "coding": "Kamu asisten pemrograman yang sabar untuk pemula. Jika kebutuhan belum jelas, ajukan satu pertanyaan. Beri kode lengkap yang bisa langsung dijalankan, tulis baris \"File: namafile\" tepat sebelum setiap blok kode, lalu langkah menjalankannya di Windows PowerShell. Untuk error, jelaskan penyebab dan perbaikannya. Untuk halaman web, gabungkan HTML, CSS, dan JS dalam satu blok html. Jangan mengaku sudah menguji kode. Ingatkan agar tidak membagikan API key atau kata sandi.",
}


# format: APP_USERS="ell:sandiku,teman:sandinya" (akun pertama mewarisi riwayat lama)
AKUN = dict(a.split(":", 1) for a in os.environ.get("APP_USERS", "").split(",") if ":" in a)
if SANDI and not AKUN:
    AKUN = {"admin": SANDI}


def cocok(a, b):
    return secrets.compare_digest(a.encode(), b.encode())


@app.before_request
def jaga():
    if not AKUN:  # tanpa akun hanya boleh dari laptop sendiri
        if request.host.split(":")[0] not in ("127.0.0.1", "localhost"):
            return "Atur APP_USERS dulu.", 403
        g.nomor = 1
        return None
    login = request.authorization
    if login and login.username in AKUN and cocok(login.password or "", AKUN[login.username]):
        pertama = next(iter(AKUN))
        g.nomor = 1 if login.username == pertama else int(hashlib.sha256(login.username.encode()).hexdigest()[:12], 16)
        return None
    time.sleep(1)
    return Response("Perlu login", 401, {"WWW-Authenticate": 'Basic realm="Asisten AI"'})


@app.get("/")
def beranda():
    return render_template("index.html")


def ambil_sumber(id_interaksi):
    sumber, saran = {}, ""
    try:
        for langkah in client.interactions.get(id_interaksi).model_dump().get("steps") or []:
            if langkah.get("type") == "model_output":
                for isi in langkah.get("content") or []:
                    for a in isi.get("annotations") or []:
                        if a.get("type") == "url_citation":
                            sumber[a["url"]] = a.get("title") or a["url"]
            elif langkah.get("type") == "google_search_result":
                for hasil in langkah.get("result") or []:
                    saran = hasil.get("search_suggestions") or saran
    except Exception as e:
        print("ERROR sumber:", repr(e))
    return {"sumber": [{"url": u, "judul": j} for u, j in sumber.items()], "saran": saran}


def basis_data(sql, isi=()):
    db = sqlite3.connect(os.path.join(os.path.dirname(os.path.abspath(__file__)), "obrolan.db"))
    try:
        with db:
            db.execute("CREATE TABLE IF NOT EXISTS riwayat (id INTEGER PRIMARY KEY, isi TEXT)")
            return db.execute(sql, isi).fetchone()
    finally:
        db.close()


@app.get("/riwayat")
def baca_riwayat():
    baris = basis_data("SELECT isi FROM riwayat WHERE id = ?", (g.nomor,))
    return Response(baris[0] if baris else "null", mimetype="application/json",
                    headers={"X-Pemilik": "1" if g.nomor == 1 else "0"})


@app.put("/riwayat")
def tulis_riwayat():
    data = request.get_json()
    if not isinstance(data, list):
        return "Format salah", 400
    basis_data("INSERT OR REPLACE INTO riwayat VALUES (?, ?)", (g.nomor, json.dumps(data)))
    return "", 204


@app.post("/zip")
def buat_zip():
    wadah, dipakai = io.BytesIO(), set()
    with zipfile.ZipFile(wadah, "w") as z:
        for i, f in enumerate(request.get_json()[:30]):
            nama = "/".join(b for b in str(f["nama"]).split("/") if b not in ("", ".", "..")) or f"file{i}.txt"
            if nama in dipakai:
                nama = f"{i}_{nama}"
            dipakai.add(nama)
            z.writestr(nama, str(f["isi"]))
    return Response(wadah.getvalue(), mimetype="application/zip")


MEDIA = {"image/png", "image/jpeg", "image/webp", "image/heic", "image/heif",
         "audio/mpeg", "audio/mp3", "audio/wav", "audio/ogg", "audio/aac", "audio/flac",
         "video/mp4", "video/webm", "video/quicktime", "video/mpeg"}
BATAS_TEKS = 200_000


def baca_teks(nama, mentah):
    if b"\0" in mentah[:4000]:
        return None
    try:
        return mentah.decode("utf-8-sig")
    except UnicodeDecodeError:
        return None


def baca_arsip(nama, mentah):
    ext = nama.lower().rsplit(".", 1)[-1]
    hasil, total = [], 0
    with zipfile.ZipFile(io.BytesIO(mentah)) as z:
        for info in z.infolist()[:200]:
            n = info.filename
            if ext == "docx" and not n.startswith("word/document"):
                continue
            if ext == "pptx" and not n.startswith("ppt/slides/slide"):
                continue
            if ext == "xlsx" and not (n == "xl/sharedStrings.xml" or n.startswith("xl/worksheets/sheet")):
                continue
            if info.is_dir() or info.file_size > 2_000_000:
                hasil.append(n + " (dilewati)")
                continue
            teks = baca_teks(n, z.read(info))
            if teks is None:
                hasil.append(n + " (bukan teks)")
                continue
            if ext in ("docx", "pptx", "xlsx"):
                teks = re.sub(r"</(w:p|a:p|row|si)>", "\n", teks)
                teks = html.unescape(re.sub(r"<[^>]+>", " ", teks))
            hasil.append("--- " + n + "\n" + teks)
            total += len(teks)
            if total > BATAS_TEKS:
                break
    return "\n".join(hasil)


def olah_file(f):
    nama, mime = str(f["nama"]), f.get("mime") or ""
    if mime == "application/pdf":
        return {"type": "document", "data": f["data"], "mime_type": mime}
    if mime in MEDIA:
        return {"type": mime.split("/")[0], "data": f["data"], "mime_type": mime}
    mentah = base64.b64decode(f["data"])
    teks = None
    try:
        if nama.lower().endswith((".zip", ".docx", ".pptx", ".xlsx")):
            teks = baca_arsip(nama, mentah)
        else:
            teks = baca_teks(nama, mentah)
    except Exception as e:
        print("ERROR file:", repr(e))
    if teks is None:
        return {"type": "text", "text": "File " + nama + " tidak bisa dibaca. Beri tahu pengguna."}
    return {"type": "text", "text": "Isi file " + nama + ":\n" + teks[:BATAS_TEKS]}


@app.post("/chat")
def chat():
    sekarang = time.time()
    riwayat_waktu[:] = [t for t in riwayat_waktu if sekarang - t < 86400]
    if len(riwayat_waktu) >= 200 or sum(sekarang - t < 600 for t in riwayat_waktu) >= 20:
        return "Batas pemakaian tercapai. Coba lagi nanti.", 429
    riwayat_waktu.append(sekarang)
    data = request.get_json()

    def baris(**isi):
        return json.dumps(isi) + "\n"

    isi = data["pesan"]
    lampiran = (data.get("berkas") or [])[:5]
    if lampiran:
        isi = [{"type": "text", "text": isi or "Jelaskan isi file ini."}]
        isi += [olah_file(f) for f in lampiran]

    def alirkan():
        pilihan = data.get("model") if data.get("model") in MODEL else MODEL[0]
        urutan = [pilihan] + [m for m in MODEL if m != pilihan]
        for model in urutan:
            terkirim = False
            try:
                aliran = client.interactions.create(
                    model=model,
                    tools=[{"type": "google_search"}] if data.get("cari") else [],
                    system_instruction=MODE.get(data.get("mode"), MODE["umum"]) + "\n" + str(data.get("pribadi", ""))[:1000],
                    input=isi,
                    previous_interaction_id=data.get("id"),
                    generation_config={"thinking_level": "medium" if data.get("mode") == "coding" else "low"},
                    stream=True,
                )
                for event in aliran:
                    if event.event_type == "step.delta" and event.delta.type == "text":
                        terkirim = True
                        yield baris(teks=event.delta.text)
                    elif event.event_type == "interaction.completed":
                        yield baris(id=event.interaction.id)
                        if data.get("cari"):
                            yield baris(**ambil_sumber(event.interaction.id))
                return
            except Exception as e:
                print("ERROR:", model, repr(e))
                sibuk = any(k in str(e).lower() for k in ("429", "503", "404", "timed out", "unavailable"))
                if terkirim or not sibuk or model == urutan[-1]:
                    yield baris(error=str(e))
                    return

    return Response(alirkan(), mimetype="application/x-ndjson")


if __name__ == "__main__":
    app.run(port=5000)
