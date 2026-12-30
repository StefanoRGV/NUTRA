import React, { useEffect, useState } from 'react';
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
import { checkNutritionCoherence, localDateString, type Food, type FoodUnit } from '@nutra/core';
import { generateId, getFoodWithPortions, upsertFood } from '../src/db/repository';
import { publishToGlobalCache } from '../src/services/barcodeCache';
import { FoodAvatar } from '../src/components/FoodAvatar';
import { colors, radius } from '../src/theme/colors';
import { promptFoodPhoto } from '../src/utils/photoPicker';

function parseNum(raw: string): number {
  return Number(raw.trim().replace(',', '.'));
}

export default function CustomFoodScreen() {
  const params = useLocalSearchParams<{
    date?: string;
    meal?: string;
    barcode?: string;
    editFoodId?: string;
  }>();
  const date = params.date || localDateString();
  const meal = params.meal ?? '0';
  const isEditing = Boolean(params.editFoodId);

  const [name, setName] = useState('');
  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [unit, setUnit] = useState<FoodUnit>('g');
  const [barcode, setBarcode] = useState<string | undefined>(params.barcode || undefined);
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [portionLabel, setPortionLabel] = useState('');
  const [portionGrams, setPortionGrams] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!params.editFoodId) return;
    getFoodWithPortions(params.editFoodId).then((existing) => {
      if (!existing) return;
      setName(existing.name);
      setImageUrl(existing.imageUrl);
      setUnit(existing.unit === 'ml' ? 'ml' : 'g');
      setBarcode(existing.barcode);
      setKcal(String(existing.k));
      setProtein(String(existing.p));
      setCarbs(String(existing.c));
      setFat(String(existing.f));
      if (existing.portions?.[0]) {
        setPortionLabel(existing.portions[0].label);
        setPortionGrams(String(existing.portions[0].grams));
      }
    });
  }, [params.editFoodId]);

  const handleSave = async () => {
    const cleanName = name.trim();
    const k = parseNum(kcal);
    const p = parseNum(protein || '0');
    const c = parseNum(carbs || '0');
    const f = parseNum(fat || '0');

    if (!cleanName || cleanName.length > 90) {
      Alert.alert('Nombre requerido', 'Escribe el nombre del alimento.');
      return;
    }
    if (!Number.isFinite(k) || k < 0 || k > 1000) {
      Alert.alert('Calorías inválidas', `Ingresa las calorías por 100 ${unit} (0 a 1000).`);
      return;
    }
    if ([p, c, f].some((v) => !Number.isFinite(v) || v < 0 || v > 100)) {
      Alert.alert(
        'Macros inválidos',
        'Proteínas, carbohidratos y grasas deben estar entre 0 y 100 g.',
      );
      return;
    }

    const portions = [];
    const pGrams = parseNum(portionGrams);
    if (portionLabel.trim() && Number.isFinite(pGrams) && pGrams > 0 && pGrams <= 5000) {
      portions.push({ label: portionLabel.trim(), grams: pGrams, isCustom: true });
    }

    setSaving(true);
    try {
      const food: Food = {
        id: params.editFoodId || generateId('custom'),
        name: cleanName,
        emoji: unit === 'ml' ? '🥛' : '🍽️',
        k,
        p,
        c,
        f,
        unit,
        category: barcode ? 'Escaneados' : 'Mis alimentos',
        barcode,
        imageUrl,
        isCustom: true,
        portions: portions.length > 0 ? portions : undefined,
      };
      await upsertFood(food);
      if (food.barcode && checkNutritionCoherence(food).coherent) {
        publishToGlobalCache(food).catch(() => {});
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.replace({
        pathname: '/food-detail',
        params: { foodId: food.id, date, meal },
      });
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
          <Text style={styles.title}>{isEditing ? 'Editar etiqueta' : 'Crear alimento'}</Text>
          <Pressable style={styles.closeBtn} onPress={() => router.back()}>
            <Text style={styles.closeText}>Cancelar</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <View style={styles.photoRow}>
              <Pressable style={styles.photoBtn} onPress={() => promptFoodPhoto(setImageUrl)}>
                <FoodAvatar
                  uri={imageUrl}
                  emoji={unit === 'ml' ? '🥛' : '🍽️'}
                  category="Mis alimentos"
                  size={62}
                  rounded={16}
                />
                <Text style={styles.photoBtnText}>{imageUrl ? 'Cambiar' : '📷 Foto'}</Text>
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Nombre del alimento</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ej. Leche Gloria entera"
                  placeholderTextColor={colors.muted}
                  value={name}
                  onChangeText={setName}
                  maxLength={90}
                />
              </View>
            </View>
            {barcode ? <Text style={styles.note}>Código de barras: {barcode}</Text> : null}

            <Text style={[styles.label, { marginTop: 14 }]}>Tipo de medida base</Text>
            <View style={styles.unitRow}>
              <Pressable
                style={[styles.unitBtn, unit === 'g' && styles.unitBtnActive]}
                onPress={() => setUnit('g')}
              >
                <Text style={[styles.unitBtnText, unit === 'g' && styles.unitBtnTextActive]}>
                  Sólido (g)
                </Text>
              </Pressable>
              <Pressable
                style={[styles.unitBtn, unit === 'ml' && styles.unitBtnActive]}
                onPress={() => setUnit('ml')}
              >
                <Text style={[styles.unitBtnText, unit === 'ml' && styles.unitBtnTextActive]}>
                  Líquido (ml)
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.sectionTitle, { marginTop: 18 }]}>
              Información por 100 {unit}
            </Text>
            <View style={styles.grid}>
              <View style={styles.field}>
                <Text style={styles.label}>Calorías (kcal)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={colors.muted}
                  value={kcal}
                  onChangeText={setKcal}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Proteínas (g)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={colors.muted}
                  value={protein}
                  onChangeText={setProtein}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Carbohidratos (g)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={colors.muted}
                  value={carbs}
                  onChangeText={setCarbs}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Grasas (g)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={colors.muted}
                  value={fat}
                  onChangeText={setFat}
                />
              </View>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Porción habitual (opcional)</Text>
            <View style={styles.stackFields}>
              <View>
                <Text style={styles.label}>Nombre de la porción</Text>
                <TextInput
                  style={styles.input}
                  placeholder={unit === 'ml' ? 'Ej. 1 vaso, 1/2 taza' : 'Ej. 1 paquete, 1 scoop'}
                  placeholderTextColor={colors.muted}
                  value={portionLabel}
                  onChangeText={setPortionLabel}
                />
              </View>
              <View>
                <Text style={styles.label}>
                  {unit === 'ml' ? 'Cantidad en ml' : 'Peso en gramos'}
                </Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  placeholder={unit === 'ml' ? 'Ej. 240' : 'Ej. 42'}
                  placeholderTextColor={colors.muted}
                  value={portionGrams}
                  onChangeText={setPortionGrams}
                />
              </View>
            </View>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            style={[styles.submitBtn, saving && { opacity: 0.5 }]}
            disabled={saving}
            onPress={handleSave}
          >
            <Text style={styles.submitText}>
              {isEditing ? 'Guardar cambios' : 'Guardar y elegir porción'}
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
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  title: { fontSize: 20, fontWeight: '800', color: colors.text },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSoft,
  },
  closeText: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  content: { padding: 16, gap: 14 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 6 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  photoBtn: { alignItems: 'center', gap: 4 },
  photoBtnText: { fontSize: 11, fontWeight: '700', color: colors.primary },
  unitRow: { flexDirection: 'row', gap: 10 },
  unitBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  unitBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  unitBtnText: { fontSize: 13, fontWeight: '700', color: colors.text },
  unitBtnTextActive: { color: '#FFFFFF' },
  label: { fontSize: 12, fontWeight: '600', color: colors.muted, marginBottom: 6 },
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  stackFields: { gap: 12, marginTop: 6 },
  field: { width: '47%' },
  note: { fontSize: 12, color: colors.muted, marginTop: 6 },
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
  submitText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
});
