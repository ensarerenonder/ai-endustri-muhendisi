"use client";

import Ikon from "./Ikon";

import { useEffect, useState } from "react";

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

export default function SenaryoPaneli({ apiUrl, veriler, ilkKar }: { apiUrl: string; veriler: Veriler; ilkKar: number }) {
  const [model, setModel] = useState(veriler);
  const [cozum, setCozum] = useState<Cozum | null>(null);
  const [durum, setDurum] = useState("");
  const degisti = model !== veriler;

  useEffect(() => {
    if (model === veriler) return;
    const iptal = new AbortController();
    // Kaydırıcı durduktan yarım saniye sonra hesapla
    const zamanlayici = setTimeout(async () => {
      try {
        const yanit = await fetch(`${apiUrl}/api/senaryo`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(model),
          signal: iptal.signal,
        });
        const sonuc = await yanit.json();
        if (!yanit.ok || !sonuc.uygun) {
          throw new Error(typeof sonuc.detail === "string" ? sonuc.detail : sonuc.hata || "Hesaplanamadı.");
        }
        setCozum(sonuc);
        setDurum("");
      } catch (err) {
        if (iptal.signal.aborted) return;
        setCozum(null);
        setDurum(err instanceof Error ? err.message : "Hesaplanamadı.");
      }
    }, 500);
    return () => {
      clearTimeout(zamanlayici);
      iptal.abort();
    };
  }, [model, veriler, apiUrl]);

  const fark = cozum ? cozum.max_kar - ilkKar : 0;

  return (
    <div className="bg-slate-900 border border-cyan-500/30 rounded-xl p-3 space-y-3 text-xs">
      <div className="flex justify-between items-center">
        <span className="font-bold text-cyan-300"><Ikon ad="ayar" /> Ya şöyle olsaydı?</span>
        {degisti && (
          <button
            onClick={() => { setModel(veriler); setCozum(null); setDurum(""); }}
            className="text-slate-400 hover:text-white"
          >
            Sıfırla
          </button>
        )}
      </div>

      {GRUPLAR.map(({ alan, baslik }) => (
        <div key={alan} className="space-y-2">
          <div className="text-slate-400 font-semibold">{baslik}</div>
          {Object.entries(veriler[alan] ?? {}).map(([ad, ilk]) => (
            <label key={ad} className="block">
              <span className="flex justify-between text-slate-200">
                <span>{ad}</span>
                <strong>{model[alan]?.[ad]}</strong>
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(10, Math.ceil(ilk * 2))}
                step={1}
                value={model[alan]?.[ad] ?? 0}
                onChange={(e) => {
                  const deger = Number(e.target.value);
                  setModel((m) => ({ ...m, [alan]: { ...m[alan], [ad]: deger } }));
                }}
                className="w-full accent-cyan-500"
              />
            </label>
          ))}
        </div>
      ))}

      {durum && <div className="text-amber-300"><Ikon ad="uyari" /> {durum}</div>}

      {degisti && cozum && (
        <div className="border-t border-slate-800 pt-2 space-y-1 text-slate-200">
          <div className="flex justify-between">
            <span>Yeni maksimum kâr</span>
            <strong>{cozum.max_kar.toLocaleString("tr-TR")} TL</strong>
          </div>
          <div className={fark >= 0 ? "text-emerald-300" : "text-rose-300"}>
            İlk plana göre {fark >= 0 ? "+" : ""}{fark.toLocaleString("tr-TR")} TL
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
