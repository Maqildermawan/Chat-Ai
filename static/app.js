const $ = id => document.getElementById(id);
let semua = [], aktif = null, pengendali = null, ulang = null;
let siap = false;
const simpan = () => {
  if (!siap) return;
  fetch("/riwayat", {method: "PUT", headers: {"Content-Type": "application/json"},
    body: JSON.stringify(semua, (k, v) => k === "file" ? undefined : v)})
    .then(r => { if (!r.ok) throw 0; }).catch(() => console.warn("riwayat gagal disimpan"));
};
async function muat() {
  try {
    const r = await fetch("/riwayat");
    if (!r.ok) throw 0;
    const data = await r.json();
    let lama = []; try { lama = JSON.parse(localStorage.getItem("obrolan")) || []; } catch {}
    semua = data ?? (r.headers.get("X-Pemilik") === "1" ? lama : []); siap = true;
    if (data === null) simpan();
    gambar();
  } catch { alert("Riwayat gagal dimuat. Muat ulang halaman."); }
}
function isiPesan(el, p) {
  if (p.peran === "bot" && window.marked && window.DOMPurify)
    { el.innerHTML = DOMPurify.sanitize(marked.parse(p.teks), {FORBID_TAGS: ["img"]});
    el.querySelectorAll("pre").forEach(k => { const w = document.createElement("div"); k.replaceWith(w); w.append(k); tombolSalin(w, k.textContent); alatKode(w, k); }); }
  else { el.style.whiteSpace = "pre-wrap"; el.textContent = p.teks; }
}
function buatPesan(p) {
  const el = document.createElement("div");
  el.className = "pesan " + p.peran; isiPesan(el, p); $("isiObrolan").append(el);
  if (p.peran === "bot" && p.teks) { tambahan(el, p); tombolSalin(el, p.teks); tombolZip(el); tombolBintang(el, p); }
  return el;
}
function tombolKecil(el, label, aksi) {
  const b = document.createElement("button"); b.type = "button"; b.className = "salin"; b.textContent = label;
  b.onclick = () => aksi(b); el.append(b);
}
function tombolBintang(el, p) {
  tombolKecil(el, p.bintang ? "⭐ Berbintang" : "☆ Bintangi", b => {
    p.bintang = !p.bintang; b.textContent = p.bintang ? "⭐ Berbintang" : "☆ Bintangi"; simpan();
  });
}
function tombolZip(el) {
  const kode = [...el.querySelectorAll("pre")];
  if (kode.length < 2) return;
  tombolKecil(el, "Unduh ZIP", async b => {
    const file = kode.map((k, i) => {
      const sebelum = k.parentElement.previousElementSibling?.textContent || "";
      const nama = (sebelum.match(/[\w\-\/]+\.\w{1,5}/g) || []).pop();
      return {nama: nama || "file" + (i + 1) + ".txt", isi: k.textContent};
    });
    const r = await fetch("/zip", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(file)});
    if (!r.ok) { b.textContent = "Gagal"; return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(await r.blob()); a.download = "proyek.zip"; a.click();
  });
}
function alatKode(w, k) {
  const bahasa = (k.querySelector("code")?.className.match(/language-(\w+)/) || [])[1] || "";
  const ext = {python: "py", py: "py", javascript: "js", js: "js", html: "html", css: "css", json: "json", sql: "sql"}[bahasa] || "txt";
  const buat = label => { const b = document.createElement("button"); b.type = "button"; b.className = "salin"; b.textContent = label; w.append(b); return b; };
  buat("Unduh ." + ext).onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([k.textContent], {type: "text/plain"}));
    a.download = "kode." + ext; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  if (ext === "html") buat("▶ Coba").onclick = () => {
    w.querySelector("iframe")?.remove();
    const f = document.createElement("iframe");
    f.sandbox = "allow-scripts"; f.srcdoc = k.textContent;
    f.style.cssText = "height:360px;background:#fff"; w.append(f);
  };
}
function tombolSalin(el, teks) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "salin"; b.textContent = "Salin";
  b.onclick = async () => {
    try { await navigator.clipboard.writeText(teks); b.textContent = "Tersalin"; }
    catch { b.textContent = "Gagal, coba di Chrome"; }
  };
  el.append(b);
}
function tambahan(el, p) {
  if (p.sumber?.length) {
    const d = document.createElement("div"); d.className = "sumber"; d.textContent = "Sumber:";
    p.sumber.forEach(x => {
      if (!/^https?:/.test(x.url)) return;
      const a = document.createElement("a"); a.href = x.url; a.textContent = x.judul; a.target = "_blank"; a.rel = "noopener"; d.append(a);
    });
    el.append(d);
  }
  if (p.saran) {
    const f = document.createElement("iframe"); f.sandbox = "allow-popups allow-popups-to-escape-sandbox";
    f.srcdoc = '<base target="_blank">' + p.saran; el.append(f);
  }
}
function tombol(label, judul, aksi) {
  const b = document.createElement("button");
  b.textContent = label; b.title = judul; b.onclick = () => { if (!pengendali) aksi(b); };
  return b;
}
function gantiNama(o, lama) {
  const i = document.createElement("input");
  i.value = o.judul; lama.replaceWith(i); i.focus(); i.select();
  i.onkeydown = e => { if (e.key === "Enter") i.blur(); if (e.key === "Escape") { i.value = o.judul; i.blur(); } };
  i.onblur = () => { o.judul = i.value.trim() || o.judul; simpan(); gambar(); };
}
function gambar() {
  $("daftar").replaceChildren(...semua.filter(o => (o.judul + " " + o.pesan.map(p => p.teks).join(" ")).toLowerCase().includes($("saring").value.toLowerCase())).sort((x, y) => !!y.pin - !!x.pin).map(o => {
    const baris = document.createElement("div");
    baris.className = "baris" + (o === aktif ? " aktif" : "");
    const judul = tombol(o.judul, o.judul, () => { aktif = o; gambar(); });
    judul.className = "judul";
    baris.append(judul,
      tombol(o.pin ? "📌" : "📍", o.pin ? "Lepas sematan" : "Sematkan", () => { o.pin = !o.pin; simpan(); gambar(); }),
      tombol("✎", "Ganti nama", () => gantiNama(o, judul)),
      tombol("✕", "Hapus", x => {
        if (x.textContent === "✕") { x.textContent = "Hapus?"; setTimeout(() => x.textContent = "✕", 3000); return; }
        semua = semua.filter(n => n !== o); if (aktif === o) aktif = null; simpan(); gambar();
      }));
    return baris;
  }));
  $("isiObrolan").innerHTML = aktif ? "" : '<div id="kosong"><span id="sapa"></span><div class="saran"></div></div>';
  if (!aktif) $("sapa").textContent = ($("logo").value + " Ada yang bisa dibantu?").trim();
  if (!aktif) document.querySelector(".saran").append(...["Jelaskan apa itu API dengan sederhana", "Bantu saya belajar Python", "Buatkan jadwal belajar seminggu"].map(t =>
    tombol(t, t, () => { $("isi").value = t; $("form").requestSubmit(); })));
  if (aktif) {
    const els = aktif.pesan.map(buatPesan), akhir = aktif.pesan.at(-1), tanya = aktif.pesan.at(-2);
    if (akhir?.peran === "bot" && tanya?.asli && (!tanya.adaFile || tanya.asli.file) && !pengendali) {
      const b = tombol("↻ Buat ulang", "Buat ulang jawaban", () => {
        ulang = tanya.asli; aktif.id = ulang.id; aktif.pesan.splice(-2); $("form").requestSubmit();
      });
      b.className = "salin"; els.at(-1).append(b);
      const e = tombol("✎ Edit", "Edit pesan terakhir", () => {
        $("isi").value = tanya.asli.teks; aktif.id = tanya.asli.id; aktif.pesan.splice(-2); simpan(); gambar(); $("isi").focus();
      });
      e.className = "salin"; els.at(-2).append(e);
    }
  }
}
$("baru").onclick = () => { if (!pengendali) { aktif = null; gambar(); $("isi").focus(); } };
$("isi").onkeydown = e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!pengendali) $("form").requestSubmit(); }
};
$("form").onsubmit = async e => {
  e.preventDefault();
  if (pengendali) { pengendali.abort(); return; }
  if (!siap) return;
  const u = ulang; ulang = null;
  const teks = u ? u.teks : $("isi").value.trim();
  if (!teks && !u?.file && !berkas) return;
  const file = u ? u.file : berkas; if (!u) lepas();
  hitung(1);
  speechSynthesis?.cancel();
  const tampil = (file ? "📎 " + file.map(x => x.nama).join(", ") + "\n" : "") + teks;
  if (!aktif) { aktif = {judul: (teks || file[0].nama).slice(0, 40), id: null, pesan: []}; semua.unshift(aktif); }
  aktif.pesan.push({peran: "saya", teks: tampil, adaFile: !!file, asli: {teks, file, id: aktif.id}});
  if (!u) $("isi").value = ""; gambar();
  const jawab = {peran: "bot", teks: ""}, el = buatPesan(jawab);
  el.textContent = "Berpikir…";
  pengendali = new AbortController(); $("kirim").textContent = "Berhenti";
  let waktu;
  const tungguLagi = () => { clearTimeout(waktu); waktu = setTimeout(() => pengendali.abort(), 200000); };
  try {
    tungguLagi();
    const r = await fetch("/chat", {method: "POST", signal: pengendali.signal,
      headers: {"Content-Type": "application/json"}, body: JSON.stringify({pesan: teks, id: aktif.id, berkas: file, model: $("model").value, mode: $("mode").value, cari: $("cari").checked, pribadi: $("pribadi").value})});
    if (!r.ok) { jawab.teks = await r.text(); throw new Error("ditolak"); }
    const baca = r.body.getReader(), dekoder = new TextDecoder();
    let sisa = "";
    while (true) {
      const {done, value} = await baca.read();
      if (done) break;
      tungguLagi();
      const baris = (sisa + dekoder.decode(value, {stream: true})).split("\n");
      sisa = baris.pop();
      for (const b of baris) {
        const d = JSON.parse(b);
        if (d.teks) jawab.teks += d.teks;
        if (d.id) aktif.id = d.id;
        if (d.sumber) { jawab.sumber = d.sumber; jawab.saran = d.saran; }
        if (d.error) jawab.teks += "\n\nError: " + d.error;
      }
      if (jawab.teks) isiPesan(el, jawab);
      $("isiObrolan").scrollTop = $("isiObrolan").scrollHeight;
    }
  } catch (err) {
    jawab.teks += "\n\nJawaban terhenti. Kalau bukan Anda yang menekan Berhenti, cek internet dan terminal.";
  }
  clearTimeout(waktu);
  if (!jawab.teks) jawab.teks = "Tidak ada jawaban. Cek pesan di terminal.";
  aktif.pesan.push(jawab); simpan();
  pengendali = null; $("kirim").textContent = "Kirim"; gambar();
  if ($("baca").checked && window.speechSynthesis) {
    const suara = new SpeechSynthesisUtterance(jawab.teks.replace(/[*#`_>|]/g, ""));
    suara.lang = "id-ID"; speechSynthesis.speak(suara);
  }
  $("isiObrolan").scrollTop = $("isiObrolan").scrollHeight;
};
try { $("model").value = localStorage.getItem("model") || $("model").value; } catch {}
if (!$("model").value) $("model").selectedIndex = 0;
$("model").onchange = () => { try { localStorage.setItem("model", $("model").value); } catch {} };
let berkas = null;
function lepas() { berkas = null; $("berkas").value = ""; $("lampiran").hidden = true; }
$("klip").onclick = () => $("berkas").click();
$("berkas").onchange = () => pilih([...$("berkas").files]);
async function pilih(daftar) {
  lepas();
  if (!daftar.length) return;
  const info = t => { $("lampiran").textContent = t; $("lampiran").hidden = false; };
  if (daftar.length > 5 || daftar.reduce((n, f) => n + f.size, 0) > 10 * 1024 * 1024) return info("Maksimal 5 file, total 10 MB.");
  const hasil = [];
  for (const f of daftar) {
    const data = await new Promise(ok => { const p = new FileReader(); p.onload = () => ok(p.result.split(",")[1]); p.readAsDataURL(f); });
    hasil.push({nama: f.name, mime: f.type, data});
  }
  berkas = hasil; info("📎 " + hasil.map(x => x.nama).join(", ") + " ");
  const x = document.createElement("button"); x.textContent = "✕"; x.onclick = lepas; $("lampiran").append(x);
};
$("menu").onclick = () => document.querySelector("aside").classList.toggle("sembunyi");
if (innerWidth <= 640) document.querySelector("aside").classList.add("sembunyi");
$("baca").onchange = () => { if (!$("baca").checked) speechSynthesis?.cancel(); };
$("mik").onclick = () => {
  const Kenal = window.SpeechRecognition || window.webkitSpeechRecognition;
  const gagal = () => $("isi").placeholder = "Suara tidak bisa dipakai, coba Chrome";
  if (!Kenal) return gagal();
  const k = new Kenal(); k.lang = "id-ID";
  k.onstart = () => $("mik").textContent = "🔴";
  k.onend = () => $("mik").textContent = "🎤";
  k.onerror = gagal;
  k.onresult = e => $("isi").value = ($("isi").value + " " + e.results[0][0].transcript).trim();
  k.start();
};
$("saring").oninput = () => { if (!pengendali) gambar(); };
$("unduh").onclick = () => {
  if (!aktif) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([aktif.pesan.map(p => (p.peran === "saya" ? "Anda: " : "AI: ") + p.teks).join("\n\n")], {type: "text/plain"}));
  a.download = "obrolan.txt"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
try {
  document.documentElement.dataset.tema = localStorage.getItem("tema") || "";
  $("pribadi").value = localStorage.getItem("pribadi") || "";
} catch {}
$("tema").onclick = () => {
  const d = document.documentElement, gelap = d.dataset.tema ? d.dataset.tema === "gelap" : matchMedia("(prefers-color-scheme: dark)").matches;
  d.dataset.tema = gelap ? "terang" : "gelap";
  try { localStorage.setItem("tema", d.dataset.tema); } catch {}
};
$("pribadi").oninput = () => { try { localStorage.setItem("pribadi", $("pribadi").value); } catch {} };
document.ondragover = e => e.preventDefault();
document.ondrop = e => { e.preventDefault(); pilih([...e.dataTransfer.files]); };
document.onpaste = e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); pilih(f); } };
for (const [label, awal] of [["Ringkas", "Ringkas teks berikut:"], ["Terjemahkan", "Terjemahkan ke bahasa Inggris:"], ["Perbaiki ejaan", "Perbaiki ejaan teks berikut:"], ["Jelaskan kode", "Jelaskan kode berikut:"]])
  $("templat").append(tombol(label, label, () => { $("isi").value = awal + "\n" + $("isi").value; $("isi").focus(); }));
function pasangNama() {
  const n = (($("logo").value + " " + $("nama").value).trim()) || "Asisten AI";
  document.title = n; $("isi").placeholder = "Tanya " + n;
}
for (const id of ["nama", "logo"]) {
  try { $(id).value = localStorage.getItem(id) || ""; } catch {}
  $(id).oninput = () => { try { localStorage.setItem(id, $(id).value); } catch {} pasangNama(); if (!aktif) gambar(); };
}
const hariIni = () => "pesan " + new Date().toLocaleDateString("id-ID");
function hitung(tambah) {
  let n = 0;
  try { n = +localStorage.getItem(hariIni()) + tambah; localStorage.setItem(hariIni(), n); } catch {}
  $("hitung").textContent = "Pesan hari ini: " + n;
}
$("mode").onchange = () => { if ($("mode").value === "coding") $("model").value = "gemini-3.8-flash"; };
$("bintang").onclick = () => {
  if (pengendali) return;
  aktif = null; gambar(); $("isiObrolan").innerHTML = "";
  const daftar = semua.flatMap(o => o.pesan.filter(p => p.bintang));
  if (!daftar.length) $("isiObrolan").textContent = "Belum ada jawaban berbintang.";
  daftar.forEach(buatPesan);
};
let pustaka = [];
try { pustaka = JSON.parse(localStorage.getItem("pustaka")) || []; } catch {}
function isiPustaka() {
  $("pustaka").replaceChildren(new Option("Pustaka prompt…", ""), ...pustaka.map(t => new Option(t.slice(0, 30), t)));
  try { localStorage.setItem("pustaka", JSON.stringify(pustaka)); } catch {}
}
$("pustaka").onchange = () => { if ($("pustaka").value) { $("isi").value = $("pustaka").value; $("isi").focus(); } };
$("simpanPrompt").onclick = () => { const t = $("isi").value.trim(); if (t && !pustaka.includes(t)) { pustaka.push(t); isiPustaka(); $("pustaka").value = t; } };
$("hapusPrompt").onclick = () => { pustaka = pustaka.filter(t => t !== $("pustaka").value); isiPustaka(); };
isiPustaka(); pasangNama(); hitung(0); gambar(); muat();
