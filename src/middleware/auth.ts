import type { SupabaseClient } from '@supabase/supabase-js';
import type { NextFunction, Request, Response } from 'express';
import { getOrCreateUser } from '../db/users.ts';
import { createUserSupabaseClient, serverSupabaseAuth } from '../lib/supabaseServer.ts';
import type { UserProfile } from '../types/forensics.ts';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  name?: string | null;
  picture?: string | null;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
  dbUser?: UserProfile;
  supabaseClient?: SupabaseClient;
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
    const { data, error } = await serverSupabaseAuth.auth.getUser(token);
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
    const supabaseClient = createUserSupabaseClient(token);
    req.user = verifiedUser;
    req.supabaseClient = supabaseClient;
    req.dbUser = await getOrCreateUser(
      supabaseClient,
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
