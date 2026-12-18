import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_PUBLIC_KEY, supabaseProjectUrl } from '../supabaseClient.js';

const baseUrl = (process.env.SUPABASE_URL || supabaseProjectUrl).replace(
  /\/rest\/v1\/?$/,
  ''
);
const publicKey = process.env.SUPABASE_PUBLIC_KEY || SUPABASE_PUBLIC_KEY;

/**
 * Stateless server client for verifying incoming Supabase JWTs.
 */
export const serverSupabaseAuth = createClient(
  baseUrl,
  process.env.SUPABASE_SERVICE_ROLE_KEY || publicKey,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  }
);

/**
 * Request-scoped Supabase client carrying the authenticated user's JWT so
 * PostgreSQL Row Level Security (auth.uid() = user_id) is enforced on every query.
 */
export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  return createClient(baseUrl, publicKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function formatSupabaseDbError(error: any, fallbackMessage: string): Error {
  const code = String(error?.code || '');
  const message = String(error?.message || '');

  if (
    code === 'PGRST205' ||
    code === '42P01' ||
    message.includes('Could not find the table') ||
    message.includes('does not exist')
  ) {
    return new Error(
      'Supabase tables are not initialized yet. Run the SQL in supabase/schema.sql inside your Supabase SQL Editor.',
      { cause: error }
    );
  }

  return new Error(fallbackMessage, { cause: error });
}
