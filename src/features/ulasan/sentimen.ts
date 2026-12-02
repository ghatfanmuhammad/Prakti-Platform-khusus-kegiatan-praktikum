/**
 * Klasifikasi sentimen komentar (positif / netral / negatif) yang berjalan sepenuhnya di perangkat.
 *
 * Port TypeScript dari `sentiment.js` (model EDOM, LinearSVC, TF-IDF unigram+bigram).
 * Tidak ada panggilan jaringan. Model dilatih dari komentar evaluasi dosen (bukan praktikum),
 * jadi hasilnya hanya PERKIRAAN pendukung, bukan penilaian pasti.
 * Sumber data latih: https://github.com/samfch/edom-sentiment (lisensi MIT).
 */

export type LabelSentimen = 'negatif' | 'netral' | 'positif';

export interface ModelSentimen {
  schema_version: number;
  status: string;
  algorithm: string;
  labels: string[];
  aliases: Record<string, string>;
  vocabulary: Record<string, number>;
  idf: number[];
  weights: number[][];
  bias: number[];
  preprocessing: string;
}

export type HasilSentimen =
  | { label: LabelSentimen; status: 'predicted'; scores: number[] }
  | { label: null; status: 'empty_input' | 'unknown_vocabulary'; scores: null };

const PREPROCESSING_DIDUKUNG = [
  'ascii_lowercase_words_unigram_bigram_sublinear_tf_l2_v1',
  'unicode_nfkd_ascii_words_unigram_bigram_sublinear_tf_l2_v1',
];

const LABEL_VALID: readonly string[] = ['negatif', 'netral', 'positif'];

const punya = (obj: object, key: string) => Object.prototype.hasOwnProperty.call(obj, key);

export function buatKlasifikasiSentimen(model: ModelSentimen): (teks: string) => HasilSentimen {
  if (model.schema_version !== 1 || !PREPROCESSING_DIDUKUNG.includes(model.preprocessing)) {
    throw new Error('Format model sentimen tidak didukung.');
  }
  if (!model.labels.every((l) => LABEL_VALID.includes(l))) {
    throw new Error('Label model sentimen tidak dikenal.');
  }

  return function klasifikasi(teks: string): HasilSentimen {
    const normal = model.preprocessing.startsWith('unicode_')
      ? teks
          .replace(/<[^>]*>/g, ' ')
          .normalize('NFKD')
          .replace(/[̀-ͯ]/g, '')
          .toLowerCase()
      : teks.toLowerCase();
    const kata = (normal.match(/[a-z0-9]+/g) || []).map((w) =>
      punya(model.aliases, w) ? model.aliases[w] : w,
    );
    const gram = kata.concat(kata.slice(1).map((w, i) => `${kata[i]} ${w}`));

    const hitung = new Map<number, number>();
    for (const g of gram) {
      if (punya(model.vocabulary, g)) {
        const indeks = model.vocabulary[g];
        hitung.set(indeks, (hitung.get(indeks) ?? 0) + 1);
      }
    }
    if (hitung.size === 0) {
      return {
        label: null,
        status: kata.length ? 'unknown_vocabulary' : 'empty_input',
        scores: null,
      };
    }

    const nilai = Array.from(hitung, ([i, n]) => [i, (1 + Math.log(n)) * model.idf[i]] as const);
    const norma = Math.sqrt(nilai.reduce((jumlah, [, v]) => jumlah + v ** 2, 0));
    const skor = model.weights.map((bobot, c) =>
      nilai.reduce((s, [i, v]) => s + (bobot[i] * v) / norma, model.bias[c]),
    );
    const terbaik = skor.indexOf(Math.max(...skor));
    return { label: model.labels[terbaik] as LabelSentimen, status: 'predicted', scores: skor };
  };
}

let klasifikasiBawaan: ((teks: string) => HasilSentimen) | null = null;

/** Klasifikasi memakai model EDOM bawaan aplikasi (dimuat sekali saat pertama dipakai). */
export function prediksiSentimen(teks: string): HasilSentimen {
  if (!klasifikasiBawaan) {
    // require agar JSON ±280 KB baru dimuat saat fitur ulasan dipakai.
    const model = require('./model-edom.json') as ModelSentimen;
    klasifikasiBawaan = buatKlasifikasiSentimen(model);
  }
  return klasifikasiBawaan(teks);
}

export const LABEL_SENTIMEN: Record<LabelSentimen | 'tidak_terbaca', string> = {
  positif: 'Positif',
  netral: 'Netral',
  negatif: 'Negatif',
  tidak_terbaca: 'Tidak dapat dianalisis',
};

export interface RingkasanSentimen {
  positif: number;
  netral: number;
  negatif: number;
  tidak_terbaca: number;
  total: number;
}

/** Menghitung jumlah tiap sentimen dari daftar komentar. */
export function ringkasSentimen(komentar: string[], klasifikasi = prediksiSentimen): RingkasanSentimen {
  const hasil: RingkasanSentimen = { positif: 0, netral: 0, negatif: 0, tidak_terbaca: 0, total: komentar.length };
  for (const teks of komentar) {
    const h = klasifikasi(teks);
    if (h.label) hasil[h.label] += 1;
    else hasil.tidak_terbaca += 1;
  }
  return hasil;
}
