import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import type { Category } from '@/lib/types';

type Props = {
  visible: boolean;
  categories: Category[];
  title?: string;
  onSelect: (category: Category) => void;
  onClose: () => void;
};

export function CategoryPicker({ visible, categories, title, onSelect, onClose }: Props) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable>
          <ThemedView style={styles.sheet}>
            <ThemedText type="subtitle" style={styles.title}>
              {title ?? 'Pick a category'}
            </ThemedText>
            <FlatList
              data={categories}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.row}
                  onPress={() => {
                    onSelect(item);
                    onClose();
                  }}>
                  <View style={[styles.dot, { backgroundColor: item.color }]} />
                  <ThemedText>{item.name}</ThemedText>
                </Pressable>
              )}
            />
          </ThemedView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    borderTopLeftRadius: Spacing.four,
    borderTopRightRadius: Spacing.four,
    padding: Spacing.four,
    maxHeight: '70%',
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
    marginBottom: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
});
