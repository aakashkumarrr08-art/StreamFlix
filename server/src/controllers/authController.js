import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { getJwtSecret } from '../middleware/auth.js';

function signToken(user) {
  return jwt.sign(
    { id: user._id.toString(), role: user.role },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function formatUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    myList: (user.myList || []).map((id) => id.toString()),
    likedMovies: (user.likedMovies || []).map((id) => id.toString()),
    watchProgress: (user.watchProgress || []).map((item) => ({
      movieId: item.movie?.toString(),
      currentTime: item.currentTime || 0,
      duration: item.duration || 0,
      updatedAt: item.updatedAt,
    })),
    createdAt: user.createdAt,
  };
}

function sendAuthResponse(res, statusCode, user) {
  const token = signToken(user);

  const isProd = process.env.NODE_ENV === 'production';

  res.cookie('token', token, {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });

  return res.status(statusCode).json({
    token,
    user: formatUser(user),
  });
}

export async function registerUser(req, res) {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required.' });
    }

    if (String(password).length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password: String(password),
      role: 'user',
    });

    return sendAuthResponse(res, 201, user);
  } catch (err) {
    if (err.name === 'ValidationError') {
      const msg = Object.values(err.errors)[0]?.message || 'Invalid registration data.';
      return res.status(400).json({ message: msg });
    }
    if (err.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }
    console.error('Register error:', err);
    return res.status(500).json({ message: 'Failed to create account.' });
  }
}

export async function loginUser(req, res) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select('+password');

    if (!user || !(await user.comparePassword(String(password)))) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    if (user.role === 'admin') {
      return res.status(403).json({
        message: 'Admin accounts must sign in through the dedicated Admin Login (/admin/login).',
      });
    }

    return sendAuthResponse(res, 200, user);
  } catch (err) {
    console.error('User login error:', err);
    return res.status(500).json({ message: 'Failed to sign in.' });
  }
}

export async function loginAdmin(req, res) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Admin email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select('+password');

    if (!user || !(await user.comparePassword(String(password)))) {
      return res.status(401).json({ message: 'Invalid admin credentials.' });
    }

    if (user.role !== 'admin') {
      return res.status(403).json({
        message: 'Access denied. This portal is restricted to administrators only.',
      });
    }

    return sendAuthResponse(res, 200, user);
  } catch (err) {
    console.error('Admin login error:', err);
    return res.status(500).json({ message: 'Failed to authenticate administrator.' });
  }
}

export function logoutUser(req, res) {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie('token', {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
  });
  return res.status(200).json({ message: 'Signed out successfully.' });
}

export function getMe(req, res) {
  return res.status(200).json({ user: formatUser(req.user) });
}
