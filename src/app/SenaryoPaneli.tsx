"use client";

import Ikon from "./Ikon";

import { useEffect, useMemo, useState } from "react";

type Veriler = {
  urunler?: Record<string, number>;
  makineler?: Record<string, number>;
  sure_matrisi?: Record<string, Record<string, number>>;
  talep_ust_sinir?: Record<string, number>;
};

type Cozum = {
  uygun: boolean;
  hata?: string;
  max_kar: number;
  uretim_plani: Record<string, { adet: number }>;
};

const GRUPLAR = [
  { alan: "makineler", baslik: "Makine kapasitesi" },
  { alan: "urunler", baslik: "Birim kâr (TL)" },
] as const;

function adimHesapla(ilk: number): number {
  const mutlak = Math.abs(ilk);
  if (mutlak === 0) return 1;
  if (mutlak < 5) return 0.5;
  if (mutlak >= 1000) return 50;
  if (mutlak >= 200) return 10;
  return 1;
}

function modelEsitMi(a: Veriler, b: Veriler): boolean {
  const alanlar = ["makineler", "urunler"] as const;
  for (const alan of alanlar) {
    const mapA = a[alan] ?? {};
    const mapB = b[alan] ?? {};
    const anahtarlar = new Set([...Object.keys(mapA), ...Object.keys(mapB)]);
    for (const k of anahtarlar) {
      if (Number(mapA[k] ?? 0) !== Number(mapB[k] ?? 0)) return false;
    }
  }
  return true;
}

export default function SenaryoPaneli({
  apiUrl,
  veriler,
  ilkKar,
}: {
  apiUrl: string;
  veriler: Veriler;
  ilkKar: number;
}) {
  const [model, setModel] = useState<Veriler>(veriler);
  const [cozum, setCozum] = useState<Cozum | null>(null);
  const [durum, setDurum] = useState("");
  const [hesaplaniyor, setHesaplaniyor] = useState(false);

  const degisti = useMemo(() => !modelEsitMi(model, veriler), [model, veriler]);

  useEffect(() => {
    setModel(veriler);
    setCozum(null);
    setDurum("");
    setHesaplaniyor(false);
  }, [veriler]);

  useEffect(() => {
    if (!degisti) {
      setCozum(null);
      setDurum("");
      setHesaplaniyor(false);
      return;
    }

    const iptal = new AbortController();
    const zamanlayici = setTimeout(async () => {
      setHesaplaniyor(true);
      try {
        const yanit = await fetch(`${apiUrl}/api/senaryo`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(model),
          signal: iptal.signal,
        });
        const sonuc = await yanit.json();
        if (!yanit.ok || !sonuc.uygun) {
          throw new Error(
            typeof sonuc.detail === "string"
              ? sonuc.detail
              : sonuc.hata || "Hesaplanamadı."
          );
        }
        setCozum(sonuc);
        setDurum("");
      } catch (err) {
        if (iptal.signal.aborted) return;
        setCozum(null);
        setDurum(err instanceof Error ? err.message : "Hesaplanamadı.");
      } finally {
        if (!iptal.signal.aborted) setHesaplaniyor(false);
      }
    }, 500);

    return () => {
      clearTimeout(zamanlayici);
      iptal.abort();
    };
  }, [model, degisti, apiUrl]);

  const fark = cozum ? cozum.max_kar - ilkKar : 0;

  return (
    <div className="bg-slate-900 border border-cyan-500/30 rounded-xl p-3 space-y-3 text-xs">
      <div className="flex justify-between items-center">
        <span className="font-bold text-cyan-300">
          <Ikon ad="ayar" /> Ya şöyle olsaydı?
        </span>
        {degisti && (
          <button
            type="button"
            onClick={() => {
              setModel(veriler);
              setCozum(null);
              setDurum("");
              setHesaplaniyor(false);
            }}
            className="text-slate-400 hover:text-white"
          >
            Sıfırla
          </button>
        )}
      </div>

      {GRUPLAR.map(({ alan, baslik }) => (
        <div key={alan} className="space-y-2">
          <div className="text-slate-400 font-semibold">{baslik}</div>
          {Object.entries(veriler[alan] ?? {}).map(([ad, ilk]) => {
            const step = adimHesapla(Number(ilk));
            const max = Math.max(10, Math.ceil(Number(ilk) * 2));
            return (
              <label key={ad} className="block">
                <span className="flex justify-between text-slate-200">
                  <span>{ad}</span>
                  <strong>{model[alan]?.[ad] ?? 0}</strong>
                </span>
                <input
                  type="range"
                  min={0}
                  max={max}
                  step={step}
                  value={model[alan]?.[ad] ?? 0}
                  onChange={(e) => {
                    const deger = Number(e.target.value);
                    setModel((m) => ({
                      ...m,
                      [alan]: { ...(m[alan] ?? {}), [ad]: deger },
                    }));
                  }}
                  className="w-full accent-cyan-500"
                />
              </label>
            );
          })}
        </div>
      ))}

      {hesaplaniyor && (
        <div className="text-cyan-300 animate-pulse">
          Senaryo yeniden hesaplanıyor...
        </div>
      )}

      {durum && (
        <div className="text-amber-300">
          <Ikon ad="uyari" /> {durum}
        </div>
      )}

      {degisti && cozum && (
        <div className="border-t border-slate-800 pt-2 space-y-1 text-slate-200">
          <div className="flex justify-between">
            <span>Yeni maksimum kâr</span>
            <strong>{cozum.max_kar.toLocaleString("tr-TR")} TL</strong>
          </div>
          <div className={fark >= 0 ? "text-emerald-300" : "text-rose-300"}>
            İlk plana göre {fark >= 0 ? "+" : ""}
            {fark.toLocaleString("tr-TR")} TL
          </div>
          {Object.entries(cozum.uretim_plani).map(([u, v]) => (
            <div key={u} className="flex justify-between">
              <span>{u}</span>
              <span>{v.adet} adet</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
