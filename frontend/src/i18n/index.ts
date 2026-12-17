import { type UiLanguage, useUiPrefsStore } from "../store/uiPrefsStore";
import { WORKSPACE_DICT } from "./workspace";

const CORE_DICT = {
  "lang.toggleAria": ["Switch interface language", "Ganti bahasa antarmuka"],
  "lang.toggleTitle": ["Switch language (EN / ID)", "Ganti bahasa (EN / ID)"],
  "topbar.subtitle.descriptives": ["Exploration · Descriptives", "Eksplorasi · Deskriptif"],
  "topbar.subtitle.independent_ttest": ["Independent Samples t-Test Workspace", "Ruang Kerja Uji-t Sampel Independen"],
  "topbar.subtitle.paired_ttest": ["Paired Samples t-Test Workspace", "Ruang Kerja Uji-t Sampel Berpasangan"],
  "topbar.subtitle.one_sample_ttest": ["One-Sample t-Test Workspace", "Ruang Kerja Uji-t Satu Sampel"],
  "topbar.subtitle.one_way_anova": ["One-Way ANOVA Workspace", "Ruang Kerja ANOVA Satu Arah"],
  "topbar.subtitle.correlation_matrix": ["Correlation Matrix Workspace", "Ruang Kerja Matriks Korelasi"],
  "topbar.subtitle.chi_square": ["Contingency Tables Workspace", "Ruang Kerja Tabel Kontingensi"],
  "topbar.rows": ["rows", "baris"],
  "topbar.noDataset": ["No dataset loaded", "Belum ada dataset"],
  "topbar.explainHint": ["Ctrl / ⌘ + Click any text to explain", "Ctrl / ⌘ + Klik teks apa saja untuk penjelasan"],
  "topbar.computeTitle": ["Backend statistical compute time", "Waktu komputasi statistik backend"],
  "topbar.computing": ["Computing...", "Menghitung..."],
  "topbar.idle": ["Idle", "Siaga"],
  "topbar.home": ["Home", "Beranda"],
  "topbar.settings": ["Settings", "Pengaturan"],
  "ribbon.analyses": ["Analyses", "Analisis"],
  "ribbon.group.exploration": ["Exploration", "Eksplorasi"],
  "ribbon.group.ttests": ["T-Tests", "Uji-t"],
  "ribbon.group.anova": ["ANOVA", "ANOVA"],
  "ribbon.group.regression": ["Regression", "Regresi"],
  "ribbon.group.frequencies": ["Frequencies", "Frekuensi"],
  "ribbon.item.descriptives": ["Descriptives", "Deskriptif"],
  "ribbon.item.independent_ttest": ["Independent Samples", "Sampel Independen"],
  "ribbon.item.paired_ttest": ["Paired Samples", "Sampel Berpasangan"],
  "ribbon.item.one_sample_ttest": ["One Sample", "Satu Sampel"],
  "ribbon.item.one_way_anova": ["One-Way", "Satu Arah"],
  "ribbon.item.correlation_matrix": ["Correlation Matrix", "Matriks Korelasi"],
  "ribbon.item.chi_square": ["Contingency Tables", "Tabel Kontingensi"],
  "ribbon.showControls": ["Show Controls", "Tampilkan Kontrol"],
  "ribbon.hideControls": ["Hide Controls", "Sembunyikan Kontrol"],
  "settings.title": ["Display Settings", "Pengaturan Tampilan"],
  "settings.subtitle": ["Personalize appearance, text size, contrast, and language", "Sesuaikan tampilan, ukuran teks, kontras, dan bahasa"],
  "settings.close": ["Close settings", "Tutup pengaturan"],
  "settings.appearance": ["Appearance", "Tampilan"],
  "settings.theme.light": ["Light", "Terang"],
  "settings.theme.dark": ["Dark", "Gelap"],
  "settings.fontSize": ["Font Size", "Ukuran Huruf"],
  "settings.font.sm": ["Small", "Kecil"],
  "settings.font.md": ["Medium", "Sedang"],
  "settings.font.lg": ["Large", "Besar"],
  "settings.contrast": ["Contrast", "Kontras"],
  "settings.contrast.standard": ["Standard", "Standar"],
  "settings.contrast.high": ["High", "Tinggi"],
  "settings.language": ["Language", "Bahasa"],
  "settings.lang.en": ["English", "English"],
  "settings.lang.id": ["Bahasa Indonesia", "Bahasa Indonesia"],
  "settings.reset": ["Reset defaults", "Atur ulang"],
  "settings.done": ["Done", "Selesai"],
  "explain.title": ["Explanation", "Penjelasan"],
  "explain.forPrefix": ["Explanation for ", "Penjelasan untuk "],
  "explain.badge.eli5": ["ELI5", "ELI5"],
  "explain.badge.plain": ["Plain", "Sederhana"],
  "explain.badge.guided": ["Guided", "Terpandu"],
  "explain.badge.technical": ["Technical", "Teknis"],
  "explain.voiceStop": ["Stop voice playback", "Hentikan suara"],
  "explain.voiceStart": ["Read explanation aloud", "Bacakan penjelasan"],
  "explain.voiceStopTitle": ["Stop reading aloud", "Hentikan pemutaran suara"],
  "explain.voiceStartTitle": ["Read this explanation aloud (off by default)", "Bacakan penjelasan ini (mati secara bawaan)"],
  "explain.close": ["Close explanation", "Tutup penjelasan"],
  "explain.loading": ["Explaining...", "Menjelaskan..."],
  "explain.offlineIdNote": [
    "Mode offline aktif (LLM belum dikonfigurasi): menampilkan ringkasan bawaan dalam bahasa Inggris.",
    "Mode offline aktif (LLM belum dikonfigurasi): menampilkan ringkasan bawaan dalam bahasa Inggris.",
  ],
  "explain.didMakeSense": ["Did this make sense?", "Apakah ini jelas?"],
  "explain.understand": ["I understand", "Saya paham"],
  "explain.partial": ["I understand a little", "Paham sebagian"],
  "explain.confused": ["I don't understand", "Belum paham"],
  "explain.explainAgain": ["Explain again?", "Jelaskan lagi?"],
  "explain.simpler": ["Simpler", "Lebih sederhana"],
  "explain.technical": ["More technical", "Lebih teknis"],
  "landing.tagline": ["Click-to-Explain Statistical Workspace", "Ruang Kerja Statistik Klik-untuk-Penjelasan"],
  "landing.display": ["Display", "Tampilan"],
  "landing.try": ["Try", "Coba"],
  "landing.heroBadge": ["Private Local AI Statistics Tutor", "Tutor Statistik AI Lokal Privat"],
  "landing.heroTitleBefore": ["Click any statistic.", "Klik statistik mana saja."],
  "landing.heroTitleAccent": ["Understand it", "Pahami"],
  "landing.heroTitleAfter": ["from ELI5 to APA rigor.", "dari level ELI5 hingga standar APA."],
  "landing.heroDesc": [
    "JamovAI pairs a Jamovi-style split workspace—shaded analysis controls on the left, clinical white APA results on the right—with an on-device tutor that explains every number, assumption check, and chart in plain words or spoken audio.",
    "JamovAI memadukan ruang kerja terpisah bergaya Jamovi - panel kontrol analisis bernuansa di kiri dan hasil APA putih bersih di kanan - dengan tutor AI lokal yang menjelaskan setiap angka, uji asumsi, dan grafik dalam bahasa sederhana atau suara.",
  ],
  "landing.heroHint": [
    "Ctrl / ⌘ + Click any text · Raw data rows stay 100% local",
    "Ctrl / ⌘ + Klik teks apa saja · Data mentah tetap 100% lokal",
  ],
} as const satisfies Record<string, readonly [string, string]>;

export const DICT = {
  ...CORE_DICT,
  ...WORKSPACE_DICT,
} as const satisfies Record<string, readonly [string, string]>;

export type TranslationKey = keyof typeof DICT;

export const translate = (
  language: UiLanguage,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string => {
  const raw = DICT[key][language === "id" ? 1 : 0];
  return params ? raw.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`)) : raw;
};

export function useT(): {
  language: UiLanguage;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
} {
  const language = useUiPrefsStore((s) => s.language);
  return { language, t: (key, params) => translate(language, key, params) };
}
