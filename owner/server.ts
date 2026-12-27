import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { generateQuickHireBrief } from './server/ai/orchestrator.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProduction = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || 3000);

const QuickHireBriefRequestSchema = z.object({
  salonName: z.string().trim().min(1).max(100),
  salonServices: z.array(z.string().trim().min(1).max(50)).max(30).default([]),
  ownerPrompt: z.string().trim().min(4).max(500),
  currentRadiusKm: z.number().int().min(1).max(10).default(5),
  shiftStart: z.string().trim().max(10).default('09:00'),
  shiftEnd: z.string().trim().max(10).default('21:00'),
});

const ReverseGeocodeQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
});

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  // Centralized AI Quick Hire Brief route
  app.post('/api/ai/quick-hire-brief', async (req: Request, res: Response) => {
    const parsed = QuickHireBriefRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Please enter a short description of who you need to hire (at least 4 characters).',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const result = await generateQuickHireBrief(parsed.data);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      if (message === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'AI assistant is not configured. Please check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
        res.status(502).json({
          error: 'Unable to authenticate with the AI service. Please verify GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'AI quota limit reached. Please try again later or check your billing key in Settings > Secrets.',
        });
        return;
      }
      if (message === 'AI_EMPTY_RESPONSE' || message === 'AI_INVALID_JSON' || message === 'AI_SCHEMA_VALIDATION_FAILED') {
        res.status(502).json({
          error: 'The AI returned an incomplete response. Please rephrase your hiring need and try again.',
        });
        return;
      }
      res.status(500).json({
        error: 'Unable to generate Quick Hire recommendations right now. Please try again.',
      });
    }
  });

  // Server-side reverse geocoding proxy via OpenStreetMap Nominatim
  app.get('/api/location/reverse', async (req: Request, res: Response) => {
    const parsed = ReverseGeocodeQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid latitude or longitude coordinates.' });
      return;
    }

    const { lat, lon } = parsed.data;
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}&zoom=16&addressdetails=1`;
      const upstream = await fetch(url, {
        headers: {
          'User-Agent': 'TheBeastOwnerQuickHire/1.0 (salon-workforce-app)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(7000),
      });

      if (!upstream.ok) {
        res.status(502).json({ error: 'Unable to resolve street address from coordinates.' });
        return;
      }

      const data = (await upstream.json()) as {
        display_name?: string;
        address?: {
          neighbourhood?: string;
          suburb?: string;
          city_district?: string;
          city?: string;
          town?: string;
          village?: string;
          state?: string;
        };
      };

      const addr = data.address;
      const parts = [
        addr?.neighbourhood || addr?.suburb || addr?.city_district,
        addr?.city || addr?.town || addr?.village,
        addr?.state,
      ].filter((part): part is string => Boolean(part));

      const formatted = parts.length > 0 ? parts.slice(0, 2).join(', ') : (data.display_name || '').slice(0, 140);
      res.json({
        address: formatted || `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
        fullAddress: (data.display_name || '').slice(0, 260),
      });
    } catch {
      res.status(502).json({ error: 'Address lookup timed out. You can enter the address manually.' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('/{*splat}', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`THE BEAST Owner Server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
