"use client";

import { useState } from "react";
import type { CalismaAlani, IsEmri } from "./model";
import { makineAnahtari, planla, PlanSatiri } from "./hesap";
import Teklif from "./Teklif";

const GIRDI = "bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm text-slate-100";
const yaz = (t: string) => new Date(`${t}T12:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long" });

function Sonuc({ s }: { s: PlanSatiri }) {
  if (s.eksik) return <span className="text-rose-400">{s.eksik}</span>;
  const yetisir = !s.gecikmis && s.fason === 0;
  return (
    <span className={yetisir ? "text-emerald-400" : "text-rose-400"}>
      Hepsi içeride: {yaz(s.bitis!)}
      {s.gecikmis ? " · termin geçmiş" : s.fason ? ` · yetişmesi için ${s.fason} adet fasona` : " · yetişir"}
    </span>
  );
}

export default function Plan({ veri, setVeri, bugun }: { veri: CalismaAlani; setVeri: (v: CalismaAlani) => void; bugun: string }) {
  const [teklif, setTeklif] = useState({ urunId: "", adet: "", termin: "" });
  const makineler = new Map(veri.urunler.flatMap((u) => u.operasyonlar.map((o) => [makineAnahtari(o.makine), o.makine] as const)));
  const acik = veri.isEmirleri.filter((e) => e.durum !== "bitti").sort((a, b) => a.termin.localeCompare(b.termin));
  const adet = Number(teklif.adet);
  const yeni: IsEmri | null =
    teklif.urunId && Number.isInteger(adet) && adet > 0 && adet <= 1_000_000 && teklif.termin >= bugun && teklif.termin < "2100"
      ? { id: "teklif", musteri: "Yeni teklif", urunId: teklif.urunId, adet, termin: teklif.termin, durum: "bekliyor" }
      : null;
  // Teklif sona eklenir: mevcut sözler bozulmaz
  const satirlar = bugun ? planla(veri, yeni ? [...acik, yeni] : acik, bugun) : [];
  const teklifSonucu = yeni ? satirlar.pop() : undefined;

  return (
    <div className="space-y-5 text-sm">
      <section className="space-y-2">
        <h2 className="font-bold">Makine başına günlük çalışma saati</h2>
        {!makineler.size && <p className="text-slate-400">Önce reçete ekleyin.</p>}
        {[...makineler].map(([anahtar, ad]) => (
          <label key={anahtar} className="flex items-center justify-between gap-3">
            {ad}
            <input
              type="number" min={0} max={24} step="0.5" className={`${GIRDI} w-24`}
              value={veri.makineSaat?.[anahtar] ?? ""}
              onChange={(e) => setVeri({ ...veri, makineSaat: { ...veri.makineSaat, [anahtar]: e.target.value === "" ? undefined! : Math.min(24, Math.max(0, Number(e.target.value))) } })}
            />
          </label>
        ))}
      </section>

      <section className="space-y-2">
        <h2 className="font-bold">Açık emirlerin planı</h2>
        {!satirlar.length && <p className="text-slate-400">Açık iş emri yok.</p>}
        {satirlar.map((s) => (
          <div key={s.emir.id} className="border-b border-slate-700 pb-2">
            <div>{yaz(s.emir.termin)} · {s.emir.musteri} · {s.emir.adet} adet</div>
            <Sonuc s={s} />
          </div>
        ))}
      </section>

      <section className="space-y-2">
        <h2 className="font-bold">Bu siparişi alırsam?</h2>
        <div className="grid sm:grid-cols-3 gap-2">
          <select aria-label="Ürün" className={GIRDI} value={teklif.urunId} onChange={(e) => setTeklif({ ...teklif, urunId: e.target.value })}>
            <option value="">Ürün seçin</option>
            {veri.urunler.map((u) => <option key={u.id} value={u.id}>{u.ad}</option>)}
          </select>
          <input aria-label="Adet" type="number" min={1} placeholder="Adet" className={GIRDI} value={teklif.adet} onChange={(e) => setTeklif({ ...teklif, adet: e.target.value })} />
          <input aria-label="Termin" type="date" min={bugun} className={GIRDI} value={teklif.termin} onChange={(e) => setTeklif({ ...teklif, termin: e.target.value })} />
        </div>
        {teklifSonucu && <Sonuc s={teklifSonucu} />}
        {yeni && teklifSonucu?.bitis && (
          <Teklif
            veri={veri}
            setVeri={setVeri}
            bugun={bugun}
            urun={veri.urunler.find((u) => u.id === yeni.urunId)?.ad ?? ""}
            adet={yeni.adet}
            termin={yeni.termin}
            bitis={teklifSonucu.bitis}
            fason={teklifSonucu.fason}
          />
        )}
      </section>

      <p className="text-xs text-slate-400">
        Tahmindir: Pazar kapalı sayılır, açık emirlerin tamamı yapılacak kabul edilir, parti bölünmez, duruş ve fire payı eklenmez.
        Sonraki emirler, önerilen fasonun verildiğini varsayar.
      </p>
    </div>
  );
}
