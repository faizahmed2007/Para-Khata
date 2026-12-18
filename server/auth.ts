import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

export function readFirebaseConfig(): FirebaseAppletConfig {
  const configPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
  if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
    throw new Error('Firebase projectId is not configured in firebase-applet-config.json');
  }
  return {
    projectId: parsed.projectId,
    apiKey: parsed.apiKey || '',
    firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
  };
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: readFirebaseConfig().projectId });

const adminAuth = getAuth(adminApp);

export interface AuthenticatedRequest extends Request {
  ownerUid?: string;
  ownerEmail?: string;
  idToken?: string;
  requestId?: string;
  shopId?: string;
}

export async function requireVerifiedShop(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  const requestId =
    (typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()) ||
    crypto.randomUUID();
  req.requestId = requestId;

  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Sign in with Google is required.', requestId });
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing Firebase auth token.', requestId });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.uid) {
      return res.status(401).json({ error: 'Invalid Firebase auth token.', requestId });
    }
    req.ownerUid = decoded.uid;
    req.ownerEmail = decoded.email || '';
    req.idToken = token;
    req.shopId = decoded.uid;
    return next();
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Token verification failed.';
    console.error(`[Auth] verifyIdToken failed (requestId=${requestId}): ${msg}`);
    return res.status(401).json({ error: `Authentication failed: ${msg}`, requestId });
  }
}
