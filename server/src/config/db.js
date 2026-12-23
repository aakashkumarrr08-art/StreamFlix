import mongoose from 'mongoose';
import User from '../models/User.js';

const DEFAULT_ADMIN_EMAIL = 'admin270816@gmail.com';
const DEFAULT_ADMIN_PASSWORD = '270816mirai@2029';

export async function seedDefaultAdmin() {
  const existingAdmin = await User.findOne({ email: DEFAULT_ADMIN_EMAIL });

  if (!existingAdmin) {
    await User.create({
      name: 'StreamFlix Admin',
      email: DEFAULT_ADMIN_EMAIL,
      password: DEFAULT_ADMIN_PASSWORD,
      role: 'admin',
    });
    console.log(`Seeded default admin account (${DEFAULT_ADMIN_EMAIL})`);
    return;
  }

  if (existingAdmin.role !== 'admin') {
    existingAdmin.role = 'admin';
    await existingAdmin.save();
    console.log(`Promoted default admin account (${DEFAULT_ADMIN_EMAIL}) to admin role`);
  }
}

export async function connectDB() {
  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/streamflix';

  if (!process.env.MONGO_URI) {
    console.warn('MONGO_URI not set in environment; falling back to mongodb://127.0.0.1:27017/streamflix');
  }

  const conn = await mongoose.connect(mongoUri);
  console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);

  await seedDefaultAdmin();
  return conn;
}
