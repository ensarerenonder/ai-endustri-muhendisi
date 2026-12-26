import type { CalismaAlani, IsEmri } from "./model";

export const makineAnahtari = (ad: string) => ad.trim().toLocaleLowerCase("tr");

const tarih = (t: string) => new Date(`${t}T12:00:00Z`);
const calisilir = (d: Date) => d.getUTCDay() !== 0; // Pazar kapalı

/** bugün dahil, termine kadar çalışma günü sayısı */
export function isGunu(bugun: string, termin: string) {
  let n = 0;
  for (const d = tarih(bugun); d <= tarih(termin); d.setUTCDate(d.getUTCDate() + 1)) if (calisilir(d)) n++;
  return n;
}

/** bugünden başlayarak n. çalışma gününün tarihi */
export function gunTarihi(bugun: string, n: number) {
  const d = tarih(bugun);
  let sayac = calisilir(d) ? 1 : 0;
  while (sayac < Math.max(1, n)) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (calisilir(d)) sayac++;
  }
  return d.toISOString().slice(0, 10);
}

export type PlanSatiri = { emir: IsEmri; eksik?: string; bitis?: string; fason: number; gecikmis: boolean };

/**
 * Emirleri verilen sırayla makinelere yükler. Operasyonlar reçete sırasıyla,
 * parti bölünmeden yapılır (temkinli tahmin).
 */
export function planla(veri: CalismaAlani, emirler: IsEmri[], bugun: string): PlanSatiri[] {
  let bos: Record<string, number> = {}; // makinenin boşalacağı an (iş günü)
  return emirler.map((emir) => {
    const ops = veri.urunler.find((u) => u.id === emir.urunId)?.operasyonlar ?? [];
    const saatsiz = ops.filter((o) => !(veri.makineSaat?.[makineAnahtari(o.makine)] ?? 0)).map((o) => o.makine);
    if (!ops.length || saatsiz.length) {
      return { emir, eksik: ops.length ? `Günlük saati girin: ${saatsiz.join(", ")}` : "Reçetede operasyon yok", fason: 0, gecikmis: false };
    }
    const dene = (adet: number) => {
      const yeni = { ...bos };
      let t = 0;
      if (adet > 0)
        for (const o of ops) {
          const m = makineAnahtari(o.makine);
          t = Math.max(t, yeni[m] ?? 0) + (adet * o.dakika) / (veri.makineSaat![m] * 60 * (veri.makineAdet?.[m] || 1));
          yeni[m] = t;
        }
      return { yeni, gun: Math.ceil(t - 1e-9) };
    };
    const tam = dene(emir.adet);
    const sure = isGunu(bugun, emir.termin);
    const gecikmis = emir.termin < bugun;
    let icerde = emir.adet;
    if (!gecikmis && tam.gun > sure) {
      // Termine sığan en büyük adet (ikili arama)
      let alt = 0;
      let ust = emir.adet;
      while (alt < ust) {
        const orta = Math.ceil((alt + ust) / 2);
        if (dene(orta).gun <= sure) alt = orta;
        else ust = orta - 1;
      }
      icerde = alt;
    }
    bos = dene(icerde).yeni;
    return { emir, bitis: gunTarihi(bugun, tam.gun), fason: emir.adet - icerde, gecikmis };
  });
}
