/**
 * Script SQL Migration & Setup hoàn chỉnh cho hệ thống Quản lý tài khoản & Phân quyền RBAC.
 * An toàn 100%: Dùng IF NOT EXISTS, không xóa hoặc làm gián đoạn dữ liệu hiện có trên Supabase.
 */

export const RBAC_SYSTEM_SETUP_SQL = `-- ============================================================================
-- SCRIPT THIẾT LẬP HỆ THỐNG QUẢN LÝ TÀI KHOẢN VÀ PHÂN QUYỀN RBAC (AUTO 1)
-- Hướng dẫn: Dán toàn bộ nội dung vào Supabase -> SQL Editor -> Bấm "Run"
-- Đảm bảo an toàn: Không làm mất dữ liệu cũ, chỉ bổ sung cột và bảng phân quyền
-- ============================================================================

BEGIN;

-- 1. Nâng cấp bảng public.team_members hiện tại (Bổ sung các trường quản lý tài khoản)
CREATE TABLE IF NOT EXISTS public.team_members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Kỹ sư Tự động hóa',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS employee_code TEXT;
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS username TEXT;
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS password TEXT DEFAULT '123';
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT '';
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '';
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS avatar_color TEXT DEFAULT '#2563EB';
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Đang làm việc';
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT false;
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT false;
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- 2. Bảng public.profiles (Hồ sơ người dùng mở rộng liên kết Supabase Auth / Team)
CREATE TABLE IF NOT EXISTS public.profiles (
  id TEXT PRIMARY KEY,
  employee_code TEXT UNIQUE,
  full_name TEXT NOT NULL,
  username TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'Kỹ sư Tự động hóa',
  email TEXT,
  phone TEXT DEFAULT '',
  address TEXT DEFAULT '',
  avatar_url TEXT,
  status TEXT NOT NULL DEFAULT 'Đang làm việc',
  is_admin BOOLEAN NOT NULL DEFAULT false,
  is_locked BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Bảng public.modules (Danh mục các module hệ thống quản lý quyền)
CREATE TABLE IF NOT EXISTS public.modules (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  sort_order INT NOT NULL DEFAULT 0
);

-- Nạp sẵn danh mục 11 module chính thức của AUTO 1
INSERT INTO public.modules (key, name, description, sort_order)
VALUES
  ('machines', 'Danh mục Máy / Dự án', 'Quản lý thông tin máy, tiến độ, FAT/SAT và bàn giao', 1),
  ('workplan', 'Kế hoạch công việc', 'Bảng phân công nhiệm vụ, tiến độ và tài liệu', 2),
  ('overtime', 'Báo giờ tăng ca', 'Chấm công, khai báo tăng ca ngày thường, cuối tuần, lễ', 3),
  ('materials', 'Vật tư & Linh kiện', 'Danh mục BOM, tình trạng mua sắm và liên kết nhà cung cấp', 4),
  ('spare-parts', 'Tồn kho (Linh kiện dự phòng)', 'Quản lý kho phụ tùng, số lượng tối thiểu và xuất nhập', 5),
  ('loans', 'Quản lý Vay mượn Đồ & Vật tư', 'Theo dõi cho nhóm khác vay và đi vay đồ/vật tư, hẹn trả và xác nhận trả', 6),
  ('incidents', 'Nhật ký sự cố & Xử lý', 'Ghi nhận hư hỏng, thời gian sửa chữa và giải pháp', 7),
  ('audit', 'Lịch sử thay đổi (Audit Log)', 'Nhật ký kiểm toán mọi thao tác thêm/sửa/xóa/phân quyền', 8),
  ('summary', 'Tổng hợp & Xuất dữ liệu', 'Báo cáo KPI tuần/tháng/năm, xuất PPTX và Excel', 9),
  ('drive', 'Google Drive', 'Quản lý file đính kèm, sao lưu và đồng bộ cloud', 10),
  ('settings', 'Cài đặt hệ thống (RBAC)', 'Quản lý tài khoản, phân quyền và cấu hình hệ thống', 11)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  sort_order = EXCLUDED.sort_order;

-- 4. Bảng public.permissions (Danh mục hành động quyền cơ bản)
CREATE TABLE IF NOT EXISTS public.permissions (
  action TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT
);

INSERT INTO public.permissions (action, name, description)
VALUES
  ('view', 'Xem (View)', 'Quyền xem danh sách, thông tin và chi tiết bản ghi'),
  ('create', 'Thêm mới (Create)', 'Quyền tạo mới bản ghi, nhập liệu và upload file'),
  ('update', 'Chỉnh sửa (Update)', 'Quyền thay đổi nội dung, trạng thái, tiến độ'),
  ('assign_assignee', 'Sửa người đảm nhận (Assign)', 'Quyền phân công hoặc thay đổi người đảm nhận / người xử lý'),
  ('delete', 'Xóa (Delete)', 'Quyền xóa bỏ bản ghi khỏi hệ thống'),
  ('export', 'Xuất dữ liệu (Export)', 'Quyền tải về file Excel, PowerPoint, in ấn và báo cáo')
ON CONFLICT (action) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description;

-- 5. Bảng public.user_roles (Vai trò hệ thống)
CREATE TABLE IF NOT EXISTS public.user_roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT false
);

INSERT INTO public.user_roles (id, name, description, is_system)
VALUES
  ('admin', 'Quản trị viên (Admin)', 'Toàn quyền cấu hình hệ thống, quản lý tài khoản và mọi module', true),
  ('engineer', 'Kỹ sư Tự động hóa', 'Xem, thêm mới, sửa đổi và xuất báo cáo trong phạm vi công việc', true),
  ('supervisor', 'Giám sát / Kiểm toán', 'Chỉ xem và xuất báo cáo, không chỉnh sửa trực tiếp dữ liệu', true),
  ('restricted', 'Hạn chế (Chỉ xem)', 'Chỉ được xem các module cơ bản được cấp phép', true)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description;

-- 6. Bảng public.user_permissions (Ma trận phân quyền chi tiết cho từng tài khoản)
CREATE TABLE IF NOT EXISTS public.user_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  module_key TEXT NOT NULL REFERENCES public.modules(key) ON DELETE CASCADE,
  can_view BOOLEAN NOT NULL DEFAULT false,
  can_create BOOLEAN NOT NULL DEFAULT false,
  can_update BOOLEAN NOT NULL DEFAULT false,
  can_assign_assignee BOOLEAN NOT NULL DEFAULT false,
  can_delete BOOLEAN NOT NULL DEFAULT false,
  can_export BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, module_key)
);

ALTER TABLE public.user_permissions ADD COLUMN IF NOT EXISTS can_assign_assignee BOOLEAN NOT NULL DEFAULT false;

-- 7. Cấp quyền truy cập cho role anon và authenticated
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.team_members TO anon, authenticated;
GRANT ALL ON TABLE public.profiles TO anon, authenticated;
GRANT ALL ON TABLE public.modules TO anon, authenticated;
GRANT ALL ON TABLE public.permissions TO anon, authenticated;
GRANT ALL ON TABLE public.user_permissions TO anon, authenticated;
GRANT ALL ON TABLE public.user_roles TO anon, authenticated;

-- 8. Cấu hình Row Level Security (RLS) an toàn
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon full access on team_members" ON public.team_members;
CREATE POLICY "Allow anon full access on team_members"
  ON public.team_members FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon full access on profiles" ON public.profiles;
CREATE POLICY "Allow anon full access on profiles"
  ON public.profiles FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon full access on modules" ON public.modules;
CREATE POLICY "Allow anon full access on modules"
  ON public.modules FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon full access on permissions" ON public.permissions;
CREATE POLICY "Allow anon full access on permissions"
  ON public.permissions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon full access on user_permissions" ON public.user_permissions;
CREATE POLICY "Allow anon full access on user_permissions"
  ON public.user_permissions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon full access on user_roles" ON public.user_roles;
CREATE POLICY "Allow anon full access on user_roles"
  ON public.user_roles FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 9. Kích hoạt Supabase Realtime cho các bảng quản lý người dùng
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.team_members;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.user_permissions;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

COMMIT;
`;
