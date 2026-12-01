import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { attachVisitorContext } from './middleware/visitor.js';
import writingRoutes from './routes/writingRoutes.js';
import detectorRoutes from './routes/detectorRoutes.js';
import imageDetectorRoutes from './routes/imageDetectorRoutes.js';
import authAndAccountRoutes from './routes/authAndAccountRoutes.js';
import widgetV1Routes from './routes/widgetV1Routes.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 4000);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

app.use(
  cors({
    origin: [CLIENT_ORIGIN, 'http://127.0.0.1:5173', 'http://localhost:4000', 'http://127.0.0.1:4000'],
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
app.use(attachVisitorContext);

// Route modules implementing cleverhumanizer.ai API contracts + account + widget v1
app.use(authAndAccountRoutes);
app.use(writingRoutes);
app.use(detectorRoutes);
app.use(imageDetectorRoutes);
app.use(widgetV1Routes);

// Serve production Vite bundle when present
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Clever AI Humanizer full-stack backend listening on http://127.0.0.1:${PORT}`);
});

