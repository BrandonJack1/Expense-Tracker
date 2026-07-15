import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CategoryPicker } from '@/components/category-picker';
import { SetupNotice, useSetupMessage } from '@/components/setup-notice';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import {
  deleteTransaction,
  fetchCategories,
  fetchTransactions,
  updateTransactionCategory,
  upsertMerchantRule,
} from '@/lib/db';
import { formatDate, formatMoney } from '@/lib/format';
import type { Category, Transaction } from '@/lib/types';

export default function TransactionsScreen() {
  const setupMessage = useSetupMessage();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editing, setEditing] = useState<Transaction | null>(null);

  const load = useCallback(async () => {
    try {
      const [txns, cats] = await Promise.all([fetchTransactions(), fetchCategories()]);
      setTransactions(txns);
      setCategories(cats);
    } catch (err) {
      Alert.alert('Load failed', err instanceof Error ? err.message : String(err));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!setupMessage) load();
    }, [load, setupMessage])
  );

  if (setupMessage) return <SetupNotice message={setupMessage} />;

  async function changeCategory(txn: Transaction, category: Category) {
    try {
      await updateTransactionCategory(txn.id, category.id);
      // Learning: manual corrections teach the merchant rule too.
      await upsertMerchantRule(txn.merchant, category.id);
      await load();
    } catch (err) {
      Alert.alert('Update failed', err instanceof Error ? err.message : String(err));
    }
  }

  function confirmDelete(txn: Transaction) {
    Alert.alert('Delete transaction?', `${txn.merchant} · ${formatMoney(txn.amount)}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteTransaction(txn.id);
            await load();
          } catch (err) {
            Alert.alert('Delete failed', err instanceof Error ? err.message : String(err));
          }
        },
      },
    ]);
  }

  const categoryById = new Map(categories.map((c) => [c.id, c]));

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle" style={styles.heading}>
          Transactions
        </ThemedText>
        <FlatList
          data={transactions}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              Nothing here yet — scan a bank screenshot to add transactions.
            </ThemedText>
          }
          renderItem={({ item }) => {
            const category = item.category_id
              ? categoryById.get(item.category_id)
              : undefined;
            return (
              <Pressable onPress={() => setEditing(item)} onLongPress={() => confirmDelete(item)}>
                <ThemedView type="backgroundElement" style={styles.row}>
                  <View
                    style={[styles.stripe, { backgroundColor: category?.color ?? '#9E9E9E' }]}
                  />
                  <View style={styles.rowBody}>
                    <View style={styles.rowTop}>
                      <ThemedText type="smallBold" numberOfLines={1} style={styles.merchant}>
                        {item.merchant}
                      </ThemedText>
                      <ThemedText type="smallBold">{formatMoney(item.amount)}</ThemedText>
                    </View>
                    <ThemedText type="small" themeColor="textSecondary">
                      {formatDate(item.date)} · {category?.name ?? 'Uncategorized'}
                    </ThemedText>
                  </View>
                </ThemedView>
              </Pressable>
            );
          }}
        />
        <CategoryPicker
          visible={editing !== null}
          categories={categories}
          title={editing ? `Category for ${editing.merchant}` : undefined}
          onSelect={(category) => {
            if (editing) changeCategory(editing, category);
          }}
          onClose={() => setEditing(null)}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, padding: Spacing.four },
  heading: { fontSize: 24, lineHeight: 32, marginBottom: Spacing.three },
  list: { gap: Spacing.two, paddingBottom: BottomTabInset + Spacing.four },
  empty: { textAlign: 'center', marginTop: Spacing.six },
  row: {
    flexDirection: 'row',
    borderRadius: Spacing.three,
    overflow: 'hidden',
  },
  stripe: { width: 4 },
  rowBody: { flex: 1, padding: Spacing.three, gap: 2 },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  merchant: { flex: 1 },
});
