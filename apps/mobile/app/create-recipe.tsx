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
import { router } from 'expo-router';
import {
  calculateMacros,
  convertToGrams,
  MEAL_LABELS,
  searchFoods,
  type Food,
  type MealIndex,
} from '@nutra/core';
import {
  generateId,
  getAllFoods,
  getFoodWithPortions,
  saveCustomRecipe,
  type CustomRecipeItem,
} from '../src/db/repository';
import { FoodAvatar } from '../src/components/FoodAvatar';
import { colors, radius } from '../src/theme/colors';
import { hapticLight, hapticSuccess } from '../src/utils/haptics';
import { promptFoodPhoto } from '../src/utils/photoPicker';

export default function CreateRecipeScreen() {
  const [name, setName] = useState('');
  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [meal, setMeal] = useState<MealIndex>(0);
  const [items, setItems] = useState<CustomRecipeItem[]>([]);
  const [allFoods, setAllFoods] = useState<Food[]>([]);
  const [query, setQuery] = useState('');

  // Active ingredient being configured
  const [pickedFood, setPickedFood] = useState<Food | null>(null);
  const [unitKey, setUnitKey] = useState<string>('p-0');
  const [amountText, setAmountText] = useState<string>('1');
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [ingToast, setIngToast] = useState<string | null>(null);

  useEffect(() => {
    getAllFoods().then(setAllFoods);
  }, []);

  const searchResults = useMemo(() => {
    if (!query.trim()) return [];
    return searchFoods(allFoods, query, { limit: 12 });
  }, [allFoods, query]);

  const totals = useMemo(() => calculateMacros(items), [items]);
  const totalGrams = useMemo(
    () => Math.round(items.reduce((acc, item) => acc + item.grams, 0) * 10) / 10,
    [items],
  );

  const unitOptions = useMemo(() => {
    if (!pickedFood) return [];
    const list: Array<{ key: string; label: string; grams: number }> = [];
    pickedFood.portions?.forEach((p, idx) => {
      list.push({ key: `p-${idx}`, label: `${p.label} (${p.grams} g)`, grams: p.grams });
    });
    list.push({ key: 'g', label: 'Gramos (g)', grams: 1 });
    return list;
  }, [pickedFood]);

  const handleSelectFood = async (food: Food) => {
    hapticLight();
    const detailed = (await getFoodWithPortions(food.id)) ?? food;
    setPickedFood(detailed);
    if (detailed.portions?.length) {
      setUnitKey('p-0');
      setAmountText('1');
    } else {
      setUnitKey('g');
      setAmountText('100');
    }
    setQuery('');
  };

  const handleAddIngredient = () => {
    if (!pickedFood) return;
    const selectedUnit = unitOptions.find((u) => u.key === unitKey) ?? unitOptions[0];
    const qty = Number(amountText.trim().replace(',', '.'));
    const grams = convertToGrams(qty, selectedUnit.grams);
    if (!Number.isFinite(grams) || grams <= 0) {
      Alert.alert('Cantidad inválida', 'Escribe una cantidad válida para este ingrediente.');
      return;
    }

    const portionLabel =
      selectedUnit.key === 'g'
        ? `${grams} g`
        : `${qty} × ${selectedUnit.label.replace(/\s*\(.*\)$/, '')}`;

    setItems((prev) => [
      ...prev,
      {
        foodId: pickedFood.id,
        name: pickedFood.name,
        emoji: pickedFood.emoji,
        portionLabel,
        grams,
        k: pickedFood.k,
        p: pickedFood.p,
        c: pickedFood.c,
        f: pickedFood.f,
      },
    ]);
    hapticLight();
    setIngToast(`✓ ${pickedFood.name} (${portionLabel}) añadido`);
    setTimeout(() => setIngToast(null), 2000);
    setPickedFood(null);
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      Alert.alert('Falta el nombre', 'Ponle un nombre a tu plato (ej. "Mi leche chocolatada").');
      return;
    }
    if (items.length === 0) {
      Alert.alert('Agrega ingredientes', 'Añade al menos un ingrediente a tu plato.');
      return;
    }

    setSaving(true);
    try {
      await saveCustomRecipe({
        id: generateId('rec'),
        name: cleanName,
        emoji: items[0]?.emoji || '🍲',
        imageUrl,
        meal,
        totalGrams: Math.max(1, totalGrams),
        items,
      });
      hapticSuccess();
      setSavedOk(true);
      setTimeout(() => router.back(), 350);
    } finally {
      setSaving(false);
    }
  };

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
          <Text style={styles.title}>Crear mi plato</Text>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* Live Nutrition Preview */}
          <View style={styles.previewCard}>
            <Text style={styles.kcalBig}>{Math.round(totals.k)} kcal</Text>
            <Text style={styles.previewSub}>
              P {totals.p.toFixed(1)} g · C {totals.c.toFixed(1)} g · G {totals.f.toFixed(1)} g ·{' '}
              {totalGrams} g
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>1. Datos del plato</Text>
            <View style={styles.photoRow}>
              <Pressable
                style={styles.photoBtn}
                onPress={() => {
                  hapticLight();
                  promptFoodPhoto(setImageUrl);
                }}
              >
                <FoodAvatar uri={imageUrl} emoji={items[0]?.emoji || '🍲'} size={64} rounded={16} />
                <Text style={styles.photoBtnText}>{imageUrl ? 'Cambiar' : '📷 Foto'}</Text>
              </Pressable>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.label}>Nombre</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ej. Mi leche chocolatada"
                  placeholderTextColor={colors.muted}
                  value={name}
                  onChangeText={setName}
                  maxLength={80}
                />
              </View>
            </View>

            <Text style={[styles.label, { marginTop: 14 }]}>¿Para qué momento del día es?</Text>
            <View style={styles.mealGrid}>
              {(
                [
                  { idx: 0, icon: '☀', label: 'Desayuno' },
                  { idx: 1, icon: '🥗', label: 'Almuerzo' },
                  { idx: 2, icon: '☾', label: 'Cena' },
                  { idx: 3, icon: '🍎', label: 'Snacks' },
                ] as Array<{ idx: MealIndex; icon: string; label: string }>
              ).map((opt) => {
                const active = meal === opt.idx;
                return (
                  <Pressable
                    key={opt.label}
                    style={[styles.mealCard, active && styles.mealCardActive]}
                    onPress={() => {
                      hapticLight();
                      setMeal(opt.idx);
                    }}
                  >
                    <Text style={styles.mealCardIcon}>{opt.icon}</Text>
                    <Text style={[styles.mealCardLabel, active && styles.mealCardLabelActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Add Ingredient Section */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>2. Ingredientes ({items.length})</Text>
            {ingToast ? <Text style={styles.ingToast}>{ingToast}</Text> : null}

            {items.map((item, idx) => (
              <View key={`${item.foodId}-${idx}`} style={styles.itemRow}>
                <Text style={styles.itemEmoji}>{item.emoji}</Text>
                <View style={styles.itemInfo}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  <Text style={styles.muted}>
                    {item.portionLabel} ({item.grams} g) ·{' '}
                    {Math.round((item.k * item.grams) / 100)} kcal
                  </Text>
                </View>
                <Pressable
                  style={styles.delBtn}
                  onPress={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Text style={styles.delText}>×</Text>
                </Pressable>
              </View>
            ))}

            {pickedFood ? (
              <View style={styles.pickerBox}>
                <View style={styles.between}>
                  <Text style={styles.pickedTitle}>
                    {pickedFood.emoji} {pickedFood.name}
                  </Text>
                  <Pressable onPress={() => setPickedFood(null)}>
                    <Text style={styles.cancelLink}>Cambiar</Text>
                  </Pressable>
                </View>

                <Text style={styles.label}>Cantidad</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  value={amountText}
                  onChangeText={setAmountText}
                />

                <Text style={styles.label}>Medida</Text>
                <View style={styles.pillsWrap}>
                  {unitOptions.map((opt) => {
                    const active = opt.key === unitKey;
                    return (
                      <Pressable
                        key={opt.key}
                        style={[styles.pill, active && styles.pillActive]}
                        onPress={() => {
                          hapticLight();
                          setUnitKey(opt.key);
                          if (opt.key === 'g' && amountText === '1') setAmountText('100');
                          if (opt.key !== 'g' && Number(amountText) >= 50) setAmountText('1');
                        }}
                      >
                        <Text style={[styles.pillText, active && styles.pillTextActive]}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Pressable style={styles.addIngBtn} onPress={handleAddIngredient}>
                  <Text style={styles.addIngText}>＋ Agregar ingrediente</Text>
                </Pressable>
              </View>
            ) : (
              <View style={{ marginTop: 10 }}>
                <TextInput
                  style={styles.input}
                  placeholder="Buscar ingrediente (cocoa, azúcar, leche…)"
                  placeholderTextColor={colors.muted}
                  value={query}
                  onChangeText={setQuery}
                  autoCorrect={false}
                />
                {searchResults.map((food) => (
                  <Pressable
                    key={food.id}
                    style={styles.searchRow}
                    onPress={() => handleSelectFood(food)}
                  >
                    <Text style={styles.itemEmoji}>{food.emoji}</Text>
                    <View style={styles.itemInfo}>
                      <Text style={styles.itemName}>{food.name}</Text>
                      <Text style={styles.muted}>{Math.round(food.k)} kcal / 100 g</Text>
                    </View>
                    <Text style={styles.plusText}>＋</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            style={[
              styles.saveBtn,
              savedOk && { backgroundColor: '#3B7D5C' },
              (saving || items.length === 0) && { opacity: 0.45 },
            ]}
            disabled={saving || savedOk || items.length === 0}
            onPress={handleSave}
          >
            <Text style={styles.saveBtnText}>
              {savedOk
                ? '✓ Plato guardado'
                : saving
                  ? 'Guardando…'
                  : `Guardar plato (${items.length} ${items.length === 1 ? 'ingrediente' : 'ingredientes'})`}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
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
  title: { fontSize: 20, fontWeight: '800', color: colors.text },
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  previewCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    alignItems: 'center',
    gap: 4,
  },
  kcalBig: { fontSize: 32, fontWeight: '800', color: colors.primary },
  previewSub: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 4 },
  photoBtn: { alignItems: 'center', gap: 4 },
  photoBtnText: { fontSize: 11, fontWeight: '700', color: colors.primary },
  ingToast: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: colors.pillBg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted },
  input: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 15,
    color: colors.text,
  },
  pillsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mealGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  mealCard: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  mealCardActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  mealCardIcon: { fontSize: 18 },
  mealCardLabel: { fontSize: 14, fontWeight: '700', color: colors.text },
  mealCardLabelActive: { color: '#FFFFFF' },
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
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  itemEmoji: { fontSize: 22 },
  itemInfo: { flex: 1, gap: 2 },
  itemName: { fontSize: 14, fontWeight: '700', color: colors.text },
  muted: { fontSize: 12, color: colors.muted },
  delBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  delText: { fontSize: 18, color: colors.muted, fontWeight: '700' },
  pickerBox: {
    marginTop: 10,
    padding: 14,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSoft,
    gap: 10,
  },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pickedTitle: { fontSize: 15, fontWeight: '800', color: colors.text, flex: 1 },
  cancelLink: { fontSize: 13, fontWeight: '700', color: colors.primary },
  addIngBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: 12,
    alignItems: 'center',
  },
  addIngText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  plusText: { fontSize: 18, fontWeight: '800', color: colors.primary },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  saveBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 16,
    alignItems: 'center',
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
});
