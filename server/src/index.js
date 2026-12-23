import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import multer from 'multer';

import { connectDB } from './config/db.js';
import { POSTERS_DIR, VIDEOS_DIR, ensureUploadDirectories } from './config/paths.js';
import authRoutes from './routes/authRoutes.js';
import movieRoutes from './routes/movieRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import { protect } from './middleware/auth.js';
import { streamVideoWithRange } from './utils/fileHelpers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load server/.env if present, fallback to root .env
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

ensureUploadDirectories();

const app = express();
const PORT = Number(process.env.PORT) || 5001;

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Serve uploaded poster images statically
app.use(
  '/uploads/posters',
  express.static(POSTERS_DIR, {
    maxAge: '7d',
  })
);

// Protected HTTP Range streaming route for direct /uploads/videos/:filename requests
app.get('/uploads/videos/:filename', protect, async (req, res, next) => {
  try {
    const safeFilename = path.basename(req.params.filename);
    const absPath = path.resolve(VIDEOS_DIR, safeFilename);
    if (!absPath.startsWith(VIDEOS_DIR + path.sep)) {
      return res.status(400).json({ message: 'Invalid video filename.' });
    }
    return await streamVideoWithRange(req, res, absPath);
  } catch (err) {
    next(err);
  }
});

// API Routes
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'streamflix-api' });
});

app.use('/api/auth', authRoutes);
app.use('/api/movies', movieRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/upload-url', uploadRoutes);

// Global error handler (including Multer upload errors)
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'Uploaded file exceeds the 2GB limit.' });
    }
    return res.status(400).json({ message: `Upload error: ${err.message}` });
  }

  if (err) {
    const status = err.statusCode || 400;
    return res.status(status).json({ message: err.message || 'Server error.' });
  }

  next();
});

async function startServer() {
  try {
    await connectDB();
    app.listen(PORT, () => {
      console.log(`StreamFlix API server listening on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

startServer();
