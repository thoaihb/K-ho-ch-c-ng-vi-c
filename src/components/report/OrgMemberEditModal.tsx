import {
  ChangeEvent,
  ClipboardEvent as ReactClipboardEvent,
  FormEvent,
  useEffect,
  useState,
} from 'react';
import { Camera, Loader2, Trash2, X } from 'lucide-react';
import {
  KoreanRank,
  OrgMemberNode,
  OrgMemberOverride,
  OrgTier,
} from '../../utils/monthlyReport';
import {
  IMAGE_OPTIMIZE_PROGRESS_TEXT,
  compressImageFile,
  isImageFile,
} from '../../utils/imageCompressor';
import {
  MATERIAL_DRIVE_FOLDER_NAME,
  extractClipboardImagesFromDataTransfer,
  getGoogleDriveWebhookUrl,
  uploadAttachmentToGoogleDriveWebhook,
} from '../../services/googleDriveWebhook';

interface OrgMemberEditModalProps {
  member: OrgMemberNode | null;
  onClose: () => void;
  onSave: (memberId: string, override: OrgMemberOverride) => void;
}

const RANK_OPTIONS: { value: KoreanRank; label: string }[] = [
  { value: '과장', label: '과장 (Trưởng nhóm / Manager)' },
  { value: '대리', label: '대리 (Phó nhóm / Assistant Manager)' },
  { value: '계장', label: '계장 (Tổ trưởng / Lead Engineer)' },
  { value: '사원', label: '사원 (Kỹ sư / Staff)' },
];

const TIER_OPTIONS: { value: OrgTier; label: string }[] = [
  { value: 'lead', label: 'Cấp 1 · Quản lý / Trưởng nhóm' },
  { value: 'senior', label: 'Cấp 2 · Phó nhóm / Kỹ sư chính' },
  { value: 'staff', label: 'Cấp 3 · Kỹ sư thực hiện' },
];

export function OrgMemberEditModal({
  member,
  onClose,
  onSave,
}: OrgMemberEditModalProps) {
  const [rankKr, setRankKr] = useState<KoreanRank>('사원');
  const [tier, setTier] = useState<OrgTier>('staff');
  const [roleVi, setRoleVi] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [joinDate, setJoinDate] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    if (!member) return;
    setRankKr(member.rankKr);
    setTier(member.tier);
    setRoleVi(member.roleVi);
    setPhone(member.phone);
    setEmail(member.email);
    setJoinDate(member.joinDate);
    setPhotoUrl(member.photoUrl || '');
    setIsUploadingPhoto(false);
    setUploadStatus(null);
    setUploadError(null);
  }, [member]);

  if (!member) return null;

  const processAvatarFile = async (file: File) => {
    if (!isImageFile(file.name, file.type)) {
      setUploadError('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WEBP).');
      return;
    }

    setIsUploadingPhoto(true);
    setUploadError(null);
    setUploadStatus(IMAGE_OPTIMIZE_PROGRESS_TEXT);

    try {
      const compressed = await compressImageFile(file);
      const webhookUrl = getGoogleDriveWebhookUrl();

      if (webhookUrl) {
        try {
          const uploaded = await uploadAttachmentToGoogleDriveWebhook(
            compressed.file,
            {
              folderName: MATERIAL_DRIVE_FOLDER_NAME,
              subFolder: 'SO_DO_TO_CHUC',
              onProgress: (msg) => setUploadStatus(msg),
            }
          );
          const resolvedUrl =
            uploaded.directImageUrl || uploaded.viewUrl || uploaded.externalUrl;
          if (resolvedUrl && /^https?:\/\//i.test(resolvedUrl)) {
            setPhotoUrl(resolvedUrl);
            setUploadStatus('✓ Đã tối ưu và tải ảnh lên Google Drive.');
            return;
          }
        } catch {
          // Fallback to optimized local data URL so user never loses their avatar upload
        }
      }

      setPhotoUrl(`data:${compressed.mimeType};base64,${compressed.base64}`);
      setUploadStatus('✓ Đã tối ưu kích thước ảnh thẻ.');
    } catch (err) {
      setUploadStatus(null);
      setUploadError(
        err instanceof Error ? err.message : 'Không thể xử lý ảnh đại diện.'
      );
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processAvatarFile(file);
  };

  const handlePaste = (e: ReactClipboardEvent<HTMLDivElement>) => {
    const files = extractClipboardImagesFromDataTransfer(e.clipboardData);
    if (files.length === 0) return;
    e.preventDefault();
    void processAvatarFile(files[0]);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave(member.memberId, {
      rankKr,
      tier,
      roleVi: roleVi.trim(),
      phone: phone.trim(),
      email: email.trim(),
      joinDate: joinDate.trim(),
      photoUrl: photoUrl.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      onPaste={handlePaste}
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 no-print-chrome"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden">
        <div className="bg-[#1E3A8A] text-white px-5 py-3.5 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold">
              Thông tin Sơ đồ Tổ chức (조직도 정보)
            </h3>
            <p className="text-xs text-blue-100 mt-0.5">{member.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-blue-100 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {/* Avatar preview & upload */}
          <div className="flex items-center gap-4 pb-3 border-b border-slate-100">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={member.name}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center text-white font-bold text-base shrink-0"
                style={{ backgroundColor: member.avatarColor }}
              >
                {member.name
                  .trim()
                  .split(/\s+/)
                  .slice(-2)
                  .map((p) => p[0] || '')
                  .join('')
                  .toUpperCase()}
              </div>
            )}
            <div className="flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium cursor-pointer ${
                    isUploadingPhoto ? 'opacity-60 pointer-events-none' : ''
                  }`}
                >
                  {isUploadingPhoto ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>{isUploadingPhoto ? 'Đang xử lý...' : 'Chọn ảnh thẻ'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isUploadingPhoto}
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </label>
                {photoUrl && (
                  <button
                    type="button"
                    disabled={isUploadingPhoto}
                    onClick={() => {
                      setPhotoUrl('');
                      setUploadStatus(null);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa ảnh
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                Hỗ trợ chọn ảnh hoặc dán <kbd className="px-1 py-0.5 bg-slate-100 border border-slate-200 rounded text-[10px] font-mono">Ctrl+V</kbd>. Ảnh tự động tối ưu dung lượng trước khi tải lên.
              </p>
              {uploadStatus && (
                <p
                  role="status"
                  className={`text-[11px] font-medium flex items-center gap-1.5 ${
                    uploadStatus.startsWith('✓')
                      ? 'text-emerald-700'
                      : 'text-blue-700'
                  }`}
                >
                  {isUploadingPhoto && (
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                  )}
                  <span>{uploadStatus}</span>
                </p>
              )}
              {uploadError && (
                <p className="text-[11px] text-red-600">{uploadError}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Chức danh Hàn (직급)
              </label>
              <select
                value={rankKr}
                onChange={(e) => setRankKr(e.target.value as KoreanRank)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              >
                {RANK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tầng sơ đồ (계층)
              </label>
              <select
                value={tier}
                onChange={(e) => setTier(e.target.value as OrgTier)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              >
                {TIER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Vai trò tiếng Việt (담당 업무)
            </label>
            <input
              type="text"
              value={roleVi}
              onChange={(e) => setRoleVi(e.target.value)}
              placeholder="Ví dụ: Kỹ sư PLC / Cơ khí AUTO 1"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Số điện thoại (연락처)
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09xx xxx xxx"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ngày vào (입사일)
              </label>
              <input
                type="date"
                value={joinDate}
                onChange={(e) => setJoinDate(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Email liên hệ
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isUploadingPhoto}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-blue-900 rounded-lg disabled:opacity-50"
            >
              Lưu hồ sơ tổ chức
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
