import base64
import binascii
import json
import logging
import os
import re
import time
from collections import deque
from threading import Lock
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from google import genai
from google.genai import types

# FastAPI uygulamasını başlat
app = FastAPI(title="AI Endüstri Mühendisi API")

# Web sitesinin (frontend) bu sunucuya bağlanabilmesi için CORS izni
app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://ai-endustri-muhendisi.vercel.app", "http://localhost:3000"],
    # Vercel'in önizleme adresleri
    allow_origin_regex=r"https://ai-endustri-muhendisi-[a-z0-9-]+\.vercel\.app",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Gemini API Anahtarı (Güvenlik için ortam değişkeninden okunur)
API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
default_client = genai.Client(api_key=API_KEY) if API_KEY else None

# Kullanıcı anahtarları için sınırlı bellek içi istemci önbelleği
_kullanici_istemcileri: dict[str, tuple[float, genai.Client]] = {}
_istemci_kilidi = Lock()
MAKS_ISTENCI_CACHE = 64
ISTENCI_TTL_SN = 3600


def _istemci_al(kullanici_api_key: str | None) -> genai.Client | None:
    anahtar = (kullanici_api_key or "").strip()
    if not anahtar:
        return default_client

    simdi = time.monotonic()
    with _istemci_kilidi:
        for k, (ts, _) in list(_kullanici_istemcileri.items()):
            if simdi - ts > ISTENCI_TTL_SN:
                del _kullanici_istemcileri[k]

        kayit = _kullanici_istemcileri.get(anahtar)
        if kayit is not None:
            _kullanici_istemcileri[anahtar] = (simdi, kayit[1])
            return kayit[1]

        yeni = genai.Client(api_key=anahtar)
        if len(_kullanici_istemcileri) >= MAKS_ISTENCI_CACHE:
            en_eski = min(_kullanici_istemcileri.items(), key=lambda item: item[1][0])[0]
            del _kullanici_istemcileri[en_eski]
        _kullanici_istemcileri[anahtar] = (simdi, yeni)
        return yeni


# --- İstek sınırı ve boyut sınırı ---
DAKIKADA_IP_SINIRI = 10
DAKIKADA_TOPLAM_SINIR = 60  # IP taklit edilse bile kotayı korur
MAKS_DOSYA_BYTE = 5 * 1024 * 1024  # 5 MB ham dosya sınırı
MAKS_DOSYA_KARAKTER = 7_100_000  # base64 üst sınırı
MAKS_MESAJ_KARAKTER = 200_000

_istekler: dict[str, deque] = {}
_kilit = Lock()


def istek_siniri_kontrol(
    request: Request,
    kova: str = "ai",
    ip_siniri: int = DAKIKADA_IP_SINIRI,
    toplam_sinir: int = DAKIKADA_TOPLAM_SINIR,
) -> None:
    """Son 60 saniyedeki istekleri bellekte sayar (tek sunucu için yeterli)."""
    iletilen = request.headers.get("x-forwarded-for", "")
    ip = iletilen.split(",")[0].strip() or (request.client.host if request.client else "bilinmiyor")
    simdi = time.monotonic()

    with _kilit:
        for anahtar in list(_istekler):
            kuyruk = _istekler[anahtar]
            while kuyruk and simdi - kuyruk[0] >= 60:
                kuyruk.popleft()
            if not kuyruk:
                del _istekler[anahtar]

        anahtar_ip = f"{kova}:{ip}"
        ip_sayisi = len(_istekler.get(anahtar_ip, ()))
        toplam = sum(len(k) for a, k in _istekler.items() if a.startswith(f"{kova}:"))
        if ip_sayisi >= ip_siniri or toplam >= toplam_sinir:
            raise HTTPException(
                status_code=429,
                detail="Çok fazla istek gönderildi. Lütfen bir dakika sonra tekrar deneyin.",
            )
        _istekler.setdefault(anahtar_ip, deque()).append(simdi)


def _base64_coz_guvenli(b64_metin: str) -> bytes:
    temiz = re.sub(r"\s+", "", b64_metin)
    if len(temiz) > MAKS_DOSYA_KARAKTER:
        raise HTTPException(status_code=413, detail="Dosya çok büyük. En fazla 5 MB yükleyebilirsiniz.")
    try:
        veri = base64.b64decode(temiz, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Geçersiz base64 dosya verisi.") from exc
    if len(veri) > MAKS_DOSYA_BYTE:
        raise HTTPException(status_code=413, detail="Dosya boyutu 5 MB sınırını aşıyor.")
    return veri


def _json_ayristir_guvenli(ham_metin: str) -> dict:
    metin = ham_metin.strip()
    if metin.startswith("```"):
        metin = re.sub(r"^```(?:json)?\s*", "", metin, flags=re.IGNORECASE)
        metin = re.sub(r"\s*```$", "", metin)

    adaylar = [metin]
    eslesme = re.search(r"\{.*\}", metin, flags=re.DOTALL)
    if eslesme and eslesme.group(0) != metin:
        adaylar.append(eslesme.group(0))

    son_hata: Exception | None = None
    for aday in adaylar:
        try:
            parsed = json.loads(aday)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError as exc:
            son_hata = exc
            duzeltilmis = re.sub(r'\\(?!["\\/bfnrtu])', r"\\\\", aday)
            try:
                parsed = json.loads(duzeltilmis)
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError as exc2:
                son_hata = exc2

    raise ValueError(f"Geçerli JSON nesnesi ayrıştırılamadı: {son_hata}")


class MesajIstegi(BaseModel):
    mesaj: str
    gecmis: list[dict] = []
    dosya_base64: str | None = None
    dosya_tipi: str | None = None
    dosya_adi: str | None = None
    kullanici_api_key: str | None = None


def _tam_sayi_coz_saf(urunler: dict, makineler: dict, sure_matrisi: dict, talep: dict) -> dict:
    """
    Tam Sayı Programlama (MIP) çözümü.
    PuLP kuruluysa CBC çözücüsü ile, değilse dinamik üst sınırlı saf Python (DFS) ile çözer.
    """
    urun_adlari = list(urunler.keys())
    makine_adlari = list(makineler.keys())
    if not urun_adlari or not makine_adlari:
        return {"uygun": False, "hata": "Ürün veya makine bilgisi eksik."}

    karlar = [float(urunler[u]) for u in urun_adlari]
    kapasiteler = [float(makineler[m]) for m in makine_adlari]

    # Önce PuLP varsa onunla hızlı ve kesin çöz
    try:
        import pulp

        m = pulp.LpProblem("uretim", pulp.LpMaximize)
        x = {
            u: pulp.LpVariable(
                f"x{i}",
                lowBound=0,
                upBound=float(talep[u]) if (talep and talep.get(u) is not None) else None,
                cat="Integer",
            )
            for i, u in enumerate(urun_adlari)
        }
        m += pulp.lpSum(float(urunler[u]) * x[u] for u in urun_adlari)
        for mak, kap in makineler.items():
            m += pulp.lpSum(float(sure_matrisi.get(mak, {}).get(u, 0)) * x[u] for u in urun_adlari) <= float(kap)
        durum = m.solve(pulp.PULP_CBC_CMD(msg=False))
        if pulp.LpStatus[durum] != "Optimal":
            return {"uygun": False, "hata": f"Optimal çözüm bulunamadı ({pulp.LpStatus[durum]})."}
        en_iyi_cozum = [int(round(pulp.value(x[u]) or 0)) for u in urun_adlari]
        en_iyi_kar = float(pulp.value(m.objective) or 0)
        uretim_plani = {
            u: {"adet": en_iyi_cozum[i], "birim_kar": karlar[i]}
            for i, u in enumerate(urun_adlari)
        }
        return {"uygun": True, "max_kar": round(en_iyi_kar, 2), "uretim_plani": uretim_plani, "cozum": en_iyi_cozum}
    except ImportError:
        pass

    # PuLP kurulu değilse dinamik üst sınırlı saf Python DFS
    ust_sinirlar = []
    for u in urun_adlari:
        has_talep = talep and talep.get(u) is not None
        bound = int(float(talep[u])) if has_talep else None
        for mak, kap in zip(makine_adlari, kapasiteler):
            sure = float(sure_matrisi.get(mak, {}).get(u, 0))
            if sure > 0:
                kap_bound = int((kap + 1e-9) // sure)
                bound = kap_bound if bound is None else min(bound, kap_bound)
        ust_sinirlar.append(max(0, bound if bound is not None else 0))

    en_iyi_kar = float("-inf")
    en_iyi_cozum = [0] * len(urun_adlari)
    guncel = [0] * len(urun_adlari)
    kullanilan_kap = [0.0] * len(makine_adlari)

    def dfs(idx: int, kar: float):
        nonlocal en_iyi_kar, en_iyi_cozum
        if idx == len(urun_adlari):
            if kar > en_iyi_kar:
                en_iyi_kar = kar
                en_iyi_cozum = guncel.copy()
            return

        u = urun_adlari[idx]
        max_burada = ust_sinirlar[idx]
        for mi, mak in enumerate(makine_adlari):
            sure = float(sure_matrisi.get(mak, {}).get(u, 0))
            if sure > 0:
                kalan = kapasiteler[mi] - kullanilan_kap[mi]
                max_burada = min(max_burada, int((kalan + 1e-9) // sure))

        for q in range(max_burada, -1, -1):
            guncel[idx] = q
            uygun = True
            for mi, mak in enumerate(makine_adlari):
                sure = float(sure_matrisi.get(mak, {}).get(u, 0))
                kullanilan_kap[mi] += sure * q
                if kullanilan_kap[mi] > kapasiteler[mi] + 1e-9:
                    uygun = False
            if uygun:
                dfs(idx + 1, kar + karlar[idx] * q)
            for mi, mak in enumerate(makine_adlari):
                sure = float(sure_matrisi.get(mak, {}).get(u, 0))
                kullanilan_kap[mi] -= sure * q

    dfs(0, 0.0)

    if en_iyi_kar == float("-inf"):
        return {"uygun": False, "hata": "Bu kısıtlarla uygun (feasible) çözüm bulunamadı."}

    uretim_plani = {
        u: {"adet": int(en_iyi_cozum[i]), "birim_kar": karlar[i]}
        for i, u in enumerate(urun_adlari)
    }
    return {"uygun": True, "max_kar": round(en_iyi_kar, 2), "uretim_plani": uretim_plani, "cozum": en_iyi_cozum}


def or_tools_coz(model_verisi: dict) -> dict:
    """
    Saf Python / PuLP ile Tam Sayı Programlama (MIP) çözümü ve
    kritik/yüksek kullanımlı makinelerde +1 birim ek kapasite simülasyonu yapar.
    """
    urunler = model_verisi.get("urunler", {})
    makineler = model_verisi.get("makineler", {})
    sure_matrisi = model_verisi.get("sure_matrisi", {})
    talep = model_verisi.get("talep_ust_sinir", {}) or {}

    temel = _tam_sayi_coz_saf(urunler, makineler, sure_matrisi, talep)
    if not temel["uygun"]:
        return temel

    max_kar = temel["max_kar"]
    en_iyi_cozum = temel["cozum"]
    urun_adlari = list(urunler.keys())

    makine_raporu = []
    darbogaz_adaylari = []
    for m, kap in makineler.items():
        kap_f = float(kap)
        kullanilan = sum(
            float(sure_matrisi.get(m, {}).get(u, 0)) * en_iyi_cozum[i]
            for i, u in enumerate(urun_adlari)
        )
        oran = (kullanilan / kap_f) * 100 if kap_f > 0 else 0.0
        darbogaz = oran >= 98.0
        makine_raporu.append({
            "makine": m,
            "kullanilan": round(kullanilan, 2),
            "kapasite": kap_f,
            "oran": round(oran, 1),
            "darbogaz": darbogaz,
        })
        if oran >= 90.0:
            darbogaz_adaylari.append((m, kap_f, oran))

    # Yalnızca yüksek kullanımlı makinelerde marjinal simülasyon (timeout riskini azaltır)
    darbogazlar = []
    for m, kap_f, _ in darbogaz_adaylari[:6]:
        yeni_makineler = dict(makineler)
        yeni_makineler[m] = kap_f + 1.0
        sim = _tam_sayi_coz_saf(urunler, yeni_makineler, sure_matrisi, talep)
        if sim["uygun"]:
            artis = sim["max_kar"] - max_kar
            if artis > 0:
                darbogazlar.append({"makine": m, "artis": round(artis, 2)})

    darbogazlar.sort(key=lambda d: d["artis"], reverse=True)

    return {
        "uygun": True,
        "max_kar": round(max_kar, 2),
        "uretim_plani": temel["uretim_plani"],
        "makine_raporu": makine_raporu,
        "darbogazlar": darbogazlar,
        "okunan_veriler": model_verisi,
    }


def abc_analizi_coz(kalemler: list[dict]) -> dict:
    """ABC Envanter Analizi (Pareto 80/15/5) hesaplar."""
    islenmis = []
    for k in kalemler:
        ad = str(k.get("ad", "Ürün")).strip()
        if k.get("yillik_deger") is not None:
            deger = float(k["yillik_deger"])
            talep = float(k.get("talep", 0) or 0)
            fiyat = float(k.get("birim_fiyat", 0) or 0)
        else:
            talep = float(k.get("talep", 0) or 0)
            fiyat = float(k.get("birim_fiyat", 0) or 0)
            deger = talep * fiyat
        if deger > 0:
            islenmis.append({
                "ad": ad,
                "talep": talep,
                "birim_fiyat": fiyat,
                "yillik_deger": round(deger, 2),
            })

    if not islenmis:
        return {"uygun": False, "hata": "Geçerli pozitif değerli ürün bulunamadı."}

    islenmis.sort(key=lambda x: x["yillik_deger"], reverse=True)
    toplam_deger = sum(x["yillik_deger"] for x in islenmis)

    kumulatif = 0.0
    sayac = {"A": 0, "B": 0, "C": 0}
    deger_toplam = {"A": 0.0, "B": 0.0, "C": 0.0}

    for item in islenmis:
        pay = (item["yillik_deger"] / toplam_deger) * 100
        onceki_kum = kumulatif
        kumulatif += pay
        if onceki_kum < 80.0:
            sinif = "A"
        elif onceki_kum < 95.0:
            sinif = "B"
        else:
            sinif = "C"
        item["yuzde"] = round(pay, 1)
        item["kumulatif"] = round(min(100.0, kumulatif), 1)
        item["sinif"] = sinif
        sayac[sinif] += 1
        deger_toplam[sinif] += item["yillik_deger"]

    return {
        "uygun": True,
        "toplam_deger": round(toplam_deger, 2),
        "kalemler": islenmis,
        "ozet": {
            s: {
                "adet": sayac[s],
                "deger": round(deger_toplam[s], 2),
                "deger_orani": round((deger_toplam[s] / toplam_deger) * 100, 1),
            }
            for s in ("A", "B", "C")
        },
    }


def hat_dengeleme_coz(veri: dict) -> dict:
    """Hat Dengeleme (Line Balancing / Takt Time) hesaplar."""
    istasyonlar = veri.get("istasyonlar", [])
    gunluk_hedef = float(veri.get("gunluk_hedef", 0) or 0)
    gunluk_sure_sn = float(veri.get("gunluk_sure_sn", 28800) or 28800)

    if not istasyonlar or gunluk_hedef <= 0 or gunluk_sure_sn <= 0:
        return {"uygun": False, "hata": "Geçerli istasyon listesi veya günlük hedef bulunamadı."}

    islenmis = []
    for i in istasyonlar:
        ad = str(i.get("ad", "İstasyon")).strip()
        sure = float(i.get("sure", 0) or 0)
        oncul = str(i.get("oncul", "-")).strip() or "-"
        if sure > 0:
            islenmis.append({"ad": ad, "sure": round(sure, 2), "oncul": oncul})

    if not islenmis:
        return {"uygun": False, "hata": "Pozitif süreli istasyon bulunamadı."}

    takt_time = gunluk_sure_sn / gunluk_hedef
    toplam_sure = sum(i["sure"] for i in islenmis)
    en_uzun_istasyon = max(islenmis, key=lambda x: x["sure"])
    darbogaz_sure = en_uzun_istasyon["sure"]
    istasyon_sayisi = len(islenmis)
    teorik_min_istasyon = int(-(-toplam_sure // takt_time))
    hat_verimliligi = (toplam_sure / (istasyon_sayisi * darbogaz_sure)) * 100 if darbogaz_sure > 0 else 0
    denge_kaybi = max(0.0, 100.0 - hat_verimliligi)

    for i in islenmis:
        i["takt_asti"] = i["sure"] > takt_time
        i["doluluk"] = round((i["sure"] / darbogaz_sure) * 100, 1) if darbogaz_sure > 0 else 0
        i["darbogaz"] = i["ad"] == en_uzun_istasyon["ad"]

    return {
        "uygun": True,
        "takt_time": round(takt_time, 2),
        "toplam_sure": round(toplam_sure, 2),
        "gunluk_hedef": gunluk_hedef,
        "gunluk_sure_sn": gunluk_sure_sn,
        "istasyon_sayisi": istasyon_sayisi,
        "teorik_min_istasyon": teorik_min_istasyon,
        "darbogaz_istasyon": en_uzun_istasyon["ad"],
        "darbogaz_sure": darbogaz_sure,
        "hat_verimliligi": round(hat_verimliligi, 1),
        "denge_kaybi": round(denge_kaybi, 1),
        "istasyonlar": islenmis,
        "rpw": rpw_dengele(islenmis, takt_time),
    }


def rpw_dengele(gorevler: list[dict], takt: float) -> dict:
    """RPW (Konum Ağırlıklı) yöntemiyle görevleri istasyonlara atar."""
    sure = {g["ad"]: g["sure"] for g in gorevler}
    if len(sure) != len(gorevler):
        return {"uygun": False, "hata": "Aynı adlı görevler var; her göreve farklı bir ad verin."}
    uzun = [ad for ad, s in sure.items() if s > takt + 1e-9]
    if uzun:
        return {"uygun": False, "hata": f"Takt süresinden uzun görev var: {', '.join(uzun)}. Görevi bölün veya paralel istasyon kurun."}

    uyarilar = []
    onculler = {}
    for g in gorevler:
        ham = g["oncul"]
        adlar = [ham] if ham in sure else [x.strip() for x in ham.split(",") if x.strip() not in ("", "-")]
        tanimsiz = [a for a in adlar if a not in sure]
        if tanimsiz:
            uyarilar.append(f"'{g['ad']}' için tanımsız öncül yok sayıldı: {', '.join(tanimsiz)}")
        onculler[g["ad"]] = {a for a in adlar if a in sure}
    if not any(onculler.values()):
        uyarilar.append("Öncül ilişkisi verilmedi; görevler her sırayla yapılabilir kabul edildi.")

    biten: set = set()
    while len(biten) < len(sure):
        hazir = [a for a in sure if a not in biten and onculler[a] <= biten]
        if not hazir:
            return {"uygun": False, "hata": "Öncül ilişkilerinde döngü var."}
        biten.update(hazir)

    def ardillar(ad: str) -> set:
        bulunan, yigin = set(), [ad]
        while yigin:
            x = yigin.pop()
            for y in sure:
                if x in onculler[y] and y not in bulunan:
                    bulunan.add(y)
                    yigin.append(y)
        return bulunan

    agirlik = {a: sure[a] + sum(sure[b] for b in ardillar(a)) for a in sure}
    atanan: set = set()
    istasyonlar = [{"gorevler": [], "sure": 0.0}]
    while len(atanan) < len(sure):
        son = istasyonlar[-1]
        uygunlar = [a for a in sure if a not in atanan and onculler[a] <= atanan and son["sure"] + sure[a] <= takt + 1e-9]
        if not uygunlar:
            istasyonlar.append({"gorevler": [], "sure": 0.0})
            continue
        sec = max(uygunlar, key=lambda a: agirlik[a])
        son["gorevler"].append(sec)
        son["sure"] = round(son["sure"] + sure[sec], 2)
        atanan.add(sec)

    cevrim = max(i["sure"] for i in istasyonlar)
    return {
        "uygun": True,
        "istasyonlar": istasyonlar,
        "verimlilik": round(sum(sure.values()) / (len(istasyonlar) * cevrim) * 100, 1),
        "uyarilar": uyarilar,
    }


def oee_hesapla(veri: dict) -> dict:
    """OEE (Genel Ekipman Etkinliği) hesaplar."""
    planlanan = float(veri.get("planlanan_sure_dk", 0) or 0)
    durus = float(veri.get("plansiz_durus_dk", 0) or 0)
    ideal_sn = float(veri.get("ideal_cevrim_sn", 0) or 0)
    toplam = float(veri.get("toplam_uretim", 0) or 0)
    hatali = float(veri.get("hatali_uretim", 0) or 0)

    if planlanan <= 0 or ideal_sn <= 0 or toplam <= 0:
        return {"uygun": False, "hata": "Planlanan süre, ideal çevrim süresi ve toplam üretim pozitif olmalıdır."}

    if durus < 0 or hatali < 0:
        return {"uygun": False, "hata": "Duruş süresi ve hatalı üretim negatif olamaz."}
    if hatali > toplam:
        return {"uygun": False, "hata": "Hatalı üretim toplam üretimden fazla olamaz."}

    calisma_suresi = max(0.0, planlanan - durus)
    if calisma_suresi <= 0:
        return {"uygun": False, "hata": "Çalışma süresi 0 veya negatif olamaz."}

    saglam_uretim = max(0.0, toplam - hatali)

    kullanilabilirlik = (calisma_suresi / planlanan) * 100
    performans = ((ideal_sn * toplam) / (calisma_suresi * 60)) * 100
    kalite = (saglam_uretim / toplam) * 100

    perf_sinirli = min(100.0, performans)
    oee = (kullanilabilirlik / 100) * (perf_sinirli / 100) * (kalite / 100) * 100
    uyarilar = []
    if performans > 100.0:
        uyarilar.append(
            f"Ham performans %{round(performans, 1)} hesaplandı ve raporlama için %100 ile sınırlandı. İdeal çevrim süresini kontrol edin."
        )

    kayip_listesi = [
        {"ad": "Kullanılabilirlik (Duruşlar)", "kayip": round(100 - kullanilabilirlik, 1)},
        {"ad": "Performans (Hız / Mikro Duruş)", "kayip": round(100 - perf_sinirli, 1)},
        {"ad": "Kalite (Fire / Hurda)", "kayip": round(100 - kalite, 1)},
    ]
    en_buyuk_kayip = max(kayip_listesi, key=lambda x: x["kayip"])

    return {
        "uygun": True,
        "planlanan_sure_dk": round(planlanan, 1),
        "calisma_suresi_dk": round(calisma_suresi, 1),
        "plansiz_durus_dk": round(durus, 1),
        "ideal_cevrim_sn": round(ideal_sn, 2),
        "toplam_uretim": int(toplam),
        "saglam_uretim": int(saglam_uretim),
        "hatali_uretim": int(hatali),
        "kullanilabilirlik": round(kullanilabilirlik, 1),
        "performans": round(perf_sinirli, 1),
        "kalite": round(kalite, 1),
        "oee": round(oee, 1),
        "dunya_standardi": 85.0,
        "en_buyuk_kayip": en_buyuk_kayip["ad"],
        "en_buyuk_kayip_orani": en_buyuk_kayip["kayip"],
        "uyarilar": uyarilar,
    }


def cpm_hesapla(veri: dict) -> dict:
    """CPM (Kritik Yol Yöntemi) hesaplar."""
    ham = veri.get("gorevler", [])
    if not ham:
        return {"uygun": False, "hata": "Görev listesi bulunamadı."}

    gorevler = {}
    for g in ham:
        ad = str(g.get("ad", "")).strip()
        if not ad:
            continue
        if ad in gorevler:
            return {"uygun": False, "hata": f"'{ad}' adlı görev tekrar ediyor; her göreve farklı bir ad verin."}
        sure = float(g.get("sure", 0) or 0)
        onculler = g.get("onculler", [])
        if isinstance(onculler, str):
            onculler = [x.strip() for x in onculler.split(",") if x.strip() and x.strip() != "-"]
        elif isinstance(onculler, list):
            onculler = [str(x).strip() for x in onculler if str(x).strip() and str(x).strip() != "-"]
        if sure < 0:
            return {"uygun": False, "hata": f"'{ad}' görevinin süresi negatif olamaz."}
        gorevler[ad] = {"ad": ad, "sure": sure, "onculler": onculler, "ardillar": []}

    if not gorevler:
        return {"uygun": False, "hata": "Geçerli görev bulunamadı."}

    uyarilar = []
    for ad, info in gorevler.items():
        tanimsiz_onculler = [o for o in info["onculler"] if o not in gorevler]
        if tanimsiz_onculler:
            uyarilar.append(f"'{ad}' görevinde tanımsız öncül yok sayıldı: {', '.join(tanimsiz_onculler)}")
        gecerli_onculler = [o for o in info["onculler"] if o in gorevler]
        info["onculler"] = gecerli_onculler
        for o in gecerli_onculler:
            gorevler[o]["ardillar"].append(ad)

    giris_sayisi = {ad: len(info["onculler"]) for ad, info in gorevler.items()}
    kuyruk = [ad for ad, d in giris_sayisi.items() if d == 0]
    sira = []
    while kuyruk:
        u = kuyruk.pop(0)
        sira.append(u)
        for v in gorevler[u]["ardillar"]:
            giris_sayisi[v] -= 1
            if giris_sayisi[v] == 0:
                kuyruk.append(v)

    if len(sira) != len(gorevler):
        return {"uygun": False, "hata": "Görevler arasında döngüsel bağımlılık var."}

    for ad in sira:
        g = gorevler[ad]
        g["es"] = max((gorevler[o]["ef"] for o in g["onculler"]), default=0.0)
        g["ef"] = g["es"] + g["sure"]

    proje_suresi = max(g["ef"] for g in gorevler.values())

    for ad in reversed(sira):
        g = gorevler[ad]
        g["lf"] = min((gorevler[v]["ls"] for v in g["ardillar"]), default=proje_suresi)
        g["ls"] = g["lf"] - g["sure"]
        g["bolluk"] = round(g["ls"] - g["es"], 2)
        g["kritik"] = abs(g["bolluk"]) < 1e-6

    kritik_yol = [ad for ad in sira if gorevler[ad]["kritik"]]
    sonuc_listesi = [
        {
            "ad": ad,
            "sure": round(gorevler[ad]["sure"], 2),
            "es": round(gorevler[ad]["es"], 2),
            "ef": round(gorevler[ad]["ef"], 2),
            "ls": round(gorevler[ad]["ls"], 2),
            "lf": round(gorevler[ad]["lf"], 2),
            "bolluk": gorevler[ad]["bolluk"],
            "kritik": gorevler[ad]["kritik"],
        }
        for ad in sira
    ]

    return {
        "uygun": True,
        "proje_suresi": round(proje_suresi, 2),
        "kritik_yol": kritik_yol,
        "gorevler": sonuc_listesi,
        "uyarilar": uyarilar,
    }


def optimizasyon_ozeti(sonuc: dict) -> str:
    """Sohbet cevabını Gemini'den değil, çözücünün sonucundan yazar."""
    if not sonuc.get("uygun"):
        return sonuc.get("hata", "Bu problem çözülemedi.")
    satirlar = ["Modeli çözdüm. En kârlı üretim planı:"]
    satirlar += [f"- {u}: {v['adet']} adet" for u, v in sonuc["uretim_plani"].items()]
    kar = f"{sonuc['max_kar']:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    satirlar.append(f"**Maksimum kâr: {kar} TL**")
    darbogaz = [m["makine"] for m in sonuc["makine_raporu"] if m["darbogaz"]]
    if darbogaz:
        satirlar.append(f"Darboğaz: {', '.join(darbogaz)}")
    return "\n".join(satirlar)


@app.get("/")
def ana_sayfa():
    return {
        "durum": "çalışıyor",
        "versiyon": "tam-v8.1-opt-eoq-abc-hat-oee-cpm-kuyruk",
        "mesaj": "AI Endüstri Mühendisi API aktif!",
    }


class SenaryoIstegi(BaseModel):
    urunler: dict[str, float]
    makineler: dict[str, float]
    sure_matrisi: dict[str, dict[str, float]]
    talep_ust_sinir: dict[str, float | None] = {}


@app.post("/api/senaryo")
def senaryo_coz(istek: SenaryoIstegi, request: Request):
    """'Ya şöyle olsaydı?' paneli: Gemini kullanmadan modeli yeniden çözer."""
    istek_siniri_kontrol(request, "senaryo", 60, 300)
    sayilar = [*istek.urunler.values(), *istek.makineler.values()]
    sayilar += [s for satir in istek.sure_matrisi.values() for s in satir.values()]
    sayilar += [t for t in istek.talep_ust_sinir.values() if t is not None]
    if len(istek.urunler) > 15 or len(istek.makineler) > 15 or len(sayilar) > 300:
        raise HTTPException(status_code=413, detail="Model senaryo analizi için çok büyük.")
    if not all(0 <= s <= 1e9 for s in sayilar):
        raise HTTPException(status_code=422, detail="Değerler 0 ile 1 milyar arasında olmalı.")
    return or_tools_coz(istek.model_dump())


@app.post("/api/analiz")
def analiz_et(istek: MesajIstegi, request: Request):
    sistem_talimati = """
    Sen Claude gibi adım adım düşünen, kıdemli bir Endüstri Mühendisi yapay zeka asistanısın.
    Önceki sohbet geçmişini dikkate al! Eğer kullanıcı "peki tişört kârı 150 olursa?" gibi
    bir önceki problemi değiştiren bir 'What-If' (duyarlılık) sorusu sorarsa, önceki sayıları
    alıp güncelleyerek yeni modeli oluştur.
    Eğer kullanıcı bir görsel veya PDF dosyası eklediyse, dosya doğrudan sana iletilmiştir; ASLA "dosyayı göremiyorum" deme, içindeki yazıları/tabloları okuyup doğrudan analiz et.
    Matematiksel ifadelerde LaTeX (\\frac, \\alpha, \\times vb.) KULLANMA; bunun yerine düz metin sembolleri (α, ×, /, <=, >=) kullan.
    ÖNEMLİ ÇÖZÜM KURALI: Kullanıcı bir soruyu çözmeni istediğinde (Karar Analizi, Oyun Teorisi, Karar Ağacı, İstatistik, Mühendislik Ekonomisi vb.) ASLA sadece yöntem anlatıp bırakma veya "isterseniz çözerim" deme! İlk yanıtta doğrudan sayısal çözüme başla:
- Önce görselden/metinden okuduğun tüm sayısal verileri ve tabloyu açıkça yaz.
- Her bir adımın ara sayısal işlemlerini (örn: 0.4 × 100 + 0.6 × 50 = 70) tek tek göster.
- Sonunda nihai cevabı ve en iyi kararı net olarak belirt.
    SADECE geçerli JSON döndür:
    1) Eğer mesaj veya yüklenen Excel/CSV/görsel bir üretim karması / kâr maksimizasyonu / makine kapasitesi optimizasyonu problemi ise:
    {
      "tip": "optimizasyon",
      "yanit": "Üretim problemini modelledim ve Sonuçlar bölümünde çözdüm!",
      "model": {
        "urunler": {"Tişört": 120, "Pantolon": 300},
        "makineler": {"Dikiş": 100, "Ütü": 60},
        "sure_matrisi": {
          "Dikiş": {"Tişört": 1, "Pantolon": 2},
          "Ütü": {"Tişört": 0.5, "Pantolon": 1.5}
        },
        "talep_ust_sinir": {"Tişört": 50}
      }
    }
    2) Eğer mesaj veya yüklenen Excel/CSV dosyası bir EOQ (Ekonomik Sipariş Miktarı) problemi ise:
    {
      "tip": "eoq",
      "yanit": "EOQ verilerini okudum ve sonuç bölümündeki EOQ Analizi paneline aktardım!",
      "eoq": {
        "talep": 12000,
        "siparis_maliyeti": 300,
        "tutma_maliyeti": 4,
        "tedarik_gun": 5
      }
    }
    3) Eğer mesaj veya yüklenen Excel/CSV dosyası bir ABC Envanter Analizi (Pareto / ürün listesi) ise:
    {
      "tip": "abc",
      "yanit": "Ürün listesini okudum ve sonuç bölümündeki ABC Analizi panelinde sınıflandırdım!",
      "kalemler": [
        {"ad": "Ürün A", "talep": 1000, "birim_fiyat": 50},
        {"ad": "Ürün B", "talep": 500, "birim_fiyat": 20}
      ]
    }
    4) Eğer mesaj veya yüklenen Excel/CSV dosyası bir Hat Dengeleme / Takt Time problemi ise:
    {
      "tip": "hat",
      "yanit": "Hat dengeleme verilerini okudum ve sonuç bölümündeki Hat Dengeleme panelinde analiz ettim!",
      "hat": {
        "istasyonlar": [
          {"ad": "1_Kesim", "sure": 42, "oncul": "-"},
          {"ad": "2_Dikis", "sure": 68, "oncul": "1_Kesim"}
        ],
        "gunluk_hedef": 360,
        "gunluk_sure_sn": 28800
      }
    }
    Hat probleminde birden fazla öncül varsa "oncul" alanına virgülle yaz (örn: "B, C"); öncül yoksa "-" yaz.
    5) Eğer mesaj veya yüklenen Excel/CSV dosyası bir OEE (Genel Ekipman Etkinliği) problemi ise:
    {
      "tip": "oee",
      "yanit": "OEE verilerini okudum ve sonuç bölümündeki OEE panelinde hesapladım!",
      "oee": {
        "planlanan_sure_dk": 480,
        "plansiz_durus_dk": 45,
        "ideal_cevrim_sn": 30,
        "toplam_uretim": 780,
        "hatali_uretim": 22
      }
    }
    6) Eğer mesaj veya yüklenen Excel/CSV dosyası bir CPM (Kritik Yol / Proje Yönetimi) problemi ise:
    {
      "tip": "cpm",
      "yanit": "Proje görevlerini modelledim ve sonuç bölümündeki CPM panelinde Kritik Yolu buldum!",
      "cpm": {
        "gorevler": [
          {"ad": "A", "sure": 4, "onculler": []},
          {"ad": "B", "sure": 6, "onculler": ["A"]}
        ]
      }
    }
    7) Eğer mesaj bir Kuyruk Teorisi (M/M/1) problemi ise:
    {
      "tip": "kuyruk",
      "yanit": "Kuyruk teorisi (M/M/1) parametrelerini sonuç bölümündeki Kuyruk paneline aktardım!",
      "kuyruk": {
        "lambda_hiz": 12,
        "mu_hiz": 15
      }
    }
    8) Eğer mesaj normal bir sohbet veya teorik Endüstri Mühendisliği sorusu ise:
    {
      "tip": "sohbet",
      "yanit": "Net, adım adım sayısal çözümlü ve profesyonel mühendislik cevabın buraya..."
    }
    """

    if istek.kullanici_api_key and istek.kullanici_api_key.strip():
        istek_siniri_kontrol(request, "kendi", 30, 300)
    else:
        istek_siniri_kontrol(request)

    if len(istek.mesaj) > MAKS_MESAJ_KARAKTER:
        raise HTTPException(status_code=413, detail="Mesaj veya tablo çok uzun. Lütfen daha küçük bir veri gönderin.")

    try:
        aktif_client = _istemci_al(istek.kullanici_api_key)
        if aktif_client is None:
            raise HTTPException(
                status_code=500,
                detail="GEMINI_API_KEY ortam değişkeni tanımlı değil ve kullanıcı anahtarı gönderilmedi.",
            )

        baglam_metni = ""
        if istek.gecmis:
            satirlar = []
            for m in istek.gecmis[-8:]:
                if not isinstance(m, dict):
                    continue
                rol = "Kullanıcı" if m.get("rol") == "user" else "Asistan"
                icerik = str(m.get("icerik", "") or "")
                satirlar.append(f"{rol}: {icerik}")
            if satirlar:
                baglam_metni = "Önceki Sohbet:\n" + "\n".join(satirlar) + "\n\nYeni Mesaj:\n"

        icerik_girdisi: str | list = baglam_metni + istek.mesaj
        if istek.dosya_base64 and istek.dosya_tipi:
            dosya_bytes = _base64_coz_guvenli(istek.dosya_base64)
            ek_not = istek.mesaj or f"Bu '{istek.dosya_adi or 'dosya'}' içindeki tabloyu/problemi incele ve JSON modelini çıkar."
            icerik_girdisi = [
                types.Part.from_bytes(data=dosya_bytes, mime_type=istek.dosya_tipi),
                baglam_metni + ek_not,
            ]
        elif "dosyasını incele" in istek.mesaj and "içeriği]:" not in istek.mesaj:
            return {
                "tip": "sohbet",
                "yanit": "⚠️ Dosya verisi (base64) sunucuya ulaşmadı. Lütfen sayfayı yenileyip (Ctrl+F5) tekrar deneyin.",
            }

        ortam_modeli = os.getenv("GEMINI_MODEL", "").strip()
        model_adaylari = ["gemini-3.8-flash", "gemini-3.5-flash-lite"]
        if ortam_modeli and ortam_modeli not in model_adaylari:
            model_adaylari.insert(0, ortam_modeli)

        response = None
        son_hata = None

        for model_adi in model_adaylari:
            for deneme in range(2):
                try:
                    response = aktif_client.models.generate_content(
                        model=model_adi,
                        contents=icerik_girdisi,
                        config=types.GenerateContentConfig(
                            system_instruction=sistem_talimati,
                            response_mime_type="application/json",
                            temperature=0.1,
                        ),
                    )
                    break
                except Exception as model_err:
                    son_hata = model_err
                    hata_str = str(model_err)
                    if ("503" in hata_str or "429" in hata_str or "UNAVAILABLE" in hata_str) and deneme == 0:
                        time.sleep(1.5)
                        continue
                    break
            if response is not None:
                break

        if response is None or not response.text:
            hata_str = str(son_hata or "")
            if "503" in hata_str or "429" in hata_str or "UNAVAILABLE" in hata_str:
                raise HTTPException(
                    status_code=503,
                    detail="Model şu an yoğun, lütfen birkaç saniye sonra tekrar deneyin.",
                )
            if "API_KEY_INVALID" in hata_str or "API key not valid" in hata_str:
                raise HTTPException(status_code=401, detail="API_KEY_INVALID")
            logging.error("Gemini hatası: %s", hata_str)
            raise HTTPException(status_code=502, detail="Yapay zeka servisinden yanıt alınamadı. Lütfen tekrar deneyin.")

        try:
            veri = _json_ayristir_guvenli(response.text)
        except ValueError:
            logging.warning("JSON parse başarısız, düz sohbete düşülüyor.")
            return {"tip": "sohbet", "yanit": response.text.strip()}

        if veri.get("tip") == "optimizasyon" and isinstance(veri.get("model"), dict):
            sonuc = or_tools_coz(veri["model"])
            return {"tip": "optimizasyon", "yanit": optimizasyon_ozeti(sonuc), "sonuc": sonuc}

        if veri.get("tip") == "eoq" and isinstance(veri.get("eoq"), dict):
            return {"tip": "eoq", "yanit": "EOQ verileri sonuç bölümüne aktarıldı.", "eoq": veri["eoq"]}

        if veri.get("tip") == "abc" and isinstance(veri.get("kalemler"), list):
            abc_sonuc = abc_analizi_coz(veri["kalemler"])
            return {"tip": "abc", "yanit": "ABC Analizi tamamlandı.", "abc": abc_sonuc}

        if veri.get("tip") == "hat" and isinstance(veri.get("hat"), dict):
            hat_sonuc = hat_dengeleme_coz(veri["hat"])
            return {"tip": "hat", "yanit": "Hat dengeleme analizi tamamlandı.", "hat": hat_sonuc}

        if veri.get("tip") == "oee" and isinstance(veri.get("oee"), dict):
            oee_sonuc = oee_hesapla(veri["oee"])
            return {"tip": "oee", "yanit": "OEE analizi tamamlandı.", "oee": oee_sonuc}

        if veri.get("tip") == "cpm" and isinstance(veri.get("cpm"), dict):
            cpm_sonuc = cpm_hesapla(veri["cpm"])
            return {"tip": "cpm", "yanit": "CPM (Kritik Yol) analizi tamamlandı.", "cpm": cpm_sonuc}

        if veri.get("tip") == "kuyruk" and isinstance(veri.get("kuyruk"), dict):
            return {"tip": "kuyruk", "yanit": "Kuyruk teorisi (M/M/1) verileri sonuç bölümüne aktarıldı.", "kuyruk": veri["kuyruk"]}

        return {"tip": "sohbet", "yanit": veri.get("yanit", "Yanıt üretilemedi.")}
    except HTTPException:
        raise
    except Exception:
        logging.exception("Analiz sırasında beklenmeyen hata")
        raise HTTPException(status_code=500, detail="Bir şeyler ters gitti. Lütfen tekrar deneyin.")
