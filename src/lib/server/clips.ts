// Finds a preview clip that really belongs to the festival artist.
// Exact-name artist match only, electronic genre preferred, never "first search hit".

export interface Clip { preview_url: string; preview_track: string; preview_source: string; cover_url: string | null }

// Names on the EDC lineup that are acts, aliases or set labels rather than a searchable artist.
const ALIASES: Record<string, string[]> = {
  "Worship": ["Sub Focus", "Dimension", "Culture Shock", "1991"],
  "Wujackers": ["Wukong", "Bassjackers"],
  "Leveltronics (Subtronics B2B Level Up)": ["Subtronics", "Level Up"],
  "Space 92 x Popof: Turbulences": ["Space 92", "Popof"],
  "Siren (TH)": [],
};

export function searchNames(name: string): string[] {
  if (ALIASES[name]) return ALIASES[name];
  const base = name.replace(/\s*\((?:[^)]*set[^)]*)\)\s*$/i, "").trim();
  const parts = base.split(/\s+(?:B2B|b2b|x|vs\.?)\s+/).map((s) => s.trim()).filter(Boolean);
  return [...new Set(parts.length > 1 ? parts : [base])];
}

const norm = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ø/gi, "o").toLowerCase().replace(/[^a-z0-9ก-๙]/g, "");
const ELECTRONIC = /electro|dance|techno|house|trance|drum|bass|dubstep|edm|hardstyle|hard dance|club|électro/i;
const get = async (url: string) => { const r = await fetch(url, { signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error(`${r.status}`); return r.json(); };

interface DzArtist { id: number; name: string; nb_fan?: number; picture_medium?: string }
interface DzTrack { id: number; title: string; preview?: string; album?: { id: number; cover_medium?: string }; artist?: { id: number; name: string } }

async function deezer(name: string): Promise<Clip | null> {
  const found: DzArtist[] = (await get(`https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=25`)).data ?? [];
  const exact = found.filter((a) => norm(a.name) === norm(name)).sort((a, b) => (b.nb_fan ?? 0) - (a.nb_fan ?? 0)).slice(0, 3);
  for (const a of exact) {
    const all: DzTrack[] = ((await get(`https://api.deezer.com/artist/${a.id}/top?limit=25`)).data ?? []).filter((t: DzTrack) => t.preview);
    // Their own tracks first: a top track can be a remix or feature where someone else is the lead artist.
    const own = all.filter((t) => t.artist?.id === a.id);
    const top = own.length ? own : all;
    if (!top.length) continue;
    const albumIds = [...new Set(top.slice(0, 4).map((t) => t.album?.id).filter(Boolean))].slice(0, 3);
    const albums = await Promise.all(albumIds.map((id) => get(`https://api.deezer.com/album/${id}`).catch(() => null)));
    const genres: string = albums.flatMap((al) => (al?.genres?.data ?? []).map((g: { name: string }) => g.name)).join(" ");
    // Same name, different musician: only accept when the catalogue looks electronic,
    // or when it's the sole artist with this exact name and Deezer gives no genre at all.
    if (!ELECTRONIC.test(genres) && !(exact.length === 1 && (a.nb_fan ?? 0) >= 1000 && !genres)) continue;
    const t = top[0];
    return { preview_url: t.preview!, preview_track: `${t.title} — ${t.artist?.name ?? a.name}`, preview_source: `deezer:${t.id}`, cover_url: a.picture_medium ?? t.album?.cover_medium ?? null };
  }
  return null;
}

async function itunes(name: string): Promise<Clip | null> {
  const j = await get(`https://itunes.apple.com/search?term=${encodeURIComponent(name)}&entity=song&attribute=artistTerm&limit=25`);
  const hit = (j.results ?? []).find((t: { previewUrl?: string; artistName?: string; primaryGenreName?: string }) =>
    t.previewUrl && norm(t.artistName ?? "") === norm(name) && ELECTRONIC.test(t.primaryGenreName ?? ""));
  return hit ? { preview_url: hit.previewUrl, preview_track: `${hit.trackName} — ${hit.artistName}`, preview_source: "itunes", cover_url: hit.artworkUrl100 ?? null } : null;
}

export async function findClip(name: string): Promise<Clip | null> {
  for (const n of searchNames(name)) {
    const c = (await deezer(n).catch(() => null)) ?? (await itunes(n).catch(() => null));
    if (c) return c;
  }
  return null;
}

// Deezer links expire after ~15 min; once we know the right track, refreshing it is one call.
export async function refreshDeezer(source: string | null): Promise<string | null> {
  const id = source?.match(/^deezer:(\d+)(?::v)?$/)?.[1];
  if (!id) return null;
  const t = await get(`https://api.deezer.com/track/${id}`).catch(() => null);
  return t?.preview || null;
}
