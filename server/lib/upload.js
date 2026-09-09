import multer from 'multer';
import path from 'path';
import { uploadsDir } from './paths.js';

export const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname);
      cb(null, `${file.fieldname}-${Date.now()}${ext}`);
    },
  }),
  limits: {
    fileSize: 1000 * 1024 * 1024,
  },
});
