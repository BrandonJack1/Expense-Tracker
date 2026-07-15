import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth-context';
import { isSupabaseConfigured } from '@/lib/supabase';

/**
 * Returns a blocking setup/auth message, or null when the app is ready
 * (Supabase configured + anonymous session established).
 */
export function useSetupMessage(): string | null {
  const { loading, session, error } = useAuth();

  if (!isSupabaseConfigured) {
    return 'Supabase is not configured.\n\nCopy .env.example to .env, fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY, then restart `npx expo start`.';
  }
  if (error) return error;
  if (loading) return 'Signing in…';
  if (!session) {
    return 'No session. Check your Supabase configuration and network connection.';
  }
  return null;
}

export function SetupNotice({ message }: { message: string }) {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle" style={styles.heading}>
          Setup needed
        </ThemedText>
        <ThemedText themeColor="textSecondary">{message}</ThemedText>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: {
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.five,
    gap: Spacing.three,
  },
  heading: { fontSize: 24, lineHeight: 32 },
});
