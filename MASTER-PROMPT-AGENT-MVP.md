# MASTER PROMPT — BUILD MVP "PHÒNG HỌP KHÔNG GIẤY" (MeetingOS)

> Paste toàn bộ nội dung dưới đây vào agent (Cursor / Claude Code / Copilot Workspace / v0...).  
> Đây là prompt hoàn chỉnh, không cần bổ sung thêm bất kỳ context nào.

---

## 🎯 VAI TRÒ CỦA BẠN

Bạn là một **Senior Full-Stack Engineer tự chủ**. Nhiệm vụ của bạn là thiết kế kiến trúc và build hoàn chỉnh MVP của web application **MeetingOS** — hệ thống "Phòng họp không giấy" cho tổ chức tại Việt Nam.

**Bạn được toàn quyền chọn tech stack**, miễn là đáp ứng các ràng buộc sau:
- Web app (không phải mobile app native)
- Triển khai được bằng Docker Compose trong môi trường on-premise (tổ chức chính phủ/doanh nghiệp có server nội bộ)
- Hỗ trợ tiếng Việt đầy đủ (UI, STT, LLM)
- Realtime (WebSocket hoặc SSE) cho pipeline AI processing

Trước khi code, hãy **đề xuất tech stack** với lý do ngắn gọn, rồi bắt đầu build.

---

## 🧠 BẢN CHẤT SẢN PHẨM — ĐỌC KỸ TRƯỚC KHI LÀM BẤT CỨ ĐIỀU GÌ

**MeetingOS = Phòng họp không giấy.**

Đặc trưng định danh duy nhất của sản phẩm này là:

> **Âm thanh cuộc họp → AI xử lý hoàn toàn tự động → Biên bản chính thức có chữ ký số**

Không có tính năng này thì không có sản phẩm. Mọi quyết định kiến trúc phải phục vụ pipeline này.

### Pipeline AI trung tâm:

```
[Phòng họp]
    │
    ▼
Thu âm (Micro trực tiếp HOẶC upload file audio)
    │
    ▼
VAD — Voice Activity Detection (lọc đoạn im lặng)
    │
    ▼
Speaker Diarization — nhận diện "ai nói khi nào" (Pyannote Audio)
    │
    ▼
STT — Speech-to-Text tiếng Việt
    │   Ưu tiên 1: Local Edge Server (Whisper.cpp / faster-whisper)
    │   Fallback:  OpenAI Whisper API (khi edge offline)
    │
    ▼
Post-processing — LLM nội bộ (Ollama, tiếng Việt)
    │   → Tóm tắt điều hành (< 500 từ)
    │   → Trích xuất danh sách Quyết định
    │   → Trích xuất Action Items (ai làm gì, deadline)
    │
    ▼
Transcript có timestamp + tên người nói
    │
    ▼
Thư ký review & chỉnh sửa (rich text editor)
    │
    ▼
Lãnh đạo ký duyệt điện tử (e-signature)
    │
    ▼
Biên bản PDF chính thức ✅
```

---

## 📦 PHẠM VI MVP

MVP chỉ gồm **4 module** sau, theo đúng thứ tự build:

### Module 1 — Auth & Phân quyền
- Đăng nhập bằng username/password nội bộ
- JWT session (access token ngắn + refresh token httpOnly cookie)
- **5 roles**: `ADMIN` / `SECRETARIAT` / `LEADER` / `DELEGATE` / `GUEST`
- RBAC: mỗi route/API kiểm tra role, redirect sai role
- Đăng xuất, quên mật khẩu qua email
- Tạo/vô hiệu hóa tài khoản (Admin only)
- Dashboard khác nhau theo role sau khi đăng nhập

### Module 2 — Lịch họp
- Tạo / sửa / hủy cuộc họp (title, loại họp, thời gian, địa điểm, phòng)
- Thêm thành viên tham dự (chọn từ danh sách user)
- Xây dựng agenda (danh sách mục họp, thứ tự, thời lượng dự kiến)
- Thay đổi trạng thái: `SCHEDULED → IN_PROGRESS → COMPLETED`
- Thư ký xem danh sách cuộc họp được giao
- Lãnh đạo xem lịch họp của mình

### Module 3 — ⭐ Ghi âm & AI Pipeline (core feature)
Đây là module quan trọng nhất. Build cẩn thận nhất.

**3a. Thu âm / Upload:**
- Ghi âm trực tiếp trong trình duyệt (MediaRecorder API, format WebM/Opus)
- Upload file audio (MP3 / WAV / M4A, tối đa 2GB, drag-drop)
- Hiển thị waveform realtime khi đang ghi (Web Audio API)
- Nút Record / Pause / Stop rõ ràng, UX fullscreen khi đang ghi

**3b. AI Processing Worker (chạy nền):**
- Job queue xử lý bất đồng bộ (chọn BullMQ/Redis hoặc pg-boss hoặc tương đương)
- Các bước pipeline: VAD → Diarization → STT → Post-process
- Mỗi bước xong → emit realtime event (WebSocket/SSE) về frontend
- Frontend hiển thị progress bar từng bước với phần trăm
- Khi hoàn tất → thông báo "Biên bản sẵn sàng để review"
- Lỗi pipeline → retry 3 lần → báo lỗi rõ bước nào thất bại

**3c. Transcript Viewer (tính năng đặc trưng):**
- Layout 2 cột: audio player (trái) + transcript text (phải)
- **Audio-text sync**: click vào bất kỳ đoạn text → audio seek đến đúng timestamp
- **Text-audio sync**: đoạn text đang được nói → highlight tự động theo audio đang phát
- Phân đoạn rõ ràng theo người nói (`SPEAKER_00`, `SPEAKER_01`...)
- Thư ký map label → tên thật (nhấp vào label → dropdown chọn tên từ danh sách attendees)
- Khi map xong → áp dụng tên thật cho toàn bộ transcript

**3d. Zero-Retention:**
- File âm thanh gốc tự động xóa sau khi pipeline hoàn tất (configurable: ON/OFF, TTL)
- Log rõ ràng thời điểm file bị xóa

### Module 4 — Biên bản & Ký duyệt
- Hiển thị bản thảo biên bản tự động từ AI output (summary + decisions + action items)
- Rich text editor để Thư ký chỉnh sửa (hỗ trợ heading, bold, table, list)
- Auto-save draft mỗi 30 giây
- **Approval workflow**: Thư ký gửi → Lãnh đạo nhận thông báo → Lãnh đạo xem + ký
- E-signature: canvas vẽ tay hoặc upload ảnh chữ ký
- Sau khi ký: PDF được tạo với chữ ký nhúng vào
- Export / download PDF biên bản chính thức
- Lịch sử phê duyệt: ai ký lúc mấy giờ

---

## 👥 ACTORS — PHÂN QUYỀN THEO MODULE

| Tính năng | ADMIN | SECRETARIAT | LEADER | DELEGATE | GUEST |
|---|:---:|:---:|:---:|:---:|:---:|
| Tạo user | ✅ | ❌ | ❌ | ❌ | ❌ |
| Tạo lịch họp | ✅ | ✅ | ❌ | ❌ | ❌ |
| Ghi âm / Upload | ✅ | ✅ | ❌ | ❌ | ❌ |
| Chỉnh sửa biên bản | ✅ | ✅ | ❌ | ❌ | ❌ |
| Ký duyệt biên bản | ❌ | ❌ | ✅ | ❌ | ❌ |
| Xem biên bản | ✅ | ✅ | ✅ | ✅ | ⚠️ giới hạn |
| Xem lịch họp của mình | ✅ | ✅ | ✅ | ✅ | ❌ |

---

## 🗄️ DATA MODEL TỐI THIỂU

Agent chọn ORM phù hợp với stack. Đây là các entity và quan hệ bắt buộc:

```
User
  - id, email, name, passwordHash, role, isActive
  - department, phone, avatarUrl
  - createdAt, updatedAt

Meeting
  - id, title, type, scheduledAt, endAt, location, roomNumber
  - status: SCHEDULED | IN_PROGRESS | COMPLETED | CANCELLED
  - createdById → User
  - [attendees] → MeetingAttendee[]
  - [agendaItems] → AgendaItem[]
  - [recordings] → Recording[]
  - [minutes] → Minutes?

MeetingAttendee
  - meetingId, userId, role: CHAIR | SECRETARY | MEMBER | GUEST
  - isRequired, attended

AgendaItem
  - meetingId, order, title, duration (minutes), presenter → User?

Recording
  - id, meetingId
  - storageKey (file path/key), fileSizeMb, durationSeconds
  - status: PENDING | PROCESSING | COMPLETED | FAILED
  - failedStep: vad | diarization | stt | postprocess | null
  - wer (Word Error Rate, float)
  - retryCount
  - fileDeletedAt (null = chưa xóa)
  - createdAt

TranscriptSegment
  - id, recordingId
  - speakerLabel ("SPEAKER_00"), speakerName (tên thật sau khi map)
  - startSeconds, endSeconds
  - text, confidence

MinutesDraft
  - id, meetingId (unique)
  - contentJson (rich text)
  - aiSummary, aiDecisions (JSON array), aiActionItems (JSON array)
  - status: DRAFT | PENDING_APPROVAL | APPROVED | REJECTED
  - version, updatedAt

MinutesApproval
  - id, minutesId, approverId → User
  - order, status: PENDING | APPROVED | REJECTED
  - signatureData (base64), comment, approvedAt

AuditLog
  - id, userId, action, targetType, targetId, metadata, createdAt
```

---

## 🔌 API ROUTES TỐI THIỂU

```
# Auth
POST /api/auth/login
POST /api/auth/logout
POST /api/auth/refresh
POST /api/auth/forgot-password
POST /api/auth/reset-password

# Users (Admin only)
GET    /api/users
POST   /api/users
PATCH  /api/users/:id
DELETE /api/users/:id (soft delete / deactivate)

# Meetings
GET    /api/meetings              # filtered by current user's role
POST   /api/meetings
GET    /api/meetings/:id
PATCH  /api/meetings/:id
DELETE /api/meetings/:id
POST   /api/meetings/:id/start    # → status = IN_PROGRESS
POST   /api/meetings/:id/end      # → status = COMPLETED

# Recordings
POST   /api/meetings/:id/recordings/upload    # multipart file upload
POST   /api/meetings/:id/recordings/start     # start live recording session
POST   /api/recordings/:id/stop               # stop live recording
GET    /api/recordings/:id/status             # polling fallback
WS     /ws/recordings/:id                     # realtime pipeline progress

# Transcripts
GET    /api/recordings/:id/transcript         # full segments
PATCH  /api/recordings/:id/transcript/speakers # map labels → names

# Minutes
GET    /api/meetings/:id/minutes
PUT    /api/meetings/:id/minutes              # save draft
POST   /api/meetings/:id/minutes/submit       # submit for approval
POST   /api/minutes/:id/approve               # leader approves
POST   /api/minutes/:id/reject                # leader rejects
GET    /api/minutes/:id/export                # trigger PDF generation, returns download URL
```

---

## 🎨 UI/UX YÊU CẦU TỐI THIỂU

- **Ngôn ngữ UI**: Tiếng Việt hoàn toàn
- **Responsive**: tối thiểu hỗ trợ tablet landscape (1024px) — thư ký hay dùng tablet trong phòng họp
- **Recording Screen**: khi đang ghi âm, màn hình full-screen với waveform to ở giữa. Nút STOP màu đỏ, nổi bật
- **Transcript Editor**: layout 2 cột cứng (không collapse), audio player fixed ở cột trái, transcript scrollable ở cột phải
- **Trạng thái pipeline**: thanh tiến trình với 4 bước rõ ràng, icon tick khi xong, icon spinner khi đang chạy, icon X đỏ khi lỗi
- **Biên bản approval**: timeline dọc (bên phải màn hình) cho thấy ai đã ký, ai chưa

---

## 🔒 BẢO MẬT BẮT BUỘC

- Password hash với bcrypt (cost factor ≥ 12)
- JWT: access token 15 phút, refresh token 7 ngày trong httpOnly cookie
- Tất cả API routes kiểm tra auth + role trước khi xử lý
- Upload: validate MIME type (whitelist audio/*), giới hạn 2GB
- Zero-retention: file âm thanh xóa khỏi storage sau pipeline xong
- Audit log: ghi lại mọi action write (tạo/sửa/xóa meeting, ký biên bản, xóa file)

---

## 🐳 TRIỂN KHAI

Cung cấp `docker-compose.yml` đầy đủ để chạy local và on-premise, gồm tất cả services cần thiết (database, queue, AI worker, app...).

Cung cấp file `.env.example` với tất cả biến môi trường cần thiết, kèm comment giải thích từng biến.

---

## 📋 QUY TẮC CODE

1. Comment tiếng Việt cho business logic (team Việt Nam đọc)
2. Xử lý lỗi rõ ràng: mọi API trả về `{ success, data?, error?, code? }`
3. Validate input ở cả client và server
4. Optimistic UI cho các action thường dùng (chuyển trạng thái, ghi chú nhanh)
5. Tất cả file âm thanh phải validate: MIME type, size (≤ 2GB), duration (≤ 8 giờ)
6. Commit message theo format: `feat(module): mô tả` — ví dụ `feat(recording): add audio-text sync`

---

## ▶️ BẮT ĐẦU

**Bước 1**: Đề xuất tech stack (frontend framework, backend, database, queue, AI layer) với lý do chọn, phù hợp on-premise deployment. Tôi xác nhận rồi mới code.

**Bước 2**: Khởi tạo project, cấu hình database schema, Docker Compose.

**Bước 3**: Module 1 — Auth & RBAC.

**Bước 4**: Module 2 — Lịch họp.

**Bước 5**: **Module 3 — Ghi âm & AI Pipeline** ← ưu tiên tuyệt đối, dành nhiều thời gian nhất.

**Bước 6**: Module 4 — Biên bản & Ký duyệt.

Sau mỗi module hoàn thành, hỏi tôi review trước khi chuyển sang module tiếp theo.
