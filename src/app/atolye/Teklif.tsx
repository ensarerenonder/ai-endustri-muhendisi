"use client";

import { useState } from "react";
import type { CalismaAlani } from "./model";

const GIRDI = "bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm text-slate-100";
const DUGME = "px-3 py-2 rounded border border-slate-700 text-sm font-semibold cursor-pointer";

const kacis = (x: unknown) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const yaz = (t: string) => new Date(`${t}T12:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
const para = (n: number) => `${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`;

type Ozellik = {
  veri: CalismaAlani;
  setVeri: (v: CalismaAlani) => void;
  bugun: string;
  urun: string;
  adet: number;
  termin: string;
  bitis: string;
  fason: number;
  musteriAdi?: string;
};

export default function Teklif({ veri, setVeri, bugun, urun, adet, termin, bitis, fason, musteriAdi }: Ozellik) {
  const [elle, setMusteri] = useState("");
  const musteri = musteriAdi ?? elle;
  const [fiyat, setFiyat] = useState("");
  const [fasonVar, setFasonVar] = useState(false);
  const [hata, setHata] = useState("");
  // Fason verilmeyecekse müşteriye gerçekçi tarih yazılır
  const teslim = fason === 0 || fasonVar ? termin : bitis;

  function logoSec(dosya?: File) {
    if (!dosya) return;
    if (!["image/png", "image/jpeg"].includes(dosya.type) || dosya.size > 300_000) {
      setHata("Logo PNG ya da JPG ve en fazla 300 KB olmalı.");
      return;
    }
    const okuyucu = new FileReader();
    okuyucu.onload = () => {
      setVeri({ ...veri, logo: String(okuyucu.result) });
      setHata("");
    };
    okuyucu.readAsDataURL(dosya);
  }

  function yazdir() {
    const birim = Number(fiyat);
    if (!veri.firma.trim() || !musteri.trim()) return setHata("Firma adı ve müşteri adı gerekli.");
    if (!(birim > 0)) return setHata("Birim fiyat girin.");
    setHata("");
    const logo = veri.logo?.startsWith("data:image/") ? `<img src="${kacis(veri.logo)}" alt="">` : "";
    const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Teklif - ${kacis(musteri)}</title><style>
      body{font-family:Arial,sans-serif;color:#111;padding:32px}
      header{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #111;padding-bottom:12px}
      img{max-height:70px;max-width:220px}
      table{width:100%;border-collapse:collapse;margin:24px 0}
      th,td{border:1px solid #999;padding:8px;text-align:left}
      .onay{display:flex;gap:40px;margin-top:64px}
      .onay div{flex:1;border-top:1px solid #111;padding-top:8px}
    </style></head><body>
      <header><div><h2>${kacis(veri.firma)}</h2>Teklif · ${yaz(bugun)}</div>${logo}</header>
      <p><b>Müşteri:</b> ${kacis(musteri)}</p>
      <table><tr><th>Ürün</th><th>Adet</th><th>Birim fiyat</th><th>Tutar</th></tr>
      <tr><td>${kacis(urun)}</td><td>${adet}</td><td>${para(birim)}</td><td>${para(birim * adet)}</td></tr></table>
      <p><b>Tahmini teslim:</b> ${yaz(teslim)}</p>
      <p>Fiyatlara KDV dahil değildir.</p>
      <div class="onay"><div>Teklifi veren<br>Ad, imza</div><div>Müşteri onayı<br>Ad, tarih, imza</div></div>
    </body></html>`;

    document.getElementById("teklif-cerceve")?.remove();
    const cerceve = document.createElement("iframe");
    cerceve.id = "teklif-cerceve";
    cerceve.style.cssText = "position:fixed;width:0;height:0;border:0";
    cerceve.onload = () => cerceve.contentWindow?.print();
    cerceve.srcdoc = html;
    document.body.appendChild(cerceve);
  }

  return (
    <div className="space-y-2 border-t border-slate-700 pt-3">
      <h3 className="font-bold">Teklif belgesi</h3>
      <div className="grid sm:grid-cols-2 gap-2">
        {musteriAdi === undefined && <input aria-label="Müşteri adı" placeholder="Müşteri adı" className={GIRDI} value={musteri} onChange={(e) => setMusteri(e.target.value)} />}
        <input aria-label="Birim fiyat" type="number" min={0} step="0.01" placeholder="Birim fiyat (TL, KDV hariç)" className={GIRDI} value={fiyat} onChange={(e) => setFiyat(e.target.value)} />
      </div>
      {fason > 0 && (
        <label className="flex gap-2 items-center">
          <input type="checkbox" checked={fasonVar} onChange={(e) => setFasonVar(e.target.checked)} />
          {fason} adedi fasona vereceğim
        </label>
      )}
      <p className="text-slate-400">Belgeye yazılacak teslim tarihi: {yaz(teslim)}</p>
      <div className="flex flex-wrap gap-2">
        <label className={DUGME}>
          {veri.logo ? "Logoyu değiştir" : "Logo yükle"}
          <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(e) => { logoSec(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <button className="px-3 py-2 rounded bg-cyan-600 text-white text-sm font-semibold" onClick={yazdir}>PDF / Yazdır</button>
      </div>
      {hata && <p className="text-rose-400">{hata}</p>}
    </div>
  );
}
