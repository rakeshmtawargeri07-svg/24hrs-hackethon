import type { SupabaseClient } from '@supabase/supabase-js';
import { formatSupabaseDbError } from '../lib/supabaseServer.ts';
import type { UserProfile } from '../types/forensics.ts';

interface ProfileRow {
  user_id: string;
  email: string;
  display_name: string | null;
  photo_url: string | null;
  default_confidence_threshold: number;
  include_limitations_in_exports: boolean;
  analyst_organization: string;
  created_at: string;
}

function mapProfileRow(row: ProfileRow): UserProfile {
  return {
    id: row.user_id,
    uid: row.user_id,
    email: row.email,
    displayName: row.display_name,
    photoUrl: row.photo_url,
    defaultConfidenceThreshold: row.default_confidence_threshold,
    includeLimitationsInExports: row.include_limitations_in_exports,
    analystOrganization: row.analyst_organization,
    createdAt: row.created_at,
  };
}

export async function getOrCreateUser(
  supabase: SupabaseClient,
  uid: string,
  email: string,
  displayName?: string | null,
  photoUrl?: string | null
): Promise<UserProfile> {
  const { data: existing, error: fetchError } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', uid)
    .maybeSingle();

  if (fetchError) {
    console.error('Supabase error in getOrCreateUser (select):', fetchError);
    throw formatSupabaseDbError(fetchError, 'Failed to load user profile.');
  }

  if (existing) {
    const row = existing as ProfileRow;
    const updates: Record<string, unknown> = { email };
    if (displayName && !row.display_name) {
      updates.display_name = displayName;
    }
    if (photoUrl !== undefined && photoUrl !== row.photo_url) {
      updates.photo_url = photoUrl;
    }

    if (
      updates.email !== row.email ||
      'display_name' in updates ||
      'photo_url' in updates
    ) {
      const { data: updated, error: updateError } = await supabase
        .from('profiles')
        .update(updates)
        .eq('user_id', uid)
        .select('*')
        .single();

      if (updateError) {
        console.error('Supabase error in getOrCreateUser (update):', updateError);
        throw formatSupabaseDbError(updateError, 'Failed to synchronize user account.');
      }
      return mapProfileRow(updated as ProfileRow);
    }

    return mapProfileRow(row);
  }

  const { data: created, error: insertError } = await supabase
    .from('profiles')
    .insert({
      user_id: uid,
      email,
      display_name: displayName ?? null,
      photo_url: photoUrl ?? null,
    })
    .select('*')
    .single();

  if (insertError) {
    console.error('Supabase error in getOrCreateUser (insert):', insertError);
    throw formatSupabaseDbError(insertError, 'Failed to create user profile.');
  }

  return mapProfileRow(created as ProfileRow);
}

export async function updateUserSettings(
  supabase: SupabaseClient,
  uid: string,
  updates: {
    displayName?: string;
    analystOrganization?: string;
    defaultConfidenceThreshold?: number;
    includeLimitationsInExports?: boolean;
  }
): Promise<UserProfile | undefined> {
  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (updates.displayName !== undefined) {
    payload.display_name = updates.displayName;
  }
  if (updates.analystOrganization !== undefined) {
    payload.analyst_organization = updates.analystOrganization;
  }
  if (updates.defaultConfidenceThreshold !== undefined) {
    payload.default_confidence_threshold = updates.defaultConfidenceThreshold;
  }
  if (updates.includeLimitationsInExports !== undefined) {
    payload.include_limitations_in_exports = updates.includeLimitationsInExports;
  }

  const { data, error } = await supabase
    .from('profiles')
    .update(payload)
    .eq('user_id', uid)
    .select('*')
    .maybeSingle();

  if (error) {
    console.error('Supabase error in updateUserSettings:', error);
    throw formatSupabaseDbError(error, 'Failed to update user settings.');
  }

  return data ? mapProfileRow(data as ProfileRow) : undefined;
}
