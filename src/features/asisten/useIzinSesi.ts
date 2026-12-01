import { useEffect, useState } from 'react';
import { subscribeDaftarIzin, formatIzinError, type PengajuanIzin } from '../../services/izinService';

export function useIzinSesi(sesiId: string | undefined, enabled: boolean) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ key: string; attempt: number; data: PengajuanIzin[]; error: string | null }>();
  useEffect(() => {
    if (!sesiId || !enabled) return;
    let active = true;
    const stop = subscribeDaftarIzin([sesiId], ({ daftar }) => {
      if (active) setResult({ key: sesiId, attempt, data: daftar, error: null });
    }, err => { if (active) setResult({ key: sesiId, attempt, data: [], error: formatIzinError(err) }); });
    return () => { active = false; stop(); };
  }, [sesiId, enabled, attempt]);
  const current = enabled && result?.key === sesiId && result?.attempt === attempt ? result : null;
  return { data: current?.data ?? [], loading: enabled && !!sesiId && !current, error: current?.error ?? null, retry: () => retry(n => n + 1) };
}
