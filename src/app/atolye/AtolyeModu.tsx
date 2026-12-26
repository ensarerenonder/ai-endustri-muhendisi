"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Plan from "./Plan";
import { ANAHTAR, BOS, CalismaAlani, gecerliMi } from "./model";

const GIRDI = "w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm text-slate-100";
const DUGME = "px-3 py-2 rounded bg-cyan-600 text-white text-sm font-semibold";
type Alan = [ad: string, etiket: string, tip?: "number" | "date", secenekler?: string[]];

// "2026-12-20" -> "20 Aralık"
const gunYaz = (t: string, bugun: string) =>
  new Date(`${t}T00:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: t.slice(0, 4) === bugun.slice(0, 4) ? undefined : "numeric" });
const gunFarki = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

function Form({ alanlar, ekle }: { alanlar: Alan[]; ekle: (v: Record<string, string>) => string | void }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [hata, setHata] = useState("");
  return (
    <form
      className="grid sm:grid-cols-3 gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const sorun = alanlar.some(([a, , t]) => !v[a]?.trim() || (t === "number" && !(Number(v[a]) >= 0)))
          ? "Tüm alanları geçerli değerlerle doldurun."
          : ekle(v);
        setHata(sorun || "");
        if (!sorun) setV({});
      }}
    >
      {alanlar.map(([a, etiket, tip, secenekler]) => (
        <label key={a} className="text-xs text-slate-400">
          {etiket}
          {secenekler ? (
            <select className={GIRDI} value={v[a] ?? ""} onChange={(e) => setV({ ...v, [a]: e.target.value })}>
              <option value="">{secenekler.length ? "Seçin" : "Önce reçete ekleyin"}</option>
              {secenekler.map((s) => <option key={s}>{s}</option>)}
            </select>
          ) : (
            <input className={GIRDI} type={tip ?? "text"} min={0} step="any" value={v[a] ?? ""} onChange={(e) => setV({ ...v, [a]: e.target.value })} />
          )}
        </label>
      ))}
      <button className={`${DUGME} self-end`}>Ekle</button>
      {hata && <p className="sm:col-span-3 text-sm text-rose-400">{hata}</p>}
    </form>
  );
}

function Liste({ satirlar }: { satirlar: { id: string; metin: React.ReactNode; ek?: React.ReactNode; sil: () => void }[] }) {
  if (!satirlar.length) return <p className="text-sm text-slate-400">Henüz kayıt yok.</p>;
  return (
    <ul className="divide-y divide-slate-700 border-y border-slate-700">
      {satirlar.map((s) => (
        <li key={s.id} className="flex justify-between gap-3 py-2 text-sm">
          <span className="flex-1">{s.metin}</span>
          {s.ek}
          <button className="text-rose-400" onClick={() => confirm("Silinsin mi?") && s.sil()}>Sil</button>
        </li>
      ))}
    </ul>
  );
}

export default function AtolyeModu() {
  const [veri, setVeri] = useState<CalismaAlani>(BOS);
  const [hazir, setHazir] = useState(false);
  const [uyari, setUyari] = useState("");
  const [bugun, setBugun] = useState("");
  const [sekme, setSekme] = useState<"emir" | "plan" | "recete" | "kayit">("emir");

  useEffect(() => {
    setBugun(new Date().toLocaleDateString("sv-SE"));
    try {
      const ham = localStorage.getItem(ANAHTAR);
      if (ham) {
        const v = JSON.parse(ham);
        if (!gecerliMi(v)) throw new Error();
        setVeri(v);
      }
      setHazir(true); // okunamazsa üzerine yazma
    } catch {
      setUyari("Kayıtlı veri okunamadı; üzerine yazılmaması için kayıt kapatıldı.");
    }
  }, []);

  useEffect(() => {
    if (!hazir) return;
    try {
      localStorage.setItem(ANAHTAR, JSON.stringify(veri));
    } catch {
      setUyari("Kaydedilemedi: tarayıcı depolaması dolu ya da kapalı. Yedek alın.");
    }
  }, [veri, hazir]);

  const id = () => crypto.randomUUID();
  const urunAdi = (u: string) => veri.urunler.find((x) => x.id === u)?.ad ?? "?";
  const geciken = veri.isEmirleri.filter((e) => e.durum !== "bitti" && e.termin < bugun).length;
  const uretilen = veri.kayitlar.reduce((t, k) => t + k.uretilen, 0);
  const fire = veri.kayitlar.reduce((t, k) => t + k.fire, 0);
  const durus = veri.kayitlar.reduce((t, k) => t + k.durusDk, 0);

  function yedekAl() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(veri)], { type: "application/json" }));
    a.download = `atolye-yedek-${bugun}.json`;
    a.click();
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-5">
        <header className="flex flex-wrap justify-between gap-3">
          <h1 className="text-xl font-bold">Atölye Modu</h1>
          <Link href="/" className="text-sm underline">Eğitim ve Modüller</Link>
        </header>
        {uyari && <p className="text-sm text-rose-400">{uyari}</p>}
        <input className={GIRDI} placeholder="Firma adı" value={veri.firma} onChange={(e) => setVeri({ ...veri, firma: e.target.value })} />
        <div className="grid grid-cols-3 gap-2 text-center border-y border-slate-700 py-3">
          <div><b className="text-2xl">{geciken}</b><div className="text-xs text-slate-400">geciken emir</div></div>
          <div><b className="text-2xl">{durus}</b><div className="text-xs text-slate-400">dk toplam duruş</div></div>
          <div><b className="text-2xl">{uretilen ? `%${((fire / uretilen) * 100).toFixed(1)}` : "–"}</b><div className="text-xs text-slate-400">fire oranı</div></div>
        </div>
        <nav className="flex flex-wrap gap-2">
          {([["emir", "İş Emirleri"], ["plan", "Plan / Teklif"], ["recete", "Reçeteler"], ["kayit", "Duruş / Fire"]] as const).map(([k, ad]) => (
            <button key={k} onClick={() => setSekme(k)} className={sekme === k ? DUGME : "px-3 py-2 rounded border border-slate-700 text-sm"}>{ad}</button>
          ))}
        </nav>

        {sekme === "plan" && <Plan veri={veri} setVeri={setVeri} bugun={bugun} />}

        {sekme === "recete" && (
          <>
            <p className="text-sm text-slate-400">Aynı ürün adıyla tekrar eklersen yeni operasyon ve malzeme reçeteye eklenir.</p>
            <Form
              alanlar={[["ad", "Ürün"], ["makine", "Makine / tezgâh"], ["dakika", "Dakika / adet", "number"], ["malzeme", "Malzeme"], ["miktar", "Miktar / adet", "number"], ["birim", "Birim (m, kg, adet)"]]}
              ekle={(v) => {
                const ad = v.ad.trim();
                const eski = veri.urunler.find((u) => u.ad.toLocaleLowerCase("tr") === ad.toLocaleLowerCase("tr"));
                const u = eski ?? { id: id(), ad, operasyonlar: [], malzemeler: [] };
                const yeni = {
                  ...u,
                  operasyonlar: [...u.operasyonlar.filter((o) => o.makine !== v.makine.trim()), { makine: v.makine.trim(), dakika: Number(v.dakika) }],
                  malzemeler: [...u.malzemeler.filter((m) => m.ad !== v.malzeme.trim()), { ad: v.malzeme.trim(), miktar: Number(v.miktar), birim: v.birim.trim() }],
                };
                setVeri({ ...veri, urunler: eski ? veri.urunler.map((x) => (x.id === u.id ? yeni : x)) : [...veri.urunler, yeni] });
              }}
            />
            <Liste satirlar={veri.urunler.map((u) => ({
              id: u.id,
              metin: `${u.ad}: ${u.operasyonlar.map((o) => `${o.makine} ${o.dakika} dk`).join(", ")} | ${u.malzemeler.map((m) => `${m.ad} ${m.miktar} ${m.birim}`).join(", ")}`,
              sil: () => veri.isEmirleri.some((e) => e.urunId === u.id)
                ? setUyari("Bu ürüne bağlı iş emri var; önce emri silin.")
                : setVeri({ ...veri, urunler: veri.urunler.filter((x) => x.id !== u.id) }),
            }))} />
          </>
        )}

        {sekme === "emir" && (
          <>
            <Form
              alanlar={[["musteri", "Müşteri"], ["urun", "Ürün", undefined, veri.urunler.map((u) => u.ad)], ["adet", "Adet", "number"], ["termin", "Termin", "date"]]}
              ekle={(v) => {
                const u = veri.urunler.find((x) => x.ad.toLocaleLowerCase("tr") === v.urun.trim().toLocaleLowerCase("tr"));
                if (!u) return "Bu ürünün reçetesi yok. Önce Reçeteler sekmesinden ekleyin.";
                if (!Number.isInteger(Number(v.adet)) || Number(v.adet) < 1) return "Adet pozitif tam sayı olmalı.";
                setVeri({ ...veri, isEmirleri: [...veri.isEmirleri, { id: id(), musteri: v.musteri.trim(), urunId: u.id, adet: Number(v.adet), termin: v.termin, durum: "bekliyor" }] });
              }}
            />
            <Liste satirlar={[...veri.isEmirleri]
              // Bitenler sona, kalanlar termine göre
              .sort((a, b) => Number(a.durum === "bitti") - Number(b.durum === "bitti") || a.termin.localeCompare(b.termin))
              .map((e) => {
                const kalan = bugun ? gunFarki(bugun, e.termin) : 0;
                return {
                  id: e.id,
                  metin: (
                    <span className={e.durum === "bitti" ? "text-slate-500 line-through" : ""}>
                      {gunYaz(e.termin, bugun)} · {e.musteri} · {e.adet} {urunAdi(e.urunId)}
                      {e.durum !== "bitti" && bugun && (
                        <span className={kalan < 0 ? "text-rose-400 font-semibold" : "text-slate-400"}>
                          {" · "}{kalan < 0 ? `${-kalan} gün gecikti` : kalan === 0 ? "bugün teslim" : `${kalan} gün kaldı`}
                        </span>
                      )}
                    </span>
                  ),
                  ek: (
                    <select
                      aria-label="Durum"
                      className="bg-slate-950 border border-slate-700 rounded px-2 text-xs"
                      value={e.durum}
                      onChange={(olay) => setVeri({ ...veri, isEmirleri: veri.isEmirleri.map((x) => x.id === e.id ? { ...x, durum: olay.target.value as typeof e.durum } : x) })}
                    >
                      <option value="bekliyor">Bekliyor</option>
                      <option value="uretimde">Üretimde</option>
                      <option value="bitti">Bitti</option>
                    </select>
                  ),
                  sil: () => setVeri({ ...veri, isEmirleri: veri.isEmirleri.filter((x) => x.id !== e.id) }),
                };
              })} />
          </>
        )}

        {sekme === "kayit" && (
          <>
            <Form
              alanlar={[["tarih", "Tarih", "date"], ["vardiya", "Vardiya"], ["makine", "Makine"], ["durusDk", "Duruş (dk)", "number"], ["neden", "Duruş nedeni (yoksa -)"], ["uretilen", "Toplam üretilen", "number"], ["fire", "Fire", "number"]]}
              ekle={(v) => {
                if (Number(v.fire) > Number(v.uretilen)) return "Fire üretilenden fazla olamaz.";
                if (Number(v.durusDk) > 1440) return "Duruş 1440 dakikayı geçemez.";
                setVeri({ ...veri, kayitlar: [...veri.kayitlar, { id: id(), tarih: v.tarih, vardiya: v.vardiya, makine: v.makine, neden: v.neden, durusDk: Number(v.durusDk), uretilen: Number(v.uretilen), fire: Number(v.fire) }] });
              }}
            />
            <Liste satirlar={veri.kayitlar.map((k) => ({
              id: k.id,
              metin: `${k.tarih} · ${k.vardiya} · ${k.makine} · ${k.durusDk} dk (${k.neden}) · fire ${k.fire}/${k.uretilen}`,
              sil: () => setVeri({ ...veri, kayitlar: veri.kayitlar.filter((x) => x.id !== k.id) }),
            }))} />
          </>
        )}

        <footer className="border-t border-slate-700 pt-3 text-xs text-slate-400 space-y-2">
          <p>Veriler yalnızca bu tarayıcıda saklanır. Düzenli yedek alın.</p>
          <div className="flex flex-wrap gap-3 items-center">
            <button className={DUGME} onClick={yedekAl}>Yedek al</button>
            <label className="px-3 py-2 rounded border border-slate-700 text-sm font-semibold text-slate-100 cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-cyan-500">
              Yedekten yükle
              <input type="file" accept=".json" className="sr-only" onChange={async (e) => {
                const dosya = e.target.files?.[0];
                e.target.value = "";
                if (!dosya) return;
                try {
                  const v = JSON.parse(await dosya.text());
                  if (!gecerliMi(v)) throw new Error();
                  if (confirm("Mevcut veriler yedekle değiştirilsin mi?")) { setVeri(v); setHazir(true); setUyari(""); }
                } catch { setUyari("Geçersiz yedek dosyası."); }
              }} />
            </label>
          </div>
        </footer>
      </div>
    </main>
  );
}
