import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import {
  calculateMacros,
  calculateRecipeNutrition,
  localDateString,
  MEAL_LABELS,
  type DailyGoal,
  type Food,
  type MacroTotals,
  type MealIndex,
} from '@nutra/core';
import { getRecipeImage } from '../src/assets/recipeImages';
import { FoodAvatar } from '../src/components/FoodAvatar';
import { getBundledCatalog } from '../src/db/client';
import {
  getAllFoods,
  getCustomRecipes,
  getEffectiveGoal,
  logRecipeToDiary,
} from '../src/db/repository';
import { colors, radius } from '../src/theme/colors';
import { hapticLight, hapticSuccess } from '../src/utils/haptics';

const MEAL_ICONS = ['☀', '🥗', '☾', '🍎'] as const;
const PORTION_SCALES = [
  { label: '½', value: 0.5 },
  { label: '1×', value: 1 },
  { label: '1.5×', value: 1.5 },
  { label: '2×', value: 2 },
] as const;

interface RecipeIngredientView {
  foodId: string;
  name: string;
  emoji: string;
  imageUrl?: string;
  category?: string;
  grams: number;
  kcal: number;
  measureHint?: string;
}

interface RecipeViewModel {
  id: string;
  name: string;
  emoji: string;
  imageUrl?: string;
  meal: MealIndex;
  yieldGrams: number;
  totals: MacroTotals;
  steps: string[];
  note?: string;
  isCustom: boolean;
  ingredients: RecipeIngredientView[];
}

function buildSteps(raw?: string): string[] {
  if (!raw) return [];
  const parts = raw
    .split(/(?<=\.)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [raw];
}

function buildTips(totals: MacroTotals, meal: MealIndex, note?: string): string[] {
  const tips: string[] = [];
  if (note) tips.push(note);
  if (totals.p >= 25) {
    tips.push('Alta en proteína: excelente para saciedad y conservación muscular.');
  }
  if (totals.k <= 350 && meal === 2) {
    tips.push('Cena ligera y fácil de digerir antes de dormir.');
  }
  if (totals.c >= 45 && (meal === 0 || meal === 1)) {
    tips.push('Buen aporte de energía ideal para empezar el día o antes de entrenar.');
  }
  if (tips.length === 0) {
    tips.push('Puedes ajustar la porción arriba (½, 1×, 1.5×, 2×) según tus calorías restantes.');
  }
  return tips;
}

function formatMeasureHint(food: Food | undefined, grams: number): string | undefined {
  const ref = food?.portions?.[0];
  if (!ref || ref.grams <= 0) return undefined;
  const ratio = grams / ref.grams;
  if (ratio < 0.25 || ratio > 8) return undefined;
  const rounded = Math.round(ratio * 2) / 2; // nearest 0.5
  if (rounded <= 0) return undefined;
  if (rounded === 1) return ref.label;
  return `≈ ${rounded} × ${ref.label.replace(/^1\s+/, '')}`;
}

export default function RecipeDetailScreen() {
  const params = useLocalSearchParams<{ id?: string; custom?: string }>();
  const [recipe, setRecipe] = useState<RecipeViewModel | null>(null);
  const [goal, setGoal] = useState<DailyGoal | null>(null);
  const [scale, setScale] = useState<number>(1);
  const [targetMeal, setTargetMeal] = useState<MealIndex>(0);
  const [checkedIngs, setCheckedIngs] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const catalog = getBundledCatalog();
      const [allFoods, customList, currentGoal] = await Promise.all([
        getAllFoods(),
        getCustomRecipes(),
        getEffectiveGoal(localDateString()),
      ]);
      if (!active) return;
      setGoal(currentGoal);

      const foodMap = new Map<string, Food>(catalog.base.map((f) => [f.id, f]));
      for (const f of allFoods) foodMap.set(f.id, f);

      if (params.custom === '1') {
        const found = customList.find((r) => r.id === params.id);
        if (!found) return;
        const totals = calculateMacros(found.items);
        setTargetMeal(found.meal);
        setRecipe({
          id: found.id,
          name: found.name,
          emoji: found.emoji,
          imageUrl: found.imageUrl,
          meal: found.meal,
          yieldGrams: found.totalGrams,
          totals,
          steps: ['Combina todos tus ingredientes en las medidas indicadas y disfruta.'],
          isCustom: true,
          ingredients: found.items.map((item) => {
            const dbFood = foodMap.get(item.foodId);
            return {
              foodId: item.foodId,
              name: item.name,
              emoji: item.emoji,
              imageUrl: dbFood?.imageUrl,
              category: dbFood?.category,
              grams: item.grams,
              kcal: Math.round((item.k * item.grams) / 100),
              measureHint: item.portionLabel,
            };
          }),
        });
      } else {
        const found = catalog.recipes.find((r) => r.id === params.id);
        if (!found) return;
        const totals = calculateRecipeNutrition(found, foodMap);
        setTargetMeal(found.meal);
        setRecipe({
          id: found.id,
          name: found.name,
          emoji: found.emoji,
          meal: found.meal,
          yieldGrams: found.yieldGrams,
          totals,
          steps: buildSteps(found.steps),
          note: found.note,
          isCustom: false,
          ingredients: found.items.map(([foodId, grams]) => {
            const dbFood = foodMap.get(foodId);
            return {
              foodId,
              name: dbFood?.name ?? foodId,
              emoji: dbFood?.emoji ?? '🍽️',
              imageUrl: dbFood?.imageUrl,
              category: dbFood?.category,
              grams,
              kcal: Math.round(((dbFood?.k ?? 0) * grams) / 100),
              measureHint: formatMeasureHint(dbFood, grams),
            };
          }),
        });
      }
    })();
    return () => {
      active = false;
    };
  }, [params.id, params.custom]);

  const scaledTotals = useMemo<MacroTotals>(() => {
    if (!recipe) return { k: 0, p: 0, c: 0, f: 0 };
    return {
      k: recipe.totals.k * scale,
      p: recipe.totals.p * scale,
      c: recipe.totals.c * scale,
      f: recipe.totals.f * scale,
    };
  }, [recipe, scale]);

  const tips = useMemo(() => {
    if (!recipe) return [];
    return buildTips(scaledTotals, recipe.meal, recipe.note);
  }, [recipe, scaledTotals]);

  const toggleIngredient = (key: string) => {
    hapticLight();
    setCheckedIngs((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleLog = async () => {
    if (!recipe || saving || savedOk) return;
    setSaving(true);
    try {
      await logRecipeToDiary(
        localDateString(),
        targetMeal,
        {
          id: recipe.id,
          name: recipe.name,
          emoji: recipe.emoji,
          imageUrl: recipe.imageUrl,
          totalGrams: recipe.yieldGrams,
          totals: recipe.totals,
        },
        scale,
      );
      hapticSuccess();
      setSavedOk(true);
      setTimeout(() => {
        setSavedOk(false);
      }, 2200);
    } finally {
      setSaving(false);
    }
  };

  if (!recipe) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerEmpty}>
          <Text style={styles.muted}>Cargando receta…</Text>
        </View>
      </SafeAreaView>
    );
  }

  const localPhoto = recipe.isCustom ? null : getRecipeImage(recipe.id);
  const heroSource = localPhoto ?? (recipe.imageUrl ? { uri: recipe.imageUrl } : null);
  const dailyGoalPct = goal?.k ? Math.round((scaledTotals.k / goal.k) * 100) : null;
  const scaledYield = Math.round(recipe.yieldGrams * scale);

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Editorial Hero Image */}
        <View style={styles.heroWrap}>
          {heroSource ? (
            <Image
              source={heroSource}
              style={styles.heroImage}
              contentFit="cover"
              transition={200}
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={styles.heroFallback}>
              <Text style={styles.heroEmoji}>{recipe.emoji}</Text>
            </View>
          )}

          <SafeAreaView style={styles.heroOverlay} edges={['top']} pointerEvents="box-none">
            <Pressable style={styles.floatingBack} onPress={() => router.back()}>
              <Text style={styles.floatingBackText}>‹</Text>
            </Pressable>
            <View style={styles.mealBadge}>
              <Text style={styles.mealBadgeText}>
                {MEAL_ICONS[recipe.meal]} {MEAL_LABELS[recipe.meal]}
              </Text>
            </View>
          </SafeAreaView>
        </View>

        <View style={styles.body}>
          {/* Title & Yield */}
          <View style={styles.titleBlock}>
            <Text style={styles.title}>{recipe.name}</Text>
            <Text style={styles.subtitle}>
              ≈ {scaledYield} g preparados
              {dailyGoalPct !== null ? ` · ${dailyGoalPct}% de tu meta diaria` : ''}
            </Text>
          </View>

          {/* Nutrition & Portion Scale Card */}
          <View style={styles.card}>
            <View style={styles.between}>
              <View>
                <Text style={styles.kcalBig}>{Math.round(scaledTotals.k)} kcal</Text>
                <Text style={styles.muted}>Porción seleccionada</Text>
              </View>
              <View style={styles.scaleRow}>
                {PORTION_SCALES.map((opt) => {
                  const active = scale === opt.value;
                  return (
                    <Pressable
                      key={opt.label}
                      style={[styles.scalePill, active && styles.scalePillActive]}
                      onPress={() => {
                        hapticLight();
                        setScale(opt.value);
                      }}
                    >
                      <Text style={[styles.scaleText, active && styles.scaleTextActive]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.macroGrid}>
              <View style={styles.macroBox}>
                <Text style={[styles.macroVal, { color: '#2B654B' }]}>
                  {scaledTotals.p.toFixed(1)} g
                </Text>
                <Text style={styles.macroLabel}>Proteínas</Text>
              </View>
              <View style={styles.macroBox}>
                <Text style={[styles.macroVal, { color: '#D48A29' }]}>
                  {scaledTotals.c.toFixed(1)} g
                </Text>
                <Text style={styles.macroLabel}>Carbos</Text>
              </View>
              <View style={styles.macroBox}>
                <Text style={[styles.macroVal, { color: '#C76850' }]}>
                  {scaledTotals.f.toFixed(1)} g
                </Text>
                <Text style={styles.macroLabel}>Grasas</Text>
              </View>
            </View>
          </View>

          {/* Ingredients Checklist */}
          <View style={styles.card}>
            <View style={styles.between}>
              <Text style={styles.sectionTitle}>Ingredientes</Text>
              <Text style={styles.muted}>{recipe.ingredients.length} items</Text>
            </View>

            {recipe.ingredients.map((ing, idx) => {
              const key = `${ing.foodId}-${idx}`;
              const checked = checkedIngs.has(key);
              const scaledGrams = Math.round(ing.grams * scale * 10) / 10;
              const scaledIngKcal = Math.round(ing.kcal * scale);
              return (
                <Pressable
                  key={key}
                  style={[styles.ingRow, checked && styles.ingRowDone]}
                  onPress={() => toggleIngredient(key)}
                >
                  <FoodAvatar
                    uri={ing.imageUrl}
                    emoji={ing.emoji}
                    category={ing.category}
                    size={38}
                    rounded={10}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.ingName, checked && styles.ingNameDone]}>{ing.name}</Text>
                    <Text style={styles.muted}>
                      {scaledGrams} g{ing.measureHint ? ` · ${ing.measureHint}` : ''} ·{' '}
                      {scaledIngKcal} kcal
                    </Text>
                  </View>
                  <View style={[styles.checkCircle, checked && styles.checkCircleDone]}>
                    {checked ? <Text style={styles.checkMark}>✓</Text> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>

          {/* Preparation Steps */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Preparación</Text>
            {recipe.steps.map((step, idx) => (
              <View key={idx} style={styles.stepRow}>
                <View style={styles.stepNum}>
                  <Text style={styles.stepNumText}>{idx + 1}</Text>
                </View>
                <Text style={styles.stepText}>{step}</Text>
              </View>
            ))}
          </View>

          {/* Recommendations */}
          <View style={styles.tipCard}>
            <Text style={styles.tipTitle}>💡 Recomendaciones</Text>
            {tips.map((tip, idx) => (
              <Text key={idx} style={styles.tipText}>
                • {tip}
              </Text>
            ))}
          </View>

          {/* Target Meal Picker */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Registrar en</Text>
            <View style={styles.mealRow}>
              {MEAL_LABELS.map((label, idx) => {
                const m = idx as MealIndex;
                const active = targetMeal === m;
                return (
                  <Pressable
                    key={label}
                    style={[styles.mealPill, active && styles.mealPillActive]}
                    onPress={() => {
                      hapticLight();
                      setTargetMeal(m);
                    }}
                  >
                    <Text style={[styles.mealPillText, active && styles.mealPillTextActive]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Sticky Footer CTA */}
      <View style={styles.footer}>
        <Pressable
          style={[styles.ctaBtn, savedOk && styles.ctaBtnSaved, saving && { opacity: 0.6 }]}
          disabled={saving}
          onPress={handleLog}
        >
          <Text style={styles.ctaText}>
            {savedOk
              ? `✓ Agregado a ${MEAL_LABELS[targetMeal]}`
              : `＋ Agregar a ${MEAL_LABELS[targetMeal]} · ${Math.round(scaledTotals.k)} kcal`}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  centerEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingBottom: 28 },
  heroWrap: { width: '100%', height: 270, backgroundColor: colors.surfaceSoft },
  heroImage: { width: '100%', height: '100%' },
  heroFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSoft,
  },
  heroEmoji: { fontSize: 78 },
  heroOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  floatingBack: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  floatingBackText: { fontSize: 26, fontWeight: '700', color: colors.text, marginTop: -2 },
  mealBadge: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
  },
  mealBadgeText: { fontSize: 12, fontWeight: '700', color: colors.text },
  body: { padding: 18, gap: 14 },
  titleBlock: { gap: 4 },
  title: { fontSize: 24, fontWeight: '800', color: colors.text, lineHeight: 30 },
  subtitle: { fontSize: 13, fontWeight: '600', color: colors.muted },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 14,
  },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  kcalBig: { fontSize: 28, fontWeight: '800', color: colors.primary, letterSpacing: -0.5 },
  scaleRow: { flexDirection: 'row', gap: 6 },
  scalePill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  scalePillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  scaleText: { fontSize: 12, fontWeight: '700', color: colors.text },
  scaleTextActive: { color: '#FFFFFF' },
  macroGrid: { flexDirection: 'row', gap: 10 },
  macroBox: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 2,
  },
  macroVal: { fontSize: 16, fontWeight: '800' },
  macroLabel: { fontSize: 11, color: colors.muted, fontWeight: '600' },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  ingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  ingRowDone: { opacity: 0.55 },
  ingName: { fontSize: 14, fontWeight: '700', color: colors.text },
  ingNameDone: { textDecorationLine: 'line-through', color: colors.muted },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkMark: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumText: { fontSize: 12, fontWeight: '800', color: colors.primary },
  stepText: { flex: 1, fontSize: 14, color: colors.text, lineHeight: 21 },
  tipCard: {
    backgroundColor: colors.surfaceSoft,
    borderRadius: radius.lg,
    padding: 18,
    gap: 8,
  },
  tipTitle: { fontSize: 15, fontWeight: '800', color: colors.primary },
  tipText: { fontSize: 13, color: colors.text, lineHeight: 20 },
  mealRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mealPill: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  mealPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  mealPillText: { fontSize: 13, fontWeight: '700', color: colors.text },
  mealPillTextActive: { color: '#FFFFFF' },
  muted: { fontSize: 12, color: colors.muted },
  footer: {
    padding: 16,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  ctaBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 16,
    alignItems: 'center',
  },
  ctaBtnSaved: { backgroundColor: '#3B7D5C' },
  ctaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
