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

export type UserRole = StaffRole | 'Resident';

export interface AuthUser {
  id: number;
  staff_code: string;
  name: string;
  email: string;
  role: UserRole;
  shift: string;
  subType?: 'staff' | 'resident';
  residentId?: number;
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
    { subType: 'staff', id: user.id, role: user.role, email: user.email },
    JWT_SECRET,
    { expiresIn: rememberMe ? '14d' : '24h' }
  );
}

export function signResidentToken(resident: {
  id: number;
  resident_code: string;
  full_name: string;
}): string {
  return jwt.sign(
    {
      subType: 'resident',
      residentId: resident.id,
      residentCode: resident.resident_code,
      role: 'Resident',
    },
    JWT_SECRET,
    { expiresIn: '12h' }
  );
}

export function signQrChallengeToken(residentId: number, qrId: number): string {
  return jwt.sign(
    { subType: 'qr_challenge', residentId, qrId },
    JWT_SECRET,
    { expiresIn: '5m' }
  );
}

export function verifyQrChallengeToken(token: string): { residentId: number; qrId: number } | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET) as {
      subType?: string;
      residentId?: number;
      qrId?: number;
    };
    if (payload.subType !== 'qr_challenge' || !payload.residentId || !payload.qrId) {
      return null;
    }
    return { residentId: payload.residentId, qrId: payload.qrId };
  } catch {
    return null;
  }
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET) as {
      subType?: string;
      id?: number;
      residentId?: number;
    };

    if (payload.subType === 'qr_challenge') {
      res.status(401).json({ error: 'PIN verification is required to complete resident sign-in.' });
      return;
    }

    if (payload.subType === 'resident' && payload.residentId) {
      const residentAccount = db
        .prepare(
          `SELECT r.id AS resident_id, r.resident_code, r.full_name, r.room_number, r.wing, r.status AS resident_status,
                  rpa.active AS portal_active
           FROM residents r
           JOIN resident_portal_accounts rpa ON rpa.resident_id = r.id
           WHERE r.id = ?`
        )
        .get(payload.residentId) as
        | {
            resident_id: number;
            resident_code: string;
            full_name: string;
            room_number: string;
            wing: string;
            resident_status: string;
            portal_active: number;
          }
        | undefined;

      if (!residentAccount || residentAccount.portal_active !== 1 || residentAccount.resident_status === 'Discharged') {
        res.status(401).json({ error: 'Resident portal session expired or access has been deactivated.' });
        return;
      }

      req.user = {
        id: residentAccount.resident_id,
        residentId: residentAccount.resident_id,
        subType: 'resident',
        staff_code: residentAccount.resident_code,
        name: residentAccount.full_name,
        email: '',
        role: 'Resident',
        shift: `Room ${residentAccount.room_number} (${residentAccount.wing})`,
      };
      next();
      return;
    }

    const staff = db
      .prepare(
        `SELECT id, staff_code, name, email, role, shift, active
         FROM staff WHERE id = ?`
      )
      .get(payload.id ?? 0) as (AuthUser & { active: number }) | undefined;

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
      subType: 'staff',
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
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
  user: AuthUser | { id?: number; name: string; role: string; subType?: string },
  action: string,
  entityType: string,
  entityId: string | number,
  details: string
) {
  const isResidentActor = user.role === 'Resident' || user.subType === 'resident';
  const staffId = isResidentActor ? null : user.id ?? null;
  db.prepare(
    `INSERT INTO audit_logs (staff_id, staff_name, staff_role, action, entity_type, entity_id, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(staffId, user.name, user.role, action, entityType, String(entityId), details);
}
