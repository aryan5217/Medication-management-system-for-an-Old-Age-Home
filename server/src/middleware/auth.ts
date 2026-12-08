import { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { db } from '../db.js';

export type StaffRole =
  | 'Administrator'
  | 'Nurse'
  | 'Caregiver'
  | 'Manager'
  | 'Doctor'
  | 'Family';

export interface AuthUser {
  id: number;
  staff_code: string;
  name: string;
  email: string;
  role: StaffRole;
  shift: string;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

const WEAK_SECRET_VALUES = new Set([
  'medicare-eldercare-secret-2026',
  'secret',
  'changeme',
  'default-secret',
  'your-secret-key',
]);

function resolveJwtSecret(): string {
  const raw = process.env.JWT_SECRET?.trim();
  const isProd = process.env.NODE_ENV === 'production';

  if (raw) {
    if (raw.length < 32 || WEAK_SECRET_VALUES.has(raw.toLowerCase())) {
      throw new Error(
        'FATAL: JWT_SECRET is too weak. Provide a cryptographically random string of at least 32 characters.'
      );
    }
    return raw;
  }

  if (isProd) {
    throw new Error(
      'FATAL: JWT_SECRET environment variable is required in production (minimum 32 characters).'
    );
  }

  console.warn(
    '[security] JWT_SECRET is not set in development; using an ephemeral per-process key (sessions will reset on server restart).'
  );
  return crypto.randomBytes(48).toString('hex');
}

export const JWT_SECRET = resolveJwtSecret();

export function signToken(user: AuthUser, rememberMe = false): string {
  return jwt.sign(
    { id: user.id, role: user.role, email: user.email },
    JWT_SECRET,
    { expiresIn: rememberMe ? '14d' : '24h' }
  );
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { id: number };
    const staff = db
      .prepare(
        `SELECT id, staff_code, name, email, role, shift, active
         FROM staff WHERE id = ?`
      )
      .get(payload.id) as (AuthUser & { active: number }) | undefined;

    if (!staff || !staff.active) {
      res.status(401).json({ error: 'Session expired or account deactivated.' });
      return;
    }

    req.user = {
      id: staff.id,
      staff_code: staff.staff_code,
      name: staff.name,
      email: staff.email,
      role: staff.role,
      shift: staff.shift,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export function requireRole(...allowedRoles: StaffRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action.' });
      return;
    }
    next();
  };
}

export function logAudit(
  user: AuthUser | { id?: number; name: string; role: string },
  action: string,
  entityType: string,
  entityId: string | number,
  details: string
) {
  db.prepare(
    `INSERT INTO audit_logs (staff_id, staff_name, staff_role, action, entity_type, entity_id, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(user.id ?? null, user.name, user.role, action, entityType, String(entityId), details);
}
