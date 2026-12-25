import pytest
from fastapi.testclient import TestClient

import main

MODEL = {
    "urunler": {"Tişört": 120, "Pantolon": 300},
    "makineler": {"Dikiş": 100, "Ütü": 60},
    "sure_matrisi": {"Dikiş": {"Tişört": 1, "Pantolon": 2}, "Ütü": {"Tişört": 0.5, "Pantolon": 1.5}},
    "talep_ust_sinir": {"Tişört": 50},
}
OEE = {"planlanan_sure_dk": 480, "plansiz_durus_dk": 45, "ideal_cevrim_sn": 30, "toplam_uretim": 780, "hatali_uretim": 22}


@pytest.fixture(autouse=True)
def sayaclari_sifirla():
    main._istekler.clear()


def test_uretim_plani():
    s = main.or_tools_coz(MODEL)
    assert s["max_kar"] == 12960
    assert s["uretim_plani"]["Tişört"]["adet"] == 48
    assert s["uretim_plani"]["Pantolon"]["adet"] == 24
    assert s["darbogazlar"][0] == {"makine": "Ütü", "artis": 240}


def test_200_adet_siniri_yok():
    s = main.or_tools_coz({"urunler": {"X": 10}, "makineler": {"M": 1000}, "sure_matrisi": {"M": {"X": 1}}})
    assert s["max_kar"] == 10000


def test_oee():
    assert main.oee_hesapla(OEE)["oee"] == 79.0


@pytest.mark.parametrize("degisiklik", [{"plansiz_durus_dk": -60}, {"hatali_uretim": -1}, {"hatali_uretim": 900}])
def test_oee_gecersiz_veri(degisiklik):
    assert not main.oee_hesapla({**OEE, **degisiklik})["uygun"]


def test_cpm():
    gorevler = [("A", 4, []), ("B", 6, ["A"]), ("C", 3, ["A"]), ("D", 5, ["B", "C"]), ("E", 2, ["D"])]
    s = main.cpm_hesapla({"gorevler": [{"ad": a, "sure": t, "onculler": o} for a, t, o in gorevler]})
    assert s["proje_suresi"] == 17
    assert s["kritik_yol"] == ["A", "B", "D", "E"]


def test_cpm_negatif_sure():
    assert not main.cpm_hesapla({"gorevler": [{"ad": "A", "sure": -3}]})["uygun"]


def test_hat_dengeleme():
    gorevler = [("A", 40, "-"), ("B", 30, "A"), ("C", 20, "A"), ("D", 35, "B"), ("E", 25, "C"), ("F", 30, "D, E"), ("G", 20, "F")]
    s = main.hat_dengeleme_coz({
        "istasyonlar": [{"ad": a, "sure": t, "oncul": o} for a, t, o in gorevler],
        "gunluk_hedef": 384,
        "gunluk_sure_sn": 28800,
    })
    assert [i["gorevler"] for i in s["rpw"]["istasyonlar"]] == [["A", "B"], ["C", "D"], ["E", "F", "G"]]
    assert s["rpw"]["verimlilik"] == 88.9


def test_senaryo_uc_noktasi():
    model = {**MODEL, "makineler": {"Dikiş": 100, "Ütü": 61}}
    yanit = TestClient(main.app).post("/api/senaryo", json=model)
    assert yanit.json()["max_kar"] == 13200


def test_istek_siniri():
    istemci = TestClient(main.app)
    kodlar = [istemci.post("/api/senaryo", json=MODEL).status_code for _ in range(61)]
    assert kodlar[-2:] == [200, 429]
