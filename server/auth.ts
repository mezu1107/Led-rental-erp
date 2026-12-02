import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, hashPassword, verifyPassword } from './db.ts';

const RUNTIME_SECRET = process.env.ERP_JWT_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  'Super Admin': ['*'],
  'Production Manager': ['dashboard', 'products', 'categories', 'bom', 'workstations', 'manufacturing', 'work_orders', 'quality', 'wastage', 'warehouse', 'raw_materials', 'stock_movements', 'employees', 'reports'],
  'Inventory Manager': ['dashboard', 'products', 'raw_materials', 'warehouse', 'stock_movements', 'suppliers', 'purchase_orders', 'wastage', 'reports'],
  'QC Inspector': ['dashboard', 'products', 'manufacturing', 'work_orders', 'quality', 'wastage', 'reports'],
  'Sales Officer': ['dashboard', 'products', 'categories', 'customers', 'quotations', 'sales_orders', 'pos', 'invoices', 'reports'],
  'Accountant': ['dashboard', 'customers', 'invoices', 'payments', 'expenses', 'suppliers', 'purchase_orders', 'employees', 'reports', 'audit_logs'],
};

export function createToken(user: AuthUser): string {
  const payload = {
    sub: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', RUNTIME_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): AuthUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', RUNTIME_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      sub: string;
      name: string;
      email: string;
      role: string;
      exp: number;
    };
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return { id: parsed.sub, name: parsed.name, email: parsed.email, role: parsed.role };
  } catch {
    return null;
  }
}

export function isAdminClaimed(): boolean {
  if (process.env.ERP_ADMIN_PASSCODE && process.env.ERP_ADMIN_PASSCODE.trim().length > 0) {
    return true;
  }
  const row = db.prepare('SELECT admin_claimed FROM auth_config WHERE id = 1').get() as
    | { admin_claimed: number }
    | undefined;
  return Boolean(row?.admin_claimed);
}

export function claimAdminPassword(password: string, name?: string, email?: string): AuthUser {
  const trimmed = password.trim();
  if (trimmed.length < 6) {
    throw new Error('Admin password must be at least 6 characters.');
  }
  if (isAdminClaimed()) {
    throw new Error('Super Admin credentials have already been claimed.');
  }
  const hashed = hashPassword(trimmed);
  const targetEmail = (email?.trim() || 'danish.raza@lumenforge.io').toLowerCase();
  const targetName = name?.trim() || 'Danish Raza';
  db.prepare(
    'UPDATE system_users SET name = ?, email = ?, password_hash = ?, status = ? WHERE id = ?'
  ).run(targetName, targetEmail, hashed, 'Active', 'USR-001');
  db.prepare('UPDATE auth_config SET admin_claimed = 1, updated_at = ? WHERE id = 1').run(
    new Date().toISOString()
  );
  return { id: 'USR-001', name: targetName, email: targetEmail, role: 'Super Admin' };
}

export function authenticateCredentials(email: string, password: string): AuthUser | null {
  const cleanEmail = email.trim().toLowerCase();
  const envPass = process.env.ERP_ADMIN_PASSCODE?.trim();
  if (envPass && cleanEmail === 'danish.raza@lumenforge.io') {
    if (password === envPass) {
      return {
        id: 'USR-001',
        name: 'Danish Raza',
        email: 'danish.raza@lumenforge.io',
        role: 'Super Admin',
      };
    }
    return null;
  }

  const row = db
    .prepare('SELECT id, name, email, role, password_hash, status FROM system_users WHERE LOWER(email) = ?')
    .get(cleanEmail) as
    | { id: string; name: string; email: string; role: string; password_hash: string; status: string }
    | undefined;

  if (!row || row.status !== 'Active') return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return { id: row.id, name: row.name, email: row.email, role: row.role };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice(7).trim();
  const user = verifyToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }
  req.user = user;
  next();
}

export function requireModuleAccess(moduleKey: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const allowed = ROLE_PERMISSIONS[user.role] || [];
    if (allowed.includes('*') || allowed.includes(moduleKey)) {
      next();
      return;
    }
    res.status(403).json({ error: `Role '${user.role}' does not have permission for ${moduleKey}` });
  };
}
