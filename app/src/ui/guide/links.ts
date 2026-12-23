// Liên kết tới kho mã và hệ thống issue. App chỉ mở trang; người dùng tự xem và tự gửi.
import { version } from '../../../package.json';
import { native } from '../native';

export const REPO = 'https://github.com/CharlesRix/truyen-studio';
export const APP_VERSION = version;
export type IssueKind = 'bao-loi' | 'de-xuat' | 'hoi-cach-dung';

/** Mở phiếu issue, điền sẵn phiên bản (phiếu báo lỗi) và tên tính năng nếu có. */
export function issueUrl(kind: IssueKind, feature?: string): string {
  const q = new URLSearchParams({ template: `${kind}.yml` });
  if (kind === 'bao-loi') q.set('phien-ban', `${version}, ${native ? 'bản exe' : 'bản web'}`);
  if (feature) q.set('tinh-nang', feature);
  return `${REPO}/issues/new?${q}`;
}
