import path from 'path';
import fs from 'fs';
import multer from 'multer';

export const MAX_SERVICE_REQUEST_ATTACHMENTS = 5;
export const uploadsDir = path.join(process.cwd(), 'public', 'uploads');

fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    const safe = Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9.\-]/g, '_');
    cb(null, safe);
  }
});

export const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^(image|video)\//.test(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only image or video uploads are allowed'));
    }
  }
});

export function serializeMediaRow(media) {
  if (!media) return null;
  const serializeDate = (value) => {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString();
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
  };
  return {
    id: media.id,
    serviceRequestId: media.service_request_id,
    url: media.url,
    type: media.media_type || (media.mime_type?.startsWith('video/') ? 'video' : 'image'),
    mimeType: media.mime_type || null,
    originalName: media.original_name || null,
    fileSize: media.file_size || null,
    createdAt: serializeDate(media.created_at)
  };
}
