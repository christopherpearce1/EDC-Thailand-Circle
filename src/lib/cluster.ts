export const GENRES = ["House", "Tech House", "Techno", "Melodic Techno", "Trance", "Big Room", "Progressive", "Dubstep", "Riddim", "Bass House", "Drum & Bass", "Hardstyle", "Hard Techno", "Trap", "Future Bass", "Afro House", "Pop/Dance", "Other"] as const;

export interface ArtistTags { name: string; genre_tags: string[]; energy: number | null; bpm_range: string | null }

export function artistVector(a: ArtistTags): number[] {
  const v = GENRES.map((g) => (a.genre_tags.includes(g) ? 1 : 0)) as number[];
  v.push(((a.energy ?? 3) - 1) / 4);
  const bpm = parseInt((a.bpm_range ?? "").split(/[-–]/)[0] || "125", 10);
  v.push(Math.max(0, Math.min(1, (bpm - 100) / 80)));
  return v;
}

const dist2 = (a: number[], b: number[]) => a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0);
export const cosine = (a: number[], b: number[]) => {
  const d = a.reduce((s, x, i) => s + x * b[i], 0);
  const n = Math.sqrt(a.reduce((s, x) => s + x * x, 0) * b.reduce((s, x) => s + x * x, 0));
  return n ? d / n : 0;
};

/** Deterministic weighted 2-means. Returns cluster index (0|1) per artist name. */
export function twoMeans(items: { name: string; vec: number[]; weight: number }[]): Map<string, 0 | 1> {
  const out = new Map<string, 0 | 1>();
  if (items.length === 0) return out;
  const sorted = [...items].sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
  let c0 = sorted[0].vec;
  let far = sorted[0], fd = -1;
  for (const it of sorted) { const d = dist2(it.vec, c0); if (d > fd) { fd = d; far = it; } }
  let c1 = far.vec;
  for (let iter = 0; iter < 25; iter++) {
    for (const it of sorted) out.set(it.name, dist2(it.vec, c0) <= dist2(it.vec, c1) ? 0 : 1);
    const mean = (k: 0 | 1, prev: number[]) => {
      const m = sorted.filter((it) => out.get(it.name) === k);
      const w = m.reduce((s, it) => s + it.weight, 0);
      if (!w) return prev;
      return prev.map((_, i) => m.reduce((s, it) => s + it.vec[i] * it.weight, 0) / w);
    };
    const n0 = mean(0, c0), n1 = mean(1, c1);
    if (dist2(n0, c0) + dist2(n1, c1) < 1e-9) break;
    c0 = n0; c1 = n1;
  }
  // Make sure both clusters are non-empty when there are 2+ artists.
  if (sorted.length > 1 && [...out.values()].every((v) => v === 0)) out.set(far.name, 1);
  return out;
}
