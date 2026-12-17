import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function readProjectId(): string {
  const configPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as { projectId?: string };
  if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
    throw new Error('Firebase projectId is not configured in firebase-applet-config.json');
  }
  return parsed.projectId;
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: readProjectId() });

const adminAuth = getAuth(adminApp);

export interface AuthenticatedRequest extends Request {
  shopId?: string;
}

export async function requireVerifiedShop(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Sign in with Google is required.' });
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing Firebase auth token.' });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.uid) {
      return res.status(401).json({ error: 'Invalid Firebase auth token.' });
    }
    req.shopId = decoded.uid;
    return next();
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Token verification failed.';
    return res.status(401).json({ error: `Authentication failed: ${msg}` });
  }
}
