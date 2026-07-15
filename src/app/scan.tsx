import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CategoryPicker } from '@/components/category-picker';
import { SetupNotice, useSetupMessage } from '@/components/setup-notice';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import {
  fetchCategories,
  fetchMerchantRules,
  saveTransactions,
  upsertMerchantRule,
} from '@/lib/db';
import { formatDate, formatMoney } from '@/lib/format';
import { buildReviewItems, parseScreenshots, pickScreenshots } from '@/lib/scan';
import type { Category, ReviewItem } from '@/lib/types';

type Phase = 'idle' | 'parsing' | 'review' | 'saving';

export default function ScanScreen() {
  const setupMessage = useSetupMessage();
  const [phase, setPhase] = useState<Phase>('idle');
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pickingFor, setPickingFor] = useState<string | null>(null);

  if (setupMessage) return <SetupNotice message={setupMessage} />;

  async function startScan() {
    try {
      const images = await pickScreenshots();
      if (!images || images.length === 0) return;

      setPhase('parsing');
      const [parsed, cats, rules] = await Promise.all([
        parseScreenshots(images),
        fetchCategories(),
        fetchMerchantRules(),
      ]);

      if (parsed.length === 0) {
        setPhase('idle');
        Alert.alert(
          'No transactions found',
          'Nothing in those screenshots looked like a bank transaction. Try a clearer screenshot of your transaction list.'
        );
        return;
      }

      setCategories(cats);
      setItems(buildReviewItems(parsed, cats, rules));
      setPhase('review');
    } catch (err) {
      setPhase('idle');
      Alert.alert('Scan failed', err instanceof Error ? err.message : String(err));
    }
  }

  function setItemCategory(key: string, category: Category) {
    setItems((prev) =>
      prev.map((item) =>
        item.key === key
          ? {
              ...item,
              categoryId: category.id,
              category: category.name,
              needsReview: false,
              userConfirmed: true,
            }
          : item
      )
    );
  }

  function removeItem(key: string) {
    setItems((prev) => prev.filter((item) => item.key !== key));
  }

  async function save() {
    const unresolved = items.filter((item) => item.needsReview);
    if (unresolved.length > 0) {
      Alert.alert(
        'Categories needed',
        `${unresolved.length} transaction${unresolved.length === 1 ? '' : 's'} still need${unresolved.length === 1 ? 's' : ''} a category. Tap the highlighted rows to pick one.`
      );
      return;
    }
    try {
      setPhase('saving');
      const inserted = await saveTransactions(items);

      // Learning: every category the user explicitly picked becomes (or
      // strengthens) a merchant rule for next time.
      const confirmed = items.filter((item) => item.userConfirmed && item.categoryId);
      await Promise.all(
        confirmed.map((item) => upsertMerchantRule(item.merchant, item.categoryId!))
      );

      const skipped = items.length - inserted;
      setItems([]);
      setPhase('idle');
      Alert.alert(
        'Saved',
        `${inserted} transaction${inserted === 1 ? '' : 's'} saved${
          skipped > 0 ? `, ${skipped} duplicate${skipped === 1 ? '' : 's'} skipped` : ''
        }.`
      );
    } catch (err) {
      setPhase('review');
      Alert.alert('Save failed', err instanceof Error ? err.message : String(err));
    }
  }

  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const needingReview = items.filter((i) => i.needsReview).length;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        {phase === 'idle' && (
          <View style={styles.centered}>
            <ThemedText type="subtitle" style={styles.heading}>
              Scan a screenshot
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.hint}>
              Pick screenshots of your bank transactions and the AI will extract and
              categorize them. It learns from your corrections.
            </ThemedText>
            <Pressable style={styles.primaryButton} onPress={startScan}>
              <ThemedText type="smallBold" style={styles.primaryButtonText}>
                Choose screenshots
              </ThemedText>
            </Pressable>
          </View>
        )}

        {(phase === 'parsing' || phase === 'saving') && (
          <View style={styles.centered}>
            <ActivityIndicator size="large" />
            <ThemedText themeColor="textSecondary">
              {phase === 'parsing' ? 'Reading your screenshots…' : 'Saving…'}
            </ThemedText>
          </View>
        )}

        {phase === 'review' && (
          <>
            <View style={styles.reviewHeader}>
              <ThemedText type="subtitle" style={styles.heading}>
                Review
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {needingReview > 0
                  ? `${needingReview} need${needingReview === 1 ? 's' : ''} a category — tap to fix`
                  : 'Everything looks categorized. Save when ready.'}
              </ThemedText>
            </View>

            <ScrollView contentContainerStyle={styles.list}>
              {items.map((item) => {
                const category = item.categoryId
                  ? categoryById.get(item.categoryId)
                  : undefined;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => setPickingFor(item.key)}
                    onLongPress={() =>
                      Alert.alert('Remove transaction?', item.merchant, [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Remove',
                          style: 'destructive',
                          onPress: () => removeItem(item.key),
                        },
                      ])
                    }>
                    <ThemedView
                      type="backgroundElement"
                      style={[styles.itemCard, item.needsReview && styles.itemNeedsReview]}>
                      <View style={styles.itemTop}>
                        <ThemedText type="smallBold" numberOfLines={1} style={styles.merchant}>
                          {item.merchant}
                        </ThemedText>
                        <ThemedText type="smallBold">
                          {formatMoney(
                            item.direction === 'debit'
                              ? -Math.abs(item.amount)
                              : Math.abs(item.amount)
                          )}
                        </ThemedText>
                      </View>
                      <View style={styles.itemBottom}>
                        <ThemedText type="small" themeColor="textSecondary">
                          {formatDate(item.date)}
                        </ThemedText>
                        <View
                          style={[
                            styles.categoryChip,
                            { backgroundColor: (category?.color ?? '#9E9E9E') + '33' },
                          ]}>
                          <View
                            style={[
                              styles.dot,
                              { backgroundColor: category?.color ?? '#9E9E9E' },
                            ]}
                          />
                          <ThemedText type="small">
                            {item.needsReview
                              ? 'Pick a category'
                              : (category?.name ?? 'Uncategorized')}
                            {item.fromRule ? ' ✓' : ''}
                          </ThemedText>
                        </View>
                      </View>
                    </ThemedView>
                  </Pressable>
                );
              })}

              <View style={styles.actions}>
                <Pressable
                  style={styles.secondaryButton}
                  onPress={() => {
                    setItems([]);
                    setPhase('idle');
                  }}>
                  <ThemedText type="smallBold">Discard</ThemedText>
                </Pressable>
                <Pressable style={[styles.primaryButton, styles.saveButton]} onPress={save}>
                  <ThemedText type="smallBold" style={styles.primaryButtonText}>
                    Save {items.length}
                  </ThemedText>
                </Pressable>
              </View>
            </ScrollView>
          </>
        )}

        <CategoryPicker
          visible={pickingFor !== null}
          categories={categories}
          title={
            pickingFor
              ? `Category for ${items.find((i) => i.key === pickingFor)?.merchant ?? ''}`
              : undefined
          }
          onSelect={(category) => {
            if (pickingFor) setItemCategory(pickingFor, category);
          }}
          onClose={() => setPickingFor(null)}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, padding: Spacing.four },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.four,
    padding: Spacing.four,
  },
  heading: { fontSize: 24, lineHeight: 32 },
  hint: { textAlign: 'center' },
  primaryButton: {
    backgroundColor: '#3c87f7',
    paddingHorizontal: Spacing.five,
    paddingVertical: Spacing.three,
    borderRadius: Spacing.four,
  },
  primaryButtonText: { color: '#ffffff' },
  secondaryButton: {
    paddingHorizontal: Spacing.five,
    paddingVertical: Spacing.three,
    borderRadius: Spacing.four,
  },
  reviewHeader: { gap: Spacing.one, marginBottom: Spacing.three },
  list: { gap: Spacing.two, paddingBottom: BottomTabInset + Spacing.four },
  itemCard: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  itemNeedsReview: {
    borderWidth: 1.5,
    borderColor: '#FF9800',
  },
  itemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  merchant: { flex: 1 },
  itemBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Spacing.three,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: Spacing.three,
    marginTop: Spacing.three,
  },
  saveButton: { minWidth: 120, alignItems: 'center' },
});
