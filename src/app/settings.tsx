import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SetupNotice, useSetupMessage } from '@/components/setup-notice';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth-context';
import { addCategory, fetchCategories } from '@/lib/db';
import type { Category } from '@/lib/types';

const PALETTE = [
  '#4CAF50',
  '#FF9800',
  '#2196F3',
  '#E91E63',
  '#9C27B0',
  '#00BCD4',
  '#F44336',
  '#3F51B5',
  '#8BC34A',
  '#795548',
];

export default function SettingsScreen() {
  const setupMessage = useSetupMessage();
  const { session } = useAuth();
  const theme = useTheme();
  const [categories, setCategories] = useState<Category[]>([]);
  const [newName, setNewName] = useState('');

  const load = useCallback(async () => {
    try {
      setCategories(await fetchCategories());
    } catch {
      // useSetupMessage covers config problems; ignore transient errors here.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!setupMessage) load();
    }, [load, setupMessage])
  );

  if (setupMessage) return <SetupNotice message={setupMessage} />;

  async function handleAdd() {
    const name = newName.trim();
    if (!name) return;
    try {
      const color = PALETTE[categories.length % PALETTE.length];
      await addCategory(name, color);
      setNewName('');
      await load();
    } catch (err) {
      Alert.alert('Could not add category', err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle" style={styles.heading}>
          Settings
        </ThemedText>

        <ThemedText type="small" themeColor="textSecondary">
          Categories
        </ThemedText>
        <FlatList
          data={categories}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <ThemedView type="backgroundElement" style={styles.row}>
              <View style={[styles.dot, { backgroundColor: item.color }]} />
              <ThemedText type="small">{item.name}</ThemedText>
            </ThemedView>
          )}
          ListFooterComponent={
            <View style={styles.addRow}>
              <TextInput
                style={[
                  styles.input,
                  { color: theme.text, backgroundColor: theme.backgroundElement },
                ]}
                placeholder="New category name"
                placeholderTextColor={theme.textSecondary}
                value={newName}
                onChangeText={setNewName}
                onSubmitEditing={handleAdd}
                returnKeyType="done"
              />
              <Pressable style={styles.addButton} onPress={handleAdd}>
                <ThemedText type="smallBold" style={styles.addButtonText}>
                  Add
                </ThemedText>
              </Pressable>
            </View>
          }
          ListFooterComponentStyle={styles.footer}
        />

        <ThemedText type="small" themeColor="textSecondary" style={styles.accountInfo}>
          Signed in anonymously · user {session?.user.id.slice(0, 8)}…
        </ThemedText>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, padding: Spacing.four, gap: Spacing.three },
  heading: { fontSize: 24, lineHeight: 32 },
  list: { gap: Spacing.two, paddingBottom: Spacing.four },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  addRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'center',
  },
  footer: { marginTop: Spacing.three },
  input: {
    flex: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
    fontSize: 14,
  },
  addButton: {
    backgroundColor: '#3c87f7',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderRadius: Spacing.three,
  },
  addButtonText: { color: '#ffffff' },
  accountInfo: { paddingBottom: BottomTabInset },
});
