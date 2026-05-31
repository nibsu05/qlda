// MeetingOS — Entry point Backend API
// Server chính: Express + Socket.IO

require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { PrismaClient } = require('@prisma/client');

const authRoutes = require('./modules/auth/auth.routes');
const userRoutes = require('./modules/auth/user.routes');
const meetingRoutes = require('./modules/meeting/meeting.routes');
const recordingRoutes = require('./modules/recording/recording.routes');
const transcriptRoutes = require('./modules/recording/transcript.routes');
const minutesRoutes = require('./modules/minutes/minutes.routes');
const { errorHandler } = require('./middleware/errorHandler');
const { initRecordingWorker } = require('./queue/recording.queue');

const app = express();
const server = http.createServer(app);
const prisma = new PrismaClient();

// Socket.IO cho realtime pipeline progress
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true
  }
});

// Gắn io và prisma vào app để các route có thể truy cập
app.set('io', io);
app.set('prisma', prisma);

// === Middleware ===
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Serve uploaded files (tạm thời cho dev)
app.use('/uploads', express.static(process.env.UPLOAD_DIR || './uploads'));

// === API Routes ===
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/meetings', meetingRoutes);
app.use('/api/recordings', recordingRoutes);
app.use('/api/transcripts', transcriptRoutes);
app.use('/api/minutes', minutesRoutes);

// Health check
app.get('/api/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      success: true,
      data: {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        services: {
          database: 'connected',
          server: 'running'
        }
      }
    });
  } catch (error) {
    res.status(503).json({
      success: false,
      error: 'Database connection failed',
      data: { status: 'unhealthy' }
    });
  }
});

// === Socket.IO Events ===
io.on('connection', (socket) => {
  console.log(`[Socket.IO] Client kết nối: ${socket.id}`);

  // Client join room theo recording ID để nhận progress
  socket.on('join:recording', (recordingId) => {
    socket.join(`recording:${recordingId}`);
    console.log(`[Socket.IO] ${socket.id} join room recording:${recordingId}`);
  });

  socket.on('disconnect', () => {
    console.log(`[Socket.IO] Client ngắt kết nối: ${socket.id}`);
  });
});

// === Khởi tạo worker xử lý pipeline (BullMQ) ===
initRecordingWorker({ io, prisma });

// === Error Handler (phải đặt cuối cùng) ===
app.use(errorHandler);

// === Start Server ===
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`\n🚀 MeetingOS API đang chạy tại http://localhost:${PORT}`);
  console.log(`📡 Socket.IO sẵn sàng`);
  console.log(`🗄️  Database: PostgreSQL`);
  console.log(`⚡ Môi trường: ${process.env.NODE_ENV || 'development'}\n`);
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('Đang tắt server...');
  await prisma.$disconnect();
  server.close(() => process.exit(0));
});
