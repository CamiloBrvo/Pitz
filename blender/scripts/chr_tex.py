"""Textures procédurales des personnages : tout est calculé (aucune photo). Tableaux numpy, ligne 0 = bas de l'image (repère UV)."""
import numpy as np, bpy, os
from env_lib import TMP, lin, sstep
rng0 = np.random.default_rng(755)

# ---------- bruit ----------
def _h(x, y, z, s):
    n = (x * 374761393 + y * 668265263 + z * 1274126177 + s * 974634777) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1103515245) & 0xffffffff; return ((n ^ (n >> 16)) & 0xffff).astype(np.float32) / 65535
def vnoise(P, f, seed=0):
    """bruit de valeur 3D, 0..1"""
    Q = P * f + 1000; I = np.floor(Q).astype(np.int64); t = (Q - I).astype(np.float32); t = t * t * (3 - 2 * t); r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): r = r + _h(I[:, 0] + a, I[:, 1] + b, I[:, 2] + c, seed) * (t[:, 0] if a else 1 - t[:, 0]) * (t[:, 1] if b else 1 - t[:, 1]) * (t[:, 2] if c else 1 - t[:, 2])
    return r
def fbm(P, f, o=3, seed=0):
    r = 0; a = 1; s = 0
    for i in range(o): r = r + a * vnoise(P, f * 2 ** i, seed + i * 17); s += a; a *= .5
    return r / s
def band(h, w, lo, hi, seed=0, ani=(1, 1)):
    """bruit 2D raccordable, bande de fréquences lo..hi (cycles par image en x) ; ani = étirement. Moyenne 0, écart type 1."""
    r = np.random.default_rng(seed); n = np.fft.rfft2(r.standard_normal((h, w))); fy = np.fft.fftfreq(h)[:, None] * w * ani[1]; fx = np.fft.rfftfreq(w)[None] * w * ani[0]; f = np.hypot(fx, fy)
    m = np.exp(-(f / hi) ** 2) * (1 - np.exp(-(f / max(lo, 1e-3)) ** 2)); x = np.fft.irfft2(n * m, (h, w)); return ((x - x.mean()) / (x.std() + 1e-9)).astype(np.float32)
def mix(a, b, t):
    t = np.asarray(t, np.float32); t = t[..., None] if np.ndim(a) > np.ndim(t) or np.ndim(b) > np.ndim(t) else t; return a * (1 - t) + b * t
def blur(a, r):
    if r <= 0: return a
    for ax in (0, 1):
        k = np.exp(-.5 * (np.arange(-int(3 * r) - 1, int(3 * r) + 2) / r) ** 2); k /= k.sum(); p = len(k) // 2
        a = sum(w * np.roll(a, i - p, ax) for i, w in enumerate(k))
    return a
def normal_from(h, sx, sy=None, wrap=False):
    """h en mètres ; sx = pixels par mètre (scalaire ou carte)."""
    sy = sx if sy is None else sy; gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5 * sx; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5 * sy
    n = np.stack([-gx, -gy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); return n * .5 + .5
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-8) ** (1 / 2.4) - .055)
def image(name, A, data=False, alpha=None):
    """A linéaire si couleur. Écrit un PNG dans TMP et renvoie l'image Blender."""
    h, w = A.shape[:2]; P = np.ones((h, w, 4), np.float32); P[..., :3] = np.clip(A if data else srgb(A), 0, 1)
    if alpha is not None: P[..., 3] = np.clip(alpha, 0, 1)
    old = bpy.data.images.get(name)
    if old: bpy.data.images.remove(old)
    im = bpy.data.images.new(name, w, h, alpha=alpha is not None); im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; im.alpha_mode = 'CHANNEL_PACKED' if alpha is not None else 'NONE'
    im.pixels.foreach_set(P.ravel()); im.filepath_raw = f'{TMP}/{name}.png'; im.file_format = 'PNG'; im.save(); return im
def pixels(im): P = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(P); return P.reshape(im.size[1], im.size[0], 4)
def shrink(A, k): h, w = A.shape[:2]; return A.reshape(h // k, k, w // k, k, *A.shape[2:]).mean((1, 3))

# ---------- dépliage -> positions ----------
class Raster:
    """Pour chaque pixel : triangle et coordonnées barycentriques."""
    def __init__(s, N, tri, uv):
        """tri (T,3) indices de sommets ; uv (T,3,2)."""
        s.N = N; T = np.full((N, N), -1, np.int32); B = np.zeros((N, N, 3), np.float32); Q = uv * N - .5
        lo = np.maximum(np.floor(Q.min(1)).astype(int), 0); hi = np.minimum(np.ceil(Q.max(1)).astype(int), N - 1)
        for i in range(len(tri)):
            x0, y0 = lo[i]; x1, y1 = hi[i]
            if x1 < x0 or y1 < y0: continue
            a, b, c = Q[i]; d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(d) < 1e-12: continue
            X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); u = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d; v = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d; w = 1 - u - v
            m = (u >= -.02) & (v >= -.02) & (w >= -.02)
            T[y0:y1 + 1, x0:x1 + 1][m] = i; B[y0:y1 + 1, x0:x1 + 1][m] = np.stack([u, v, w], -1)[m]
        s.m = T >= 0; s.t = tri[T[s.m]]; s.b = B[s.m]; s.T = T[s.m]
        # agrandissement : pixel voisin le plus proche
        idx = np.full((N, N), -1, np.int64); idx[s.m] = np.arange(s.m.sum())
        for _ in range(12):
            for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
                r = np.roll(idx, sh, ax); k = (idx < 0) & (r >= 0); idx[k] = r[k]
        s.idx = idx
        e = uv[:, 1] - uv[:, 0]; s.uvlen = np.linalg.norm(e, axis=1)
    def at(s, A): A = np.asarray(A, np.float32); return (A[s.t[:, 0]].T * s.b[:, 0] + A[s.t[:, 1]].T * s.b[:, 1] + A[s.t[:, 2]].T * s.b[:, 2]).T
    def full(s, a, bg=0.):
        """liste de pixels -> image avec marge."""
        a = np.asarray(a, np.float32); o = np.empty((s.N, s.N) + a.shape[1:], np.float32); o[...] = bg; k = s.idx >= 0; o[k] = a[s.idx[k]]; return o
