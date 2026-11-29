import { useMemo, useState } from 'react';
import { collection, query, where } from 'firebase/firestore';
import { useLiveCollection } from '../data-praktikum/hooks';
import { db } from '../../services/firebase';
import type { Denda } from './kontrak';

/** Read-only: all amounts and status transitions belong to Admin SDK. */
export function useDenda(praktikanId: string | undefined, enabled: boolean, retry: number) {
  const [attempt, retryLocal] = useState(0);
  const source = useMemo(() => enabled && praktikanId ? query(collection(db, 'denda'), where('praktikanId', '==', praktikanId)) : null, [praktikanId, enabled]);
  const result = useLiveCollection<Denda>(source, retry + attempt);
  return { ...result, retry: () => retryLocal(n => n + 1) };
}
