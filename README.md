# StreamFlix — Full-Stack Netflix-Style Movie Streaming Platform

A full-stack, Netflix-inspired movie streaming web application built with **React (Vite)**, **Tailwind CSS**, **Lucide Icons**, **Node.js + Express**, and **MongoDB (Mongoose)** featuring a dark black (`#141414`) and Netflix-red (`#E50914`) UI, role-separated authentication, multi-resolution video uploads (`480p`, `720p`, `1080p`), HTTP Range video streaming, and a custom HTML5 video player supporting playback speeds up to **7x**.

---

## Features

- **MongoDB & Local Media Storage**
  - Stores user accounts and movie metadata in dedicated `Users` and `Movies` MongoDB collections via Mongoose.
  - Stores uploaded posters and multi-quality video files (`480p`, `720p`, `1080p`) in `/uploads/posters` and `/uploads/videos`.
  - Streams videos with full **HTTP Range (`206 Partial Content`)** support for instant seeking and scrubbing.
- **Role-Separated Authentication (JWT + bcrypt)**
  - Separate regular user **Sign Up** (`/signup`) and **Login** (`/login`) flows.
  - Protected **Admin Login** (`/admin/login`) and **Admin Dashboard** (`/admin/dashboard`) inaccessible to regular users.
  - Automatic seeding of the default Admin account when connecting to MongoDB.
  - Only authenticated users can access `/watch/:id` and video streams.
- **Admin Dashboard (`/admin/dashboard`)**
  - Real-time stats for **Total Movies Uploaded**, **Total Registered Users**, and **Total Movie Views**.
  - Movie Upload Form with Title, Description, multi-genre selection, Release Year, Duration, Poster image preview, and `480p` / `720p` / `1080p` video uploads with a live upload progress bar.
  - Movie Management Table to inspect, edit details/streams, or delete movies (and automatically remove associated files from disk).
- **Netflix-Style User Portal (`/`)**
  - Featured Hero Banner, horizontal scrollable genre rows, live search bar, and genre filter chips.
- **Custom HTML5 Video Player (`/watch/:id`)**
  - Clean Netflix-style overlay controls: Play/Pause, `-10s` / `+10s`, custom seek bar with hover **timestamp preview**, Volume/Mute slider, and Fullscreen toggle.
  - **Playback Speed Menu**: `1x`, `1.5x`, `2x`, `3x`, `4x`, `5x`, `6x`, `7x` (automatically and gracefully mutes audio above `4x` to prevent browser distortion and restores audio when returning to `<= 4x`).
  - **Quality Selector**: Switch seamlessly between `480p`, `720p`, and `1080p` **without losing your current playback timestamp, play state, or speed**.
  - **Keyboard Shortcuts**: `Space` (Play/Pause), `Left` / `Right` arrows (skip 10s), `F` (Fullscreen), `M` (Mute/Unmute).

---

## Project Structure

```text
├── .env.example                 # Example environment variables (MONGO_URI, JWT_SECRET, etc.)
├── package.json                 # Root scripts to run/install backend and frontend together
├── uploads/                     # Local media storage (posters & videos)
│   ├── posters/
│   └── videos/
├── server/                      # Node.js + Express + Mongoose API
│   ├── .env.example
│   └── src/
│       ├── index.js
│       ├── config/
│       ├── controllers/
│       ├── middleware/
│       ├── models/
│       ├── routes/
│       └── utils/
└── client/                      # React (Vite) + Tailwind CSS + Lucide frontend
    └── src/
        ├── api/
        ├── components/
        ├── context/
        └── pages/
```

---

## Prerequisites

- **Node.js** v18+ (tested on Node.js v26)
- **npm** v9+
- **MongoDB** (either a local MongoDB Community Server or a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster)

---

## Step-by-Step Setup

### 1. Install Dependencies

From the project root:

```bash
npm run install:all
```

This installs dependencies for the root runner, `server/`, and `client/`.

---

### 2. Configure MongoDB Connection

#### Option A: Local MongoDB

1. Ensure MongoDB is installed and running locally:
   - **macOS (Homebrew):**
     ```bash
     brew services start mongodb-community
     ```
   - **Linux (systemd):**
     ```bash
     sudo systemctl start mongod
     ```
   - **Windows:** Start the `MongoDB Server` service from Services or run `mongod`.
2. Verify it is listening on port `27017` (`mongodb://127.0.0.1:27017/streamflix`).

#### Option B: MongoDB Atlas (Cloud)

1. Sign in to [MongoDB Atlas](https://cloud.mongodb.com/) and create a free M0 cluster.
2. Under **Database Access**, create a database user with read/write permissions.
3. Under **Network Access**, allow your current IP address (or `0.0.0.0/0` for development).
4. Click **Connect → Drivers**, copy the connection string, and replace `<username>`, `<password>`, and add the database name `streamflix`:
   ```env
   MONGO_URI=mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/streamflix?retryWrites=true&w=majority
   ```

---

### 3. Configure Environment Variables

Copy `.env.example` into `server/.env`:

```bash
cp .env.example server/.env
```

Edit `server/.env` as needed:

```env
PORT=5001
MONGO_URI=mongodb://127.0.0.1:27017/streamflix
JWT_SECRET=replace_with_a_strong_random_jwt_secret_key
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173
```

> **Note:** Port `5001` is used by default for the Express API to avoid macOS AirPlay Receiver conflicts on port `5000`. The Vite dev server (`client/vite.config.js`) automatically proxies `/api` and `/uploads` requests to `http://localhost:5001`.

---

### 4. Run the Application

#### Option 1: Run Both Backend & Frontend Together (Recommended)

From the project root:

```bash
npm run dev
```

#### Option 2: Run in Separate Terminals

Terminal 1 (Backend API):
```bash
cd server
npm run dev
```

Terminal 2 (Frontend Vite App):
```bash
cd client
npm run dev
```

Once started:
- **User Portal (Frontend):** http://localhost:5173
- **Backend API Health Check:** http://localhost:5001/api/health

---

## Testing the Admin Login & Uploading Movies

When the backend connects to MongoDB for the first time, it automatically seeds the default Admin account in the `Users` collection (with a bcrypt-hashed password) if it does not already exist:

- **Admin Login URL:** http://localhost:5173/admin/login
- **Email:** `admin270816@gmail.com`
- **Password:** `270816mirai@2029`

### Walkthrough to Verify Everything:

1. **Test Admin Access:**
   - Open http://localhost:5173/admin/login and sign in with the credentials above.
   - You will be redirected to `/admin/dashboard`.
   - Use the **Upload New Movie** form to enter Title, Description, Genres, Release Year, Duration, select a Poster image, and attach MP4/WebM video files for `480p`, `720p`, and/or `1080p`.
   - Watch the real-time upload progress bar reach `100%` and verify the movie appears in the **Movie Library** table and increments **Total Movies Uploaded**.

2. **Test Role Separation:**
   - Open a new private/incognito window (or sign out), go to http://localhost:5173/signup, and create a regular user account.
   - Verify that trying to visit http://localhost:5173/admin/dashboard while logged in as a regular user displays **Access Restricted** (and backend `/api/admin/*` routes return `403 Forbidden`).
   - Verify that trying to open `/watch/:id` while signed out redirects to `/login`.

3. **Test the Custom Video Player:**
   - While signed in, click any movie card on http://localhost:5173 to open `/watch/:id`.
   - Hover along the seek bar to see the **timestamp preview** tooltip and click/drag to seek smoothly.
   - Open the **Speed (`1x`)** menu and test `1x`, `1.5x`, `2x`, `3x`, `4x`, `5x`, `6x`, and `7x` (notice audio automatically mutes above `4x` and restores at `<= 4x`).
   - Open the **Settings (gear icon)** menu and switch between `1080p`, `720p`, and `480p` mid-playback — playback continues from the exact same timestamp.
   - Test keyboard shortcuts: `Space` (Play/Pause), `Left Arrow` (`-10s`), `Right Arrow` (`+10s`), and `F` (Fullscreen).
