import express from 'express';
import { protect, requireAdmin } from '../middleware/auth.js';
import { createRoutedPresignedUploadUrl } from '../utils/storageRouter.js';

const router = express.Router();

router.post('/', protect, requireAdmin, async (req, res, next) => {
  try {
    const { filename, contentType, folder } = req.body || {};

    if (!filename || !String(filename).trim()) {
      return res.status(400).json({ message: 'filename is required.' });
    }

    if (!contentType || !String(contentType).trim()) {
      return res.status(400).json({ message: 'contentType is required.' });
    }

    const result = await createRoutedPresignedUploadUrl({
      filename: String(filename).trim(),
      contentType: String(contentType).trim(),
      folder: folder === 'posters' ? 'posters' : 'videos',
    });

    return res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
