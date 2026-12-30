import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  getFoodSourceTag,
  isVerifiedFood,
  localDateString,
  MEAL_LABELS,
  searchFoods,
  type Food,
  type MealIndex,
} from '@nutra/core';
import {
  addDiaryEntry,
  generateId,
  getAllFoods,
  getDiaryDay,
  getFoodUsageCounts,
  getFoodUsageCountsByMeal,
  getFoodWithPortions,
} from '../src/db/repository';
import { FoodAvatar } from '../src/components/FoodAvatar';
import { colors, radius } from '../src/theme/colors';
import { hapticLight, hapticSuccess } from '../src/utils/haptics';

const FREQUENT_TAB = '__frequent__';

export default function AddFoodScreen() {
  const params = useLocalSearchParams<{ date?: string; meal?: string }>();
  const date = params.date || localDateString();
  const meal = (Number(params.meal ?? 0) as MealIndex) || 0;

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [foods, setFoods] = useState<Food[]>([]);
  const [usageCounts, setUsageCounts] = useState<Map<string, number>>(new Map());
  const [mealUsageCounts, setMealUsageCounts] = useState<Map<string, number>>(new Map());
  const [loggedFoodIds, setLoggedFoodIds] = useState<Set<string>>(new Set());
  const [mealEntryCount, setMealEntryCount] = useState(0);
  const [quickAddingId, setQuickAddingId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    const [allFoods, counts, mealCounts, dayState] = await Promise.all([
      getAllFoods(),
      getFoodUsageCounts(),
      getFoodUsageCountsByMeal(meal),
      getDiaryDay(date),
    ]);
    setFoods(allFoods);
    setUsageCounts(counts);
    setMealUsageCounts(mealCounts);
    const mealEntries = dayState.entries.filter((e) => e.meal === meal);
    setMealEntryCount(mealEntries.length);
    setLoggedFoodIds(new Set(mealEntries.map((e) => e.foodId)));
  }, [date, meal]);

  useFocusEffect(
    useCallback(() => {
      refreshData();
    }, [refreshData]),
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const f of foods) set.add(f.category || 'Mis alimentos');
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [foods]);

  const results = useMemo(() => {
    if (selectedCategory === FREQUENT_TAB) {
      const frequentOnly = foods.filter((f) => (usageCounts.get(f.id) ?? 0) > 0);
      return searchFoods(frequentOnly, query, {
        meal,
        usageCounts,
        mealUsageCounts,
        limit: 60,
      });
    }
    return searchFoods(foods, query, {
      category: selectedCategory || undefined,
      meal,
      usageCounts,
      mealUsageCounts,
      limit: 60,
    });
  }, [foods, query, selectedCategory, meal, usageCounts, mealUsageCounts]);

  const openFood = (food: Food) => {
    hapticLight();
    router.push({
      pathname: '/food-detail',
      params: { foodId: food.id, date, meal: String(meal) },
    });
  };

  const handleQuickAdd = async (food: Food) => {
    if (quickAddingId) return;
    setQuickAddingId(food.id);
    try {
      const detailed = (await getFoodWithPortions(food.id)) ?? food;
      const defaultPortion = detailed.portions?.[0];
      const grams = defaultPortion ? defaultPortion.grams : 100;
      const portionText = defaultPortion ? defaultPortion.label : '100 g';

      await addDiaryEntry({
        id: generateId('ent'),
        date,
        meal,
        foodId: detailed.id,
        name: detailed.name,
        emoji: detailed.emoji,
        imageUrl: detailed.imageUrl,
        grams,
        k: detailed.k,
        p: detailed.p,
        c: detailed.c,
        f: detailed.f,
      });
      hapticSuccess();
      setLoggedFoodIds((prev) => new Set(prev).add(detailed.id));
      setMealEntryCount((c) => c + 1);
      setToastMsg(`✓ ${detailed.name} (${portionText})`);
      setTimeout(() => setToastMsg(null), 2200);
    } finally {
      setQuickAddingId(null);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backText}>‹</Text>
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>Agregar a {MEAL_LABELS[meal]}</Text>
          <Text style={styles.subtitle}>{date}</Text>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar pollo, cocoa, pan de yema, leche…"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          clearButtonMode="while-editing"
          autoCorrect={false}
        />
        <View style={styles.quickActions}>
          <Pressable
            style={styles.actionChip}
            onPress={() =>
              router.push({
                pathname: '/barcode-scanner',
                params: { date, meal: String(meal) },
              })
            }
          >
            <Text style={styles.actionChipText}>📷 Escanear</Text>
          </Pressable>
          <Pressable
            style={styles.actionChipSoft}
            onPress={() =>
              router.push({
                pathname: '/custom-food',
                params: { date, meal: String(meal) },
              })
            }
          >
            <Text style={styles.actionChipSoftText}>＋ Crear alimento</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.catContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catScroll}
        >
          {[
            { key: '', label: 'Todos' },
            ...(usageCounts.size > 0 ? [{ key: FREQUENT_TAB, label: '★ Frecuentes' }] : []),
            ...categories.map((c) => ({ key: c, label: c })),
          ].map((cat) => {
            const active = selectedCategory === cat.key;
            return (
              <Pressable
                key={cat.key || 'all'}
                style={[styles.catPill, active && styles.catPillActive]}
                onPress={() => {
                  hapticLight();
                  setSelectedCategory(cat.key);
                }}
              >
                <Text style={[styles.catText, active && styles.catTextActive]}>{cat.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={results}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.listContent, mealEntryCount > 0 && { paddingBottom: 96 }]}
        ListHeaderComponent={
          !query.trim() && !selectedCategory ? (
            <Text style={styles.listHint}>Sugeridos para {MEAL_LABELS[meal]}</Text>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No encontramos ese alimento</Text>
            <Text style={styles.emptySub}>
              Prueba otro nombre, escanea el código de barras o créalo manualmente.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const verified = isVerifiedFood(item);
          const sourceTag = getFoodSourceTag(item);
          const isAdded = loggedFoodIds.has(item.id);
          return (
            <View style={[styles.foodRow, isAdded && styles.foodRowAdded]}>
              <Pressable style={styles.foodRowMain} onPress={() => openFood(item)}>
                <FoodAvatar
                  uri={item.imageUrl}
                  emoji={item.emoji}
                  category={item.category}
                  size={44}
                />
                <View style={styles.foodInfo}>
                  <Text style={styles.foodName}>{item.name}</Text>
                  <View style={styles.metaRow}>
                    {sourceTag ? (
                      <View
                        style={[styles.badge, verified ? styles.badgeVerified : styles.badgeSoft]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            verified ? styles.badgeTextVerified : styles.badgeTextSoft,
                          ]}
                        >
                          {sourceTag}
                        </Text>
                      </View>
                    ) : null}
                    <Text style={styles.foodMeta}>
                      {Math.round(item.k)} kcal/100g · P {item.p}g
                    </Text>
                  </View>
                </View>
              </Pressable>
              <Pressable
                style={[styles.quickBtn, isAdded && styles.quickBtnAdded]}
                hitSlop={6}
                onPress={() => handleQuickAdd(item)}
              >
                <Text style={[styles.quickBtnText, isAdded && styles.quickBtnTextAdded]}>
                  {isAdded ? '✓' : '＋'}
                </Text>
              </Pressable>
            </View>
          );
        }}
      />

      {toastMsg ? (
        <View
          style={[styles.toast, mealEntryCount > 0 && { bottom: 84 }]}
          pointerEvents="none"
        >
          <Text style={styles.toastText}>{toastMsg}</Text>
        </View>
      ) : null}

      {mealEntryCount > 0 ? (
        <View style={styles.doneBar}>
          <Pressable
            style={styles.doneBtn}
            onPress={() => {
              hapticLight();
              router.back();
            }}
          >
            <Text style={styles.doneBtnText}>
              Listo · {mealEntryCount}{' '}
              {mealEntryCount === 1 ? 'alimento' : 'alimentos'} en {MEAL_LABELS[meal]}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: { fontSize: 24, color: colors.primary, fontWeight: '700', marginTop: -2 },
  titleWrap: { flex: 1 },
  title: { fontSize: 20, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 12, color: colors.muted },
  searchWrap: { paddingHorizontal: 16, gap: 10 },
  searchInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    height: 48,
    fontSize: 16,
    color: colors.text,
  },
  quickActions: { flexDirection: 'row', gap: 10 },
  actionChip: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: 11,
    alignItems: 'center',
  },
  actionChipText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  actionChipSoft: {
    flex: 1,
    backgroundColor: colors.surfaceSoft,
    borderRadius: radius.sm,
    paddingVertical: 11,
    alignItems: 'center',
  },
  actionChipSoftText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  catContainer: { marginTop: 12, marginBottom: 4 },
  catScroll: { paddingHorizontal: 16, gap: 8 },
  catPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  catText: { fontSize: 13, fontWeight: '600', color: colors.text },
  catTextActive: { color: '#FFFFFF' },
  listContent: { padding: 16, gap: 10, paddingBottom: 32 },
  listHint: { fontSize: 12, fontWeight: '700', color: colors.muted, marginBottom: 2 },
  foodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 10,
  },
  foodRowAdded: {
    borderColor: colors.accent,
    backgroundColor: '#FAFDF7',
  },
  foodRowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  emoji: { fontSize: 26 },
  foodInfo: { flex: 1, gap: 5 },
  foodName: { fontSize: 15, fontWeight: '700', color: colors.text, lineHeight: 20 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  badge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  badgeVerified: { backgroundColor: colors.pillBg },
  badgeSoft: { backgroundColor: colors.surfaceSoft },
  badgeText: { fontSize: 10, fontWeight: '700' },
  badgeTextVerified: { color: colors.primary },
  badgeTextSoft: { color: colors.muted },
  foodMeta: { fontSize: 12, color: colors.muted },
  quickBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickBtnAdded: {
    backgroundColor: colors.primary,
  },
  quickBtnText: { fontSize: 20, fontWeight: '800', color: colors.primary },
  quickBtnTextAdded: { color: '#FFFFFF', fontSize: 17 },
  emptyBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  emptySub: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 },
  toast: {
    position: 'absolute',
    bottom: 20,
    alignSelf: 'center',
    backgroundColor: colors.text,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.full,
  },
  toastText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  doneBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 14,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  doneBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 15,
    alignItems: 'center',
  },
  doneBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
