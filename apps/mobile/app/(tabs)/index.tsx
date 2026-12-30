import React, { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  addDays,
  calculateMacros,
  localDateString,
  MEAL_LABELS,
  type MealIndex,
} from '@nutra/core';
import { CalorieRing } from '../../src/components/CalorieRing';
import { FoodAvatar } from '../../src/components/FoodAvatar';
import { getRecipeImage } from '../../src/assets/recipeImages';
import {
  addWater,
  copyPreviousDayEntries,
  getDiaryDay,
  softDeleteDiaryEntry,
  type DiaryDayState,
} from '../../src/db/repository';
import { colors, radius } from '../../src/theme/colors';
import { hapticLight } from '../../src/utils/haptics';

const MEAL_ICONS = ['☀', '🥗', '☾', '🍎'] as const;

export default function DiaryScreen() {
  const [date, setDate] = useState(() => localDateString());
  const [dayState, setDayState] = useState<DiaryDayState | null>(null);

  const loadDay = useCallback(async (targetDate: string) => {
    const data = await getDiaryDay(targetDate);
    setDayState((current) => (current?.date === targetDate || !current ? data : data));
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getDiaryDay(date).then((data) => {
        if (active) setDayState(data);
      });
      return () => {
        active = false;
      };
    }, [date]),
  );

  const handleWater = async (delta: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const nextMl = await addWater(date, delta);
    setDayState((prev) => (prev ? { ...prev, waterMl: nextMl } : prev));
  };

  const handleDeleteEntry = (id: string, name: string) => {
    Alert.alert('Eliminar alimento', `¿Quitar "${name}" de este día?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          await softDeleteDiaryEntry(id);
          await loadDay(date);
        },
      },
    ]);
  };

  const handleCopyYesterday = () => {
    Alert.alert('Copiar ayer', '¿Agregar las comidas del día anterior a este día?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Copiar',
        onPress: async () => {
          try {
            const count = await copyPreviousDayEntries(date);
            if (count === 0) {
              Alert.alert('Sin registros', 'No hay comidas registradas el día anterior.');
              return;
            }
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            await loadDay(date);
          } catch (err) {
            Alert.alert(
              'No se pudo copiar',
              err instanceof Error ? err.message : 'Intenta nuevamente.',
            );
          }
        },
      },
    ]);
  };

  const totals = calculateMacros(dayState?.entries ?? []);
  const goal = dayState?.goal;
  const waterMl = dayState?.waterMl ?? 0;
  const GLASS_ML = 250;
  const glassesDrunk = Math.round(waterMl / GLASS_ML);
  const glassesGoal = Math.max(1, Math.round((goal?.water ?? 2500) / GLASS_ML));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Text style={styles.brand}>
              nutra<Text style={styles.dot}>●</Text>
            </Text>
            <View style={styles.dateRow}>
              <Pressable
                style={styles.dateBtn}
                onPress={() => {
                  hapticLight();
                  setDate((d) => addDays(d, -1));
                }}
              >
                <Text style={styles.dateBtnText}>‹</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticLight();
                  setDate(localDateString());
                }}
              >
                <Text style={styles.dateLabel}>{date}</Text>
              </Pressable>
              <Pressable
                style={styles.dateBtn}
                onPress={() => {
                  hapticLight();
                  setDate((d) => addDays(d, 1));
                }}
              >
                <Text style={styles.dateBtnText}>›</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.summaryCard}>
            <View style={styles.heroRow}>
              <View style={styles.sideStat}>
                <Text style={styles.sideStatVal}>{Math.round(totals.k)}</Text>
                <Text style={styles.sideStatLabel}>Consumidas</Text>
              </View>

              <CalorieRing consumed={totals.k} goal={goal?.k ?? 2200} size={150} />

              <View style={styles.sideStat}>
                <Text style={styles.sideStatVal}>{Math.round(goal?.k ?? 2200)}</Text>
                <Text style={styles.sideStatLabel}>Objetivo</Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.macrosRow}>
              {[
                {
                  label: 'Proteínas',
                  current: totals.p,
                  target: goal?.p ?? 140,
                  color: '#2B654B',
                  track: '#E5EFEA',
                },
                {
                  label: 'Carbos',
                  current: totals.c,
                  target: goal?.c ?? 260,
                  color: '#D48A29',
                  track: '#F7EFE2',
                },
                {
                  label: 'Grasas',
                  current: totals.f,
                  target: goal?.f ?? 67,
                  color: '#C76850',
                  track: '#F6E8E4',
                },
              ].map((m) => {
                const pct = Math.min(100, m.target > 0 ? (m.current / m.target) * 100 : 0);
                return (
                  <View key={m.label} style={styles.macroCol}>
                    <Text style={styles.macroLabel}>{m.label}</Text>
                    <View style={[styles.macroTrack, { backgroundColor: m.track }]}>
                      <View
                        style={[
                          styles.macroFill,
                          { width: `${pct}%`, backgroundColor: m.color },
                        ]}
                      />
                    </View>
                    <Text style={styles.macroVal}>
                      <Text style={styles.macroValStrong}>{Math.round(m.current)}</Text>/{m.target} g
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Tus comidas</Text>
          <Pressable onPress={handleCopyYesterday}>
            <Text style={styles.copyText}>Copiar ayer</Text>
          </Pressable>
        </View>

        {MEAL_LABELS.map((label, idx) => {
          const mealIndex = idx as MealIndex;
          const mealEntries = (dayState?.entries ?? []).filter((e) => e.meal === mealIndex);
          const mealKcal = Math.round(calculateMacros(mealEntries).k);
          return (
            <View key={label} style={styles.card}>
              <Pressable
                style={styles.between}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  router.push({
                    pathname: '/add-food',
                    params: { date, meal: String(mealIndex) },
                  });
                }}
              >
                <View style={styles.row}>
                  <Text style={styles.mealIcon}>{MEAL_ICONS[mealIndex]}</Text>
                  <View>
                    <Text style={styles.mealTitle}>{label}</Text>
                    <Text style={styles.muted}>{mealKcal} kcal</Text>
                  </View>
                </View>
                <View style={styles.addBtn}>
                  <Text style={styles.addBtnText}>＋</Text>
                </View>
              </Pressable>
              {mealEntries.map((entry) => (
                <Pressable
                  key={entry.id}
                  style={styles.entryRow}
                  onPress={() =>
                    router.push({
                      pathname: '/food-detail',
                      params: { entryId: entry.id, date },
                    })
                  }
                >
                  <FoodAvatar
                    uri={entry.imageUrl}
                    localSource={getRecipeImage(entry.foodId)}
                    emoji={entry.emoji}
                    size={42}
                    rounded={12}
                  />
                  <View style={styles.entryInfo}>
                    <Text style={styles.entryName}>{entry.name}</Text>
                    <Text style={styles.muted}>
                      {entry.grams} g · {Math.round((entry.k * entry.grams) / 100)} kcal · P{' '}
                      {Math.round((entry.p * entry.grams) / 100)}g
                    </Text>
                  </View>
                  <Pressable
                    style={styles.delIconBtn}
                    hitSlop={8}
                    onPress={() => handleDeleteEntry(entry.id, entry.name)}
                  >
                    <Text style={styles.delIconText}>×</Text>
                  </Pressable>
                </Pressable>
              ))}
            </View>
          );
        })}

        <View style={styles.card}>
          <View style={styles.between}>
            <Text style={styles.cardTitle}>💧 Agua</Text>
            <Text style={styles.waterVal}>
              {glassesDrunk} / {glassesGoal} vasos
            </Text>
          </View>
          <View style={[styles.waterTrack, { marginTop: 12 }]}>
            <View
              style={[
                styles.waterFill,
                { width: `${Math.min(100, (glassesDrunk / glassesGoal) * 100)}%` },
              ]}
            />
          </View>
          <View style={styles.waterActions}>
            <Pressable style={styles.quietBtn} onPress={() => handleWater(-GLASS_ML)}>
              <Text style={styles.quietBtnText}>− 1 vaso</Text>
            </Pressable>
            <Pressable style={styles.primaryBtn} onPress={() => handleWater(GLASS_ML)}>
              <Text style={styles.primaryBtnText}>＋ 1 vaso</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 18, paddingBottom: 36, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { fontSize: 28, fontWeight: '800', color: colors.text, letterSpacing: -1 },
  dot: { color: colors.accent },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dateBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateBtnText: { fontSize: 20, color: colors.primary, fontWeight: '700' },
  dateLabel: { fontSize: 13, fontWeight: '700', color: colors.text },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
  },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 18,
    paddingVertical: 20,
    gap: 18,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sideStat: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  sideStatVal: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.text,
  },
  sideStatLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
  macrosRow: {
    flexDirection: 'row',
    gap: 14,
  },
  macroCol: {
    flex: 1,
    alignItems: 'center',
    gap: 7,
  },
  macroLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  macroTrack: {
    width: '100%',
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  macroFill: {
    height: '100%',
    borderRadius: 999,
  },
  macroVal: {
    fontSize: 12,
    color: colors.muted,
  },
  macroValStrong: {
    fontWeight: '700',
    color: colors.text,
  },
  waterTrack: { height: 8, backgroundColor: '#E4F0F5', borderRadius: 6, overflow: 'hidden' },
  waterFill: { height: '100%', backgroundColor: '#3B82A6', borderRadius: 6 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  copyText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  mealIcon: { fontSize: 22 },
  mealTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  muted: { fontSize: 12, color: colors.muted },
  addBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: { fontSize: 18, fontWeight: '700', color: colors.primary },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  entryEmoji: { fontSize: 20 },
  entryInfo: { flex: 1 },
  entryName: { fontSize: 14, fontWeight: '600', color: colors.text },
  delIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  delIconText: { fontSize: 18, color: colors.muted, fontWeight: '700' },
  waterVal: { fontSize: 14, fontWeight: '700', color: colors.text },
  waterActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  quietBtn: {
    flex: 1,
    backgroundColor: colors.surfaceSoft,
    borderRadius: radius.sm,
    paddingVertical: 12,
    alignItems: 'center',
  },
  quietBtnText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  primaryBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
});
