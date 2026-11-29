import { useMemo } from 'react';
import { collection, query, where } from 'firebase/firestore';
import { useLiveCollection, useScopedCollection } from '../data-praktikum/hooks';
import type { Denda } from '../pembayaran/kontrak';
import type { RiwayatPindah } from '../data-praktikum/models';
import { db } from '../../services/firebase';

export function useDashboard(uid: string | undefined, classIds: string[], retry: number) {
  const key = [...new Set(classIds)].sort().join(',');
  const denda = useScopedCollection<Denda>('denda', key, !!uid, retry);
  const source = useMemo(()=>uid ? query(collection(db,'riwayatPindah'),where('olehUid','==',uid)) : null,[uid]);
  const pindah = useLiveCollection<RiwayatPindah & { id:string }>(source,retry);
  return { denda,pindah };
}
