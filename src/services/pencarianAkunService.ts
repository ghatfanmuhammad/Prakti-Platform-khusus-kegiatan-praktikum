import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from './firebase';
import type { AkunPenggunaRingkas } from '../features/impor/pencocokan';
export async function cariAkunUntukImpor(classId: string, role: 'praktikan'|'asprak', identifiers: { email?: string; code?: string }[]): Promise<AkunPenggunaRingkas[]> {
  const hasil: AkunPenggunaRingkas[] = [];
  const valid = identifiers.filter(i=>i.email?.trim() || i.code?.trim());
  for(let i=0;i<valid.length;i+=50) {
    const response = await httpsCallable<unknown,(AkunPenggunaRingkas|null)[]>(getFunctions(app),'cariAkunImpor')({classId,role,identifiers:valid.slice(i,i+50)});
    hasil.push(...response.data.filter((u):u is AkunPenggunaRingkas=>u !== null));
  }
  return [...new Map(hasil.map(u=>[u.uid,u])).values()];
}
