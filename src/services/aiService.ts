/**
 * Integrasi API model AI untuk klasifikasi alasan izin (Sprint 2 kebutuhan 6).
 *
 * Hasil AI hanya INFORMASI PENDUKUNG bagi asisten. Hasil ini tidak pernah dipakai
 * untuk menerima atau menolak izin secara otomatis.
 *
 * Konfigurasi opsional di file `.env.local`:
 *   EXPO_PUBLIC_AI_API_URL  = endpoint model, "mock" untuk uji coba, atau kosong untuk klasifikasi di perangkat
 *   EXPO_PUBLIC_AI_API_KEY  = token (opsional, dikirim sebagai Bearer)
 *
 * Jika `EXPO_PUBLIC_AI_API_URL` tidak diisi, klasifikasi dijalankan langsung di perangkat
 * memakai model skor unigram+bigram bahasa Indonesia sehingga fitur tetap berjalan tanpa server.
 *
 * Bawaan API eksternal: Hugging Face Inference (zero-shot classification), mis.
 *   https://router.huggingface.co/hf-inference/models/MoritzLaurer/mDeBERTa-v3-base-mnli-xnli
 * Token Hugging Face (hf_...) perlu izin "Make calls to Inference Providers".
 */

const AI_API_URL = process.env.EXPO_PUBLIC_AI_API_URL ?? '';
const AI_API_KEY = process.env.EXPO_PUBLIC_AI_API_KEY ?? '';

/** Endpoint Hugging Face memakai format zero-shot (teks + daftar kategori). */
const PAKAI_HUGGING_FACE = /(^|\.)huggingface\.co\//i.test(AI_API_URL.replace(/^https?:\/\//i, ''));

/** Batas waktu menunggu respons AI sebelum dianggap gagal (model HF bisa lambat saat "bangun"). */
const TIMEOUT_MS = 15_000;

/** Kategori alasan izin yang dipilih model (dipakai juga oleh mode uji coba). */
export const KATEGORI_IZIN = ['Sakit', 'Keluarga', 'Akademik', 'Transportasi', 'Lainnya'] as const;

export interface HasilKlasifikasi {
  kategori: string;
  /** Tingkat keyakinan 0..1, null bila API tidak mengirimkannya. */
  confidence: number | null;
}

export type KodeErrorAI =
  | 'belum-dikonfigurasi'
  | 'timeout'
  | 'jaringan'
  | 'server'
  | 'respons-tidak-valid';

export class AiError extends Error {
  constructor(public kode: KodeErrorAI, message: string) {
    super(message);
  }
}

/** Pesan ramah pengguna untuk tiap jenis kegagalan AI. */
export function formatAiError(err: unknown): string {
  const kode = (err as AiError | undefined)?.kode;
  switch (kode) {
    case 'belum-dikonfigurasi':
      return 'Layanan AI belum dikonfigurasi.';
    case 'timeout':
      return 'Layanan AI tidak merespons.';
    case 'jaringan':
      return 'Gagal terhubung ke layanan AI.';
    case 'server':
      return 'Layanan AI sedang bermasalah.';
    case 'respons-tidak-valid':
      return 'Respons layanan AI tidak dapat dibaca.';
    default:
      return 'Klasifikasi AI gagal.';
  }
}

/**
 * Body request ke API.
 * - Hugging Face zero-shot: { inputs, parameters: { candidate_labels, ... } }
 * - Endpoint lain: { text }
 */
export function buatBodyRequest(alasan: string, huggingFace = PAKAI_HUGGING_FACE): unknown {
  if (huggingFace) {
    return {
      inputs: alasan,
      parameters: {
        candidate_labels: [...KATEGORI_IZIN],
        hypothesis_template: 'Alasan izin ini termasuk kategori {}.',
        multi_label: false,
      },
    };
  }
  return { text: alasan };
}

/**
 * Membaca hasil dari berbagai bentuk respons yang umum, misalnya:
 *   { "label": "Sakit", "confidence": 0.92 }
 *   { "kategori": "Sakit", "score": 92 }
 *   { "data": { "prediction": "Sakit", "probability": 0.9 } }
 *   [{ "label": "Sakit", "score": 0.9 }, { "label": "Lainnya", "score": 0.1 }]   (gaya Hugging Face)
 *   [[{ "label": "Sakit", "score": 0.9 }]]
 *   { "sequence": "...", "labels": ["Sakit", ...], "scores": [0.9, ...] }  (zero-shot HF lama)
 */
export function bacaHasilKlasifikasi(json: unknown): HasilKlasifikasi {
  let x: any = json;
  if (x && !Array.isArray(x) && typeof x === 'object') {
    x = x.data ?? x.result ?? x.hasil ?? x.output ?? x;
  }
  // Bentuk { labels: [...], scores: [...] } → ubah menjadi daftar kandidat
  if (x && !Array.isArray(x) && Array.isArray(x.labels)) {
    const scores: unknown[] = Array.isArray(x.scores) ? x.scores : [];
    x = x.labels.map((label: unknown, i: number) => ({ label, score: scores[i] }));
  }
  while (Array.isArray(x) && Array.isArray(x[0])) x = x[0];
  if (Array.isArray(x)) {
    // Ambil kandidat dengan skor tertinggi
    x = [...x].sort((a, b) => ambilSkor(b) - ambilSkor(a))[0];
  }

  const kategori =
    x?.kategori ?? x?.category ?? x?.label ?? x?.prediction ?? x?.predicted_label ?? x?.class;
  if (typeof kategori !== 'string' || kategori.trim() === '') {
    throw new AiError('respons-tidak-valid', 'Respons AI tidak berisi kategori.');
  }

  const skor = ambilSkor(x);
  return {
    kategori: kategori.trim(),
    confidence: Number.isFinite(skor) && skor >= 0 ? normalisasi(skor) : null,
  };
}

function ambilSkor(x: any): number {
  const v = x?.confidence ?? x?.score ?? x?.probability ?? x?.prob;
  return typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
}

/** Sebagian API mengirim persen (0..100); simpan selalu dalam 0..1. */
function normalisasi(skor: number): number {
  const nilai = skor > 1 ? skor / 100 : skor;
  return Math.min(1, Math.max(0, nilai));
}

const ALIAS_LOKAL: Record<string, string> = {
  abis: 'habis',
  rs: 'rumah sakit',
  rsud: 'rumah sakit',
  dr: 'dokter',
  ortu: 'orang tua',
  klg: 'keluarga',
  nyokap: 'ibu',
  bokap: 'ayah',
  kp: 'kerja praktik',
  ta: 'tugas akhir',
  laka: 'kecelakaan',
  tipes: 'tifus',
  ga: 'tidak',
  gk: 'tidak',
  nggak: 'tidak',
  gak: 'tidak',
  tdk: 'tidak',
  yg: 'yang',
  dg: 'dengan',
  dgn: 'dengan',
  krn: 'karena',
  karna: 'karena',
  sm: 'sama',
  utk: 'untuk',
};

const BOBOT_KATEGORI: Record<Exclude<(typeof KATEGORI_IZIN)[number], 'Lainnya'>, Record<string, number>> = {
  Sakit: {
    sakit: 2.0,
    demam: 2.1,
    dokter: 2.1,
    'rumah sakit': 2.5,
    'rawat inap': 2.6,
    'rawat jalan': 2.3,
    'surat dokter': 2.5,
    'dari dokter': 2.2,
    'ke dokter': 2.2,
    'periksa dokter': 2.4,
    'sakit perut': 2.4,
    'sakit kepala': 2.4,
    'sakit gigi': 2.4,
    'bed rest': 2.4,
    bedrest: 2.3,
    klinik: 1.9,
    puskesmas: 2.0,
    igd: 2.2,
    ugd: 2.2,
    opname: 2.3,
    infus: 2.1,
    obat: 1.5,
    resep: 1.6,
    flu: 1.9,
    batuk: 1.7,
    pilek: 1.8,
    pusing: 1.8,
    mual: 1.9,
    muntah: 2.0,
    diare: 2.1,
    tifus: 2.3,
    dbd: 2.3,
    covid: 2.3,
    cedera: 1.9,
    keseleo: 2.0,
    migrain: 2.1,
    maag: 2.0,
    asma: 2.1,
    operasi: 2.1,
    kontrol: 1.5,
    periksa: 1.4,
    berobat: 2.0,
    terapi: 1.6,
    radang: 2.0,
    infeksi: 2.0,
    alergi: 1.8,
    pingsan: 2.1,
    lemas: 1.7,
    meriang: 2.0,
    panas: 1.3,
    istirahat: 1.1,
    kesehatan: 1.5,
    medis: 1.8,
  },
  Keluarga: {
    keluarga: 2.0,
    'orang tua': 2.4,
    'acara keluarga': 2.6,
    'urusan keluarga': 2.5,
    'keluarga meninggal': 2.8,
    'meninggal dunia': 2.8,
    'duka cita': 2.7,
    'berita duka': 2.7,
    'pulang kampung': 2.2,
    'keluarga sakit': 2.3,
    orangtua: 2.2,
    ayah: 1.9,
    bapak: 1.8,
    ibu: 1.9,
    mama: 1.9,
    papa: 1.9,
    mamah: 1.9,
    papah: 1.9,
    nenek: 2.1,
    kakek: 2.1,
    kakak: 1.8,
    adik: 1.8,
    saudara: 1.9,
    paman: 2.0,
    bibi: 2.0,
    keponakan: 2.0,
    meninggal: 2.5,
    wafat: 2.5,
    duka: 2.3,
    takziah: 2.4,
    melayat: 2.4,
    pemakaman: 2.4,
    tahlilan: 2.2,
    pernikahan: 2.3,
    nikah: 2.3,
    lamaran: 2.0,
    khitanan: 2.2,
    syukuran: 1.8,
    hajatan: 2.0,
    mudik: 2.0,
    mengantar: 1.3,
    menjemput: 1.3,
    menjenguk: 1.8,
    melahirkan: 2.3,
    lahiran: 2.3,
  },
  Akademik: {
    lomba: 2.2,
    kompetisi: 2.2,
    olimpiade: 2.3,
    hackathon: 2.3,
    seminar: 2.1,
    webinar: 2.0,
    konferensi: 2.2,
    simposium: 2.2,
    workshop: 1.9,
    pelatihan: 1.8,
    ujian: 2.2,
    uts: 2.3,
    uas: 2.3,
    kuis: 1.9,
    remedial: 2.1,
    remidi: 2.1,
    sidang: 2.1,
    sempro: 2.3,
    semhas: 2.3,
    skripsi: 2.2,
    bimbingan: 2.0,
    dosen: 1.9,
    kuliah: 1.8,
    matkul: 2.0,
    delegasi: 2.2,
    perwakilan: 1.8,
    kampus: 1.7,
    fakultas: 1.9,
    jurusan: 1.8,
    prodi: 1.9,
    himpunan: 1.8,
    bem: 1.9,
    organisasi: 1.6,
    kepanitiaan: 1.8,
    panitia: 1.7,
    magang: 2.1,
    kkn: 2.2,
    riset: 2.0,
    penelitian: 2.0,
    wawancara: 1.8,
    interview: 1.8,
    beasiswa: 2.1,
    asistensi: 1.8,
    bentrok: 1.9,
    'tugas kampus': 2.5,
    'kerja praktik': 2.5,
    'tugas akhir': 2.5,
    'ujian susulan': 2.5,
    'jadwal bentrok': 2.4,
    'bentrok kuliah': 2.5,
    'bimbingan skripsi': 2.5,
    'sidang skripsi': 2.5,
    'kegiatan kampus': 2.3,
    'surat tugas': 2.2,
  },
  Transportasi: {
    macet: 2.2,
    banjir: 2.2,
    kendaraan: 2.1,
    motor: 1.9,
    mobil: 1.8,
    ban: 1.8,
    bocor: 1.9,
    kempes: 2.0,
    mogok: 2.4,
    rusak: 1.6,
    bengkel: 2.2,
    kecelakaan: 2.4,
    tabrakan: 2.4,
    terjatuh: 1.8,
    ojek: 1.9,
    ojol: 2.0,
    grab: 1.8,
    gojek: 1.8,
    angkot: 2.1,
    bus: 1.9,
    kereta: 2.1,
    krl: 2.2,
    mrt: 2.1,
    pesawat: 2.1,
    delay: 1.9,
    hujan: 1.5,
    deras: 1.5,
    bensin: 1.9,
    servis: 1.7,
    rantai: 1.8,
    'ban bocor': 2.6,
    'motor mogok': 2.7,
    'mobil mogok': 2.7,
    'kehabisan bensin': 2.5,
    'rantai putus': 2.5,
    'tengah jalan': 2.1,
    'di jalan': 1.7,
    'terjebak macet': 2.6,
    'terjebak banjir': 2.6,
    'hujan deras': 2.2,
    'transportasi umum': 2.4,
    'kendala perjalanan': 2.3,
    'ketinggalan kereta': 2.5,
  },
};

function normalisasiTokenAlasan(alasan: string): string[] {
  const bersih = alasan
    .toLowerCase()
    .replace(/([a-z])\1{2,}/g, '$1$1')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();
  if (!bersih) return [];
  const hasil: string[] = [];
  for (const kata of bersih.split(/\s+/)) {
    const pengganti = ALIAS_LOKAL[kata] ?? kata;
    for (const bagian of pengganti.split(' ')) {
      if (bagian) hasil.push(bagian);
    }
  }
  return hasil;
}

/**
 * Klasifikasi alasan izin langsung di perangkat memakai skor bobot unigram+bigram
 * bahasa Indonesia + softmax. Dipakai saat `EXPO_PUBLIC_AI_API_URL` tidak diisi.
 */
export function klasifikasiLokal(alasan: string): HasilKlasifikasi {
  const kata = normalisasiTokenAlasan(alasan);
  const gram = new Map<string, number>();
  for (let i = 0; i < kata.length; i++) {
    gram.set(kata[i], (gram.get(kata[i]) ?? 0) + 1);
    if (i > 0) {
      const bi = `${kata[i - 1]} ${kata[i]}`;
      gram.set(bi, (gram.get(bi) ?? 0) + 1);
    }
  }

  const kategoriUtama = ['Sakit', 'Keluarga', 'Akademik', 'Transportasi'] as const;
  const skorUtama = kategoriUtama.map((kat) => {
    const tabel = BOBOT_KATEGORI[kat];
    let total = 0;
    for (const [fitur, jumlah] of gram) {
      const bobot = tabel[fitur];
      if (bobot) total += bobot * (1 + 0.35 * Math.log(jumlah));
    }
    return total;
  });

  if (Math.max(...skorUtama) <= 0) {
    return { kategori: 'Lainnya', confidence: 0.45 };
  }

  const semuaSkor = [...skorUtama, 0.45];
  const temp = 1.1;
  const maks = Math.max(...semuaSkor);
  const exp = semuaSkor.map((s) => Math.exp((s - maks) / temp));
  const jumlahExp = exp.reduce((a, b) => a + b, 0);
  const indeksTerbaik = semuaSkor.indexOf(maks);
  const kategori = indeksTerbaik < kategoriUtama.length ? kategoriUtama[indeksTerbaik] : 'Lainnya';
  const confidence = Math.min(0.96, Math.max(0.4, Math.round((exp[indeksTerbaik] / jumlahExp) * 100) / 100));
  return { kategori, confidence };
}

/**
 * MODE UJI COBA (EXPO_PUBLIC_AI_API_URL=mock).
 * Ketik kata "gagalai" di alasan untuk mensimulasikan layanan AI yang tidak merespons.
 */
async function klasifikasiMock(alasan: string): Promise<HasilKlasifikasi> {
  await new Promise((r) => setTimeout(r, 800)); // tiru jeda jaringan
  if (alasan.toLowerCase().includes('gagalai')) {
    throw new AiError('timeout', 'Simulasi: layanan AI tidak merespons.');
  }
  return klasifikasiLokal(alasan);
}

/**
 * Mengirim alasan izin ke API AI (bila dikonfigurasi) atau mengklasifikasikan di perangkat.
 * Melempar AiError bila layanan eksternal gagal; pemanggil wajib menangani agar izin tetap bisa diajukan.
 */
export async function klasifikasiAlasan(alasan: string): Promise<HasilKlasifikasi> {
  const url = AI_API_URL.trim();
  if (url.toLowerCase() === 'mock') {
    return klasifikasiMock(alasan);
  }
  if (!url) {
    return klasifikasiLokal(alasan);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(AI_API_KEY ? { Authorization: `Bearer ${AI_API_KEY}` } : {}),
      },
      body: JSON.stringify(buatBodyRequest(alasan)),
      signal: controller.signal,
    });
  } catch (err) {
    const aborted = (err as Error | undefined)?.name === 'AbortError';
    throw new AiError(aborted ? 'timeout' : 'jaringan', (err as Error)?.message ?? 'fetch gagal');
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    throw new AiError('server', `API AI merespons HTTP ${res.status}`);
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new AiError('respons-tidak-valid', 'Respons AI bukan JSON.');
  }
  return bacaHasilKlasifikasi(json);
}
