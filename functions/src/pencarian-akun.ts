import type { Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

export async function cariAkunImpor(db: Firestore, identity: { uid: string; email?: string; verified: boolean } | undefined, input: unknown) {
  if (!identity?.verified || !identity.email) throw new HttpsError('permission-denied', 'Verifikasi email Aslab diperlukan.');
  const data = input as { classId?: unknown; role?: unknown; identifiers?: unknown } | null;
  if (!data || Object.keys(data).some(k => !['classId','role','identifiers'].includes(k)) || typeof data.classId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(data.classId) || !['praktikan','asprak'].includes(String(data.role)) || !Array.isArray(data.identifiers) || data.identifiers.length < 1 || data.identifiers.length > 50)
    throw new HttpsError('invalid-argument', 'Pencarian membutuhkan Lab, role dan 1–50 identifier tepat.');
  const identifiers = data.identifiers.map((item: unknown) => {
    const v = item as { email?: unknown; code?: unknown } | null;
    if (!v || typeof v !== 'object' || Object.keys(v).some(k => !['email','code'].includes(k)) || [v.email,v.code].some(x => x !== undefined && (typeof x !== 'string' || x.length > 120))) throw new HttpsError('invalid-argument','Identifier tidak valid.');
    const email = String(v.email ?? '').trim().toLowerCase(), code = String(v.code ?? '').trim();
    if (!email && !code) throw new HttpsError('invalid-argument','Pencarian kosong tidak diizinkan.');
    return { email,code };
  });
  // Authorization and exact reads share a transaction, including ownership/whitelist revocation.
  return db.runTransaction(async tx => {
    const email = identity.email!.toLowerCase();
    const [profile,staff,lab] = await Promise.all([tx.get(db.doc(`users/${identity.uid}`)),tx.get(db.doc(`staf_terdaftar/${email}`)),tx.get(db.doc(`classes/${data.classId}`))]);
    if (profile.data()?.role !== 'aslab' || staff.data()?.role !== 'aslab' || (staff.data()?.email !== undefined && staff.data()?.email !== email) || lab.data()?.aslabUid !== identity.uid) throw new HttpsError('permission-denied','Hanya Aslab pemilik Lab dapat mencari akun.');
    const results = await Promise.all(identifiers.map(async id => {
      const snap = await tx.get(db.collection('users').where(id.email ? 'email' : 'nimOrCode','==',id.email || id.code).limit(2));
      const matches = snap.docs.filter(doc => { const u=doc.data();return u.role === data.role && (!id.email || u.email === id.email) && (!id.code || u.nimOrCode === id.code); });
      if (matches.length !== 1) return null;
      const doc = matches[0], u = doc.data();
      return { uid:doc.id,role:u.role as 'praktikan'|'asprak',name:String(u.name ?? ''),email:String(u.email ?? ''),nimOrCode:String(u.nimOrCode ?? '') };
    }));
    return results;
  });
}
