// Kiểu dữ liệu project dùng chung cho server và giao diện.
import type { EngineOptions } from './engine/translate';
import type { Lang } from './lang/lang';

export interface LayerDef {
  id: string;
  name: string;
  /** raw: nguồn · hv/vp/vpall: tính bằng engine · text: văn bản lưu trong project. */
  kind: 'raw' | 'hv' | 'vp' | 'vpall' | 'text';
  role?: 'tho' | 'edit' | 'ref';
}

export interface ChapterMeta {
  id: number;
  title: string;
  /** Số đoạn. */
  n: number;
  /** Số đoạn có nội dung theo từng lớp text. */
  filled: Record<string, number>;
  /** Số đoạn đã duyệt. */
  done: number;
}

export interface ProjectSettings {
  /** Ngôn ngữ của bản gốc; không có = tiếng Trung (truyện tạo từ bản cũ). */
  lang?: Lang;
  engine: EngineOptions;
  /** Lớp mà các công cụ hiệu đính ghi vào. */
  targetLayer: string;
  quoteStyle: 'straight' | 'curly';
  ellipsis: '...' | '…';
  /** Đại từ ngôi ba khác (ngoài đại từ đã gắn cho nhân vật) được phép đổi về đại từ cố định. */
  thirdPool: string[];
  /** Ghi chú văn phong/quy ước gửi kèm cho AI. */
  aiNotes?: string;
}

export interface ProjectFile {
  version: 1;
  name: string;
  layers: LayerDef[];
  chapters: ChapterMeta[];
  settings: ProjectSettings;
}

/** [người nói, người nghe, độ tin cậy 0-3, nguồn: r=rule a=AI u=người dùng] */
export type QuoteAttr = [string | null, string | null, number, 'r' | 'a' | 'u'];

export interface SegAnalysis {
  /** Người nói/nghe của từng lời thoại trong đoạn raw (do AI hoặc người dùng chốt). */
  q?: QuoteAttr[];
  /** Người được chỉ của từng 他/她 trong lời kể của đoạn raw ('' = người khác/không rõ). */
  r?: string[];
}

export interface Segment {
  id: number;
  raw: string;
  /** Văn bản theo lớp. */
  t: Record<string, string>;
  /** Lớp mà đoạn này đã gộp vào đoạn trước (nội dung nằm ở đoạn đầu nhóm). */
  mg?: Record<string, 1>;
  /** 0 thô · 1 đã sửa · 2 đã duyệt */
  st?: 0 | 1 | 2;
  note?: string;
  bm?: 1;
  an?: SegAnalysis;
  /** Đề xuất đã bị người dùng bỏ qua (khoá ổn định) — không đề xuất lại. */
  skip?: string[];
}

export interface Chapter {
  id: number;
  title: string;
  segs: Segment[];
}

export interface Character {
  id: string;
  /** Tên và các cách gọi trong raw (tên đầy đủ đứng đầu). */
  zh: string[];
  vi: string;
  viAlt: string[];
  /** công · thụ · phụ ... */
  role: string;
  /** Đại từ ngôi ba cố định ('' = không theo dõi). */
  third: string;
  color?: string;
  note?: string;
}

export interface AddressRule {
  id: string;
  speaker: string;
  listener: string;
  /** Tự xưng mong muốn ('' = giữ nguyên). */
  self: string;
  /** Cách gọi đối phương mong muốn. */
  other: string;
  /** Các từ tự xưng hiện có cần đổi. */
  selfFrom: string[];
  /** Các từ gọi đối phương hiện có cần đổi. */
  otherFrom: string[];
  chFrom?: number;
  chTo?: number;
  note?: string;
  enabled: boolean;
}

/** Nơi một mục sổ tay được nhắc tới. */
export interface NoteRef {
  ch: number;
  /** Chỉ số đoạn (0-based). */
  seg?: number;
  quote?: string;
  /** Tên truyện — chỉ dùng cho mục thuộc sổ tay chung. */
  title?: string;
  /** Id truyện — để bấm nhảy tới khi đang mở đúng truyện đó. */
  project?: string;
}

/** Loại mục gợi ý trong sổ tay. */
export const NOTE_KINDS = ['nhân vật', 'địa danh', 'môn phái', 'công pháp', 'vật phẩm', 'cảnh giới', 'xưng hô', 'thành ngữ', 'thuật ngữ', 'khác'];

/**
 * Một mục của sổ tay từ điển cá nhân (trước đây gọi là chú thích).
 * source = cụm gốc (thường là chữ Hán) · retained = cách dịch/giữ lại trong bản Việt.
 */
export interface GlossaryEntry {
  id: string;
  source: string;
  retained: string;
  /** Âm Hán Việt. */
  hv?: string;
  kind?: string;
  tags?: string[];
  /** Các chỗ được nhắc tới (chương, đoạn). */
  refs?: NoteRef[];
  /** Dùng khi dịch máy: như Name (tên riêng) hoặc VietPhrase. */
  use?: '' | 'name' | 'vp';
  created?: number;
  updated?: number;
  chapter?: number;
  components?: string;
  meaning?: string;
  context?: string;
  plain_vi?: string;
  recommendation?: string;
  note?: string;
}

export interface Issue {
  id: string;
  chapter: number;
  /** Chỉ số đoạn (0-based) nếu xác định được. */
  seg?: number;
  layer?: string;
  type: string;
  severity: 'high' | 'medium' | 'low';
  raw_quote?: string;
  vi_quote?: string;
  explanation: string;
  suggestion?: string;
  source: 'lint' | 'audit' | 'user';
  status?: 'open' | 'fixed' | 'ignored';
}

export interface Edit {
  s: number;
  e: number;
  /** Văn bản cũ tại [s, e). */
  o: string;
  n: string;
}

export interface Proposal {
  id: string;
  ch: number;
  seg: number;
  layer: string;
  kind: 'address' | 'third' | 'replace' | 'fix';
  /** Nhãn quy tắc hiển thị trong bảng duyệt. */
  rule: string;
  /** 1 thấp · 2 vừa · 3 cao */
  conf: number;
  edits: Edit[];
  /** Nội dung đoạn lúc sinh đề xuất. */
  before: string;
  info?: string;
  /** Khoá ổn định để ghi nhớ khi người dùng bỏ qua. */
  key: string;
}

export interface AiSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Model riêng cho việc gán người nói ('' = dùng model chung). */
  modelAnalyze: string;
  temperature: number;
}

export interface AppSettings {
  ai: AiSettings;
  /** Các file từ điển gốc đã tắt (theo tên file). */
  dictOff: string[];
}

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  engine: { numberStyle: 'words', useRules: true, nameFirst: false },
  targetLayer: 'edit',
  quoteStyle: 'straight',
  ellipsis: '...',
  thirdPool: [],
};
