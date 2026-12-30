import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import {
  addDays,
  calculateFoodPortion,
  calculateMacros,
  calculateRecipeNutrition,
  localDateString,
  MEAL_LABELS,
  searchFoods,
  weekDates,
  type DailyGoal,
  type Food,
  type MacroTotals,
  type MealIndex,
} from '@nutra/core';
import { getBundledCatalog } from '../../src/db/client';
import { FoodAvatar } from '../../src/components/FoodAvatar';
import { getRecipeImage } from '../../src/assets/recipeImages';
import {
  addDiaryEntry,
  addPlanItem,
  clearShoppingChecks,
  generateId,
  generateWeekPlan,
  getAllFoods,
  getCustomRecipes,
  getEffectiveGoal,
  getFoodWithPortions,
  getPlanItemsForWeek,
  getShoppingChecks,
  logRecipeToDiary,
  removePlanItem,
  toggleShoppingCheck,
  type CustomRecipe,
  type PlanItem,
  type WeekPlanItemsMap,
} from '../../src/db/repository';
import { colors, radius } from '../../src/theme/colors';
import { hapticLight, hapticSuccess } from '../../src/utils/haptics';

const MEAL_ICONS = ['☀', '🥗', '☾', '🍎'] as const;
const SHORT_DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;

interface UnifiedRecipe {
  id: string;
  name: string;
  emoji: string;
  imageUrl?: string;
  meal: MealIndex;
  totalGrams: number;
  totals: MacroTotals;
  isCustom: boolean;
  ingredients: Array<{ foodId: string; name: string; grams: number }>;
}

interface ResolvedPlanItem {
  planItem: PlanItem;
  name: string;
  emoji: string;
  subtitle: string;
  totals: MacroTotals;
  recipe?: UnifiedRecipe;
  food?: Food;
  grams: number;
}

function dayPillInfo(dateStr: string): { weekday: string; dayNum: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return {
    weekday: SHORT_DAYS[new Date(y, m - 1, d).getDay()],
    dayNum: String(d),
  };
}

function shortRangeLabel(dates: string[]): string {
  const [, m1, d1] = dates[0].split('-');
  const [, m2, d2] = dates[dates.length - 1].split('-');
  return `${d1}/${m1} – ${d2}/${m2}`;
}

export default function PlanScreen() {
  const [weekStart, setWeekStart] = useState(() => localDateString());
  const dates = useMemo(() => weekDates(weekStart), [weekStart]);
  const [selectedDay, setSelectedDay] = useState(() => localDateString());

  const [planMap, setPlanMap] = useState<WeekPlanItemsMap>({});
  const [customRecipes, setCustomRecipes] = useState<CustomRecipe[]>([]);
  const [allFoods, setAllFoods] = useState<Food[]>([]);
  const [goal, setGoal] = useState<DailyGoal | null>(null);
  const [checks, setChecks] = useState<Set<string>>(new Set());

  // Modals
  const [pickingMeal, setPickingMeal] = useState<MealIndex | null>(null);
  const [pickerTab, setPickerTab] = useState<'recipes' | 'foods'>('recipes');
  const [showAllMealsInPicker, setShowAllMealsInPicker] = useState(false);
  const [foodQuery, setFoodQuery] = useState('');
  const [recentlyPickedKey, setRecentlyPickedKey] = useState<string | null>(null);
  const [shoppingOpen, setShoppingOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const catalog = useMemo(() => getBundledCatalog(), []);
  const catalogFoodMap = useMemo(() => new Map(catalog.base.map((f) => [f.id, f])), [catalog]);

  const foodById = useMemo(() => {
    const map = new Map<string, Food>(catalogFoodMap);
    for (const f of allFoods) map.set(f.id, f);
    return map;
  }, [catalogFoodMap, allFoods]);

  const allRecipes = useMemo<UnifiedRecipe[]>(() => {
    const customList: UnifiedRecipe[] = customRecipes.map((r) => ({
      id: r.id,
      name: r.name,
      emoji: r.emoji,
      imageUrl: r.imageUrl,
      meal: r.meal,
      totalGrams: r.totalGrams,
      totals: calculateMacros(r.items),
      isCustom: true,
      ingredients: r.items.map((i) => ({ foodId: i.foodId, name: i.name, grams: i.grams })),
    }));

    const bundledList: UnifiedRecipe[] = catalog.recipes.map((r) => ({
      id: r.id,
      name: r.name,
      emoji: r.emoji,
      meal: r.meal,
      totalGrams: r.yieldGrams,
      totals: calculateRecipeNutrition(r, catalogFoodMap),
      isCustom: false,
      ingredients: r.items.map(([foodId, grams]) => ({
        foodId,
        name: catalogFoodMap.get(foodId)?.name ?? foodId,
        grams,
      })),
    }));

    return [...customList, ...bundledList];
  }, [customRecipes, catalog, catalogFoodMap]);

  const recipeById = useMemo(() => new Map(allRecipes.map((r) => [r.id, r])), [allRecipes]);

  const loadData = useCallback(async () => {
    const [p, c, f, g, ch] = await Promise.all([
      getPlanItemsForWeek(dates),
      getCustomRecipes(),
      getAllFoods(),
      getEffectiveGoal(selectedDay),
      getShoppingChecks(),
    ]);
    setPlanMap(p);
    setCustomRecipes(c);
    setAllFoods(f);
    setGoal(g);
    setChecks(ch);
  }, [dates, selectedDay]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  const resolveItem = useCallback(
    (item: PlanItem): ResolvedPlanItem | null => {
      if (item.itemType === 'recipe') {
        const rec = recipeById.get(item.refId);
        if (!rec) return null;
        return {
          planItem: item,
          name: rec.name,
          emoji: rec.emoji,
          subtitle: `${Math.round(rec.totals.k)} kcal · P ${Math.round(rec.totals.p)}g`,
          totals: rec.totals,
          recipe: rec,
          grams: rec.totalGrams,
        };
      }
      const food = foodById.get(item.refId);
      if (!food) return null;
      const grams = item.grams ?? food.portions?.[0]?.grams ?? 100;
      const totals = calculateFoodPortion(food, grams);
      return {
        planItem: item,
        name: food.name,
        emoji: food.emoji,
        subtitle: `${grams} g · ${Math.round(totals.k)} kcal · P ${Math.round(totals.p)}g`,
        totals,
        food,
        grams,
      };
    },
    [recipeById, foodById],
  );

  const activeDayDate = dates.includes(selectedDay) ? selectedDay : dates[0];
  const activeDayPlan = planMap[activeDayDate] ?? { 0: [], 1: [], 2: [], 3: [] };

  const dayTotals = useMemo(() => {
    const acc: MacroTotals = { k: 0, p: 0, c: 0, f: 0 };
    for (const m of [0, 1, 2, 3] as MealIndex[]) {
      for (const item of activeDayPlan[m] ?? []) {
        const resolved = resolveItem(item);
        if (!resolved) continue;
        acc.k += resolved.totals.k;
        acc.p += resolved.totals.p;
        acc.c += resolved.totals.c;
        acc.f += resolved.totals.f;
      }
    }
    return acc;
  }, [activeDayPlan, resolveItem]);

  const shoppingList = useMemo(() => {
    const map = new Map<string, { foodId: string; name: string; grams: number }>();
    const addIngredient = (foodId: string, name: string, grams: number) => {
      const prev = map.get(foodId);
      if (prev) prev.grams = Math.round((prev.grams + grams) * 10) / 10;
      else map.set(foodId, { foodId, name, grams: Math.round(grams * 10) / 10 });
    };

    for (const d of dates) {
      const dayMeals = planMap[d];
      if (!dayMeals) continue;
      for (const m of [0, 1, 2, 3] as MealIndex[]) {
        for (const item of dayMeals[m] ?? []) {
          const resolved = resolveItem(item);
          if (!resolved) continue;
          if (resolved.recipe) {
            for (const ing of resolved.recipe.ingredients) {
              addIngredient(ing.foodId, ing.name, ing.grams);
            }
          } else if (resolved.food) {
            addIngredient(resolved.food.id, resolved.food.name, resolved.grams);
          }
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [dates, planMap, resolveItem]);

  const shiftWeek = (deltaDays: number) => {
    hapticLight();
    const nextStart = addDays(weekStart, deltaDays);
    setWeekStart(nextStart);
    setSelectedDay(nextStart);
  };

  const handlePickRecipe = async (recipeId: string) => {
    if (pickingMeal === null) return;
    await addPlanItem(activeDayDate, pickingMeal, 'recipe', recipeId, null);
    hapticSuccess();
    setRecentlyPickedKey(`r-${recipeId}`);
    setTimeout(() => setRecentlyPickedKey(null), 1000);
    await loadData();
  };

  const handlePickFood = async (food: Food) => {
    if (pickingMeal === null) return;
    const detailed = (await getFoodWithPortions(food.id)) ?? food;
    const grams = detailed.portions?.[0]?.grams ?? 100;
    await addPlanItem(activeDayDate, pickingMeal, 'food', detailed.id, grams);
    hapticSuccess();
    setRecentlyPickedKey(`f-${detailed.id}`);
    setTimeout(() => setRecentlyPickedKey(null), 1000);
    await loadData();
  };

  const handleRemoveItem = async (id: string) => {
    await removePlanItem(id);
    hapticLight();
    await loadData();
  };

  const handleGenerateWeek = () => {
    Alert.alert('Generar semana', '¿Reemplazar estos 7 días con una selección variada de comidas?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Generar',
        onPress: async () => {
          const shuffle = <T,>(arr: T[]): T[] => {
            const copy = [...arr];
            for (let i = copy.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [copy[i], copy[j]] = [copy[j], copy[i]];
            }
            return copy;
          };

          const byMeal: Record<MealIndex, string[]> = { 0: [], 1: [], 2: [], 3: [] };
          for (const m of [0, 1, 2, 3] as MealIndex[]) {
            // Prioritize user's custom dishes first, followed by shuffled curated recipes
            const mine = shuffle(allRecipes.filter((r) => r.meal === m && r.isCustom).map((r) => r.id));
            const curated = shuffle(allRecipes.filter((r) => r.meal === m && !r.isCustom).map((r) => r.id));
            byMeal[m] = [...mine, ...curated];
          }
          await generateWeekPlan(dates, byMeal);
          hapticSuccess();
          await loadData();
          showToast('✓ Semana generada');
        },
      },
    ]);
  };

  const handleSendDayToDiary = () => {
    const resolvedAll: Array<{ meal: MealIndex; item: ResolvedPlanItem }> = [];
    for (const m of [0, 1, 2, 3] as MealIndex[]) {
      for (const raw of activeDayPlan[m] ?? []) {
        const res = resolveItem(raw);
        if (res) resolvedAll.push({ meal: m, item: res });
      }
    }

    if (resolvedAll.length === 0) {
      Alert.alert('Día vacío', 'Agrega al menos un plato o alimento antes de pasar al Diario.');
      return;
    }

    Alert.alert(
      'Pasar al Diario',
      `¿Agregar ${resolvedAll.length} ${resolvedAll.length === 1 ? 'elemento' : 'elementos'} al Diario del ${activeDayDate}?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Agregar',
          onPress: async () => {
            for (const { meal, item } of resolvedAll) {
              if (item.recipe) {
                await logRecipeToDiary(activeDayDate, meal, {
                  id: item.recipe.id,
                  name: item.recipe.name,
                  emoji: item.recipe.emoji,
                  imageUrl: item.recipe.imageUrl,
                  totalGrams: item.recipe.totalGrams,
                  totals: item.recipe.totals,
                });
              } else if (item.food) {
                await addDiaryEntry({
                  id: generateId('ent'),
                  date: activeDayDate,
                  meal,
                  foodId: item.food.id,
                  name: item.food.name,
                  emoji: item.food.emoji,
                  imageUrl: item.food.imageUrl,
                  grams: item.grams,
                  k: item.food.k,
                  p: item.food.p,
                  c: item.food.c,
                  f: item.food.f,
                });
              }
            }
            hapticSuccess();
            showToast(`✓ ${resolvedAll.length} agregados al Diario`);
          },
        },
      ],
    );
  };

  const handleToggleCheck = async (foodId: string) => {
    const next = !checks.has(foodId);
    hapticLight();
    setChecks((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(foodId);
      else copy.delete(foodId);
      return copy;
    });
    await toggleShoppingCheck(foodId, next);
  };

  const handleClearChecks = async () => {
    await clearShoppingChecks();
    hapticLight();
    setChecks(new Set());
  };

  const pickerRecipes = useMemo(() => {
    if (pickingMeal === null) return [];
    const list = showAllMealsInPicker
      ? allRecipes
      : allRecipes.filter((r) => r.meal === pickingMeal);
    return list.sort(
      (a, b) => Number(b.isCustom) - Number(a.isCustom) || a.name.localeCompare(b.name, 'es'),
    );
  }, [allRecipes, pickingMeal, showAllMealsInPicker]);

  const pickerFoods = useMemo(() => {
    if (pickingMeal === null) return [];
    return searchFoods(allFoods, foodQuery, { meal: pickingMeal, limit: 40 });
  }, [allFoods, foodQuery, pickingMeal]);

  const currentPickerCount =
    pickingMeal !== null ? (activeDayPlan[pickingMeal] ?? []).length : 0;
  const checkedCount = shoppingList.filter((item) => checks.has(item.foodId)).length;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Plan</Text>
          <View style={styles.headerActions}>
            <Pressable style={styles.softBtn} onPress={handleGenerateWeek}>
              <Text style={styles.softBtnText}>✨ Generar</Text>
            </Pressable>
            <Pressable
              style={styles.primaryBtn}
              onPress={() => {
                hapticLight();
                setShoppingOpen(true);
              }}
            >
              <Text style={styles.primaryBtnText}>
                🛒 Compras{shoppingList.length > 0 ? ` (${shoppingList.length})` : ''}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Week Navigation */}
        <View style={styles.weekBar}>
          <Pressable style={styles.navBtn} onPress={() => shiftWeek(-7)}>
            <Text style={styles.navBtnText}>‹</Text>
          </Pressable>
          <Text style={styles.weekRange}>{shortRangeLabel(dates)}</Text>
          <Pressable style={styles.navBtn} onPress={() => shiftWeek(7)}>
            <Text style={styles.navBtnText}>›</Text>
          </Pressable>
        </View>

        {/* 7-Day Selector Strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.daysStrip}
        >
          {dates.map((d) => {
            const info = dayPillInfo(d);
            const active = d === activeDayDate;
            const dayObj = planMap[d];
            const itemCount = dayObj
              ? dayObj[0].length + dayObj[1].length + dayObj[2].length + dayObj[3].length
              : 0;
            return (
              <Pressable
                key={d}
                style={[styles.dayPill, active && styles.dayPillActive]}
                onPress={() => {
                  hapticLight();
                  setSelectedDay(d);
                }}
              >
                <Text style={[styles.dayWeekday, active && styles.dayTextActive]}>
                  {info.weekday}
                </Text>
                <Text style={[styles.dayNum, active && styles.dayTextActive]}>{info.dayNum}</Text>
                <View
                  style={[
                    styles.dayDot,
                    itemCount > 0 && (active ? styles.dayDotActive : styles.dayDotFilled),
                  ]}
                />
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Selected Day Summary vs Goal */}
        <View style={styles.summaryCard}>
          <View style={styles.between}>
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryKcal}>
                {Math.round(dayTotals.k)}{' '}
                <Text style={styles.summaryGoal}>/ {Math.round(goal?.k ?? 2200)} kcal</Text>
              </Text>
              <Text style={styles.muted}>
                P {Math.round(dayTotals.p)}g · C {Math.round(dayTotals.c)}g · G{' '}
                {Math.round(dayTotals.f)}g
              </Text>
            </View>
            <Pressable style={styles.sendBtn} onPress={handleSendDayToDiary}>
              <Text style={styles.sendBtnText}>＋ Al Diario</Text>
            </Pressable>
          </View>
        </View>

        {/* 4 Meal Slots (multiple items per meal!) */}
        {([0, 1, 2, 3] as MealIndex[]).map((mealIdx) => {
          const items = (activeDayPlan[mealIdx] ?? [])
            .map(resolveItem)
            .filter((x): x is ResolvedPlanItem => x !== null);
          const mealKcal = Math.round(items.reduce((sum, i) => sum + i.totals.k, 0));

          return (
            <View key={mealIdx} style={styles.card}>
              <View style={styles.between}>
                <View style={styles.row}>
                  <Text style={styles.mealIcon}>{MEAL_ICONS[mealIdx]}</Text>
                  <View>
                    <Text style={styles.mealTitle}>{MEAL_LABELS[mealIdx]}</Text>
                    <Text style={styles.muted}>{mealKcal} kcal</Text>
                  </View>
                </View>
                <Pressable
                  style={styles.chooseBtn}
                  onPress={() => {
                    hapticLight();
                    setPickerTab('recipes');
                    setShowAllMealsInPicker(false);
                    setFoodQuery('');
                    setPickingMeal(mealIdx);
                  }}
                >
                  <Text style={styles.chooseBtnText}>＋ Agregar</Text>
                </Pressable>
              </View>

              {items.map((resolved) => (
                <View key={resolved.planItem.id} style={styles.assignedRow}>
                  <Pressable
                    style={styles.assignedMain}
                    onPress={() => {
                      hapticLight();
                      if (resolved.recipe) {
                        router.push({
                          pathname: '/recipe-detail',
                          params: {
                            id: resolved.recipe.id,
                            custom: resolved.recipe.isCustom ? '1' : '0',
                          },
                        });
                      } else if (resolved.food) {
                        router.push({
                          pathname: '/food-detail',
                          params: {
                            foodId: resolved.food.id,
                            date: activeDayDate,
                            meal: String(mealIdx),
                          },
                        });
                      }
                    }}
                  >
                    <FoodAvatar
                      uri={resolved.recipe?.imageUrl ?? resolved.food?.imageUrl}
                      localSource={resolved.recipe ? getRecipeImage(resolved.recipe.id) : null}
                      emoji={resolved.emoji}
                      category={resolved.food?.category}
                      size={44}
                      rounded={12}
                    />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.assignedName}>{resolved.name}</Text>
                      <Text style={styles.muted}>{resolved.subtitle}</Text>
                    </View>
                  </Pressable>
                  <Pressable
                    style={styles.delBtn}
                    hitSlop={8}
                    onPress={() => handleRemoveItem(resolved.planItem.id)}
                  >
                    <Text style={styles.delText}>×</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          );
        })}
      </ScrollView>

      {/* Multi-add Picker Modal (Recipes + Individual Foods) */}
      <Modal
        visible={pickingMeal !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPickingMeal(null)}
      >
        <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>
                {pickingMeal !== null ? MEAL_LABELS[pickingMeal] : ''}
              </Text>
              <Text style={styles.muted}>
                {currentPickerCount} {currentPickerCount === 1 ? 'agregado' : 'agregados'}
              </Text>
            </View>
            <Pressable style={styles.primaryBtn} onPress={() => setPickingMeal(null)}>
              <Text style={styles.primaryBtnText}>Listo</Text>
            </Pressable>
          </View>

          {/* 2 Tabs: Platos y recetas | Alimentos */}
          <View style={styles.pickerTabRow}>
            <Pressable
              style={[styles.tabBtn, pickerTab === 'recipes' && styles.tabBtnActive]}
              onPress={() => {
                hapticLight();
                setPickerTab('recipes');
              }}
            >
              <Text style={[styles.tabBtnText, pickerTab === 'recipes' && styles.tabBtnTextActive]}>
                Platos y recetas
              </Text>
            </Pressable>
            <Pressable
              style={[styles.tabBtn, pickerTab === 'foods' && styles.tabBtnActive]}
              onPress={() => {
                hapticLight();
                setPickerTab('foods');
              }}
            >
              <Text style={[styles.tabBtnText, pickerTab === 'foods' && styles.tabBtnTextActive]}>
                Alimentos
              </Text>
            </Pressable>
          </View>

          {pickerTab === 'recipes' ? (
            <>
              <View style={styles.pickerFilterRow}>
                <Pressable
                  style={[styles.filterChip, !showAllMealsInPicker && styles.filterChipActive]}
                  onPress={() => setShowAllMealsInPicker(false)}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      !showAllMealsInPicker && styles.filterChipTextActive,
                    ]}
                  >
                    Sugeridas
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.filterChip, showAllMealsInPicker && styles.filterChipActive]}
                  onPress={() => setShowAllMealsInPicker(true)}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      showAllMealsInPicker && styles.filterChipTextActive,
                    ]}
                  >
                    Todas ({allRecipes.length})
                  </Text>
                </Pressable>
              </View>

              <ScrollView contentContainerStyle={styles.modalList}>
                {pickerRecipes.map((rec) => {
                  const justPicked = recentlyPickedKey === `r-${rec.id}`;
                  return (
                    <Pressable
                      key={rec.id}
                      style={[styles.pickerRow, justPicked && styles.pickerRowAdded]}
                      onPress={() => handlePickRecipe(rec.id)}
                    >
                      <FoodAvatar
                        uri={rec.imageUrl}
                        localSource={getRecipeImage(rec.id)}
                        emoji={rec.emoji}
                        size={46}
                        rounded={12}
                      />
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text style={styles.assignedName}>{rec.name}</Text>
                        <Text style={styles.muted}>
                          {rec.isCustom ? 'Mi plato · ' : ''}
                          {Math.round(rec.totals.k)} kcal · P {Math.round(rec.totals.p)}g
                        </Text>
                      </View>
                      <View style={[styles.addCircle, justPicked && styles.addCircleDone]}>
                        <Text style={[styles.plusIcon, justPicked && { color: '#FFFFFF' }]}>
                          {justPicked ? '✓' : '＋'}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </>
          ) : (
            <>
              <View style={styles.foodSearchWrap}>
                <TextInput
                  style={styles.foodSearchInput}
                  placeholder="Buscar pan de yema, mantequilla, leche…"
                  placeholderTextColor={colors.muted}
                  value={foodQuery}
                  onChangeText={setFoodQuery}
                  clearButtonMode="while-editing"
                  autoCorrect={false}
                />
              </View>
              <ScrollView contentContainerStyle={styles.modalList} keyboardShouldPersistTaps="handled">
                {pickerFoods.map((food) => {
                  const justPicked = recentlyPickedKey === `f-${food.id}`;
                  const portion = food.portions?.[0];
                  const grams = portion?.grams ?? 100;
                  const portionKcal = Math.round((food.k * grams) / 100);
                  return (
                    <Pressable
                      key={food.id}
                      style={[styles.pickerRow, justPicked && styles.pickerRowAdded]}
                      onPress={() => handlePickFood(food)}
                    >
                      <FoodAvatar
                        uri={food.imageUrl}
                        emoji={food.emoji}
                        category={food.category}
                        size={44}
                        rounded={12}
                      />
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text style={styles.assignedName}>{food.name}</Text>
                        <Text style={styles.muted}>
                          {portion ? `${portion.label} (${grams} g)` : `${grams} g`} · {portionKcal}{' '}
                          kcal
                        </Text>
                      </View>
                      <View style={[styles.addCircle, justPicked && styles.addCircleDone]}>
                        <Text style={[styles.plusIcon, justPicked && { color: '#FFFFFF' }]}>
                          {justPicked ? '✓' : '＋'}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </>
          )}
        </SafeAreaView>
      </Modal>

      {/* Shopping List Modal */}
      <Modal
        visible={shoppingOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShoppingOpen(false)}
      >
        <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>Lista de compras</Text>
              <Text style={styles.muted}>
                {checkedCount} / {shoppingList.length} listos · {shortRangeLabel(dates)}
              </Text>
            </View>
            <View style={styles.headerActions}>
              {checkedCount > 0 ? (
                <Pressable style={styles.softBtn} onPress={handleClearChecks}>
                  <Text style={styles.softBtnText}>Limpiar</Text>
                </Pressable>
              ) : null}
              <Pressable style={styles.primaryBtn} onPress={() => setShoppingOpen(false)}>
                <Text style={styles.primaryBtnText}>Listo</Text>
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.modalList}>
            {shoppingList.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.muted}>Sin ingredientes planificados esta semana.</Text>
              </View>
            ) : (
              shoppingList.map((item) => {
                const done = checks.has(item.foodId);
                return (
                  <Pressable
                    key={item.foodId}
                    style={[styles.shopRow, done && styles.shopRowDone]}
                    onPress={() => handleToggleCheck(item.foodId)}
                  >
                    <View style={[styles.checkbox, done && styles.checkboxDone]}>
                      {done ? <Text style={styles.checkmark}>✓</Text> : null}
                    </View>
                    <Text style={[styles.shopName, done && styles.shopNameDone]}>{item.name}</Text>
                    <Text style={styles.shopGrams}>{item.grams} g</Text>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {toastMsg ? (
        <View style={styles.toast}>
          <Text style={styles.toastText}>{toastMsg}</Text>
          {toastMsg.includes('Diario') ? (
            <Pressable
              style={styles.toastBtn}
              onPress={() => {
                setToastMsg(null);
                router.navigate('/(tabs)');
              }}
            >
              <Text style={styles.toastBtnText}>Ver</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 18, gap: 14, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: 26, fontWeight: '800', color: colors.text },
  headerActions: { flexDirection: 'row', gap: 8 },
  softBtn: {
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.sm,
  },
  softBtnText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  primaryBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.sm,
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  weekBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 8,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnText: { fontSize: 20, fontWeight: '700', color: colors.primary },
  weekRange: { fontSize: 14, fontWeight: '700', color: colors.text },
  daysStrip: { gap: 8 },
  dayPill: {
    width: 56,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 3,
  },
  dayPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dayWeekday: { fontSize: 11, fontWeight: '600', color: colors.muted },
  dayNum: { fontSize: 16, fontWeight: '800', color: colors.text },
  dayTextActive: { color: '#FFFFFF' },
  dayDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'transparent', marginTop: 2 },
  dayDotFilled: { backgroundColor: colors.accent },
  dayDotActive: { backgroundColor: '#D7E7D0' },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
  },
  summaryKcal: { fontSize: 20, fontWeight: '800', color: colors.primary },
  summaryGoal: { fontSize: 13, fontWeight: '600', color: colors.muted },
  sendBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.sm,
  },
  sendBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mealIcon: { fontSize: 20 },
  mealTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  chooseBtn: {
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.sm,
  },
  chooseBtnText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  assignedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  assignedMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  assignedEmoji: { fontSize: 26 },
  assignedName: { fontSize: 14, fontWeight: '700', color: colors.text },
  delBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  delText: { fontSize: 18, color: colors.muted, fontWeight: '700' },
  muted: { fontSize: 12, color: colors.muted },
  modalSafe: { flex: 1, backgroundColor: colors.bg },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    gap: 10,
  },
  modalTitle: { fontSize: 19, fontWeight: '800', color: colors.text },
  pickerTabRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tabBtnText: { fontSize: 13, fontWeight: '700', color: colors.text },
  tabBtnTextActive: { color: '#FFFFFF' },
  pickerFilterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: { backgroundColor: colors.surfaceSoft, borderColor: colors.primary },
  filterChipText: { fontSize: 12, fontWeight: '700', color: colors.muted },
  filterChipTextActive: { color: colors.primary },
  foodSearchWrap: { paddingHorizontal: 16, paddingTop: 10 },
  foodSearchInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    height: 46,
    fontSize: 15,
    color: colors.text,
  },
  modalList: { padding: 16, gap: 10, paddingBottom: 32 },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  pickerRowAdded: {
    borderColor: colors.accent,
    backgroundColor: '#FAFDF7',
  },
  addCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addCircleDone: {
    backgroundColor: colors.primary,
  },
  plusIcon: { fontSize: 18, fontWeight: '800', color: colors.primary },
  shopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  shopRowDone: { opacity: 0.6 },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxDone: { backgroundColor: colors.primary },
  checkmark: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  shopName: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.text },
  shopNameDone: { textDecorationLine: 'line-through', color: colors.muted },
  shopGrams: { fontSize: 13, fontWeight: '800', color: colors.primary },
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
    gap: 10,
  },
  toastText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', flex: 1 },
  toastBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  toastBtnText: { color: colors.text, fontSize: 12, fontWeight: '800' },
});
