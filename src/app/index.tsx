import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SetupNotice, useSetupMessage } from '@/components/setup-notice';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth-context';
import { fetchCategories, fetchTransactions } from '@/lib/db';
import { formatDate, formatMoney, startOfMonthIso } from '@/lib/format';
import type { Category, Transaction } from '@/lib/types';

export default function HomeScreen() {
  const { session } = useAuth();
  const setupMessage = useSetupMessage();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!session) return;
    try {
      const [txns, cats] = await Promise.all([
        fetchTransactions(startOfMonthIso()),
        fetchCategories(),
      ]);
      setTransactions(txns);
      setCategories(cats);
    } catch {
      // Errors surface on the scan/transactions screens; keep home quiet.
    }
  }, [session]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const { totalSpend, byCategory } = useMemo(() => {
    const spend = transactions.filter((t) => t.amount < 0);
    const total = spend.reduce((sum, t) => sum + t.amount, 0);
    const catById = new Map(categories.map((c) => [c.id, c]));
    const grouped = new Map<string, { category: Category | null; total: number }>();
    for (const t of spend) {
      const key = t.category_id ?? 'uncategorized';
      const entry = grouped.get(key) ?? {
        category: t.category_id ? (catById.get(t.category_id) ?? null) : null,
        total: 0,
      };
      entry.total += t.amount;
      grouped.set(key, entry);
    }
    const rows = [...grouped.values()].sort((a, b) => a.total - b.total);
    return { totalSpend: total, byCategory: rows };
  }, [transactions, categories]);

  if (setupMessage) return <SetupNotice message={setupMessage} />;

  const maxCategoryTotal = Math.min(...byCategory.map((row) => row.total), -1);
  const monthName = new Date().toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  const recent = transactions.slice(0, 8);
  const catById = new Map(categories.map((c) => [c.id, c]));

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }>
          <ThemedText type="small" themeColor="textSecondary">
            {monthName} spending
          </ThemedText>
          <ThemedText type="title" style={styles.total}>
            {formatMoney(Math.abs(totalSpend))}
          </ThemedText>

          {byCategory.length === 0 ? (
            <ThemedView type="backgroundElement" style={styles.card}>
              <ThemedText themeColor="textSecondary">
                No transactions yet this month. Head to the Scan tab and add a bank
                screenshot to get started.
              </ThemedText>
            </ThemedView>
          ) : (
            <ThemedView type="backgroundElement" style={styles.card}>
              {byCategory.map((row, index) => (
                <View key={row.category?.id ?? `uncat-${index}`} style={styles.catRow}>
                  <View style={styles.catHeader}>
                    <View style={styles.catName}>
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: row.category?.color ?? '#9E9E9E' },
                        ]}
                      />
                      <ThemedText type="small">
                        {row.category?.name ?? 'Uncategorized'}
                      </ThemedText>
                    </View>
                    <ThemedText type="smallBold">
                      {formatMoney(Math.abs(row.total))}
                    </ThemedText>
                  </View>
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          backgroundColor: row.category?.color ?? '#9E9E9E',
                          width: `${Math.max(4, (row.total / maxCategoryTotal) * 100)}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
              ))}
            </ThemedView>
          )}

          {recent.length > 0 && (
            <>
              <ThemedText type="small" themeColor="textSecondary" style={styles.sectionLabel}>
                Recent
              </ThemedText>
              <ThemedView type="backgroundElement" style={styles.card}>
                {recent.map((t) => (
                  <View key={t.id} style={styles.txnRow}>
                    <View style={styles.txnLeft}>
                      <ThemedText type="small" numberOfLines={1}>
                        {t.merchant}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {formatDate(t.date)} ·{' '}
                        {t.category_id
                          ? (catById.get(t.category_id)?.name ?? 'Uncategorized')
                          : 'Uncategorized'}
                      </ThemedText>
                    </View>
                    <ThemedText type="smallBold">{formatMoney(t.amount)}</ThemedText>
                  </View>
                ))}
              </ThemedView>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  scroll: {
    padding: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.three,
  },
  total: { marginBottom: Spacing.two },
  card: {
    borderRadius: Spacing.four,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  sectionLabel: { marginTop: Spacing.two },
  catRow: { gap: Spacing.one },
  catHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  catName: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dot: { width: 10, height: 10, borderRadius: 5 },
  barTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(128,128,128,0.15)',
    overflow: 'hidden',
  },
  barFill: { height: 6, borderRadius: 3 },
  txnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.three,
  },
  txnLeft: { flex: 1, gap: 0 },
});
