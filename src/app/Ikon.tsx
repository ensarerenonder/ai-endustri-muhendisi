// Tek tip çizgi ikonlar (ek paket gerektirmez)
const YOLLAR = {
  disli: "M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1",
  anahtar: "M8 11a4 4 0 100 8 4 4 0 000-8zM11 12l9-9M17 6l3 3",
  sohbet: "M4 5h16v11H9l-5 4z",
  grafik: "M4 20V10M10 20V4M16 20v-7M3 20h18",
  egri: "M4 4v16h16M7 15l4-5 3 3 5-7",
  kutu: "M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8",
  hiz: "M13 2L4 14h7l-1 8 9-12h-7z",
  fabrika: "M3 21V9l6 4V9l6 4V3h6v18z",
  saat: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2",
  kisiler: "M9 4a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM3 21c0-8 12-8 12 0M17 5a3 3 0 010 6M18 15c2 1 3 3 3 6",
  kisi: "M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c0-8 16-8 16 0",
  robot: "M5 8h14v11H5zM12 8V4M9 13h.01M15 13h.01M2 12v3M22 12v3",
  oynat: "M7 4l12 8-12 8z",
  indir: "M12 3v12M7 11l5 5 5-5M4 21h16",
  dosya: "M6 2h8l5 5v15H6zM14 2v5h5",
  klasor: "M3 6h6l2 2h10v11H3z",
  atac: "M20 11l-8.5 8.5a5 5 0 01-7-7L13 4a3.3 3.3 0 014.7 4.7L9 17.4a1.7 1.7 0 01-2.4-2.4L14 8",
  uyari: "M12 3l10 18H2zM12 10v5M12 18h.01",
  arama: "M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5",
  cop: "M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14",
  liste: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  terazi: "M12 3v18M5 21h14M4 7h16M4 7l-2 6h6L6 7M18 7l-2 6h6l-2-6",
  ayar: "M4 6h16M4 12h16M4 18h16M9 4v4M15 10v4M7 16v4",
};

export type IkonAdi = keyof typeof YOLLAR;

export default function Ikon({ ad }: { ad: IkonAdi }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="inline-block w-[1.2em] h-[1.2em] shrink-0 align-[-0.2em]">
      <path d={YOLLAR[ad]} />
    </svg>
  );
}
