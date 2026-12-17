# Génère les icônes PWA de Carnet Km (compteur de vitesse + voiture)
from PIL import Image, ImageDraw
import os

BLUE = (29, 78, 216)        # #1d4ed8
BLUE_DARK = (30, 58, 138)   # #1e3a8a
WHITE = (255, 255, 255)
OUT = os.path.join("public", "icons")
os.makedirs(OUT, exist_ok=True)

S = 1024  # taille de travail


def rounded_square(draw, size, radius, color):
    draw.rounded_rectangle([0, 0, size, size], radius=radius, fill=color)


def draw_gauge(draw, cx, cy, r):
    """Dessine un compteur de vitesse : demi-cercle + aiguille."""
    # Cadran : arc épais de 180° (de 180° à 360°)
    draw.arc(
        [cx - r, cy - r, cx + r, cy + r],
        start=180, end=360, fill=WHITE, width=int(r * 0.22),
    )
    # Graduations (5 ticks)
    for angle in (180, 225, 270, 315, 360):
        rad = angle * 3.14159265 / 180
        x1 = cx + (r * 0.68) * -1 * __import__("math").cos(rad)
        y1 = cy + (r * 0.68) * -1 * __import__("math").sin(rad)
        x2 = cx + (r * 0.86) * -1 * __import__("math").cos(rad)
        y2 = cy + (r * 0.86) * -1 * __import__("math").sin(rad)
        draw.line([x1, y1, x2, y2], fill=WHITE, width=int(r * 0.07))
    # Aiguille pointant vers 45° (entre les graduations)
    rad = 225 * 3.14159265 / 180  # 225° visuel (baseline 180 = pointe gauche)
    nx = cx + (r * 0.62) * -1 * __import__("math").cos(rad)
    ny = cy + (r * 0.62) * -1 * __import__("math").sin(rad)
    draw.line([cx, cy, nx, ny], fill=WHITE, width=int(r * 0.09))
    # Pivot
    pr = int(r * 0.12)
    draw.ellipse([cx - pr, cy - pr, cx + pr, cy + pr], fill=WHITE)


def draw_car(draw, cx, cy, w):
    """Petite silhouette de voiture vue de profil."""
    h = int(w * 0.55)
    x0, y0 = cx - w // 2, cy - h // 2
    # Carrosserie : rectangle arrondi + pavillon
    draw.rounded_rectangle(
        [x0, y0 + int(h * 0.35), x0 + w, y0 + h],
        radius=int(h * 0.28), fill=WHITE,
    )
    draw.rounded_rectangle(
        [x0 + int(w * 0.22), y0 + int(h * 0.02), x0 + int(w * 0.78), y0 + int(h * 0.55)],
        radius=int(h * 0.18), fill=WHITE,
    )
    # Fenêtre (découpe en bleu)
    fw = int(w * 0.42)
    fx = x0 + (w - fw) // 2
    fy = y0 + int(h * 0.10)
    draw.rounded_rectangle(
        [fx, fy, fx + fw, fy + int(h * 0.30)],
        radius=int(h * 0.10), fill=BLUE,
    )
    # Roues (découpées en bleu)
    wr = int(w * 0.13)
    for wx in (x0 + int(w * 0.22), x0 + int(w * 0.78)):
        draw.ellipse([wx - wr, y0 + h - wr, wx + wr, y0 + h + wr], fill=BLUE)


def make_icon(maskable=False):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        # Fond plein carré (zone masquable : contenu dans les 80% centraux)
        d.rectangle([0, 0, S, S], fill=BLUE)
        inner = S * 0.62
        draw_gauge(d, S // 2, int(S * 0.44), int(inner * 0.40))
        draw_car(d, S // 2, int(S * 0.76), int(inner * 0.55))
    else:
        rounded_square(d, S, int(S * 0.22), BLUE)
        draw_gauge(d, S // 2, int(S * 0.44), int(S * 0.30))
        draw_car(d, S // 2, int(S * 0.76), int(S * 0.42))
    return img


base = make_icon()
maskable = make_icon(maskable=True)

base.resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, "icon-512.png"))
base.resize((192, 192), Image.LANCZOS).save(os.path.join(OUT, "icon-192.png"))
base.resize((180, 180), Image.LANCZOS).save(os.path.join(OUT, "apple-touch-icon.png"))
maskable.resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, "maskable-512.png"))
base.resize((32, 32), Image.LANCZOS).save(os.path.join(OUT, "favicon-32.png"))
print("Icons written to", OUT)
