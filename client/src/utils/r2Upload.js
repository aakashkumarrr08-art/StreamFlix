import axios from 'axios';
import api from '../api/client';

// Clean axios client without the API Authorization header for direct R2 presigned PUT uploads
const r2DirectClient = axios.create();

export async function uploadFileToR2(file, { folder = 'videos', onProgress } = {}) {
  const contentType = file.type || 'application/octet-stream';

  const { data } = await api.post('/upload-url', {
    filename: file.name,
    contentType,
    folder,
  });

  const { uploadUrl, publicUrl, key } = data;

  await r2DirectClient.put(uploadUrl, file, {
    headers: {
      'Content-Type': contentType,
    },
    onUploadProgress: (evt) => {
      const total = evt.total || file.size || 0;
      const loaded = evt.loaded || 0;
      const percent = total > 0 ? Math.min(100, Math.round((loaded * 100) / total)) : 0;
      onProgress?.({ percent, loaded, total });
    },
  });

  return { publicUrl, key };
}
