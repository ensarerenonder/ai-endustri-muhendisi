"""Atölye Modu veri şemaları (TypeScript model.ts ile aynı alanlar)."""
from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class Operasyon(BaseModel):
    makine: str = Field(min_length=1)
    dakika: float = Field(ge=0)


class Malzeme(BaseModel):
    ad: str = Field(min_length=1)
    miktar: float = Field(ge=0)
    birim: str


class Urun(BaseModel):
    id: str
    ad: str = Field(min_length=1)
    operasyonlar: list[Operasyon]
    malzemeler: list[Malzeme] = []


class IsEmri(BaseModel):
    id: str
    musteri: str
    urunId: str
    adet: int = Field(gt=0)
    termin: date
    durum: Literal["bekliyor", "uretimde", "bitti"] = "bekliyor"


class VardiyaKaydi(BaseModel):
    id: str
    tarih: date
    vardiya: str
    makine: str
    durusDk: float = Field(ge=0, le=1440)
    neden: str
    uretilen: int = Field(ge=0)
    fire: int = Field(ge=0)

    @model_validator(mode="after")
    def fire_kontrol(self):
        if self.fire > self.uretilen:
            raise ValueError("Fire üretilenden fazla olamaz.")
        return self
