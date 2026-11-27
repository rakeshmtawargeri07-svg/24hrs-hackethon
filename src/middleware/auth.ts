import { createClient } from '@supabase/supabase-js';
import { NextFunction, Request, Response } from 'express';
import { getOrCreateUser } from '../db/users.ts';
import { SUPABASE_PUBLIC_KEY, supabaseProjectUrl } from '../supabaseClient.js';

const serverSupabaseUrl = (process.env.SUPABASE_URL || supabaseProjectUrl).replace(
  /\/rest\/v1\/?$/,
  ''
);
const serverSupabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_PUBLIC_KEY ||
  SUPABASE_PUBLIC_KEY;

const serverSupabase = createClient(serverSupabaseUrl, serverSupabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

export interface AuthenticatedUser {
  uid: string;
  email: string;
  name?: string | null;
  picture?: string | null;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
  dbUser?: Awaited<ReturnType<typeof getOrCreateUser>>;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
  }

  const token = authHeader.split('Bearer ')[1]?.trim();
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
  }

  let verifiedUser: AuthenticatedUser;
  try {
    const { data, error } = await serverSupabase.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
    }

    const supaUser = data.user;
    const metadata = (supaUser.user_metadata ?? {}) as Record<string, unknown>;
    const displayName =
      typeof metadata.full_name === 'string' && metadata.full_name.trim()
        ? metadata.full_name.trim()
        : typeof metadata.name === 'string' && metadata.name.trim()
        ? metadata.name.trim()
        : supaUser.email
        ? supaUser.email.split('@')[0]
        : null;
    const picture =
      typeof metadata.avatar_url === 'string' && metadata.avatar_url.trim()
        ? metadata.avatar_url.trim()
        : null;

    verifiedUser = {
      uid: supaUser.id,
      email: supaUser.email || `${supaUser.id}@truthlens.local`,
      name: displayName,
      picture,
    };
  } catch (error) {
    console.error('Error verifying Supabase access token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }

  try {
    req.user = verifiedUser;
    req.dbUser = await getOrCreateUser(
      verifiedUser.uid,
      verifiedUser.email,
      verifiedUser.name ?? null,
      verifiedUser.picture ?? null
    );
    next();
  } catch (error: any) {
    console.error('Error synchronizing authenticated user record:', error);
    return res.status(500).json({ error: error?.message || 'Failed to synchronize user account.' });
  }
};
