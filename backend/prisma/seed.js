// Seed Database — Tạo dữ liệu mẫu ban đầu
// Chạy: npm run prisma:seed

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Bắt đầu seed database...\n');

  // Tạo users mẫu cho 5 roles
  const passwordHash = await bcrypt.hash('Admin@123', 12);

  const users = await Promise.all([
    prisma.user.upsert({
      where: { email: 'admin@meetingos.local' },
      update: {},
      create: {
        email: 'admin@meetingos.local',
        name: 'Quản trị viên',
        passwordHash,
        role: 'ADMIN',
        department: 'Phòng Công nghệ thông tin',
        phone: '0901234567'
      }
    }),
    prisma.user.upsert({
      where: { email: 'thuky@meetingos.local' },
      update: {},
      create: {
        email: 'thuky@meetingos.local',
        name: 'Nguyễn Thị Bích Thư',
        passwordHash,
        role: 'SECRETARIAT',
        department: 'Văn phòng',
        phone: '0901234568'
      }
    }),
    prisma.user.upsert({
      where: { email: 'lanhdao@meetingos.local' },
      update: {},
      create: {
        email: 'lanhdao@meetingos.local',
        name: 'Trần Văn Minh',
        passwordHash,
        role: 'LEADER',
        department: 'Ban Giám đốc',
        phone: '0901234569'
      }
    }),
    prisma.user.upsert({
      where: { email: 'daibieu@meetingos.local' },
      update: {},
      create: {
        email: 'daibieu@meetingos.local',
        name: 'Lê Hoàng Anh',
        passwordHash,
        role: 'DELEGATE',
        department: 'Phòng Kỹ thuật',
        phone: '0901234570'
      }
    }),
    prisma.user.upsert({
      where: { email: 'khachmoi@meetingos.local' },
      update: {},
      create: {
        email: 'khachmoi@meetingos.local',
        name: 'Phạm Thanh Hà',
        passwordHash,
        role: 'GUEST',
        department: 'Đối tác ABC',
        phone: '0901234571'
      }
    })
  ]);

  console.log(`✅ Đã tạo ${users.length} tài khoản mẫu:`);
  users.forEach(u => console.log(`   - ${u.email} (${u.role}) — Mật khẩu: Admin@123`));

  // Tạo cuộc họp mẫu
  const meeting = await prisma.meeting.create({
    data: {
      title: 'Họp giao ban tuần 18 — Triển khai dự án MeetingOS',
      type: 'Họp thường kỳ',
      scheduledAt: new Date('2026-05-12T09:00:00+07:00'),
      endAt: new Date('2026-05-12T10:30:00+07:00'),
      location: 'Phòng họp A, Tầng 3',
      roomNumber: 'P.301',
      description: 'Họp giao ban tuần 18 — Bàn về tiến độ triển khai hệ thống Phòng họp không giấy MeetingOS.',
      createdById: users[1].id, // Thư ký tạo
      attendees: {
        create: [
          { userId: users[2].id, role: 'CHAIR', isRequired: true },      // Lãnh đạo = Chủ tọa
          { userId: users[1].id, role: 'SECRETARY', isRequired: true },   // Thư ký
          { userId: users[3].id, role: 'MEMBER', isRequired: true },      // Đại biểu
          { userId: users[0].id, role: 'MEMBER', isRequired: false }      // Admin
        ]
      },
      agendaItems: {
        create: [
          { order: 1, title: 'Báo cáo tiến độ Sprint 1', duration: 15, presenterId: users[3].id },
          { order: 2, title: 'Demo module Xác thực & Phân quyền', duration: 20, presenterId: users[0].id },
          { order: 3, title: 'Bàn kế hoạch Sprint 2', duration: 30, presenterId: users[1].id },
          { order: 4, title: 'Thảo luận & Q&A', duration: 15 }
        ]
      }
    }
  });

  console.log(`\n✅ Đã tạo cuộc họp mẫu: "${meeting.title}"`);
  console.log(`\n🎉 Seed hoàn tất! Đăng nhập bằng bất kỳ email nào ở trên, mật khẩu: Admin@123\n`);
}

main()
  .catch(e => {
    console.error('❌ Lỗi seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
