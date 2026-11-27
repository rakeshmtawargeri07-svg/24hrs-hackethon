import { createClient } from '@supabase/supabase-js';

// Replace these values with your Supabase project URL and publishable/anon public key.
export const SUPABASE_URL = 'https://qfvehklpeeihvclkafra.supabase.co/rest/v1/';
export const SUPABASE_PUBLIC_KEY = 'sb_publishable_HLs5rJdGCwZsacg6WtNKWQ_J_ORKqrB';

// Supabase JS expects the base project URL (without /rest/v1/).
export const supabaseProjectUrl = SUPABASE_URL.replace(/\/rest\/v1\/?$/, '');

export const supabase = createClient(supabaseProjectUrl, SUPABASE_PUBLIC_KEY);

export default supabase;
