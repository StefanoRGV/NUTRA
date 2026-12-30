import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  calculateFoodPortion,
  checkNutritionCoherence,
  convertToGrams,
  getFoodSourceTag,
  isLiquidFood,
  localDateString,
  MEAL_LABELS,
  type Food,
  type MealIndex,
} from '@nutra/core';
import {
  addDiaryEntry,
  deleteCustomFood,
  generateId,
  getDiaryEntryById,
  getFoodWithPortions,
  saveCustomPortion,
  updateDiaryEntry,
} from '../src/db/repository';
import { FoodAvatar } from '../src/components/FoodAvatar';
import { colors, radius } from '../src/theme/colors';

interface UnitOption {
  key: string;
  label: string;
  grams: number;
}

export default function FoodDetailScreen() {
  const params = useLocalSearchParams<{
    foodId?: string;
    entryId?: string;
    date?: string;
    meal?: string;
  }>();

  const date = params.date || localDateString();
  const isEditing = Boolean(params.entryId);

  const [food, setFood] = useState<Food | null>(null);
  const [meal, setMeal] = useState<MealIndex>((Number(params.meal ?? 0) as MealIndex) || 0);
  const [selectedUnitKey, setSelectedUnitKey] = useState<string>('g');
  const [amountText, setAmountText] = useState<string>('100');
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  // Custom measure inline form
  const [addingMeasure, setAddingMeasure] = useState(false);
  const [measureLabel, setMeasureLabel] = useState('');
  const [measureGrams, setMeasureGrams] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      if (params.entryId) {
        const entry = await getDiaryEntryById(params.entryId);
        if (!active || !entry) return;
        setMeal(entry.meal);
        setSelectedUnitKey('g');
        setAmountText(String(entry.grams));
        const dbFood = await getFoodWithPortions(entry.foodId);
        if (!active) return;
        setFood(
          dbFood ?? {
            id: entry.foodId,
            name: entry.name,
            emoji: entry.emoji,
            k: entry.k,
            p: entry.p,
            c: entry.c,
            f: entry.f,
          },
        );
      } else if (params.foodId) {
        const dbFood = await getFoodWithPortions(params.foodId);
        if (!active || !dbFood) return;
        setFood(dbFood);
        if (dbFood.portions && dbFood.portions.length > 0) {
          setSelectedUnitKey('p-0');
          setAmountText('1');
        } else {
          setSelectedUnitKey('g');
          setAmountText('100');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [params.entryId, params.foodId]);

  const isLiquid = food ? isLiquidFood(food) : false;
  const baseUnitLabel = isLiquid ? 'ml' : 'g';

  const unitOptions = useMemo<UnitOption[]>(() => {
    const list: UnitOption[] = [
      { key: 'g', label: isLiquid ? 'Mililitros (ml)' : 'Gramos (g)', grams: 1 },
    ];
    if (food?.portions) {
      food.portions.forEach((p, i) => {
        list.push({
          key: `p-${i}`,
          label: `${p.label} (${p.grams} ${baseUnitLabel})`,
          grams: p.grams,
        });
      });
    }
    return list;
  }, [food, isLiquid, baseUnitLabel]);

  const selectedUnit =
    unitOptions.find((u) => u.key === selectedUnitKey) ?? unitOptions[0];

  const grams = useMemo(() => {
    const parsed = Number(amountText.trim().replace(',', '.'));
    return convertToGrams(parsed, selectedUnit.grams);
  }, [amountText, selectedUnit]);

  const valid = Number.isFinite(grams) && grams >= 0.001 && grams <= 10000;
  const macros = useMemo(() => {
    if (!food || !valid) return { k: 0, p: 0, c: 0, f: 0 };
    return calculateFoodPortion(food, grams);
  }, [food, grams, valid]);

  const handleSelectUnit = (option: UnitOption) => {
    Haptics.selectionAsync().catch(() => {});
    setAddingMeasure(false);
    if (option.key === selectedUnitKey) return;
    if (Number.isFinite(grams)) {
      const converted = grams / option.grams;
      const rounded = Math.round(converted * 100) / 100;
      setAmountText(String(rounded));
    } else {
      setAmountText(option.key === 'g' ? '100' : '1');
    }
    setSelectedUnitKey(option.key);
  };

  const handleSaveCustomMeasure = async () => {
    if (!food) return;
    const label = measureLabel.trim();
    const g = Number(measureGrams.trim().replace(',', '.'));
    if (!label || !Number.isFinite(g) || g <= 0 || g > 5000) {
      Alert.alert('Medida inválida', 'Escribe un nombre (ej. "1 vaso") y su peso en gramos.');
      return;
    }
    try {
      await saveCustomPortion(food.id, label, g);
      const refreshed = await getFoodWithPortions(food.id);
      if (refreshed) {
        setFood(refreshed);
        const idx = refreshed.portions?.findIndex((p) => p.label === label && p.grams === g) ?? -1;
        setSelectedUnitKey(idx >= 0 ? `p-${idx}` : 'p-0');
        setAmountText('1');
      }
      setMeasureLabel('');
      setMeasureGrams('');
      setAddingMeasure(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      Alert.alert('No se pudo guardar', 'Este alimento ya no existe en tu catálogo.');
    }
  };

  const handleSave = async () => {
    if (!food || !valid || saving) return;
    setSaving(true);
    try {
      if (isEditing && params.entryId) {
        await updateDiaryEntry(params.entryId, grams, meal);
      } else {
        await addDiaryEntry({
          id: generateId('ent'),
          date,
          meal,
          foodId: food.id,
          name: food.name,
          emoji: food.emoji,
          imageUrl: food.imageUrl,
          grams,
          k: food.k,
          p: food.p,
          c: food.c,
          f: food.f,
        });
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setSavedOk(true);
      setTimeout(() => {
        router.back();
      }, 320);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCustom = () => {
    if (!food?.isCustom) return;
    Alert.alert('Eliminar alimento', `¿Eliminar "${food.name}" de tus alimentos personalizados?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          await deleteCustomFood(food.id);
          router.back();
        },
      },
    ]);
  };

  if (!food) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loadingWrap}>
          <Text style={styles.muted}>Cargando alimento…</Text>
        </View>
      </SafeAreaView>
    );
  }

  const sourceTag = getFoodSourceTag(food);
  const isScannedOrCustom = Boolean(food.isCustom || food.barcode);
  const coherence = checkNutritionCoherence(food);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backText}>‹</Text>
          </Pressable>
          <FoodAvatar
            uri={food.imageUrl}
            emoji={food.emoji}
            category={food.category}
            size={46}
            rounded={13}
          />
          <View style={styles.titleWrap}>
            <Text style={styles.title}>{food.name}</Text>
            <Text style={styles.subtitle}>
              {food.preparation && food.preparation !== 'Tal como se vende o sirve'
                ? `${food.preparation} · `
                : ''}
              {sourceTag ? `${sourceTag} · ` : ''}
              {food.k} kcal / 100 {baseUnitLabel}
            </Text>
          </View>
          {isScannedOrCustom && !isEditing ? (
            <View style={styles.headerActionCol}>
              <Pressable
                style={styles.editTagBtn}
                onPress={() =>
                  router.replace({
                    pathname: '/custom-food',
                    params: { editFoodId: food.id, date, meal: String(meal) },
                  })
                }
              >
                <Text style={styles.editTagText}>Editar</Text>
              </Pressable>
              {food.isCustom ? (
                <Pressable style={styles.delBtn} onPress={handleDeleteCustom}>
                  <Text style={styles.delText}>Borrar</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* Open Food Facts Label Coherence Banner */}
          {food.barcode && !food.isCustom ? (
            <View
              style={[
                styles.coherenceCard,
                coherence.coherent ? styles.coherenceOk : styles.coherenceWarn,
              ]}
            >
              <Text
                style={[
                  styles.coherenceText,
                  coherence.coherent ? styles.coherenceTextOk : styles.coherenceTextWarn,
                ]}
              >
                {coherence.coherent
                  ? '✓ Etiqueta coherente (Open Food Facts)'
                  : `⚠ Revisa el envase: macros ≈ ${coherence.expectedKcal} kcal vs ${coherence.reportedKcal} kcal`}
              </Text>
            </View>
          ) : null}

          {/* Live Macro Summary Card */}
          <View style={styles.previewCard}>
            <View style={styles.kcalBigWrap}>
              <Text style={styles.kcalBig}>{valid ? Math.round(macros.k) : '—'}</Text>
              <Text style={styles.kcalBigLabel}>
                kcal · {valid ? `${grams} ${baseUnitLabel}` : 'inválido'}
              </Text>
            </View>
            <View style={styles.macroGrid}>
              <View style={styles.macroBox}>
                <Text style={styles.macroBoxVal}>{valid ? macros.p.toFixed(1) : '—'} g</Text>
                <Text style={styles.macroBoxLabel}>Proteínas</Text>
              </View>
              <View style={styles.macroBox}>
                <Text style={styles.macroBoxVal}>{valid ? macros.c.toFixed(1) : '—'} g</Text>
                <Text style={styles.macroBoxLabel}>Carbos</Text>
              </View>
              <View style={styles.macroBox}>
                <Text style={styles.macroBoxVal}>{valid ? macros.f.toFixed(1) : '—'} g</Text>
                <Text style={styles.macroBoxLabel}>Grasas</Text>
              </View>
            </View>
          </View>

          {/* Amount Input */}
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>Cantidad</Text>
            <TextInput
              style={styles.amountInput}
              value={amountText}
              onChangeText={setAmountText}
              keyboardType="decimal-pad"
              placeholder="Ej. 100"
              placeholderTextColor={colors.muted}
            />

            <Text style={[styles.sectionLabel, { marginTop: 16 }]}>Medida</Text>
            <View style={styles.pillsWrap}>
              {unitOptions.map((opt) => {
                const active = !addingMeasure && opt.key === selectedUnitKey;
                return (
                  <Pressable
                    key={opt.key}
                    style={[styles.pill, active && styles.pillActive]}
                    onPress={() => handleSelectUnit(opt)}
                  >
                    <Text style={[styles.pillText, active && styles.pillTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
              <Pressable
                style={[styles.pillAdd, addingMeasure && styles.pillActive]}
                onPress={() => setAddingMeasure((v) => !v)}
              >
                <Text style={[styles.pillAddText, addingMeasure && styles.pillTextActive]}>
                  ＋ Mi medida
                </Text>
              </Pressable>
            </View>

            {addingMeasure ? (
              <View style={styles.customMeasureBox}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Nombre de la medida</Text>
                  <TextInput
                    style={styles.smallInput}
                    placeholder="Ej. 1 vaso, 1 taza, 1 scoop"
                    placeholderTextColor={colors.muted}
                    value={measureLabel}
                    onChangeText={setMeasureLabel}
                  />
                </View>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>
                    {isLiquid ? '¿Cuántos ml equivale?' : '¿Cuántos gramos pesa?'}
                  </Text>
                  <TextInput
                    style={styles.smallInput}
                    placeholder={isLiquid ? 'Ej. 240' : 'Ej. 50'}
                    placeholderTextColor={colors.muted}
                    keyboardType="decimal-pad"
                    value={measureGrams}
                    onChangeText={setMeasureGrams}
                  />
                </View>
                <Pressable style={styles.saveMeasureBtn} onPress={handleSaveCustomMeasure}>
                  <Text style={styles.saveMeasureText}>Guardar medida</Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          {/* Meal Selector */}
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>Comida</Text>
            <View style={styles.pillsWrap}>
              {MEAL_LABELS.map((label, idx) => {
                const mIdx = idx as MealIndex;
                const active = meal === mIdx;
                return (
                  <Pressable
                    key={label}
                    style={[styles.pill, active && styles.pillActive]}
                    onPress={() => setMeal(mIdx)}
                  >
                    <Text style={[styles.pillText, active && styles.pillTextActive]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {food.source ? (
            <Text style={styles.sourceNote}>
              Fuente nutricional (por 100 g): {food.source.name}
              {food.source.code ? ` · ${food.source.code}` : ''}
            </Text>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            style={[
              styles.submitBtn,
              savedOk && { backgroundColor: '#3B7D5C' },
              (!valid || saving) && styles.submitBtnDisabled,
            ]}
            disabled={!valid || saving || savedOk}
            onPress={handleSave}
          >
            <Text style={styles.submitText}>
              {savedOk
                ? isEditing
                  ? '✓ Registro actualizado'
                  : `✓ Agregado a ${MEAL_LABELS[meal]}`
                : saving
                  ? 'Guardando…'
                  : isEditing
                    ? 'Actualizar registro'
                    : `Agregar a ${MEAL_LABELS[meal]}`}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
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
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 12, color: colors.muted, marginTop: 2 },
  delBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerBg,
  },
  delText: { color: colors.dangerText, fontSize: 12, fontWeight: '700' },
  headerActionCol: { flexDirection: 'row', gap: 6 },
  editTagBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSoft,
  },
  editTagText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  coherenceCard: {
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  coherenceOk: { backgroundColor: colors.pillBg },
  coherenceWarn: { backgroundColor: '#FDF3E3' },
  coherenceText: { fontSize: 12, fontWeight: '700' },
  coherenceTextOk: { color: colors.primary },
  coherenceTextWarn: { color: '#9A5B13' },
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  previewCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
    gap: 16,
  },
  kcalBigWrap: { alignItems: 'center' },
  kcalBig: { fontSize: 40, fontWeight: '800', color: colors.primary, letterSpacing: -1 },
  kcalBigLabel: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  macroGrid: { flexDirection: 'row', gap: 10 },
  macroBox: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
  },
  macroBoxVal: { fontSize: 16, fontWeight: '800', color: colors.text },
  macroBoxLabel: { fontSize: 11, color: colors.muted, marginTop: 2 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
  },
  sectionLabel: { fontSize: 13, fontWeight: '700', color: colors.text, marginBottom: 8 },
  amountInput: {
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    height: 50,
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
  },
  pillsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { fontSize: 13, fontWeight: '600', color: colors.text },
  pillTextActive: { color: '#FFFFFF' },
  pillAdd: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSoft,
  },
  pillAddText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  customMeasureBox: {
    marginTop: 14,
    padding: 14,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    gap: 12,
  },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: colors.text },
  smallInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 15,
    color: colors.text,
  },
  saveMeasureBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
  },
  saveMeasureText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  sourceNote: { fontSize: 12, color: colors.muted, textAlign: 'center', paddingHorizontal: 8 },
  muted: { fontSize: 12, color: colors.muted },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 16,
    alignItems: 'center',
  },
  submitBtnDisabled: { opacity: 0.45 },
  submitText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
});
