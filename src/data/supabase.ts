import { createClient } from '@supabase/supabase-js';

const rawUrl = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
const key = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '').trim().replace(/^["']|["']$/g, '');

/** Terima "https://xxx.supabase.co", "xxx.supabase.co", atau project ref "xxx". */
function normalizeUrl(u: string): string | null {
  if (!u) return null;
  let v = u;
  if (/^[a-z0-9]{15,30}$/i.test(v)) v = `https://${v}.supabase.co`;      // hanya project ref
  else if (!/^https?:\/\//i.test(v)) v = `https://${v}`;                  // tanpa skema
  v = v.replace(/\/(rest|auth)\/v1.*$/i, '');                              // terlanjur menempel /rest/v1
  try { const p = new URL(v); return `${p.protocol}//${p.host}`; } catch { return null; }
}

const url = normalizeUrl(rawUrl);
export const configured = !!url && !!key;
export const configProblem = !rawUrl || !key ? 'VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY belum diisi' : !url ? `VITE_SUPABASE_URL tidak valid: "${rawUrl}"` : '';

export const supabase = createClient(url ?? 'http://localhost', key || 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storage: typeof localStorage !== 'undefined' ? localStorage : undefined },
});

/** Ambil semua baris (melewati batas 1.000 baris PostgREST). */
export async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, page = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await build(from, from + page - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < page) break;
  }
  return out;
}

export function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}
