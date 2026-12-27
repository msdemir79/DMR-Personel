"""DMR-Personel uygulama/ kurulum ikonu üretir (Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
BOY = 512


def yuvarlak_maske(boy, yaricap):
    m = Image.new("L", (boy * 4, boy * 4), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, boy * 4 - 1, boy * 4 - 1), radius=yaricap * 4, fill=255)
    return m.resize((boy, boy), Image.LANCZOS)


def yatay_gradyan(boy, sol, sag):
    im = Image.new("RGB", (boy, boy))
    px = im.load()
    for x in range(boy):
        for y in range(boy):
            t = (x + y) / (2.0 * (boy - 1))
            px[x, y] = tuple(round(sol[i] + (sag[i] - sol[i]) * t) for i in range(3))
    return im


boy = BOY
im = Image.new("RGBA", (boy, boy), (0, 0, 0, 0))
# dış koyu lacivert yuvarlak kare
taban = Image.new("RGBA", (boy, boy), (0, 0, 0, 0))
d = ImageDraw.Draw(taban)
d.rounded_rectangle((12, 12, boy - 12, boy - 12), radius=96, fill=(13, 34, 54, 255))
im.alpha_composite(taban)

# altın degrade iç kare
ic_boy = 340
ic = yatay_gradyan(ic_boy, (251, 191, 36), (245, 158, 11)).convert("RGBA")
ic.putalpha(yuvarlak_maske(ic_boy, 72))
im.alpha_composite(ic, ((boy - ic_boy) // 2, (boy - ic_boy) // 2))

# koyu "D"
d = ImageDraw.Draw(im)
font_yolu = r"C:\Windows\Fonts\segoeuib.ttf"
if not Path(font_yolu).exists():
    font_yolu = r"C:\Windows\Fonts\arialbd.ttf"
font = ImageFont.truetype(font_yolu, 265)
metin = "D"
kutu = d.textbbox((0, 0), metin, font=font)
tw, th = kutu[2] - kutu[0], kutu[3] - kutu[1]
d.text(((boy - tw) / 2 - kutu[0], (boy - th) / 2 - kutu[1] - 4), metin, font=font, fill=(13, 34, 54, 255))

# küçük boyutlar için hafif netleştirilmiş kopyalar
im.save(ROOT / "DMR-Personel.png")
im.save(ROOT / "DMR-Personel.ico", format="ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("yazıldı:", ROOT / "DMR-Personel.ico")
