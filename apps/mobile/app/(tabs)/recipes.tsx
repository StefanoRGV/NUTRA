import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import {
  calculateMacros,
  calculateRecipeNutrition,
  localDateString,
  MEAL_LABELS,
  normalizeSearchText,
  type MealIndex,
} from '@nutra/core';
import { getBundledCatalog } from '../../src/db/client';
import { FoodAvatar } from '../../src/components/FoodAvatar';
import { getRecipeImage } from '../../src/assets/recipeImages';
import {
  deleteCustomRecipe,
  getCustomRecipes,
  logRecipeToDiary,
  type CustomRecipe,
} from '../../src/db/repository';
import { colors, radius } from '../../src/theme/colors';
import { hapticLight, hapticSuccess } from '../../src/utils/haptics';

const MEAL_ICONS = ['☀', '🥗', '☾', '🍎'] as const;
type MealFilter = 'all' | MealIndex;

export default function RecipesScreen() {
  const [customRecipes, setCustomRecipes] = useState<CustomRecipe[]>([]);
  const [loggedIds, setLoggedIds] = useState<Record<string, boolean>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [mealFilter, setMealFilter] = useState<MealFilter>('all');

  const { recipes, foodMap } = useMemo(() => {
    const catalog = getBundledCatalog();
    return {
      recipes: catalog.recipes,
      foodMap: new Map(catalog.base.map((f) => [f.id, f])),
    };
  }, []);

  const loadCustom = useCallback(async () => {
    const list = await getCustomRecipes();
    setCustomRecipes(list);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadCustom();
    }, [loadCustom]),
  );

  const normalizedQuery = normalizeSearchText(query);

  const filteredCustom = useMemo(() => {
    return customRecipes.filter((r) => {
      if (mealFilter !== 'all' && r.meal !== mealFilter) return false;
      if (!normalizedQuery) return true;
      const haystack = normalizeSearchText(
        [r.name, ...r.items.map((i) => i.name)].join(' '),
      );
      return haystack.includes(normalizedQuery);
    });
  }, [customRecipes, mealFilter, normalizedQuery]);

  const groupedCatalog = useMemo(() => {
    const mealsToShow: MealIndex[] = mealFilter === 'all' ? [0, 1, 2, 3] : [mealFilter];
    return mealsToShow
      .map((mealIdx) => {
        const list = recipes
          .filter((r) => {
            if (r.meal !== mealIdx) return false;
            if (!normalizedQuery) return true;
            const ingNames = r.items.map(([id]) => foodMap.get(id)?.name ?? '');
            const haystack = normalizeSearchText([r.name, ...ingNames].join(' '));
            return haystack.includes(normalizedQuery);
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        return { mealIdx, list };
      })
      .filter((group) => group.list.length > 0);
  }, [recipes, foodMap, mealFilter, normalizedQuery]);

  const markLogged = (id: string, msg: string) => {
    setLoggedIds((prev) => ({ ...prev, [id]: true }));
    setToastMsg(msg);
    setTimeout(() => {
      setLoggedIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, 2200);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const handleLogCustom = async (recipe: CustomRecipe) => {
    const totals = calculateMacros(recipe.items);
    await logRecipeToDiary(localDateString(), recipe.meal, {
      id: recipe.id,
      name: recipe.name,
      emoji: recipe.emoji,
      imageUrl: recipe.imageUrl,
      totalGrams: recipe.totalGrams,
      totals,
    });
    hapticSuccess();
    markLogged(recipe.id, `✓ ${recipe.name} agregado a ${MEAL_LABELS[recipe.meal]}`);
  };

  const handleDeleteCustom = (recipe: CustomRecipe) => {
    Alert.alert('Eliminar plato', `¿Eliminar "${recipe.name}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          await deleteCustomRecipe(recipe.id);
          await loadCustom();
        },
      },
    ]);
  };

  const handleLogCatalogRecipe = async (recipe: (typeof recipes)[number]) => {
    const totals = calculateRecipeNutrition(recipe, foodMap);
    await logRecipeToDiary(localDateString(), recipe.meal, {
      id: recipe.id,
      name: recipe.name,
      emoji: recipe.emoji,
      totalGrams: recipe.yieldGrams,
      totals,
    });
    hapticSuccess();
    markLogged(recipe.id, `✓ ${recipe.name} agregado a ${MEAL_LABELS[recipe.meal]}`);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.title}>Recetas</Text>
            <Pressable
              style={styles.createBtn}
              onPress={() => {
                hapticLight();
                router.push('/create-recipe');
              }}
            >
              <Text style={styles.createBtnText}>＋ Crear plato</Text>
            </Pressable>
          </View>

          <TextInput
            style={styles.searchInput}
            placeholder="Buscar receta o ingrediente…"
            placeholderTextColor={colors.muted}
            value={query}
            onChangeText={setQuery}
            clearButtonMode="while-editing"
            autoCorrect={false}
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterScroll}
          >
            {(
              [
                { key: 'all', label: 'Todas' },
                { key: 0, label: '☀ Desayuno' },
                { key: 1, label: '🥗 Almuerzo' },
                { key: 2, label: '☾ Cena' },
                { key: 3, label: '🍎 Snacks' },
              ] as Array<{ key: MealFilter; label: string }>
            ).map((item) => {
              const active = mealFilter === item.key;
              return (
                <Pressable
                  key={String(item.key)}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                  onPress={() => {
                    hapticLight();
                    setMealFilter(item.key);
                  }}
                >
                  <Text style={[styles.filterText, active && styles.filterTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Custom Dishes */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Mis platos ({filteredCustom.length})</Text>
            {customRecipes.length === 0 ? (
              <Pressable
                style={styles.emptyCustomCard}
                onPress={() => {
                  hapticLight();
                  router.push('/create-recipe');
                }}
              >
                <Text style={styles.emptyCustomTitle}>＋ Arma tu primer plato frecuente</Text>
                <Text style={styles.muted}>
                  Ej.: Mi leche chocolatada, batido post-entreno o ensalada favorita.
                </Text>
              </Pressable>
            ) : filteredCustom.length === 0 ? (
              <Text style={styles.muted}>No tienes platos propios en esta categoría.</Text>
            ) : (
              filteredCustom.map((recipe) => {
                const totals = calculateMacros(recipe.items);
                const isLogged = Boolean(loggedIds[recipe.id]);
                return (
                  <View key={recipe.id} style={styles.card}>
                    <Pressable
                      style={styles.row}
                      onPress={() => {
                        hapticLight();
                        router.push({
                          pathname: '/recipe-detail',
                          params: { id: recipe.id, custom: '1' },
                        });
                      }}
                    >
                      <FoodAvatar
                        uri={recipe.imageUrl}
                        emoji={recipe.emoji}
                        size={64}
                        rounded={16}
                      />
                      <View style={styles.info}>
                        <Text style={styles.name}>{recipe.name}</Text>
                        <Text style={styles.muted}>
                          {MEAL_ICONS[recipe.meal]} {MEAL_LABELS[recipe.meal]} ·{' '}
                          {Math.round(totals.k)} kcal
                        </Text>
                        <Text style={styles.ingredientsPreview}>
                          {recipe.items.map((i) => i.name).join(' · ')}
                        </Text>
                        <Text style={styles.macros}>
                          P {Math.round(totals.p)}g · C {Math.round(totals.c)}g · G{' '}
                          {Math.round(totals.f)}g
                        </Text>
                      </View>
                      <Pressable
                        style={styles.delBtn}
                        hitSlop={8}
                        onPress={() => handleDeleteCustom(recipe)}
                      >
                        <Text style={styles.delText}>×</Text>
                      </Pressable>
                    </Pressable>
                    <Pressable
                      style={[styles.logBtn, isLogged && styles.logBtnLogged]}
                      onPress={() => handleLogCustom(recipe)}
                    >
                      <Text style={styles.logBtnText}>
                        {isLogged
                          ? `✓ Agregado a ${MEAL_LABELS[recipe.meal]}`
                          : `＋ Agregar a ${MEAL_LABELS[recipe.meal]}`}
                      </Text>
                    </Pressable>
                  </View>
                );
              })
            )}
          </View>

          {/* Bundled Recipes grouped by meal */}
          {groupedCatalog.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.muted}>No encontramos recetas con esa búsqueda.</Text>
            </View>
          ) : (
            groupedCatalog.map(({ mealIdx, list }) => (
              <View key={mealIdx} style={styles.section}>
                <View style={styles.groupHeader}>
                  <Text style={styles.sectionTitle}>
                    {MEAL_ICONS[mealIdx]} {MEAL_LABELS[mealIdx]}
                  </Text>
                  <View style={styles.countPill}>
                    <Text style={styles.countPillText}>{list.length}</Text>
                  </View>
                </View>

                {list.map((recipe) => {
                  const nutrition = calculateRecipeNutrition(recipe, foodMap);
                  const isLogged = Boolean(loggedIds[recipe.id]);
                  const ingSummary = recipe.items
                    .map(([id]) => foodMap.get(id)?.name)
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <View key={recipe.id} style={styles.card}>
                      <Pressable
                        style={styles.row}
                        onPress={() => {
                          hapticLight();
                          router.push({
                            pathname: '/recipe-detail',
                            params: { id: recipe.id, custom: '0' },
                          });
                        }}
                      >
                        <FoodAvatar
                          localSource={getRecipeImage(recipe.id)}
                          emoji={recipe.emoji}
                          size={64}
                          rounded={16}
                        />
                        <View style={styles.info}>
                          <Text style={styles.name}>{recipe.name}</Text>
                          <Text style={styles.muted}>
                            {Math.round(nutrition.k)} kcal · ≈ {recipe.yieldGrams} g
                          </Text>
                          <Text style={styles.ingredientsPreview}>{ingSummary}</Text>
                          <Text style={styles.macros}>
                            P {Math.round(nutrition.p)}g · C {Math.round(nutrition.c)}g · G{' '}
                            {Math.round(nutrition.f)}g
                          </Text>
                        </View>
                        <Text style={styles.chevron}>›</Text>
                      </Pressable>
                      <Pressable
                        style={[styles.logBtnSoft, isLogged && styles.logBtnLogged]}
                        onPress={() => handleLogCatalogRecipe(recipe)}
                      >
                        <Text style={[styles.logBtnSoftText, isLogged && styles.logBtnText]}>
                          {isLogged
                            ? `✓ Agregado a ${MEAL_LABELS[recipe.meal]}`
                            : `＋ Agregar a ${MEAL_LABELS[recipe.meal]}`}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ))
          )}
        </ScrollView>

        {toastMsg ? (
          <View style={styles.toast}>
            <Text style={styles.toastText}>{toastMsg}</Text>
            <Pressable
              style={styles.toastAction}
              onPress={() => {
                hapticLight();
                setToastMsg(null);
                router.navigate('/(tabs)');
              }}
            >
              <Text style={styles.toastActionText}>Ver Diario</Text>
            </Pressable>
          </View>
        ) : null}
      </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 18, gap: 14, paddingBottom: 42 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 26, fontWeight: '800', color: colors.text },
  createBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.sm,
  },
  createBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  searchInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    height: 46,
    fontSize: 15,
    color: colors.text,
  },
  filterScroll: { gap: 8, paddingVertical: 2 },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterText: { fontSize: 13, fontWeight: '700', color: colors.text },
  filterTextActive: { color: '#FFFFFF' },
  section: { gap: 10 },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: colors.text },
  countPill: {
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  countPillText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  emptyCustomCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.accent,
    padding: 18,
    gap: 6,
  },
  emptyCustomTitle: { fontSize: 15, fontWeight: '700', color: colors.primary },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  emoji: { fontSize: 32, marginTop: 2 },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 15, fontWeight: '700', color: colors.text, lineHeight: 20 },
  muted: { fontSize: 12, color: colors.muted },
  ingredientsPreview: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  macros: { fontSize: 12, fontWeight: '600', color: colors.primary },
  chevron: { fontSize: 22, fontWeight: '600', color: colors.muted, alignSelf: 'center' },
  delBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  delText: { fontSize: 18, color: colors.muted, fontWeight: '700' },
  logBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: 12,
    alignItems: 'center',
  },
  logBtnLogged: {
    backgroundColor: '#3B7D5C',
  },
  logBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  logBtnSoft: {
    backgroundColor: colors.surfaceSoft,
    borderRadius: radius.sm,
    paddingVertical: 12,
    alignItems: 'center',
  },
  logBtnSoftText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    backgroundColor: colors.text,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  toastText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', flex: 1 },
  toastAction: {
    backgroundColor: colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  toastActionText: { color: colors.text, fontSize: 12, fontWeight: '800' },
});
