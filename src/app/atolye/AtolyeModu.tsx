"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ANAHTAR, BOS, CalismaAlani, gecerliMi, IsEmri } from "./model";
import { gunTarihi, makineAnahtari, planla } from "./hesap";
import Teklif from "./Teklif";

const GIRDI = "w-full bg-slate-950 border border-slate-700 rounded px-3 py-3 text-base text-slate-100";
const ANA = "w-full px-4 py-3 rounded bg-cyan-600 text-white font-semibold disabled:opacity-40";
const IKINCIL = "px-3 py-2 rounded border border-slate-700 text-sm cursor-pointer";
const yaz = (t: string) => new Date(`${t}T12:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long" });
const id = () => crypto.randomUUID();

type Ozellik = { veri: CalismaAlani; setVeri: (v: CalismaAlani) => void };

function Saatler({ veri, setVeri }: Ozellik) {
  const makineler = new Map(veri.urunler.flatMap((u) => u.operasyonlar.map((o) => [makineAnahtari(o.makine), o.makine] as const)));
  return (
    <div className="space-y-2">
      {[...makineler].map(([anahtar, ad]) => (
        <div key={anahtar} className="grid grid-cols-[1fr_6rem_6rem] items-end gap-2">
          <span className="pb-3">{ad}</span>
          <label className="text-xs text-slate-400">Kaç tane?
            <input
              type="number" min={1} max={999} step="1" placeholder="1" className={GIRDI}
              value={veri.makineAdet?.[anahtar] ?? ""}
              onChange={(e) => setVeri({ ...veri, makineAdet: { ...veri.makineAdet, [anahtar]: e.target.value === "" ? undefined! : Math.min(999, Math.max(1, Math.floor(Number(e.target.value)))) } })}
            />
          </label>
          <label className="text-xs text-slate-400">Günde saat
          <input
            type="number" min={0} max={24} step="0.5" placeholder="saat" className={GIRDI}
            value={veri.makineSaat?.[anahtar] ?? ""}
            onChange={(e) => setVeri({ ...veri, makineSaat: { ...veri.makineSaat, [anahtar]: e.target.value === "" ? undefined! : Math.min(24, Math.max(0, Number(e.target.value))) } })}
          />
          </label>
        </div>
      ))}
    </div>
  );
}

/** Ürün ekleme: ad → makineler → günlük saat. Her ekranda tek soru. */
function Sihirbaz({ veri, setVeri, bitir }: Ozellik & { bitir: () => void }) {
  const [adim, setAdim] = useState(1);
  const [ad, setAd] = useState("");
  const [makine, setMakine] = useState("");
  const [dakika, setDakika] = useState("");
  const [ops, setOps] = useState<{ makine: string; dakika: number }[]>([]);
  const ayniAd = veri.urunler.some((u) => u.ad.toLocaleLowerCase("tr") === ad.trim().toLocaleLowerCase("tr"));
  const eksikSaat = veri.urunler.some((u) => u.operasyonlar.some((o) => !veri.makineSaat?.[makineAnahtari(o.makine)]));

  if (adim === 1)
    return (
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ad.trim() && !ayniAd) setAdim(2); }}>
        <h2 className="text-xl font-bold">1/3 · Hangi ürünü yapıyorsun?</h2>
        <input className={GIRDI} aria-label="Ürün adı" placeholder="Örn. Tişört" value={ad} onChange={(e) => setAd(e.target.value)} />
        {ayniAd && <p className="text-sm text-rose-400">Bu ürün zaten kayıtlı.</p>}
        <button className={ANA} disabled={!ad.trim() || ayniAd}>Devam</button>
      </form>
    );

  if (adim === 2)
    return (
      <div className="space-y-3">
        <h2 className="text-xl font-bold">2/3 · Bir {ad} hangi makinelerden geçiyor?</h2>
        <p className="text-sm text-slate-400">Sırayla ekle: önce kesim, sonra dikiş gibi.</p>
        {ops.map((o, n) => <p key={o.makine}>{n + 1}. {o.makine}: {o.dakika} dk</p>)}
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const m = makine.trim();
            if (!m || !(Number(dakika) > 0)) return;
            setOps([...ops.filter((o) => makineAnahtari(o.makine) !== makineAnahtari(m)), { makine: m, dakika: Number(dakika) }]);
            setMakine("");
            setDakika("");
          }}
        >
          <input className={GIRDI} aria-label="Makine" placeholder="Makine (örn. Dikiş)" value={makine} onChange={(e) => setMakine(e.target.value)} />
          <input className={GIRDI} aria-label="Dakika" type="number" min={0} step="any" placeholder="1 adet kaç dakika?" value={dakika} onChange={(e) => setDakika(e.target.value)} />
          <button className={IKINCIL}>+ Makineyi ekle</button>
        </form>
        <button
          className={ANA}
          disabled={!ops.length}
          onClick={() => { setVeri({ ...veri, urunler: [...veri.urunler, { id: id(), ad: ad.trim(), operasyonlar: ops, malzemeler: [] }] }); setAdim(3); }}
        >
          Devam
        </button>
      </div>
    );

  return (
    <div className="space-y-3">
      <h2 className="text-xl font-bold">3/3 · Kaç makinen var, günde kaç saat çalışıyor?</h2>
      <Saatler veri={veri} setVeri={setVeri} />
      <button className={ANA} disabled={eksikSaat} onClick={bitir}>Bitti</button>
    </div>
  );
}

export default function AtolyeModu() {
  const [veri, setVeri] = useState<CalismaAlani>(BOS);
  const [hazir, setHazir] = useState(false);
  const [bugun, setBugun] = useState("");
  const [uyari, setUyari] = useState("");
  const [sekme, setSekme] = useState<"yeni" | "liste" | "diger">("yeni");
  const [kurulum, setKurulum] = useState(false);
  const [s, setS] = useState({ urunId: "", adet: "", termin: "", musteri: "" });
  const [durus, setDurus] = useState({ makine: "", dk: "", uretilen: "", fire: "" });

  useEffect(() => {
    setBugun(new Date().toLocaleDateString("sv-SE"));
    try {
      const ham = localStorage.getItem(ANAHTAR);
      if (ham) {
        const v = JSON.parse(ham);
        if (!gecerliMi(v)) throw new Error();
        setVeri(v);
        setKurulum(!v.urunler.length);
      } else setKurulum(true);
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
      setUyari("Kaydedilemedi: tarayıcı depolaması dolu ya da kapalı.");
    }
  }, [veri, hazir]);

  const urunAdi = (u: string) => veri.urunler.find((x) => x.id === u)?.ad ?? "?";
  const acik = veri.isEmirleri.filter((e) => e.durum !== "bitti").sort((a, b) => a.termin.localeCompare(b.termin));
  const adet = Number(s.adet);
  const yeni: IsEmri | null =
    veri.urunler.some((u) => u.id === s.urunId) && Number.isInteger(adet) && adet > 0 && adet <= 1_000_000 && s.termin >= bugun && s.termin < "2100"
      ? { id: "teklif", musteri: s.musteri.trim() || "Müşteri", urunId: s.urunId, adet, termin: s.termin, durum: "bekliyor" }
      : null;
  const plan = bugun ? planla(veri, yeni ? [...acik, yeni] : acik, bugun) : [];
  const cevap = yeni ? plan.pop() : undefined;

  function ornek() {
    setVeri({
      ...BOS,
      firma: "Örnek Atölye",
      urunler: [{ id: "ornek", ad: "Tişört", operasyonlar: [{ makine: "Kesim", dakika: 3 }, { makine: "Dikiş", dakika: 12 }], malzemeler: [] }],
      makineSaat: { kesim: 8, "dikiş": 8 },
    });
    setS({ urunId: "ornek", adet: "500", termin: gunTarihi(bugun, 8), musteri: "" });
    setKurulum(false);
  }

  function yedekAl() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(veri)], { type: "application/json" }));
    a.download = `atolye-yedek-${bugun}.json`;
    a.click();
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-8">
      <div className="max-w-xl mx-auto space-y-5">
        <header className="flex justify-between gap-3">
          <h1 className="text-lg font-bold">{veri.firma || "Atölye"}</h1>
          <Link href="/" className="text-sm underline">Modüller</Link>
        </header>
        {uyari && <p className="text-sm text-rose-400">{uyari}</p>}

        {kurulum ? (
          <>
            <Sihirbaz veri={veri} setVeri={setVeri} bitir={() => { setKurulum(false); setSekme("yeni"); }} />
            {!veri.urunler.length ? (
              <button className={IKINCIL} onClick={ornek}>Örnek atölyeyle dene</button>
            ) : (
              <button className="text-sm underline" onClick={() => setKurulum(false)}>Vazgeç</button>
            )}
          </>
        ) : (
          <>
            <nav className="grid grid-cols-3 gap-2">
              {([["yeni", "Yeni sipariş"], ["liste", `Siparişlerim (${acik.length})`], ["diger", "Diğer"]] as const).map(([k, ad]) => (
                <button key={k} onClick={() => setSekme(k)} className={`${IKINCIL} ${sekme === k ? "!bg-cyan-600 text-white" : ""}`}>{ad}</button>
              ))}
            </nav>

            {sekme === "yeni" && (
              <div className="space-y-3">
                <h2 className="text-xl font-bold">Bu siparişi yetiştirebilir miyim?</h2>
                <select aria-label="Ürün" className={GIRDI} value={s.urunId} onChange={(e) => setS({ ...s, urunId: e.target.value })}>
                  <option value="">Ürün seç</option>
                  {veri.urunler.map((u) => <option key={u.id} value={u.id}>{u.ad}</option>)}
                </select>
                <input aria-label="Adet" type="number" min={1} placeholder="Kaç adet?" className={GIRDI} value={s.adet} onChange={(e) => setS({ ...s, adet: e.target.value })} />
                <label className="block text-sm text-slate-400">
                  Ne zaman teslim?
                  <input type="date" min={bugun} className={GIRDI} value={s.termin} onChange={(e) => setS({ ...s, termin: e.target.value })} />
                </label>

                {cevap?.eksik && (
                  <div className="space-y-2">
                    <p className="text-rose-400">{cevap.eksik}</p>
                    <Saatler veri={veri} setVeri={setVeri} />
                  </div>
                )}
                {yeni && cevap?.bitis && (
                  <>
                    <div className={`border-l-4 p-4 ${cevap.fason ? "border-rose-500 bg-rose-950" : "border-emerald-500 bg-emerald-950"}`} role="status">
                      <div className="text-2xl font-extrabold">{cevap.fason ? `${cevap.fason} adedi fasona ver` : "Evet, yetişir"}</div>
                      <div className="text-sm">Hepsini kendin yaparsan: {yaz(cevap.bitis)}</div>
                    </div>
                    <input aria-label="Müşteri" placeholder="Müşteri adı" className={GIRDI} value={s.musteri} onChange={(e) => setS({ ...s, musteri: e.target.value })} />
                    <button
                      className={ANA}
                      disabled={!s.musteri.trim()}
                      onClick={() => {
                        setVeri({ ...veri, isEmirleri: [...veri.isEmirleri, { ...yeni, id: id() }] });
                        setS({ urunId: "", adet: "", termin: "", musteri: "" });
                        setSekme("liste");
                      }}
                    >
                      Siparişi al
                    </button>
                    <details className="border-t border-slate-700 pt-3">
                      <summary className="cursor-pointer font-semibold">Müşteriye teklif hazırla</summary>
                      <input aria-label="Firma adı" placeholder="Firma adın" className={`${GIRDI} my-2`} value={veri.firma} onChange={(e) => setVeri({ ...veri, firma: e.target.value })} />
                      <Teklif veri={veri} setVeri={setVeri} bugun={bugun} urun={urunAdi(yeni.urunId)} adet={yeni.adet} termin={yeni.termin} bitis={cevap.bitis} fason={cevap.fason} musteriAdi={s.musteri} />
                    </details>
                  </>
                )}
                <p className="text-xs text-slate-400">Tahmindir: Pazar kapalı sayılır, duruş ve fire payı eklenmez.</p>
              </div>
            )}

            {sekme === "liste" && (
              <ul className="divide-y divide-slate-700">
                {!veri.isEmirleri.length && <li className="text-slate-400">Henüz sipariş yok.</li>}
                {[...acik, ...veri.isEmirleri.filter((e) => e.durum === "bitti")].map((e) => {
                  const p = plan.find((x) => x.emir.id === e.id);
                  const degistir = (durum: IsEmri["durum"]) => setVeri({ ...veri, isEmirleri: veri.isEmirleri.map((x) => (x.id === e.id ? { ...x, durum } : x)) });
                  return (
                    <li key={e.id} className="py-3 space-y-1">
                      <div className={e.durum === "bitti" ? "line-through text-slate-500" : "font-semibold"}>
                        {e.musteri} · {e.adet} {urunAdi(e.urunId)} · {yaz(e.termin)}
                      </div>
                      {p && (
                        <div className={`text-sm ${p.gecikmis || p.fason || p.eksik ? "text-rose-400" : "text-emerald-400"}`}>
                          {p.eksik ?? (p.gecikmis ? "Termin geçti" : p.fason ? `${p.fason} adet fason gerekiyor` : "Yetişiyor")}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <button className={IKINCIL} onClick={() => degistir(e.durum === "bitti" ? "bekliyor" : "bitti")}>{e.durum === "bitti" ? "Geri al" : "Bitti"}</button>
                        <button className="text-sm text-rose-400" onClick={() => confirm("Silinsin mi?") && setVeri({ ...veri, isEmirleri: veri.isEmirleri.filter((x) => x.id !== e.id) })}>Sil</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {sekme === "diger" && (
              <div className="space-y-5">
                <label className="block text-sm text-slate-400">Firma adı
                  <input className={GIRDI} value={veri.firma} onChange={(e) => setVeri({ ...veri, firma: e.target.value })} />
                </label>
                <section className="space-y-2">
                  <h2 className="font-bold">Ürünler ve makine saatleri</h2>
                  {veri.urunler.map((u) => (
                    <p key={u.id} className="text-sm">{u.ad}: {u.operasyonlar.map((o) => `${o.makine} ${o.dakika} dk`).join(", ")}{" "}
                      <button className="text-rose-400" onClick={() => veri.isEmirleri.some((e) => e.urunId === u.id) ? setUyari("Bu ürüne bağlı sipariş var; önce siparişi silin.") : confirm("Ürün silinsin mi?") && setVeri({ ...veri, urunler: veri.urunler.filter((x) => x.id !== u.id) })}>Sil</button>
                    </p>
                  ))}
                  <button className={IKINCIL} onClick={() => setKurulum(true)}>+ Yeni ürün</button>
                  <Saatler veri={veri} setVeri={setVeri} />
                </section>
                <form
                  className="space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const dk = Number(durus.dk), uretilen = Number(durus.uretilen), fire = Number(durus.fire);
                    if (!durus.makine.trim() || !(dk >= 0 && dk <= 1440) || !(uretilen >= 0) || !(fire >= 0 && fire <= uretilen)) return setUyari("Duruş kaydını kontrol edin: fire üretilenden fazla olamaz.");
                    setVeri({ ...veri, kayitlar: [...veri.kayitlar, { id: id(), tarih: bugun, vardiya: "-", neden: "-", makine: durus.makine.trim(), durusDk: dk, uretilen, fire }] });
                    setDurus({ makine: "", dk: "", uretilen: "", fire: "" });
                    setUyari("");
                  }}
                >
                  <h2 className="font-bold">Bugünün duruş ve firesi</h2>
                  {([["makine", "Makine"], ["dk", "Duruş (dakika)"], ["uretilen", "Üretilen adet"], ["fire", "Fire adet"]] as const).map(([a, ad]) => (
                    <input key={a} aria-label={ad} placeholder={ad} type={a === "makine" ? "text" : "number"} min={0} className={GIRDI} value={durus[a]} onChange={(e) => setDurus({ ...durus, [a]: e.target.value })} />
                  ))}
                  <button className={IKINCIL}>Kaydet</button>
                  <p className="text-sm text-slate-400">
                    Toplam {veri.kayitlar.length} kayıt · {veri.kayitlar.reduce((t, k) => t + k.durusDk, 0)} dk duruş · {veri.kayitlar.reduce((t, k) => t + k.fire, 0)} fire
                  </p>
                </form>
                <div className="flex flex-wrap gap-2 border-t border-slate-700 pt-3">
                  <button className={IKINCIL} onClick={yedekAl}>Yedek al</button>
                  <label className={IKINCIL}>Yedekten yükle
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
                  <button className="text-sm text-rose-400" onClick={() => { if (confirm("TÜM atölye verileri silinsin mi?")) { setVeri(BOS); setHazir(true); setKurulum(true); } }}>Tüm verileri sil</button>
                </div>
                <p className="text-xs text-slate-400">Veriler yalnızca bu tarayıcıda saklanır.</p>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
