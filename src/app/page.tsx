"use client";

import Ikon, { type IkonAdi } from "./Ikon";

import { useState, useRef, useEffect } from "react";
import * as XLSX from "xlsx";
import SenaryoPaneli from "./SenaryoPaneli";

type Mesaj = {
  rol: "user" | "bot";
  icerik: string;
  dosyaOnizleme?: string;
  dosyaAdi?: string;
};

type MakineRaporu = {
  makine: string;
  kullanilan: number;
  kapasite: number;
  oran: number;
  darbogaz: boolean;
};

type Darbogaz = {
  makine: string;
  artis: number;
};

type OkunanVeriler = {
  urunler?: Record<string, number>;
  makineler?: Record<string, number>;
  talep_ust_sinir?: Record<string, number>;
  sure_matrisi?: Record<string, Record<string, number>>;
};

type OptimizasyonSonucu = {
  uygun: boolean;
  max_kar: number;
  uretim_plani: Record<string, { adet: number; birim_kar: number }>;
  makine_raporu: MakineRaporu[];
  darbogazlar: Darbogaz[];
  okunan_veriler?: OkunanVeriler;
  hata?: string;
};

type AbcKalem = {
  ad: string;
  talep: number;
  birim_fiyat: number;
  yillik_deger: number;
  yuzde: number;
  kumulatif: number;
  sinif: "A" | "B" | "C";
};

type AbcSonucu = {
  uygun: boolean;
  toplam_deger: number;
  kalemler: AbcKalem[];
  ozet: Record<"A" | "B" | "C", { adet: number; deger: number; deger_orani: number }>;
  hata?: string;
};

type HatIstasyon = {
  ad: string;
  sure: number;
  oncul: string;
  takt_asti: boolean;
  doluluk: number;
  darbogaz: boolean;
};

type HatSonucu = {
  uygun: boolean;
  takt_time: number;
  toplam_sure: number;
  gunluk_hedef: number;
  gunluk_sure_sn: number;
  istasyon_sayisi: number;
  teorik_min_istasyon: number;
  darbogaz_istasyon: string;
  darbogaz_sure: number;
  hat_verimliligi: number;
  denge_kaybi: number;
  istasyonlar: HatIstasyon[];
  rpw?: {
    uygun: boolean;
    hata?: string;
    istasyonlar: { gorevler: string[]; sure: number }[];
    verimlilik: number;
    uyarilar: string[];
  };
  hata?: string;
};

type OeeSonucu = {
  uygun: boolean;
  planlanan_sure_dk: number;
  calisma_suresi_dk: number;
  plansiz_durus_dk: number;
  ideal_cevrim_sn: number;
  toplam_uretim: number;
  saglam_uretim: number;
  hatali_uretim: number;
  kullanilabilirlik: number;
  performans: number;
  kalite: number;
  oee: number;
  dunya_standardi: number;
  en_buyuk_kayip: string;
  en_buyuk_kayip_orani: number;
  uyarilar?: string[];
  hata?: string;
};

type CpmGorev = {
  ad: string;
  sure: number;
  es: number;
  ef: number;
  ls: number;
  lf: number;
  bolluk: number;
  kritik: boolean;
};

type CpmSonucu = {
  uygun: boolean;
  proje_suresi: number;
  kritik_yol: string[];
  gorevler: CpmGorev[];
  uyarilar?: string[];
  hata?: string;
};

type SohbetKaydi = {
  id: string;
  baslik: string;
  mesajlar: Mesaj[];
  sonuc: OptimizasyonSonucu | null;
  analizler?: {
    abc: AbcSonucu | null;
    hat: HatSonucu | null;
    oee: OeeSonucu | null;
    cpm: CpmSonucu | null;
  };
  guncelleme: number;
};

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "https://ai-endustri-muhendisi.onrender.com";

const VARSAYILAN_MESAJ: Mesaj = {
  rol: "bot",
  icerik:
    "Merhaba! Ben senin AI Endüstri Mühendisi asistanınım. Bana yalın üretim, SMED, Kaizen gibi konularda soru sorabilir veya bir üretim problemi yazıp sonuç panelinde canlı optimizasyon & darboğaz analizi alabilirsin.",
};

// Her modül için örnek soru ve Excel şablonu
type Modul = "opt" | "eoq" | "abc" | "hat" | "oee" | "cpm" | "kuyruk";

const MODULLER: Record<Modul, { soru: string; sablon: (string | number)[][] }> = {
  opt: {
    soru: "Atölyemde tişört ve pantolon üretiyorum. Bir tişörtten 120 TL, bir pantolondan 300 TL kâr ediyorum. Haftada dikiş makinesi 100 saat, ütü makinesi 60 saat çalışabiliyor. 1 tişört için dikişte 1 saat, ütüde 0.5 saat gerekiyor. 1 pantolon için dikişte 2 saat, ütüde 1.5 saat gerekiyor. Haftada en fazla 50 tişört satabiliyorum. En kârlı üretim planını çıkar.",
    sablon: [["Ürün", "Birim Kâr (TL)", "Dikiş (saat/adet)", "Ütü (saat/adet)", "En Fazla Talep"], ["Tişört", 120, 1, 0.5, 50], ["Pantolon", 300, 2, 1.5, ""], ["Makine Kapasitesi (saat)", "", 100, 60, ""]],
  },
  eoq: {
    soru: "EOQ analizi yap: yıllık talep 12000 adet, sipariş maliyeti 300 TL, birim başına yıllık elde tutma maliyeti 4 TL, tedarik süresi 5 gün.",
    sablon: [["Yıllık Talep", "Sipariş Maliyeti (TL)", "Yıllık Elde Tutma Maliyeti (TL/birim)", "Tedarik Süresi (gün)"], [12000, 300, 4, 5]],
  },
  abc: {
    soru: "ABC envanter analizi yap. Ürün, yıllık talep ve birim fiyat (TL): Motor 120 adet 2500; Rulman 3000 adet 45; Kayış 800 adet 60; Vida 20000 adet 0.5; Conta 5000 adet 2; Sensör 300 adet 400.",
    sablon: [["Ürün", "Yıllık Talep", "Birim Fiyat (TL)"], ["Motor", 120, 2500], ["Rulman", 3000, 45], ["Kayış", 800, 60], ["Vida", 20000, 0.5]],
  },
  hat: {
    soru: "Hat dengeleme yap. Görevler: A 40 sn (öncül yok), B 30 sn (öncül A), C 20 sn (öncül A), D 35 sn (öncül B), E 25 sn (öncül C), F 30 sn (öncül D ve E), G 20 sn (öncül F). Günlük hedef 384 adet, günlük çalışma süresi 28800 sn.",
    sablon: [["Görev", "Süre (sn)", "Öncüller", "Günlük Hedef", "Günlük Süre (sn)"], ["A", 40, "-", 384, 28800], ["B", 30, "A", "", ""], ["C", 20, "A", "", ""], ["D", 35, "B", "", ""], ["E", 25, "C", "", ""], ["F", 30, "D, E", "", ""], ["G", 20, "F", "", ""]],
  },
  oee: {
    soru: "OEE analizi yap: Planlanan üretim süresi 480 dakika, plansız duruş 45 dakika, ideal çevrim süresi 30 saniye, toplam üretim 780 adet, hatalı (fire) üretim 22 adet.",
    sablon: [["Planlanan Süre (dk)", "Plansız Duruş (dk)", "İdeal Çevrim (sn)", "Toplam Üretim", "Hatalı Üretim"], [480, 45, 30, 780, 22]],
  },
  cpm: {
    soru: "CPM analizi yap: A görevi 4 gün (öncül yok), B görevi 6 gün (öncül A), C görevi 3 gün (öncül A), D görevi 5 gün (öncül B ve C), E görevi 2 gün (öncül D).",
    sablon: [["Görev", "Süre (gün)", "Öncüller"], ["A", 4, "-"], ["B", 6, "A"], ["C", 3, "A"], ["D", 5, "B, C"]],
  },
  kuyruk: {
    soru: "M/M/1 kuyruk analizi yap: saatte ortalama 12 müşteri geliyor, saatte 15 müşteriye hizmet verilebiliyor.",
    sablon: [["Geliş Hızı (müşteri/saat)", "Hizmet Hızı (müşteri/saat)"], [12, 15]],
  },
};

const KARTLAR: { modul: Modul; ikon: IkonAdi; baslik: string; aciklama: string }[] = [
  { modul: "opt", ikon: "grafik", baslik: "Üretim planı", aciklama: "En kârlı ürün karışımı ve darboğaz" },
  { modul: "eoq", ikon: "kutu", baslik: "EOQ", aciklama: "Ne kadar ve ne zaman sipariş verilmeli?" },
  { modul: "abc", ikon: "egri", baslik: "ABC analizi", aciklama: "Hangi stok kalemi daha önemli?" },
  { modul: "hat", ikon: "hiz", baslik: "Hat dengeleme", aciklama: "Görevleri istasyonlara dağıt" },
  { modul: "oee", ikon: "fabrika", baslik: "OEE", aciklama: "Ekipman ne kadar verimli?" },
  { modul: "cpm", ikon: "saat", baslik: "CPM", aciklama: "Kritik yol ve proje süresi" },
  { modul: "kuyruk", ikon: "kisiler", baslik: "Kuyruk (M/M/1)", aciklama: "Bekleme süresi ve yoğunluk" },
];

function sablonIndir(modul: Modul) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(MODULLER[modul].sablon), "Veri");
  XLSX.writeFile(wb, `${modul}_sablon.xlsx`);
}

function satirIciBicimlendir(metin: string) {
  const parcalar = metin.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parcalar.map((parca, i) => {
    if (parca.startsWith("**") && parca.endsWith("**")) {
      return (
        <strong key={i} className="font-bold text-white">
          {parca.slice(2, -2)}
        </strong>
      );
    }
    if (parca.startsWith("`") && parca.endsWith("`")) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 text-xs font-mono border border-slate-700"
        >
          {parca.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{parca}</span>;
  });
}

function MarkdownMetin({ icerik }: { icerik: string }) {
  const satirlar = icerik.split("\n");
  const bloklar: React.ReactNode[] = [];
  let i = 0;

  while (i < satirlar.length) {
    const satir = satirlar[i].trim();

    if (
      satir.startsWith("|") &&
      i + 1 < satirlar.length &&
      satirlar[i + 1].trim().includes("---")
    ) {
      const basliklar = satir
        .split("|")
        .filter((h) => h.trim() !== "")
        .map((h) => h.trim());
      i += 2;
      const govdeSatirlari: string[][] = [];
      while (i < satirlar.length && satirlar[i].trim().startsWith("|")) {
        const hucreler = satirlar[i]
          .trim()
          .split("|")
          .filter((h) => h.trim() !== "")
          .map((h) => h.trim());
        govdeSatirlari.push(hucreler);
        i++;
      }
      bloklar.push(
        <div
          key={`tbl-${i}`}
          className="my-2 overflow-x-auto rounded-xl border border-slate-700/80"
        >
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-800/90 text-cyan-300">
              <tr>
                {basliklar.map((b, bi) => (
                  <th
                    key={bi}
                    className="px-3 py-2 font-semibold border-b border-slate-700 whitespace-nowrap"
                  >
                    {satirIciBicimlendir(b)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-950/60">
              {govdeSatirlari.map((row, ri) => (
                <tr key={ri} className="hover:bg-slate-800/40">
                  {row.map((cell, ci) => (
                    <td
                      key={ci}
                      className="px-3 py-1.5 text-slate-200 whitespace-nowrap"
                    >
                      {satirIciBicimlendir(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (/^#{1,3}\s+/.test(satir)) {
      const temiz = satir.replace(/^#{1,3}\s+/, "");
      bloklar.push(
        <div
          key={`h-${i}`}
          className="font-bold text-cyan-300 text-sm pt-2 pb-0.5"
        >
          {satirIciBicimlendir(temiz)}
        </div>
      );
      i++;
      continue;
    }

    if (/^[-*]\s+/.test(satir)) {
      const temiz = satir.replace(/^[-*]\s+/, "");
      bloklar.push(
        <div key={`li-${i}`} className="flex items-start gap-2 pl-1">
          <span className="text-cyan-400 font-bold">•</span>
          <span>{satirIciBicimlendir(temiz)}</span>
        </div>
      );
      i++;
      continue;
    }

    if (satir === "") {
      bloklar.push(<div key={`br-${i}`} className="h-1.5" />);
    } else {
      bloklar.push(<div key={`p-${i}`}>{satirIciBicimlendir(satirlar[i])}</div>);
    }
    i++;
  }

  return <div className="space-y-1">{bloklar}</div>;
}

export default function Home() {
  const [mesajlar, setMesajlar] = useState<Mesaj[]>([VARSAYILAN_MESAJ]);
  const [girdi, setGirdi] = useState("");
  const [yukleniyor, setYukleniyor] = useState(false);
  const [sonuc, setSonuc] = useState<OptimizasyonSonucu | null>(null);
  const [kopyalandi, setKopyalandi] = useState(false);
  const [apiModalAcik, setApiModalAcik] = useState(false);
  const [kullaniciApiKey, setKullaniciApiKey] = useState("");
  const [gecmisPanelAcik, setGecmisPanelAcik] = useState(false);
  const [sohbetler, setSohbetler] = useState<SohbetKaydi[]>([]);
  const [aktifSohbetId, setAktifSohbetId] = useState<string>("");
  const [bekleyenDosya, setBekleyenDosya] = useState<{
    base64?: string;
    mimeTipi?: string;
    ad: string;
    onizlemeUrl?: string;
    metinIcerik?: string;
  } | null>(null);
  const [sagSekme, setSagSekme] = useState<
    "opt" | "eoq" | "abc" | "hat" | "oee" | "cpm" | "kuyruk"
  >("opt");
  const [eoqTalep, setEoqTalep] = useState("10000");
  const [eoqSiparisMaliyeti, setEoqSiparisMaliyeti] = useState("250");
  const [eoqTutmaMaliyeti, setEoqTutmaMaliyeti] = useState("5");
  const [eoqTedarikGun, setEoqTedarikGun] = useState("7");
  const [abcSonuc, setAbcSonuc] = useState<AbcSonucu | null>(null);
  const [hatSonuc, setHatSonuc] = useState<HatSonucu | null>(null);
  const [oeeSonuc, setOeeSonuc] = useState<OeeSonucu | null>(null);
  const [cpmSonuc, setCpmSonuc] = useState<CpmSonucu | null>(null);
  const [kuyrukLambda, setKuyrukLambda] = useState("12");
  const [kuyrukMu, setKuyrukMu] = useState("15");
  const [sonGorsel, setSonGorsel] = useState<{
    base64: string;
    mimeTipi: string;
    ad: string;
  } | null>(null);
  const [surukleniyor, setSurukleniyor] = useState(false);
  const [sunucu, setSunucu] = useState<"hazir" | "bekliyor" | "uyaniyor" | "hata">("bekliyor");
  const [mobilGorunum, setMobilGorunum] = useState<"sohbet" | "sonuc">("sohbet");
  const [depolamaUyarisi, setDepolamaUyarisi] = useState<string | null>(null);
  const sohbetSonuRef = useRef<HTMLDivElement>(null);
  const dosyaInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const kayitliKey = sessionStorage.getItem("gemini_api_key") || "";
    if (kayitliKey) setKullaniciApiKey(kayitliKey);

    try {
      const kayitliSohbetler = localStorage.getItem("ai_endustri_sohbetler");
      if (kayitliSohbetler) {
        const parsed: SohbetKaydi[] = JSON.parse(kayitliSohbetler);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSohbetler(parsed);
          setAktifSohbetId(parsed[0].id);
          setMesajlar(parsed[0].mesajlar);
          setSonuc(parsed[0].sonuc?.uygun ? parsed[0].sonuc : null);
          analizleriYukle(parsed[0].analizler);
          return;
        }
      }
    } catch {}
    setAktifSohbetId(String(Date.now()));
  }, []);

  // Sayfa açılınca arka ucu sessizce uyandır
  useEffect(() => {
    const zamanlayici = setTimeout(() => setSunucu("uyaniyor"), 3000);
    fetch(`${API_URL}/`, { signal: AbortSignal.timeout(90_000) })
      .then((r) => setSunucu(r.ok ? "hazir" : "hata"))
      .catch(() => setSunucu("hata"))
      .finally(() => clearTimeout(zamanlayici));
    return () => clearTimeout(zamanlayici);
  }, []);

  useEffect(() => {
    sohbetSonuRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [mesajlar, yukleniyor]);

  useEffect(() => {
    if (!aktifSohbetId) return;
    if (mesajlar.length <= 1) return;

    const ilkKullaniciMesaji = mesajlar.find((m) => m.rol === "user");
    const baslik = ilkKullaniciMesaji
      ? ilkKullaniciMesaji.icerik.slice(0, 38) +
        (ilkKullaniciMesaji.icerik.length > 38 ? "..." : "")
      : "Yeni Sohbet";

    setSohbetler((prev) => {
      const mevcutIdx = prev.findIndex((s) => s.id === aktifSohbetId);
      const yeniKayit: SohbetKaydi = {
        id: aktifSohbetId,
        baslik,
        mesajlar: mesajlar.map(({ dosyaOnizleme, ...rest }) => rest),
        sonuc,
        analizler: { abc: abcSonuc, hat: hatSonuc, oee: oeeSonuc, cpm: cpmSonuc },
        guncelleme: Date.now(),
      };
      const guncelListe =
        mevcutIdx >= 0
          ? prev.map((s, i) => (i === mevcutIdx ? yeniKayit : s))
          : [yeniKayit, ...prev];
      guncelListe.sort((a, b) => b.guncelleme - a.guncelleme);
      const sinirliListe = guncelListe.slice(0, 20);
      try {
        localStorage.setItem("ai_endustri_sohbetler", JSON.stringify(sinirliListe));
        setDepolamaUyarisi(null);
      } catch {
        try {
          localStorage.setItem("ai_endustri_sohbetler", JSON.stringify(sinirliListe.slice(0, 5)));
          setDepolamaUyarisi("Tarayıcı depolama sınırı nedeniyle yalnızca son 5 sohbet saklandı.");
        } catch {
          setDepolamaUyarisi("Tarayıcı depolama alanı dolu; sohbet geçmişi kaydedilemedi.");
        }
      }
      return sinirliListe;
    });
  }, [mesajlar, sonuc, abcSonuc, hatSonuc, oeeSonuc, cpmSonuc, aktifSohbetId]);

  function analizleriYukle(a?: SohbetKaydi["analizler"]) {
    setAbcSonuc(a?.abc ?? null);
    setHatSonuc(a?.hat ?? null);
    setOeeSonuc(a?.oee ?? null);
    setCpmSonuc(a?.cpm ?? null);
  }

  function yeniSohbetBaslat() {
    setAktifSohbetId(String(Date.now()));
    setMesajlar([
      {
        rol: "bot",
        icerik:
          "Yeni sohbet başlatıldı! Bana bir soru sor veya üretim problemi yaz.",
      },
    ]);
    setSonuc(null);
    analizleriYukle();
    setSonGorsel(null);
    setBekleyenDosya(null);
    setGecmisPanelAcik(false);
  }

  function sohbetAc(kayit: SohbetKaydi) {
    setAktifSohbetId(kayit.id);
    setMesajlar(kayit.mesajlar);
    setSonuc(kayit.sonuc?.uygun ? kayit.sonuc : null);
    analizleriYukle(kayit.analizler);
    setSonGorsel(null);
    setBekleyenDosya(null);
    setGecmisPanelAcik(false);
  }

  function sohbetSil(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    setSohbetler((prev) => {
      const guncel = prev.filter((s) => s.id !== id);
      try {
        localStorage.setItem("ai_endustri_sohbetler", JSON.stringify(guncel));
      } catch {}
      return guncel;
    });
    if (id === aktifSohbetId) {
      yeniSohbetBaslat();
    }
  }

  async function gonder(hazirMesaj?: string) {
    const kullaniciMetni = (hazirMesaj ?? girdi).trim();
    const aktifDosya = bekleyenDosya;

    if (!kullaniciMetni && !aktifDosya) return;
    if (yukleniyor) return;

    const gorunenMesaj =
      kullaniciMetni ||
      (aktifDosya ? `${aktifDosya.ad} dosyasını incele ve analiz et.` : "");

    const yeniKullaniciMesaji: Mesaj = {
      rol: "user",
      icerik: gorunenMesaj,
      dosyaOnizleme: aktifDosya?.onizlemeUrl,
      dosyaAdi: aktifDosya?.ad,
    };

    const guncelGecmis = [...mesajlar, yeniKullaniciMesaji];
    setMesajlar(guncelGecmis);
    setGirdi("");
    setBekleyenDosya(null);
    setYukleniyor(true);
    setMobilGorunum("sohbet");

    let gonderilecekBase64 = aktifDosya?.base64;
    let gonderilecekTip = aktifDosya?.mimeTipi;
    let gonderilecekAd = aktifDosya?.ad;

    if (aktifDosya?.base64 && aktifDosya.mimeTipi) {
      setSonGorsel({
        base64: aktifDosya.base64,
        mimeTipi: aktifDosya.mimeTipi,
        ad: aktifDosya.ad,
      });
    } else if (!aktifDosya && sonGorsel) {
      gonderilecekBase64 = sonGorsel.base64;
      gonderilecekTip = sonGorsel.mimeTipi;
      gonderilecekAd = sonGorsel.ad;
    }

    let apiMesajMetni = gorunenMesaj;
    if (aktifDosya?.metinIcerik) {
      apiMesajMetni += `\n\n[${aktifDosya.ad} içeriği]:\n${aktifDosya.metinIcerik}`;
    }

    try {
      const yanit = await fetch(`${API_URL}/api/analiz`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mesaj: apiMesajMetni,
          gecmis: mesajlar.map(({ rol, icerik }) => ({ rol, icerik })),
          dosya_base64: gonderilecekBase64 || null,
          dosya_tipi: gonderilecekTip || null,
          dosya_adi: gonderilecekAd || null,
          kullanici_api_key: kullaniciApiKey.trim() || null,
        }),
      });

      const veri = await yanit.json();

      if (!yanit.ok) {
        throw new Error(veri?.detail || `HTTP ${yanit.status}`);
      }

      const hata = [veri.sonuc, veri.abc, veri.hat, veri.oee, veri.cpm]
        .find((x) => x && x.uygun === false)?.hata;
      if (hata) throw new Error(hata);

      if (veri.tip === "optimizasyon" && veri.sonuc?.uygun) {
        setSonuc(veri.sonuc);
        setSagSekme("opt");
      } else if (veri.tip === "eoq" && veri.eoq) {
        if (veri.eoq.talep != null) setEoqTalep(String(veri.eoq.talep));
        if (veri.eoq.siparis_maliyeti != null)
          setEoqSiparisMaliyeti(String(veri.eoq.siparis_maliyeti));
        if (veri.eoq.tutma_maliyeti != null)
          setEoqTutmaMaliyeti(String(veri.eoq.tutma_maliyeti));
        if (veri.eoq.tedarik_gun != null)
          setEoqTedarikGun(String(veri.eoq.tedarik_gun));
        setSagSekme("eoq");
      } else if (veri.tip === "abc" && veri.abc?.uygun) {
        setAbcSonuc(veri.abc);
        setSagSekme("abc");
      } else if (veri.tip === "hat" && veri.hat?.uygun) {
        setHatSonuc(veri.hat);
        setSagSekme("hat");
      } else if (veri.tip === "oee" && veri.oee?.uygun) {
        setOeeSonuc(veri.oee);
        setSagSekme("oee");
      } else if (veri.tip === "cpm" && veri.cpm?.uygun) {
        setCpmSonuc(veri.cpm);
        setSagSekme("cpm");
      } else if (veri.tip === "kuyruk" && veri.kuyruk) {
        if (veri.kuyruk.lambda_hiz != null)
          setKuyrukLambda(String(veri.kuyruk.lambda_hiz));
        if (veri.kuyruk.mu_hiz != null)
          setKuyrukMu(String(veri.kuyruk.mu_hiz));
        setSagSekme("kuyruk");
      }

      if (veri.tip !== "sohbet") setMobilGorunum("sonuc");

      setMesajlar([
        ...guncelGecmis,
        { rol: "bot", icerik: veri.yanit || "Yanıt alındı." },
      ]);
    } catch (err) {
      const hataMesaji = err instanceof Error ? err.message : String(err);
      console.error(err);

      const apiKeyHatasi =
        hataMesaji.includes("API_KEY_INVALID") ||
        hataMesaji.includes("API key not valid") ||
        hataMesaji.includes("401") ||
        hataMesaji.includes("403");

      if (apiKeyHatasi) {
        setApiModalAcik(true);
      }

      setMesajlar([
        ...guncelGecmis,
        {
          rol: "bot",
          icerik: apiKeyHatasi
            ? "⚠️ Girdiğiniz Gemini API anahtarı geçersiz veya yetkisiz görünüyor. Lütfen açılan pencereden anahtarınızı kontrol edin."
            : `⚠️ ${hataMesaji}`,
        },
      ]);
    } finally {
      setYukleniyor(false);
    }
  }

  async function dosyayiIsle(file: File) {
    const ad = file.name;
    const alt = ad.toLowerCase();

    try {
      if (
        file.type.startsWith("image/") ||
        file.type === "application/pdf" ||
        alt.endsWith(".pdf") ||
        alt.endsWith(".png") ||
        alt.endsWith(".jpg") ||
        alt.endsWith(".jpeg") ||
        alt.endsWith(".webp")
      ) {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || "");
          const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
          setBekleyenDosya({
            base64,
            mimeTipi:
              file.type || (alt.endsWith(".pdf") ? "application/pdf" : "image/jpeg"),
            ad,
            onizlemeUrl: file.type.startsWith("image/") ? dataUrl : undefined,
          });
        };
        reader.readAsDataURL(file);
      } else if (alt.endsWith(".xlsx") || alt.endsWith(".xls")) {
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: "array" });
        const ilkSayfa = wb.Sheets[wb.SheetNames[0]];
        const csv = XLSX.utils.sheet_to_csv(ilkSayfa);
        setBekleyenDosya({ ad, metinIcerik: csv });
      } else {
        const metin = await file.text();
        setBekleyenDosya({ ad, metinIcerik: metin });
      }
    } catch (err) {
      console.error("Dosya okuma hatası:", err);
    }
  }

  async function dosyaYukle(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await dosyayiIsle(file);
    e.target.value = "";
  }

  function surukleUzerinde(e: React.DragEvent<HTMLElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!surukleniyor) setSurukleniyor(true);
  }

  function surukleBirakildi(e: React.DragEvent<HTMLElement>) {
    e.preventDefault();
    e.stopPropagation();
    setSurukleniyor(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      dosyayiIsle(file);
    }
  }

  function raporuKopyala() {
    if (!sonuc) return;
    const satirlar: string[] = [
      "AI Endüstri Mühendisi — Optimizasyon Raporu",
      `Maksimum Toplam Kâr: ${sonuc.max_kar.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL`,
      "",
      "Önerilen Üretim Planı:",
      ...Object.entries(sonuc.uretim_plani).map(
        ([urun, info]) =>
          `- ${urun}: ${info.adet} adet (Birim Kâr: ${info.birim_kar.toLocaleString("tr-TR")} TL)`
      ),
      "",
      "Makine Kullanım & Darboğaz:",
      ...sonuc.makine_raporu.map(
        (m) =>
          `- ${m.makine}: ${m.kullanilan} / ${m.kapasite} birim (%${m.oran.toFixed(1)})${m.darbogaz ? " [DARBOĞAZ]" : ""}`
      ),
    ];
    if (sonuc.darbogazlar?.length > 0) {
      satirlar.push(
        "",
        `En Kritik Darboğaz: ${sonuc.darbogazlar[0].makine} (+1 kapasite birimi = +${sonuc.darbogazlar[0].artis.toLocaleString("tr-TR")} TL)`
      );
    }
    navigator.clipboard.writeText(satirlar.join("\n"));
    setKopyalandi(true);
    setTimeout(() => setKopyalandi(false), 2000);
  }

  function excelIndir() {
    if (!sonuc) return;
    const wb = XLSX.utils.book_new();
    const planVerisi = Object.entries(sonuc.uretim_plani).map(([urun, info]) => ({
      Ürün: urun,
      "Önerilen Adet": info.adet,
      "Birim Kâr (TL)": info.birim_kar,
      "Toplam Kâr (TL)": info.adet * info.birim_kar,
    }));
    const makineVerisi = sonuc.makine_raporu.map((m) => ({
      Makine: m.makine,
      "Kullanılan": m.kullanilan,
      "Kapasite": m.kapasite,
      "Doluluk (%)": m.oran,
      Darboğaz: m.darbogaz ? "EVET" : "HAYIR",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(planVerisi), "Üretim Planı");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(makineVerisi), "Makine Analizi");
    XLSX.writeFile(wb, "optimizasyon_raporu.xlsx");
  }

  function abcExcelIndir() {
    if (!abcSonuc) return;
    const wb = XLSX.utils.book_new();
    const satirlar = abcSonuc.kalemler.map((k) => ({
      Ürün: k.ad,
      "Yıllık Talep": k.talep,
      "Birim Fiyat (TL)": k.birim_fiyat,
      "Yıllık Değer (TL)": k.yillik_deger,
      "Değer Payı (%)": k.yuzde,
      "Kümülatif (%)": k.kumulatif,
      Sınıf: k.sinif,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(satirlar), "ABC Analizi");
    XLSX.writeFile(wb, "abc_envanter_analizi.xlsx");
  }

  function pdfRaporuOlustur() {
    const tarih = new Date().toLocaleString("tr-TR");
    const sonBotMesaji =
      [...mesajlar].reverse().find((m) => m.rol === "bot")?.icerik ||
      "Analiz özeti bulunmuyor.";

    const kacis = (x: unknown) =>
      String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

    const barHtml = (etiket: string, yuzde: number, renk: string, sagYazi?: string) => `
      <div class="bar-row">
        <div class="bar-label"><span><strong>${kacis(etiket)}</strong></span><span>${kacis(sagYazi ?? `%${yuzde.toFixed(1)}`)}</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, Math.max(0, yuzde))}%;background:${renk};"></div></div>
      </div>`;

    let icerikHtml = "";

    if (sagSekme === "opt" && sonuc) {
      const planSatirlari = Object.entries(sonuc.uretim_plani)
        .map(
          ([u, info]) =>
            `<tr><td>${kacis(u)}</td><td>${info.adet} adet</td><td>${info.birim_kar.toLocaleString("tr-TR")} TL</td><td>${(info.adet * info.birim_kar).toLocaleString("tr-TR")} TL</td></tr>`
        )
        .join("");
      const makineSatirlari = sonuc.makine_raporu
        .map(
          (m) =>
            `<tr><td>${kacis(m.makine)}</td><td>${m.kullanilan} / ${m.kapasite}</td><td>%${m.oran.toFixed(1)}</td><td>${m.darbogaz ? "DARBOĞAZ" : "Normal"}</td></tr>`
        )
        .join("");
      icerikHtml = `
        <div class="kpi">Maksimum Toplam Kâr: <strong>${sonuc.max_kar.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL</strong></div>
        <h3>Önerilen Üretim Planı</h3>
        <table><thead><tr><th>Ürün</th><th>Adet</th><th>Birim Kâr</th><th>Toplam Kâr</th></tr></thead><tbody>${planSatirlari}</tbody></table>
        <h3>Makine Kullanım &amp; Darboğaz Analizi</h3>
        <table><thead><tr><th>Makine</th><th>Kullanım / Kapasite</th><th>Doluluk</th><th>Durum</th></tr></thead><tbody>${makineSatirlari}</tbody></table>
        <div class="chart-box">
          ${sonuc.makine_raporu.map((m) => barHtml(m.makine, m.oran, m.darbogaz ? "#e11d48" : "#059669")).join("")}
        </div>
      `;
    } else if (sagSekme === "abc" && abcSonuc && abcSonuc.kalemler.length > 0) {
      const satirlar = abcSonuc.kalemler
        .map(
          (k) =>
            `<tr><td>${kacis(k.ad)}</td><td>${k.yillik_deger.toLocaleString("tr-TR")} TL</td><td>%${k.yuzde}</td><td>%${k.kumulatif}</td><td><strong>${k.sinif}</strong></td></tr>`
        )
        .join("");
      const maxDeger = Math.max(...abcSonuc.kalemler.slice(0, 12).map((k) => k.yillik_deger), 1);
      const grafik = abcSonuc.kalemler
        .slice(0, 12)
        .map((k) => {
          const renk = k.sinif === "A" ? "#e11d48" : k.sinif === "B" ? "#d97706" : "#059669";
          return barHtml(`${k.ad} (${k.sinif})`, (k.yillik_deger / maxDeger) * 100, renk, `Küm: %${k.kumulatif}`);
        })
        .join("");
      icerikHtml = `
        <div class="kpi">Toplam Yıllık Stok Değeri: <strong>${abcSonuc.toplam_deger.toLocaleString("tr-TR")} TL</strong></div>
        <h3>ABC Envanter Sınıflandırması (Pareto)</h3>
        <table><thead><tr><th>Ürün</th><th>Yıllık Değer</th><th>Pay</th><th>Kümülatif</th><th>Sınıf</th></tr></thead><tbody>${satirlar}</tbody></table>
        <h3>Pareto Değer Dağılımı</h3>
        <div class="chart-box">${grafik}</div>
      `;
    } else if (sagSekme === "eoq") {
      const D = Number(eoqTalep);
      const S = Number(eoqSiparisMaliyeti);
      const H = Number(eoqTutmaMaliyeti);
      const L = Number(eoqTedarikGun);
      const qStar = D > 0 && S > 0 && H > 0 ? Math.sqrt((2 * D * S) / H) : 0;
      const siparisM = qStar > 0 ? (D / qStar) * S : 0;
      const tutmaM = qStar > 0 ? (qStar / 2) * H : 0;
      const toplamM = siparisM + tutmaM || 1;
      const rop = D > 0 && L >= 0 ? (D / 365) * L : 0;
      icerikHtml = `
        <div class="kpi">Optimal Sipariş (Q*): <strong>${Math.round(qStar).toLocaleString("tr-TR")} adet</strong> | ROP: <strong>${Math.ceil(rop).toLocaleString("tr-TR")} adet</strong></div>
        <table><thead><tr><th>Parametre / Sonuç</th><th>Değer</th></tr></thead><tbody>
          <tr><td>Yıllık Talep (D)</td><td>${D.toLocaleString("tr-TR")} adet</td></tr>
          <tr><td>Yıllık Sipariş Maliyeti</td><td>${siparisM.toLocaleString("tr-TR", { maximumFractionDigits: 0 })} TL</td></tr>
          <tr><td>Yıllık Elde Tutma Maliyeti</td><td>${tutmaM.toLocaleString("tr-TR", { maximumFractionDigits: 0 })} TL</td></tr>
          <tr><td>Toplam Stok Maliyeti</td><td>${(siparisM + tutmaM).toLocaleString("tr-TR", { maximumFractionDigits: 0 })} TL</td></tr>
        </tbody></table>
        <h3>EOQ Maliyet Dengesi</h3>
        <div class="chart-box">
          ${barHtml("Sipariş Maliyeti", (siparisM / toplamM) * 100, "#0284c7", `%${((siparisM / toplamM) * 100).toFixed(1)}`)}
          ${barHtml("Elde Tutma Maliyeti", (tutmaM / toplamM) * 100, "#059669", `%${((tutmaM / toplamM) * 100).toFixed(1)}`)}
        </div>
      `;
    } else if (sagSekme === "hat" && hatSonuc) {
      const satirlar = hatSonuc.istasyonlar
        .map(
          (i) =>
            `<tr><td>${kacis(i.ad)}</td><td>${i.sure} sn</td><td>%${i.doluluk}</td><td>${i.darbogaz ? "DARBOĞAZ" : i.takt_asti ? "Takt Aştı" : "Normal"}</td></tr>`
        )
        .join("");
      const maxSure = Math.max(hatSonuc.takt_time, ...hatSonuc.istasyonlar.map((i) => i.sure), 1);
      const taktPos = Math.min(100, (hatSonuc.takt_time / maxSure) * 100);
      const grafik = hatSonuc.istasyonlar
        .map((i) => {
          const renk = i.darbogaz ? "#e11d48" : i.takt_asti ? "#d97706" : "#0284c7";
          return `
            <div class="bar-row">
              <div class="bar-label"><span><strong>${kacis(i.ad)}</strong></span><span>${i.sure} sn</span></div>
              <div class="bar-track" style="position:relative;">
                <div class="bar-fill" style="width:${(i.sure / maxSure) * 100}%;background:${renk};"></div>
                <div style="position:absolute;left:${taktPos}%;top:0;bottom:0;border-left:2px dashed #dc2626;"></div>
              </div>
            </div>`;
        })
        .join("");
      icerikHtml = `
        <div class="kpi">Takt Time: <strong>${hatSonuc.takt_time} sn/birim</strong> | Hat Verimliliği: <strong>%${hatSonuc.hat_verimliligi}</strong></div>
        <h3>İstasyon Süreleri</h3>
        <table><thead><tr><th>İstasyon</th><th>Süre</th><th>Doluluk</th><th>Durum</th></tr></thead><tbody>${satirlar}</tbody></table>
        <h3>İstasyon Süreleri vs Takt Time (${hatSonuc.takt_time} sn)</h3>
        <div class="chart-box">${grafik}</div>
        ${hatSonuc.rpw?.uygun ? `<h3>Dengelenmiş Hat (RPW) — Verimlilik %${hatSonuc.rpw.verimlilik}</h3><table><thead><tr><th>İstasyon</th><th>Görevler</th><th>Süre</th></tr></thead><tbody>${hatSonuc.rpw.istasyonlar.map((x, n) => `<tr><td>${n + 1}</td><td>${kacis(x.gorevler.join(", "))}</td><td>${x.sure} sn</td></tr>`).join("")}</tbody></table>` : ""}
      `;
    } else if (sagSekme === "oee" && oeeSonuc) {
      icerikHtml = `
        <div class="kpi">Toplam OEE Skoru: <strong>%${oeeSonuc.oee}</strong> (Dünya Standardı: %${oeeSonuc.dunya_standardi})</div>
        <table><thead><tr><th>Bileşen</th><th>Oran</th></tr></thead><tbody>
          <tr><td>Kullanılabilirlik (Availability)</td><td>%${oeeSonuc.kullanilabilirlik}</td></tr>
          <tr><td>Performans (Performance)</td><td>%${oeeSonuc.performans}</td></tr>
          <tr><td>Kalite (Quality)</td><td>%${oeeSonuc.kalite}</td></tr>
        </tbody></table>
        <div class="chart-box">
          ${barHtml("Kullanılabilirlik", oeeSonuc.kullanilabilirlik, "#0284c7")}
          ${barHtml("Performans", oeeSonuc.performans, "#d97706")}
          ${barHtml("Kalite", oeeSonuc.kalite, "#059669")}
          ${barHtml("Toplam OEE", oeeSonuc.oee, oeeSonuc.oee >= 85 ? "#059669" : "#e11d48")}
        </div>
        <p><strong>En Büyük Kayıp Alanı:</strong> ${kacis(oeeSonuc.en_buyuk_kayip)} (%${oeeSonuc.en_buyuk_kayip_orani})</p>
      `;
    } else if (sagSekme === "cpm" && cpmSonuc) {
      const satirlar = cpmSonuc.gorevler
        .map(
          (g) =>
            `<tr><td>${kacis(g.ad)}</td><td>${g.sure}</td><td>${g.es}</td><td>${g.ef}</td><td>${g.ls}</td><td>${g.lf}</td><td>${g.bolluk}</td><td>${g.kritik ? "KRİTİK" : "-"}</td></tr>`
        )
        .join("");
      const ganttHtml = cpmSonuc.gorevler
        .map((g) => {
          const solYuzde = (g.es / Math.max(cpmSonuc.proje_suresi, 1)) * 100;
          const genislikYuzde = Math.max(3, (g.sure / Math.max(cpmSonuc.proje_suresi, 1)) * 100);
          return `
            <div class="bar-row">
              <div class="bar-label"><span><strong>${kacis(g.ad)}</strong> ${g.kritik ? "(Kritik)" : ""}</span><span>${g.es} → ${g.ef}</span></div>
              <div class="bar-track" style="position:relative">
                <div class="bar-fill ${g.kritik ? "fill-red" : "fill-blue"}" style="position:absolute;left:${solYuzde}%;width:${genislikYuzde}%"></div>
              </div>
            </div>`;
        })
        .join("");
      icerikHtml = `
        <div class="kpi">Toplam Proje Süresi: <strong>${cpmSonuc.proje_suresi}</strong> | Kritik Yol: <strong>${kacis(cpmSonuc.kritik_yol.join(" → "))}</strong></div>
        <table><thead><tr><th>Görev</th><th>Süre</th><th>ES</th><th>EF</th><th>LS</th><th>LF</th><th>Bolluk</th><th>Durum</th></tr></thead><tbody>${satirlar}</tbody></table>
        <h3>Gantt Zaman Çizelgesi</h3>
        <div class="chart-box">${ganttHtml}</div>
      `;
    } else if (sagSekme === "kuyruk") {
      const lam = Number(kuyrukLambda);
      const mu = Number(kuyrukMu);
      const kararsiz = lam > 0 && mu > 0 && lam >= mu;
      const rho = lam > 0 && mu > 0 ? Math.min(1, lam / mu) : 0;
      const p0 = kararsiz ? 0 : Math.max(0, 1 - rho);
      icerikHtml = `
        <div class="kpi">Geliş Hızı (λ): <strong>${lam}/sa</strong> | Hizmet Hızı (μ): <strong>${mu}/sa</strong> | Yoğunluk (ρ): <strong>${kararsiz ? "Kararsız (λ ≥ μ)" : `%${(rho * 100).toFixed(1)}`}</strong></div>
        <h3>M/M/1 Sistem Yoğunluğu &amp; Boş Kalma Olasılığı</h3>
        <div class="chart-box">
          ${barHtml("Sistem Yoğunluğu (ρ)", rho * 100, rho >= 0.9 ? "#e11d48" : rho >= 0.7 ? "#d97706" : "#059669")}
          ${barHtml("Boş Kalma Olasılığı (P₀)", p0 * 100, "#0284c7")}
        </div>
      `;
    } else {
      icerikHtml = `<p class="note">Bu rapor aktif modül (<strong>${kacis(sagSekme.toUpperCase())}</strong>) ve son mühendislik değerlendirmesini içerir.</p>`;
    }

    const raporHtml = `
      <!doctype html>
      <html lang="tr">
      <head>
        <meta charset="utf-8" />
        <title>AI Endüstri Mühendisi — Yönetici Raporu</title>
        <style>
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { font-family: Arial, sans-serif; color: #0f172a; padding: 32px; line-height: 1.5; }
          header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0284c7; padding-bottom: 12px; margin-bottom: 20px; }
          h1 { margin: 0; font-size: 20px; color: #0369a1; }
          .meta { font-size: 12px; color: #475569; }
          .kpi { background: #f0f9ff; border: 1px solid #bae6fd; padding: 12px 16px; border-radius: 8px; margin-bottom: 18px; font-size: 14px; }
          h3 { font-size: 14px; color: #0f172a; margin: 18px 0 8px; border-left: 3px solid #0284c7; padding-left: 8px; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 16px; }
          th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
          th { background: #f1f5f9; font-weight: bold; }
          .chart-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px; }
          .bar-row { margin-bottom: 8px; }
          .bar-row:last-child { margin-bottom: 0; }
          .bar-label { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 3px; color: #334155; }
          .bar-track { width: 100%; height: 12px; background: #e2e8f0; border-radius: 6px; overflow: hidden; }
          .bar-fill { height: 100%; border-radius: 6px; }
          .fill-red { background: #e11d48; }
          .fill-blue { background: #0284c7; }
          .fill-green { background: #059669; }
          .fill-amber { background: #d97706; }
          .ai-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; font-size: 12px; white-space: pre-wrap; margin-top: 16px; }
        </style>
      </head>
      <body>
        <header>
          <div>
            <h1>⚙️ AI Endüstri Mühendisi — Yönetici Raporu</h1>
            <div class="meta">Oluşturulma: ${kacis(tarih)} | Modül: ${kacis(sagSekme.toUpperCase())}</div>
          </div>
        </header>
        ${icerikHtml}
        <h3>AI Mühendis Değerlendirmesi</h3>
        <div class="ai-box">${kacis(sonBotMesaji)}</div>
      </body>
      </html>
    `;

    const mevcutIframe = document.getElementById("pdf-rapor-iframe");
    if (mevcutIframe) mevcutIframe.remove();

    const iframe = document.createElement("iframe");
    iframe.id = "pdf-rapor-iframe";
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    const doc = win?.document;
    if (!win || !doc) return;
    doc.open();
    doc.write(raporHtml);
    doc.close();

    const temizle = () => {
      setTimeout(() => iframe.remove(), 500);
    };
    win.addEventListener("afterprint", temizle, { once: true });

    requestAnimationFrame(() => {
      setTimeout(() => {
        win.focus();
        win.print();
      }, 150);
    });
  }

  return (
    <div className="h-dvh bg-[#060911] text-slate-100 tabular-nums flex flex-col overflow-hidden">
      {/* Üst Başlık */}
      <header className="px-3 sm:px-6 py-2 sm:py-3.5 gap-2 border-b border-slate-800/80 bg-slate-950/80 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setGecmisPanelAcik((v) => !v)}
            title="Sohbet Geçmişi"
            className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-sm text-slate-200 transition"
          >
            ☰
          </button>
          <div className="hidden sm:flex w-10 h-10 rounded-xl bg-cyan-600 flex items-center justify-center text-xl shadow-lg">
            <Ikon ad="disli" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              AI Endüstri Mühendisi
            </h1>
            <p className="hidden sm:block text-xs text-slate-400">
              Üretim problemini yaz, hesaplayıp grafikle göstereyim.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a href="/atolye" className="px-3 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-semibold">
            Atölye
          </a>
          <button
            onClick={() => setApiModalAcik(true)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              kullaniciApiKey
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700"
            }`}
          >
            <Ikon ad="anahtar" /><span className="hidden sm:inline">{kullaniciApiKey ? " API Aktif" : " API Ayarları"}</span>
            <span className="sm:hidden">{kullaniciApiKey ? " ✓" : ""}</span>
          </button>
          <button
            onClick={yeniSohbetBaslat}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium border border-slate-700 transition"
          >
            Yeni Sohbet
          </button>
        </div>
      </header>

      {(sunucu === "uyaniyor" || sunucu === "hata" || depolamaUyarisi) && (
        <div role="status" className="px-6 py-2 text-xs text-amber-200 bg-amber-950/50 border-b border-amber-500/30 space-y-0.5">
          {(sunucu === "uyaniyor" || sunucu === "hata") && (
            <div>
              {sunucu === "uyaniyor"
                ? "Sunucu uyanıyor, ilk açılış yaklaşık bir dakika sürebilir."
                : "Sunucuya ulaşılamadı. Biraz bekleyip sayfayı yenile."}
            </div>
          )}
          {depolamaUyarisi && <div>{depolamaUyarisi}</div>}
        </div>
      )}

      {/* API Anahtarı (BYOK) Ayar Penceresi */}
      {apiModalAcik && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">
                <Ikon ad="anahtar" /> Kendi Gemini API Anahtarını Kullan
              </h2>
              <button
                onClick={() => setApiModalAcik(false)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Daha yüksek kullanım sınırı için kendi ücretsiz Gemini API
              anahtarını girebilirsin. Anahtar sadece senin tarayıcında
              (sessionStorage) tutulur.
            </p>
            <input
              type="password"
              value={kullaniciApiKey}
              onChange={(e) => setKullaniciApiKey(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
            />
            <div className="flex items-center justify-between pt-1">
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-cyan-400 hover:underline"
              >
                Ücretsiz API Anahtarı Al →
              </a>
              <div className="flex gap-2">
                {kullaniciApiKey && (
                  <button
                    onClick={() => {
                      setKullaniciApiKey("");
                      sessionStorage.removeItem("gemini_api_key");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/15 text-rose-300 text-xs font-medium border border-rose-500/30 hover:bg-rose-500/25 transition"
                  >
                    Temizle
                  </button>
                )}
                <button
                  onClick={() => {
                    sessionStorage.setItem(
                      "gemini_api_key",
                      kullaniciApiKey.trim()
                    );
                    setApiModalAcik(false);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition"
                >
                  Kaydet
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Telefonda sohbet ve sonuçlar arasında geçiş */}
      <nav className="lg:hidden grid grid-cols-2 gap-1 p-2 border-b border-slate-800/80 shrink-0">
        {(["sohbet", "sonuc"] as const).map((g) => (
          <button
            key={g}
            onClick={() => setMobilGorunum(g)}
            className={`py-2 rounded-lg text-xs font-semibold transition ${
              mobilGorunum === g ? "bg-cyan-600 text-white" : "bg-slate-900 text-slate-400"
            }`}
          >
            {g === "sohbet" ? "Sohbet" : "Sonuçlar"}
          </button>
        ))}
      </nav>

      {/* Ana İçerik: Sol Sohbet + Sağ Optimizasyon Paneli */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
        {/* Sol Açılır-Kapanır Sohbet Geçmişi (Sidebar) */}
        {gecmisPanelAcik && (
          <aside className="w-64 shrink-0 border-r border-slate-800/80 bg-slate-950/95 p-3 flex flex-col gap-2 overflow-y-auto z-20 absolute lg:static inset-y-0 left-0 shadow-2xl lg:shadow-none">
            <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-800">
              <span className="text-xs font-bold text-slate-300">
                <Ikon ad="saat" /> Sohbet Geçmişi
              </span>
              <button
                onClick={() => setGecmisPanelAcik(false)}
                className="text-slate-400 hover:text-white text-xs"
              >
                ✕
              </button>
            </div>
            {sohbetler.length === 0 ? (
              <div className="text-xs text-slate-500 text-center py-8 px-2">
                Henüz kayıtlı sohbet yok. Mesaj yazdığınızda burada listelenir.
              </div>
            ) : (
              sohbetler.map((s) => (
                <div
                  key={s.id}
                  onClick={() => sohbetAc(s)}
                  className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs cursor-pointer transition border ${
                    s.id === aktifSohbetId
                      ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
                      : "bg-slate-900/60 border-transparent text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <span className="truncate flex-1">{s.baslik}</span>
                  <button
                    onClick={(e) => sohbetSil(s.id, e)}
                    title="Sohbeti sil"
                    className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-slate-400 hover:text-rose-400 text-xs transition"
                  >
                    <Ikon ad="cop" />
                  </button>
                </div>
              ))
            )}
          </aside>
        )}

        {/* Sol: Sohbet Alanı */}
        <main
          onDragOver={surukleUzerinde}
          onDragLeave={(e) => {
            e.preventDefault();
            if (e.currentTarget === e.target) setSurukleniyor(false);
          }}
          onDrop={surukleBirakildi}
          className={`flex-1 min-h-0 flex-col overflow-hidden relative ${mobilGorunum === "sohbet" ? "flex" : "hidden lg:flex"}`}
        >
          {surukleniyor && (
            <div className="absolute inset-0 z-30 bg-slate-950/85 border-2 border-dashed border-cyan-400 m-3 rounded-2xl flex flex-col items-center justify-center gap-2 pointer-events-none">
              <div className="text-4xl"><Ikon ad="klasor" /></div>
              <div className="text-sm font-bold text-cyan-300">
                Dosyayı buraya bırak
              </div>
              <div className="text-xs text-slate-400">
                Görsel (JPG/PNG), PDF, Excel, CSV veya TXT
              </div>
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {mesajlar.length === 1 && (
              <div className="max-w-2xl mx-auto space-y-4 py-2">
                <h2 className="text-2xl font-bold text-white">Ne çözmek istiyorsun?</h2>
                <p className="text-sm text-slate-400">
                  Bir kartla örneği dene ya da problemini aşağıya yaz.
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {KARTLAR.map((k) => (
                    <button
                      key={k.modul}
                      disabled={yukleniyor}
                      onClick={() => {
                        setSagSekme(k.modul);
                        gonder(MODULLER[k.modul].soru);
                      }}
                      className="text-left rounded-xl border border-slate-800 bg-slate-900 hover:border-cyan-500 p-3 transition disabled:opacity-50"
                    >
                      <div className="flex items-center gap-2 text-sm font-semibold text-cyan-300">
                        <Ikon ad={k.ikon} /> {k.baslik}
                      </div>
                      <div className="text-xs text-slate-400 mt-1">{k.aciklama}</div>
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => gonder("SMED tekniği nedir ve bir fabrikada hazırlık süresini nasıl kısaltır?")}
                  className="text-xs text-slate-400 underline hover:text-white"
                >
                  Ya da teorik bir soru sor: SMED nedir?
                </button>
              </div>
            )}
            {mesajlar.length > 1 && mesajlar.map((m, idx) => (
              <div
                key={idx}
                className={`flex items-start gap-3 max-w-3xl ${
                  m.rol === "user" ? "ml-auto justify-end" : ""
                }`}
              >
                {m.rol === "bot" && (
                  <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-sm shrink-0">
                    <Ikon ad="robot" />
                  </div>
                )}
                <div
                  className={`rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.rol === "user"
                      ? "bg-cyan-700 text-white rounded-tr-sm"
                      : "bg-slate-900/80 border border-slate-800 text-slate-200 rounded-tl-sm"
                  }`}
                >
                  {m.dosyaOnizleme && (
                    <div className="mb-2">
                      <img
                        src={m.dosyaOnizleme}
                        alt={m.dosyaAdi || "Yüklenen görsel"}
                        className="max-w-[240px] max-h-48 rounded-xl border border-white/20 object-cover shadow-md"
                      />
                    </div>
                  )}
                  {m.rol === "bot" ? (
                    <MarkdownMetin icerik={m.icerik} />
                  ) : (
                    m.icerik
                  )}
                </div>
                {m.rol === "user" && (
                  <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-sm shrink-0">
                    <Ikon ad="kisi" />
                  </div>
                )}
              </div>
            ))}

            {yukleniyor && (
              <div className="flex items-start gap-3 max-w-3xl">
                <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-sm">
                  <Ikon ad="robot" />
                </div>
                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl px-4 py-3 text-sm text-cyan-300 animate-pulse">
                  <Ikon ad="arama" /> Backend analiz ediyor ve matematiksel modeli çözüyor...
                </div>
              </div>
            )}

            <div ref={sohbetSonuRef} />
          </div>

          {/* Mesaj Girişi */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              gonder();
            }}
            className="p-4 border-t border-slate-800/80 bg-slate-950/70 flex flex-col gap-2"
          >
            {bekleyenDosya && (
              <div className="flex items-center gap-3 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 w-fit max-w-full">
                {bekleyenDosya.onizlemeUrl ? (
                  <img
                    src={bekleyenDosya.onizlemeUrl}
                    alt={bekleyenDosya.ad}
                    className="w-10 h-10 rounded-lg object-cover border border-slate-600 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-base shrink-0">
                    <Ikon ad="dosya" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200 truncate max-w-[200px]">
                    {bekleyenDosya.ad}
                  </div>
                  <div className="text-xs text-slate-400">
                    Göndermek için notunu yaz veya Gönder&apos;e bas
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setBekleyenDosya(null)}
                  className="ml-1 text-slate-400 hover:text-rose-400 text-xs font-bold px-1.5 py-0.5 rounded transition"
                  title="Dosyayı kaldır"
                >
                  ✕
                </button>
              </div>
            )}
            <div className="flex gap-2">
              <input
                ref={dosyaInputRef}
                type="file"
                accept=".csv,.txt,.xlsx,.xls,.pdf,.png,.jpg,.jpeg,.webp,image/*,application/pdf"
                onChange={dosyaYukle}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => dosyaInputRef.current?.click()}
                disabled={yukleniyor}
                title="Görsel (JPG/PNG), PDF, Excel, CSV veya TXT dosyası yükle"
                className="px-3.5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sm text-slate-200 transition disabled:opacity-50 self-end"
              >
                <Ikon ad="atac" />
              </button>
              <textarea
                rows={1}
                value={girdi}
                onChange={(e) => setGirdi(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    gonder();
                  }
                }}
                placeholder="Problemini yaz..."
                className="flex-1 min-w-0 bg-slate-900 border border-slate-700 focus:border-cyan-500 rounded-xl px-4 py-3 text-base sm:text-sm text-white outline-none resize-none max-h-32 overflow-y-auto"
              />
              <button
                type="submit"
                disabled={yukleniyor || (!girdi.trim() && !bekleyenDosya)}
                className="px-5 py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 font-semibold text-sm text-white transition disabled:opacity-50 self-end"
              >
                Gönder
              </button>
            </div>
          </form>
        </main>

        {/* Sağ: Canlı Optimizasyon & Grafik Paneli */}
        <aside className={`w-full lg:w-[420px] flex-1 lg:flex-none min-h-0 lg:border-l border-slate-800/80 bg-slate-950/60 p-4 lg:p-5 overflow-y-auto space-y-4 ${mobilGorunum === "sonuc" ? "block" : "hidden lg:block"}`}>
          <div className="grid grid-cols-4 gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
            <button
              onClick={() => setSagSekme("opt")}
              className={`flex flex-col items-center gap-1 py-2 rounded-lg text-xs font-semibold transition ${
                sagSekme === "opt"
                  ? "bg-cyan-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Ikon ad="grafik" /> Üretim
            </button>
            <button
              onClick={() => setSagSekme("eoq")}
              className={`flex flex-col items-center gap-1 py-2 rounded-lg text-xs font-semibold transition ${
                sagSekme === "eoq"
                  ? "bg-cyan-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Ikon ad="kutu" /> EOQ
            </button>
            <button
              onClick={() => setSagSekme("abc")}
              className={`flex flex-col items-center gap-1 py-2 rounded-lg text-xs font-semibold transition ${
                sagSekme === "abc"
                  ? "bg-cyan-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Ikon ad="egri" /> ABC
            </button>
            <button
              onClick={() => setSagSekme("hat")}
              className={`flex flex-col items-center gap-1 py-2 rounded-lg text-xs font-semibold transition ${
                sagSekme === "hat"
                  ? "bg-cyan-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Ikon ad="hiz" /> Hat Analizi
            </button>
            <button
              onClick={() => setSagSekme("oee")}
              className={`flex flex-col items-center gap-1 py-2 rounded-lg text-xs font-semibold transition ${
                sagSekme === "oee"
                  ? "bg-cyan-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Ikon ad="fabrika" /> OEE
            </button>
            <button
              onClick={() => setSagSekme("cpm")}
              className={`flex flex-col items-center gap-1 py-2 rounded-lg text-xs font-semibold transition ${
                sagSekme === "cpm"
                  ? "bg-cyan-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Ikon ad="saat" /> CPM
            </button>
            <button
              onClick={() => setSagSekme("kuyruk")}
              className={`col-span-2 flex flex-col items-center gap-1 py-2 rounded-lg text-xs font-semibold transition ${
                sagSekme === "kuyruk"
                  ? "bg-cyan-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Ikon ad="kisiler" /> M/M/1 Kuyruk
            </button>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => gonder(MODULLER[sagSekme].soru)}
              disabled={yukleniyor}
              className="flex-1 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 text-xs font-semibold border border-cyan-500/30 transition disabled:opacity-50"
            >
              <Ikon ad="oynat" /> Örnek çalıştır
            </button>
            <button
              onClick={() => sablonIndir(sagSekme)}
              className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition"
            >
              <Ikon ad="indir" /> Excel şablonu
            </button>
          </div>

          {sagSekme === "kuyruk" ? (
            (() => {
              const lam = Number(kuyrukLambda);
              const mu = Number(kuyrukMu);
              const gecerli = lam > 0 && mu > 0;
              const kararsiz = gecerli && lam >= mu;
              const rho = gecerli ? lam / mu : 0;
              const p0 = gecerli && !kararsiz ? 1 - rho : 0;
              const lq = gecerli && !kararsiz ? (lam * lam) / (mu * (mu - lam)) : 0;
              const l = gecerli && !kararsiz ? lam / (mu - lam) : 0;
              const wq = gecerli && !kararsiz ? lq / lam : 0;
              const w = gecerli && !kararsiz ? 1 / (mu - lam) : 0;

              return (
                <div className="space-y-4">
                  <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Kuyruk Teorisi (M/M/1)
                    </h3>
                    <div className="space-y-2.5">
                      <div>
                        <label className="text-xs text-slate-400 block mb-1">
                          Geliş Hızı (λ) [Birim / Saat]
                        </label>
                        <input
                          type="number"
                          value={kuyrukLambda}
                          onChange={(e) => setKuyrukLambda(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl px-3 py-2 text-sm text-white outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-400 block mb-1">
                          Hizmet Hızı (μ) [Birim / Saat]
                        </label>
                        <input
                          type="number"
                          value={kuyrukMu}
                          onChange={(e) => setKuyrukMu(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl px-3 py-2 text-sm text-white outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {!gecerli ? (
                    <div className="text-center py-8 text-xs text-slate-500">
                      λ ve μ için 0&apos;dan büyük değerler girin.
                    </div>
                  ) : kararsiz ? (
                    <div className="bg-rose-950/50 border border-rose-500/40 rounded-2xl p-4 text-xs text-rose-200 leading-relaxed">
                      <div className="font-bold text-rose-300 mb-1">
                        <Ikon ad="uyari" /> Sistem Kararsız (λ ≥ μ)
                      </div>
                      Geliş hızı hizmet hızına eşit veya büyük olduğu için kuyruk
                      sonsuza kadar büyür. Sunucu kapasitesini artırın.
                    </div>
                  ) : (
                    <>
                      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
                        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Sistem Yoğunluğu (ρ = λ/μ)
                        </div>
                        <div className="text-4xl font-extrabold text-white mt-1">
                          <span className="text-base font-semibold text-slate-400">%</span>{(rho * 100).toFixed(1)}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          Boş Kalma Olasılığı (P₀): %{(p0 * 100).toFixed(1)}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                          <div className="text-xs text-slate-400">
                            Kuyrukta (Lq)
                          </div>
                          <div className="text-sm font-bold text-white mt-0.5">
                            {lq.toFixed(2)} birim
                          </div>
                        </div>
                        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                          <div className="text-xs text-slate-400">
                            Sistemde (L)
                          </div>
                          <div className="text-sm font-bold text-cyan-300 mt-0.5">
                            {l.toFixed(2)} birim
                          </div>
                        </div>
                        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                          <div className="text-xs text-slate-400">
                            Kuyruk Süresi (Wq)
                          </div>
                          <div className="text-sm font-bold text-amber-300 mt-0.5">
                            {(wq * 60).toFixed(1)} dk
                          </div>
                        </div>
                        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                          <div className="text-xs text-slate-400">
                            Toplam Süre (W)
                          </div>
                          <div className="text-sm font-bold text-emerald-300 mt-0.5">
                            {(w * 60).toFixed(1)} dk
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })()
          ) : sagSekme === "cpm" ? (
            !cpmSonuc ? (
              <div className="space-y-4 text-center py-12 px-2">
                <div className="text-3xl"><Ikon ad="saat" /></div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Sohbete <em>&quot;CPM analizi yap&quot;</em> yazıp görevleri,
                  sürelerini ve öncül ilişkilerini paylaş;{" "}
                  <strong>Proje Süresi</strong>, <strong>Kritik Yol</strong> ve{" "}
                  <strong>Gantt Şeması</strong> burada otomatik oluşsun.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Toplam Proje Süresi
                  </div>
                  <div className="text-4xl font-extrabold text-white mt-1">
                    {cpmSonuc.proje_suresi} <span className="text-base font-semibold text-slate-400">birim zaman</span>
                  </div>
                  <div className="text-xs font-bold text-rose-300 mt-1.5">
                    Kritik Yol: {cpmSonuc.kritik_yol.join(" → ")}
                  </div>
                </div>

                {cpmSonuc.uyarilar?.map((u, i) => (
                  <div
                    key={i}
                    className="bg-amber-950/40 border border-amber-500/40 rounded-xl p-3 text-xs text-amber-200"
                  >
                    <Ikon ad="uyari" /> {u}
                  </div>
                ))}

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                    <span><Ikon ad="grafik" /> Gantt Zaman Çizelgesi</span>
                    <span className="text-rose-300">■ Kritik ■ Normal</span>
                  </div>
                  <div className="space-y-1.5">
                    {cpmSonuc.gorevler.map((g) => {
                      const payda = Math.max(cpmSonuc.proje_suresi, 1);
                      const solYuzde = (g.es / payda) * 100;
                      const genislikYuzde = Math.max(4, (g.sure / payda) * 100);
                      return (
                        <div key={g.ad} className="space-y-0.5">
                          <div className="flex justify-between text-xs text-slate-300">
                            <span className="font-semibold">{g.ad}</span>
                            <span className="text-slate-400">
                              {g.es} → {g.ef}
                            </span>
                          </div>
                          <div className="w-full h-3.5 bg-slate-950 rounded relative overflow-hidden">
                            <div
                              title={`${g.ad}: ES=${g.es}, EF=${g.ef}, Bolluk=${g.bolluk}`}
                              className={`h-full rounded absolute top-0 ${
                                g.kritik ? "bg-rose-500" : "bg-cyan-500"
                              }`}
                              style={{
                                left: `${solYuzde}%`,
                                width: `${genislikYuzde}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {cpmSonuc.gorevler.map((g) => (
                    <div
                      key={g.ad}
                      className={`rounded-xl p-2.5 border text-xs ${
                        g.kritik
                          ? "bg-rose-950/30 border-rose-500/40"
                          : "bg-slate-900 border-slate-800"
                      }`}
                    >
                      <div className="flex justify-between font-bold">
                        <span className={g.kritik ? "text-rose-300" : "text-white"}>
                          {g.ad} ({g.sure}) {g.kritik ? "Kritik" : ""}
                        </span>
                        <span className="text-xs text-slate-300">
                          Bolluk: {g.bolluk}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-1 flex justify-between">
                        <span>ES: {g.es} · EF: {g.ef}</span>
                        <span>LS: {g.ls} · LF: {g.lf}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          ) : sagSekme === "hat" ? (
            !hatSonuc ? (
              <div className="space-y-4 text-center py-12 px-2">
                <div className="text-3xl"><Ikon ad="hiz" /></div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Sohbete <em>&quot;Hat analizi yap&quot;</em> yaz veya
                  Excel/CSV yükle; <strong>Takt Time</strong> grafiği ve darboğaz
                  istasyon burada otomatik oluşsun.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Takt Time (Hedef Çevrim)
                  </div>
                  <div className="text-4xl font-extrabold text-white mt-1">
                    {hatSonuc.takt_time} <span className="text-base font-semibold text-slate-400">sn / birim</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    Hat Verimliliği: <strong className="text-emerald-300">%{hatSonuc.hat_verimliligi}</strong> · Denge Kaybı: %{hatSonuc.denge_kaybi}
                  </div>
                </div>

                {(() => {
                  const count = Math.max(hatSonuc.istasyonlar.length, 1);
                  const maxSure = Math.max(
                    hatSonuc.takt_time * 1.15,
                    ...hatSonuc.istasyonlar.map((i) => i.sure),
                    1
                  );
                  const w = 340;
                  const h = 140;
                  const padB = 22;
                  const chartH = h - padB - 10;
                  const step = (w - 20) / count;
                  const barW = Math.max(6, Math.min(44, step - 8));
                  const taktY = 10 + chartH - (hatSonuc.takt_time / maxSure) * chartH;

                  return (
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3">
                      <div className="flex justify-between text-xs font-bold text-slate-300 mb-2">
                        <span><Ikon ad="grafik" /> İstasyon Süreleri vs Takt Time</span>
                        <span className="text-rose-400">--- Takt ({hatSonuc.takt_time}s)</span>
                      </div>
                      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36 overflow-visible">
                        {hatSonuc.istasyonlar.map((ist, idx) => {
                          const barH = (ist.sure / maxSure) * chartH;
                          const x = 10 + idx * step + Math.max(0, (step - barW) / 2);
                          const y = 10 + chartH - barH;
                          return (
                            <g key={ist.ad}>
                              <rect
                                x={x}
                                y={y}
                                width={barW}
                                height={barH}
                                rx={4}
                                className={
                                  ist.takt_asti ? "fill-rose-500" : "fill-cyan-500"
                                }
                              />
                              <text
                                x={x + barW / 2}
                                y={y - 3}
                                textAnchor="middle"
                                className="fill-slate-200 text-[10px] font-bold"
                              >
                                {ist.sure}
                              </text>
                              <text
                                x={x + barW / 2}
                                y={h - 6}
                                textAnchor="middle"
                                className="fill-slate-400 text-[10px]"
                              >
                                {ist.ad.slice(0, 6)}
                              </text>
                            </g>
                          );
                        })}
                        <line
                          x1={0}
                          x2={w}
                          y1={taktY}
                          y2={taktY}
                          stroke="#fb7185"
                          strokeWidth="1.5"
                          strokeDasharray="4 3"
                        />
                      </svg>
                    </div>
                  );
                })()}

                {hatSonuc.rpw && (
                  <div className="bg-slate-900 border border-emerald-500/30 rounded-xl p-3 space-y-2 text-xs">
                    <div className="font-bold text-emerald-300"><Ikon ad="terazi" /> Dengelenmiş Hat (RPW)</div>
                    {!hatSonuc.rpw.uygun ? (
                      <div className="text-amber-300"><Ikon ad="uyari" /> {hatSonuc.rpw.hata}</div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-2 text-center">
                          <div className="bg-slate-950 rounded-lg p-2">
                            <div className="text-slate-400">Önce (her görev ayrı)</div>
                            <div className="text-slate-200 font-bold">{hatSonuc.istasyon_sayisi} istasyon · %{hatSonuc.hat_verimliligi}</div>
                          </div>
                          <div className="bg-emerald-950/40 rounded-lg p-2">
                            <div className="text-slate-400">Sonra</div>
                            <div className="text-emerald-300 font-bold">{hatSonuc.rpw.istasyonlar.length} istasyon · %{hatSonuc.rpw.verimlilik}</div>
                          </div>
                        </div>
                        {hatSonuc.rpw.istasyonlar.map((ist, n) => (
                          <div key={n}>
                            <div className="flex justify-between gap-2 text-slate-200">
                              <span>İstasyon {n + 1}: {ist.gorevler.join(", ")}</span>
                              <span className="shrink-0">{ist.sure} sn</span>
                            </div>
                            <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                              <div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, (ist.sure / Math.max(hatSonuc.takt_time, 1)) * 100)}%` }} />
                            </div>
                          </div>
                        ))}
                        {hatSonuc.rpw.uyarilar.map((u) => (
                          <div key={u} className="text-amber-300"><Ikon ad="uyari" /> {u}</div>
                        ))}
                      </>
                    )}
                  </div>
                )}

                <div className="bg-rose-950/40 border border-rose-500/30 rounded-xl p-3.5 text-xs leading-relaxed">
                  <div className="font-bold text-rose-300 mb-1">
                    <Ikon ad="arama" /> Darboğaz Yorumu
                  </div>
                  <p className="text-slate-200">
                    En yavaş (darboğaz) istasyon:{" "}
                    <strong>{hatSonuc.darbogaz_istasyon}</strong> (
                    <strong>{hatSonuc.darbogaz_sure} sn</strong>). Teorik minimum
                    istasyon sayısı: <strong>{hatSonuc.teorik_min_istasyon}</strong>.
                  </p>
                </div>
              </div>
            )
          ) : sagSekme === "oee" ? (
            !oeeSonuc ? (
              <div className="space-y-4 text-center py-12 px-2">
                <div className="text-3xl"><Ikon ad="fabrika" /></div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Sohbete <em>&quot;OEE analizi yap&quot;</em> yaz veya vardiya
                  verilerini paylaş; <strong>Kullanılabilirlik</strong>,{" "}
                  <strong>Performans</strong>, <strong>Kalite</strong> ve{" "}
                  <strong>Toplam OEE</strong> skoru burada otomatik oluşsun.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Toplam OEE Skoru
                  </div>
                  <div className="text-4xl font-extrabold text-white mt-1">
                    <span className="text-base font-semibold text-slate-400">%</span>{oeeSonuc.oee}
                  </div>
                  <div
                    className={`text-xs font-semibold mt-1 ${
                      oeeSonuc.oee >= oeeSonuc.dunya_standardi
                        ? "text-emerald-300"
                        : "text-amber-300"
                    }`}
                  >
                    Dünya Standardı: %{oeeSonuc.dunya_standardi}{" "}
                    {oeeSonuc.oee >= oeeSonuc.dunya_standardi ? "Üzerinde" : "Altında"}
                  </div>
                </div>

                {oeeSonuc.uyarilar?.map((u, i) => (
                  <div
                    key={i}
                    className="bg-amber-950/40 border border-amber-500/40 rounded-xl p-3 text-xs text-amber-200"
                  >
                    <Ikon ad="uyari" /> {u}
                  </div>
                ))}

                <div className="space-y-2">
                  {[
                    { ad: "Kullanılabilirlik (Availability)", oran: oeeSonuc.kullanilabilirlik, renk: "bg-sky-500" },
                    { ad: "Performans (Performance)", oran: oeeSonuc.performans, renk: "bg-amber-500" },
                    { ad: "Kalite (Quality)", oran: oeeSonuc.kalite, renk: "bg-emerald-500" },
                  ].map((item) => (
                    <div
                      key={item.ad}
                      className="bg-slate-900 border border-slate-800 rounded-xl p-3"
                    >
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-semibold text-slate-200">{item.ad}</span>
                        <span className="font-bold text-white">%{item.oran}</span>
                      </div>
                      <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${item.renk}`}
                          style={{ width: `${Math.min(100, item.oran)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="bg-rose-950/40 border border-rose-500/30 rounded-xl p-3.5 text-xs leading-relaxed">
                  <div className="font-bold text-rose-300 mb-1">
                    <Ikon ad="arama" /> En Büyük Kayıp Alanı
                  </div>
                  <p className="text-slate-200">
                    <strong>{oeeSonuc.en_buyuk_kayip}</strong> (%{oeeSonuc.en_buyuk_kayip_orani} kayıp).
                    Sağlam üretim: <strong>{oeeSonuc.saglam_uretim}</strong> / {oeeSonuc.toplam_uretim} adet.
                  </p>
                </div>
              </div>
            )
          ) : sagSekme === "abc" ? (
            !abcSonuc || abcSonuc.kalemler.length === 0 ? (
              <div className="space-y-4 text-center py-12 px-2">
                <div className="text-3xl"><Ikon ad="egri" /></div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Sohbete bir <strong>Excel/CSV</strong> ürün listesi yükle veya
                  sohbete <em>&quot;ABC envanter analizi yap&quot;</em> yaz; A/B/C
                  sınıflandırması ve <strong>Pareto Eğrisi</strong> burada otomatik oluşsun.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Toplam Yıllık Stok Değeri
                  </div>
                  <div className="text-4xl font-extrabold text-white mt-1">
                    {abcSonuc.toplam_deger.toLocaleString("tr-TR", {
                      maximumFractionDigits: 0,
                    })}{" "}
                    <span className="text-base font-semibold text-slate-400">TL</span>
                  </div>
                </div>

                {(() => {
                  const ilk = abcSonuc.kalemler.slice(0, 10);
                  const maxDeger = Math.max(...ilk.map((k) => k.yillik_deger), 1);
                  const w = 340;
                  const h = 140;
                  const padB = 20;
                  const chartH = h - padB - 10;
                  const step = (w - 20) / ilk.length;
                  const barW = Math.max(6, step - 6);
                  const polylinePts = ilk
                    .map((k, idx) => {
                      const cx = 10 + idx * step + barW / 2;
                      const cy = 10 + chartH - (k.kumulatif / 100) * chartH;
                      return `${cx},${cy}`;
                    })
                    .join(" ");

                  return (
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3">
                      <div className="flex justify-between text-xs font-bold text-slate-300 mb-2">
                        <span><Ikon ad="egri" /> Pareto Eğrisi (İlk {ilk.length} Ürün)</span>
                        <span className="text-amber-300">● Kümülatif %</span>
                      </div>
                      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36">
                        {ilk.map((k, idx) => {
                          const barH = (k.yillik_deger / maxDeger) * chartH;
                          const x = 10 + idx * step;
                          const y = 10 + chartH - barH;
                          return (
                            <rect
                              key={k.ad}
                              x={x}
                              y={y}
                              width={barW}
                              height={barH}
                              rx={3}
                              className={
                                k.sinif === "A"
                                  ? "fill-rose-500/80"
                                  : k.sinif === "B"
                                  ? "fill-amber-500/80"
                                  : "fill-emerald-500/80"
                              }
                            />
                          );
                        })}
                        <polyline
                          fill="none"
                          stroke="#fbbf24"
                          strokeWidth="2"
                          points={polylinePts}
                        />
                        {ilk.map((k, idx) => {
                          const cx = 10 + idx * step + barW / 2;
                          const cy = 10 + chartH - (k.kumulatif / 100) * chartH;
                          return (
                            <circle
                              key={`pt-${k.ad}`}
                              cx={cx}
                              cy={cy}
                              r={2.5}
                              fill="#fef08a"
                            />
                          );
                        })}
                        <line
                          x1={0}
                          x2={w}
                          y1={10 + chartH * 0.2}
                          y2={10 + chartH * 0.2}
                          stroke="#94a3b8"
                          strokeWidth="0.7"
                          strokeDasharray="3 3"
                        />
                      </svg>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-3 gap-2">
                  {(["A", "B", "C"] as const).map((s) => (
                    <div
                      key={s}
                      className={`rounded-xl p-2.5 border text-center ${
                        s === "A"
                          ? "bg-rose-950/30 border-rose-500/30"
                          : s === "B"
                          ? "bg-amber-950/30 border-amber-500/30"
                          : "bg-emerald-950/30 border-emerald-500/30"
                      }`}
                    >
                      <div className="text-xs font-extrabold text-white">{s} Sınıfı</div>
                      <div className="text-xs text-slate-300 mt-0.5">
                        {abcSonuc.ozet[s].adet} ürün
                      </div>
                      <div className="text-xs font-semibold text-cyan-300 mt-0.5">
                        %{abcSonuc.ozet[s].deger_orani}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {abcSonuc.kalemler.map((k) => (
                    <div
                      key={k.ad}
                      className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-white truncate">{k.ad}</div>
                        <div className="text-xs text-slate-400">
                          {k.yillik_deger.toLocaleString("tr-TR", {
                            maximumFractionDigits: 0,
                          })}{" "}
                          TL · Küm: %{k.kumulatif}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${
                          k.sinif === "A"
                            ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                            : k.sinif === "B"
                            ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                            : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                        }`}
                      >
                        {k.sinif}
                      </span>
                    </div>
                  ))}
                </div>

                <button
                  onClick={abcExcelIndir}
                  className="w-full py-2.5 px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-xs font-semibold border border-emerald-500/30 transition"
                >
                  <Ikon ad="indir" /> ABC Raporunu Excel İndir (.xlsx)
                </button>
              </div>
            )
          ) : sagSekme === "eoq" ? (
            (() => {
              const D = Number(eoqTalep);
              const S = Number(eoqSiparisMaliyeti);
              const H = Number(eoqTutmaMaliyeti);
              const L = Number(eoqTedarikGun);
              const gecerli = D > 0 && S > 0 && H > 0;
              const qStar = gecerli ? Math.sqrt((2 * D * S) / H) : 0;
              const siparisSayisi = gecerli ? D / qStar : 0;
              const siparisAraligi = gecerli ? 365 / siparisSayisi : 0;
              const rop = gecerli && L >= 0 ? (D / 365) * L : 0;
              const toplamSiparisMaliyeti = gecerli ? (D / qStar) * S : 0;
              const toplamTutmaMaliyeti = gecerli ? (qStar / 2) * H : 0;
              const toplamMaliyet = toplamSiparisMaliyeti + toplamTutmaMaliyeti;

              return (
                <div className="space-y-4">
                  <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      EOQ Parametreleri
                    </h3>
                    <div className="space-y-2.5">
                      <div>
                        <label className="text-xs text-slate-400 block mb-1">
                          Yıllık Talep (D) [Adet]
                        </label>
                        <input
                          type="number"
                          value={eoqTalep}
                          onChange={(e) => setEoqTalep(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl px-3 py-2 text-sm text-white outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-400 block mb-1">
                          Sipariş Maliyeti (S) [TL / Sipariş]
                        </label>
                        <input
                          type="number"
                          value={eoqSiparisMaliyeti}
                          onChange={(e) => setEoqSiparisMaliyeti(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl px-3 py-2 text-sm text-white outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-400 block mb-1">
                          Yıllık Elde Tutma Maliyeti (H) [TL / Birim]
                        </label>
                        <input
                          type="number"
                          value={eoqTutmaMaliyeti}
                          onChange={(e) => setEoqTutmaMaliyeti(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl px-3 py-2 text-sm text-white outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-400 block mb-1">
                          Tedarik Süresi (L) [Gün]
                        </label>
                        <input
                          type="number"
                          value={eoqTedarikGun}
                          onChange={(e) => setEoqTedarikGun(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl px-3 py-2 text-sm text-white outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {gecerli ? (
                    <>
                      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
                        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Optimal Sipariş Miktarı (Q*)
                        </div>
                        <div className="text-4xl font-extrabold text-white mt-1">
                          {Math.round(qStar).toLocaleString("tr-TR")} <span className="text-base font-semibold text-slate-400">adet</span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          Tam değer: {qStar.toFixed(2)} adet
                        </div>
                      </div>

                      {(() => {
                        const w = 340;
                        const h = 135;
                        const chartH = h - 22;
                        const noktalar = 18;
                        const minQ = qStar * 0.35;
                        const maxQ = qStar * 2.0;
                        const qList = Array.from(
                          { length: noktalar },
                          (_, i) => minQ + (i / (noktalar - 1)) * (maxQ - minQ)
                        );
                        const tcVals = qList.map((q) => (D / q) * S + (q / 2) * H);
                        const maxTC = Math.max(...tcVals, 1);
                        const toX = (q: number) =>
                          12 + ((q - minQ) / (maxQ - minQ)) * (w - 24);
                        const toY = (val: number) =>
                          10 + chartH - (val / maxTC) * chartH;

                        const siparisPath = qList
                          .map((q) => `${toX(q)},${toY((D / q) * S)}`)
                          .join(" ");
                        const tutmaPath = qList
                          .map((q) => `${toX(q)},${toY((q / 2) * H)}`)
                          .join(" ");
                        const toplamPath = qList
                          .map((q, i) => `${toX(q)},${toY(tcVals[i])}`)
                          .join(" ");

                        return (
                          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3">
                            <div className="flex justify-between text-xs font-bold text-slate-300 mb-2">
                              <span><Ikon ad="egri" /> EOQ Maliyet Eğrisi</span>
                              <span className="text-cyan-300">
                                — Toplam · <span className="text-amber-300">— Sipariş</span> · <span className="text-emerald-300">— Tutma</span>
                              </span>
                            </div>
                            <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-32">
                              <polyline
                                fill="none"
                                stroke="#fbbf24"
                                strokeWidth="1.5"
                                points={siparisPath}
                              />
                              <polyline
                                fill="none"
                                stroke="#34d399"
                                strokeWidth="1.5"
                                points={tutmaPath}
                              />
                              <polyline
                                fill="none"
                                stroke="#22d3ee"
                                strokeWidth="2.2"
                                points={toplamPath}
                              />
                              <circle
                                cx={toX(qStar)}
                                cy={toY(toplamMaliyet)}
                                r={3.5}
                                fill="#ffffff"
                              />
                              <line
                                x1={toX(qStar)}
                                x2={toX(qStar)}
                                y1={toY(toplamMaliyet)}
                                y2={h - 12}
                                stroke="#94a3b8"
                                strokeWidth="1"
                                strokeDasharray="3 3"
                              />
                              <text
                                x={toX(qStar)}
                                y={h - 2}
                                textAnchor="middle"
                                className="fill-cyan-300 text-[10px] font-bold"
                              >
                                Q*={Math.round(qStar)}
                              </text>
                            </svg>
                          </div>
                        );
                      })()}

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                          <div className="text-xs text-slate-400">
                            Yıllık Sipariş Sayısı
                          </div>
                          <div className="text-sm font-bold text-white mt-0.5">
                            {siparisSayisi.toFixed(1)} kez
                          </div>
                        </div>
                        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                          <div className="text-xs text-slate-400">
                            Sipariş Aralığı
                          </div>
                          <div className="text-sm font-bold text-white mt-0.5">
                            {siparisAraligi.toFixed(1)} gün
                          </div>
                        </div>
                        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                          <div className="text-xs text-slate-400">
                            Yeniden Sipariş (ROP)
                          </div>
                          <div className="text-sm font-bold text-emerald-300 mt-0.5">
                            {Math.ceil(rop).toLocaleString("tr-TR")} adet
                          </div>
                        </div>
                        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                          <div className="text-xs text-slate-400">
                            Toplam Stok Maliyeti
                          </div>
                          <div className="text-sm font-bold text-cyan-300 mt-0.5">
                            {toplamMaliyet.toLocaleString("tr-TR", {
                              maximumFractionDigits: 0,
                            })}{" "}
                            TL
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="text-center py-8 text-xs text-slate-500">
                      Lütfen D, S ve H değerleri için 0&apos;dan büyük sayılar girin.
                    </div>
                  )}
                </div>
              );
            })()
          ) : !sonuc ? (
            <div className="text-center py-16 text-slate-500 text-xs">
              Sohbete bir üretim problemi yazdığında maksimum kâr, önerilen
              üretim adetleri ve darboğaz analizi burada canlı görünecektir.
            </div>
          ) : (
            <>
              {sonuc.okunan_veriler && (
                <details className="bg-slate-900/90 border border-slate-700/80 rounded-xl p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-cyan-300 select-none">
                    <Ikon ad="liste" /> Okuduğum Veriler (Doğrulama)
                  </summary>
                  <div className="mt-2.5 space-y-2 text-xs text-slate-300">
                    {sonuc.okunan_veriler.urunler && (
                      <div>
                        <div className="text-xs text-slate-400 uppercase font-bold mb-1">
                          Ürün Birim Kârları
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(sonuc.okunan_veriler.urunler).map(
                            ([u, kar]) => (
                              <span
                                key={u}
                                className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700"
                              >
                                {u}: <strong className="text-white">{kar} TL</strong>
                                {sonuc.okunan_veriler?.talep_ust_sinir?.[u] != null &&
                                  ` (en fazla ${sonuc.okunan_veriler.talep_ust_sinir[u]})`}
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    )}
                    {sonuc.okunan_veriler.makineler && (
                      <div>
                        <div className="text-xs text-slate-400 uppercase font-bold mb-1">
                          Makine Kapasiteleri
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(sonuc.okunan_veriler.makineler).map(
                            ([m, kap]) => (
                              <span
                                key={m}
                                className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700"
                              >
                                {m}: <strong className="text-white">{kap}</strong>
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    )}
                    {sonuc.okunan_veriler.sure_matrisi && (
                      <div>
                        <div className="text-xs text-slate-400 uppercase font-bold mb-1">
                          Birim Süreler (Makine × Ürün)
                        </div>
                        <div className="space-y-1">
                          {Object.entries(sonuc.okunan_veriler.sure_matrisi).map(
                            ([mak, urunSureleri]) => (
                              <div
                                key={mak}
                                className="px-2 py-1 rounded bg-slate-950 border border-slate-700"
                              >
                                <span className="font-semibold text-white">{mak}:</span>{" "}
                                {Object.entries(urunSureleri)
                                  .map(([u, s]) => `${u}=${s}`)
                                  .join(", ")}
                              </div>
                            )
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </details>
              )}

              <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Maksimum Toplam Kâr
                </div>
                <div className="text-4xl font-extrabold text-white mt-1">
                  {sonuc.max_kar.toLocaleString("tr-TR", {
                    minimumFractionDigits: 2,
                  })}{" "}
                  <span className="text-base font-semibold text-slate-400">TL</span>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  <Ikon ad="kutu" /> Önerilen Üretim Planı
                </h3>
                <div className="space-y-2">
                  {Object.entries(sonuc.uretim_plani).map(([urun, info]) => (
                    <div
                      key={urun}
                      className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-xl px-3 py-2"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">
                          {urun}
                        </div>
                        <div className="text-xs text-slate-400">
                          Birim Kâr: {info.birim_kar.toLocaleString("tr-TR")} TL
                        </div>
                      </div>
                      <div className="text-sm font-bold text-cyan-300">
                        {info.adet} adet
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  <Ikon ad="disli" /> Makine Kullanım &amp; Darboğaz
                </h3>
                <div className="space-y-2">
                  {sonuc.makine_raporu.map((m) => (
                    <div
                      key={m.makine}
                      className="bg-slate-900 border border-slate-800 rounded-xl p-3"
                    >
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-semibold text-slate-200">
                          {m.makine}
                        </span>
                        <span
                          className={
                            m.darbogaz
                              ? "text-rose-400 font-bold"
                              : "text-emerald-400"
                          }
                        >
                          %{m.oran.toFixed(1)} {m.darbogaz ? "Darboğaz" : ""}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${
                            m.darbogaz ? "bg-rose-500" : "bg-emerald-500"
                          }`}
                          style={{ width: `${Math.min(100, m.oran)}%` }}
                        />
                      </div>
                      <div className="text-xs text-slate-400 mt-1">
                        {m.kullanilan} / {m.kapasite} birim
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {sonuc.darbogazlar?.length > 0 && (
                <div className="bg-rose-950/40 border border-rose-500/30 rounded-xl p-3.5 text-xs leading-relaxed">
                  <div className="font-bold text-rose-300 mb-1">
                    <Ikon ad="arama" /> Stratejik Mühendis Yorumu
                  </div>
                  <p className="text-slate-200">
                    En kritik darboğaz:{" "}
                    <strong>{sonuc.darbogazlar[0].makine}</strong>. Bu makineye{" "}
                    <strong>+1 kapasite birimi</strong> ek kapasite eklerseniz kârınız{" "}
                    <strong className="text-emerald-300">
                      +{sonuc.darbogazlar[0].artis.toLocaleString("tr-TR")} TL
                    </strong>{" "}
                    artar!
                  </p>
                </div>
              )}

              {sonuc.okunan_veriler && (
                <SenaryoPaneli
                  key={JSON.stringify(sonuc.okunan_veriler)}
                  apiUrl={API_URL}
                  veriler={sonuc.okunan_veriler}
                  ilkKar={sonuc.max_kar}
                />
              )}

              <div className="flex gap-2 pt-2">
                <button
                  onClick={raporuKopyala}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition"
                >
                  {kopyalandi ? "Kopyalandı!" : "Raporu Kopyala"}
                </button>
                <button
                  onClick={excelIndir}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-xs font-semibold border border-emerald-500/30 transition"
                >
                  <Ikon ad="indir" /> Excel İndir (.xlsx)
                </button>
              </div>
            </>
          )}

          {/* Tüm modüller için ortak PDF Raporu İndir butonu */}
          <div className="pt-3 border-t border-slate-800/80">
            <button
              onClick={pdfRaporuOlustur}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition"
            >
              <Ikon ad="dosya" /> PDF Raporu İndir / Yazdır
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
