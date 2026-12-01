import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backendTarget = 'http://127.0.0.1:4000';

const proxyPaths = [
  '/csrf-token',
  '/reset-cache',
  '/fingerprint-init',
  '/get-guest-limit',
  '/refresh-user-limit',
  '/rewrite',
  '/humanize-jobs',
  '/save-rewritten-html',
  '/parse-document',
  '/guest-texts',
  '/ai-detector/jobs',
  '/ai-detector/short-texts',
  '/ai-image-detector/jobs',
  '/api/auth',
  '/api/history',
  '/api/widgets',
  '/api/grammar',
  '/api/paraphrase',
  '/api/tools',
  '/api/waitlist',
  '/v1',
  '/share',
  '/subscribe',
  '/newsletter',
];

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: Object.fromEntries(
      proxyPaths.map((p) => [
        p,
        {
          target: backendTarget,
          changeOrigin: true,
        },
      ])
    ),
  },
});
