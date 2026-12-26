export type Operasyon = { makine: string; dakika: number }; // 1 adet için
export type Malzeme = { ad: string; miktar: number; birim: string };
export type Urun = { id: string; ad: string; operasyonlar: Operasyon[]; malzemeler: Malzeme[] };
export type IsEmri = { id: string; musteri: string; urunId: string; adet: number; termin: string; durum: "bekliyor" | "uretimde" | "bitti" };
export type VardiyaKaydi = { id: string; tarih: string; vardiya: string; makine: string; durusDk: number; neden: string; uretilen: number; fire: number };
export type CalismaAlani = { surum: 1; firma: string; urunler: Urun[]; isEmirleri: IsEmri[]; kayitlar: VardiyaKaydi[]; makineSaat?: Record<string, number>; logo?: string; makineAdet?: Record<string, number> }; // günlük saat

export const BOS: CalismaAlani = { surum: 1, firma: "", urunler: [], isEmirleri: [], kayitlar: [] };
export const ANAHTAR = "atolye_v1";

export function gecerliMi(v: unknown): v is CalismaAlani {
  const a = v as CalismaAlani;
  return a?.surum === 1 && Array.isArray(a.urunler) && Array.isArray(a.isEmirleri) && Array.isArray(a.kayitlar);
}
