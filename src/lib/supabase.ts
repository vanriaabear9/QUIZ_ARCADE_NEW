// Supabase client, set up the way the Expo guide recommends (docs.expo.dev/guides/using-supabase).
// If the two keys below are missing from .env, the app runs in local mode: everything is saved
// in SQLite on this one device, like before.
import 'expo-sqlite/localStorage/install';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** True when Supabase keys are set: classes, players and scores are shared between devices. */
export const isRemote = !!url && !!key;

export const supabase: SupabaseClient | null = isRemote
  ? createClient(url!, key!, {
      auth: {
        storage: localStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

// Only refresh the login token while the app is open, as the Expo guide suggests.
if (supabase) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
