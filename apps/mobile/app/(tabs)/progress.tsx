import React, { useCallback, useMemo, useState } from 'react';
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
import { useFocusEffect } from 'expo-router';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { localDateString, type UserProfile, type WeightLog } from '@nutra/core';
import {
  DEFAULT_USER_PROFILE,
  deleteWeightLog,
  getDailyCalorieHistory,
  getProgressStats,
  getUserProfile,
  getWeightLogs,
  saveWeightLog,
  type DailyHistoryPoint,
  type ProgressStats,
} from '../../src/db/repository';
import { colors, radius } from '../../src/theme/colors';
import { hapticLight, hapticMedium, hapticSuccess } from '../../src/utils/haptics';

const SHORT_WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;

function weekdayShort(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return SHORT_WEEKDAYS[new Date(y, m - 1, d).getDay()];
}

function formatShortDate(dateStr: string): string {
  const [, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}

export default function ProgressScreen() {
  const [weights, setWeights] = useState<WeightLog[]>([]);
  const [history, setHistory] = useState<DailyHistoryPoint[]>([]);
  const [stats, setStats] = useState<ProgressStats>({
    totalActiveDays: 0,
    currentStreak: 0,
    avgKcal7d: 0,
  });
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_USER_PROFILE);
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(6);

  // Quick weight logger
  const [addingWeight, setAddingWeight] = useState(false);
  const [weightInput, setWeightInput] = useState('');
  const [savingWeight, setSavingWeight] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const today = localDateString();
    const [w, h, s, p] = await Promise.all([
      getWeightLogs(),
      getDailyCalorieHistory(7, today),
      getProgressStats(today),
      getUserProfile(),
    ]);
    setWeights(w);
    setHistory(h);
    setStats(s);
    setProfile(p);
    setSelectedDayIndex(Math.max(0, h.length - 1));
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll]),
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  const handleOpenAddWeight = () => {
    hapticLight();
    if (!addingWeight) {
      const latest = weights[0]?.value ?? profile.weightKg;
      setWeightInput(String(latest));
    }
    setAddingWeight((v) => !v);
  };

  const handleSaveWeight = async () => {
    const val = Number(weightInput.trim().replace(',', '.'));
    if (!Number.isFinite(val) || val < 20 || val > 350) {
      Alert.alert('Peso inválido', 'Ingresa tu peso en kilogramos (entre 20 y 350 kg).');
      return;
    }
    setSavingWeight(true);
    try {
      const rounded = Math.round(val * 10) / 10;
      await saveWeightLog(localDateString(), rounded);
      hapticSuccess();
      setAddingWeight(false);
      await loadAll();
      showToast(`✓ Peso actualizado: ${rounded} kg`);
    } finally {
      setSavingWeight(false);
    }
  };

  const handleDeleteWeight = (log: WeightLog) => {
    Alert.alert('Eliminar registro', `¿Borrar el peso del ${log.date} (${log.value} kg)?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          hapticMedium();
          await deleteWeightLog(log.date);
          await loadAll();
        },
      },
    ]);
  };

  // Weight metrics & trend line data (oldest -> newest)
  const latestWeight = weights[0]?.value ?? profile.weightKg;
  const oldestWeight = weights.length > 0 ? weights[weights.length - 1].value : latestWeight;
  const totalChange = Math.round((latestWeight - oldestWeight) * 10) / 10;
  const diffToGoal = Math.round((latestWeight - profile.targetWeightKg) * 10) / 10;

  const goalProgressPct = useMemo(() => {
    const start = oldestWeight;
    const target = profile.targetWeightKg;
    if (Math.abs(start - target) < 0.1) return 100;
    const progress = (start - latestWeight) / (start - target);
    return Math.min(100, Math.max(0, Math.round(progress * 100)));
  }, [oldestWeight, latestWeight, profile.targetWeightKg]);

  const weightChartPoints = useMemo(() => {
    const chrono = [...weights].reverse().slice(-10);
    if (chrono.length < 2) return null;
    const vals = chrono.map((w) => w.value);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = Math.max(0.5, max - min);
    const width = 280;
    const height = 90;
    const padX = 14;
    const padY = 14;

    const coords = chrono.map((w, idx) => {
      const x = padX + (idx / (chrono.length - 1)) * (width - padX * 2);
      const y = height - padY - ((w.value - min) / span) * (height - padY * 2);
      return { x, y, value: w.value, date: w.date };
    });

    return {
      width,
      height,
      min,
      max,
      polyline: coords.map((c) => `${c.x},${c.y}`).join(' '),
      coords,
    };
  }, [weights]);

  // 7-day calorie chart scaling
  const maxChartKcal = useMemo(() => {
    const maxConsumed = Math.max(0, ...history.map((h) => h.kcal));
    const goalKcal = history[history.length - 1]?.goalKcal ?? 2200;
    return Math.max(goalKcal * 1.15, maxConsumed * 1.1, 1000);
  }, [history]);

  const selectedDay = history[selectedDayIndex] ?? history[history.length - 1];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.title}>Progreso</Text>
            <Pressable
              style={[styles.addWeightBtn, addingWeight && styles.addWeightBtnActive]}
              onPress={handleOpenAddWeight}
            >
              <Text style={styles.addWeightBtnText}>
                {addingWeight ? 'Cancelar' : '＋ Peso'}
              </Text>
            </Pressable>
          </View>

          {addingWeight ? (
            <View style={styles.quickWeightCard}>
              <Text style={styles.fieldLabel}>Peso de hoy (kg)</Text>
              <View style={styles.weightFormRow}>
                <TextInput
                  style={styles.weightInput}
                  keyboardType="decimal-pad"
                  placeholder="Ej. 74.5"
                  placeholderTextColor={colors.muted}
                  value={weightInput}
                  onChangeText={setWeightInput}
                  autoFocus
                />
                <Pressable
                  style={[styles.saveWeightBtn, savingWeight && { opacity: 0.5 }]}
                  disabled={savingWeight}
                  onPress={handleSaveWeight}
                >
                  <Text style={styles.saveWeightText}>Guardar</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* Consistency / Streaks */}
          <View style={styles.statsGrid}>
            <View style={styles.statTile}>
              <Text style={styles.statEmoji}>🔥</Text>
              <Text style={styles.statValue}>{stats.currentStreak}d</Text>
              <Text style={styles.statLabel}>Racha</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statEmoji}>📅</Text>
              <Text style={styles.statValue}>{stats.totalActiveDays}</Text>
              <Text style={styles.statLabel}>Días</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statEmoji}>⚡</Text>
              <Text style={styles.statValue}>{stats.avgKcal7d || '—'}</Text>
              <Text style={styles.statLabel}>Prom. kcal</Text>
            </View>
          </View>

          {/* Weight & Goal Evolution Card */}
          <View style={styles.card}>
            <View style={styles.between}>
              <View>
                <Text style={styles.cardOverline}>PESO ACTUAL</Text>
                <View style={styles.weightHeroRow}>
                  <Text style={styles.bigWeight}>{latestWeight.toFixed(1)}</Text>
                  <Text style={styles.bigUnit}>kg</Text>
                </View>
              </View>
              <View style={styles.goalBadge}>
                <Text style={styles.goalBadgeLabel}>Meta</Text>
                <Text style={styles.goalBadgeVal}>{profile.targetWeightKg} kg</Text>
              </View>
            </View>

            <View style={styles.progressSection}>
              <View style={styles.between}>
                <Text style={[styles.muted, { flex: 1 }]}>
                  {Math.abs(diffToGoal) < 0.2
                    ? 'Meta alcanzada'
                    : `Faltan ${Math.abs(diffToGoal).toFixed(1)} kg`}
                </Text>
                {weights.length >= 2 ? (
                  <Text
                    style={[
                      styles.deltaText,
                      totalChange <= 0 ? styles.deltaGood : styles.deltaWarn,
                    ]}
                  >
                    {totalChange > 0 ? `+${totalChange}` : totalChange} kg
                  </Text>
                ) : null}
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${goalProgressPct}%` }]} />
              </View>
            </View>

            {weightChartPoints ? (
              <View style={styles.trendWrap}>
                <View style={styles.between}>
                  <Text style={styles.chartCaption}>Tendencia de peso</Text>
                  <Text style={styles.muted}>
                    {weightChartPoints.min} – {weightChartPoints.max} kg
                  </Text>
                </View>
                <Svg
                  width="100%"
                  height={weightChartPoints.height}
                  viewBox={`0 0 ${weightChartPoints.width} ${weightChartPoints.height}`}
                >
                  <Polyline
                    points={weightChartPoints.polyline}
                    fill="none"
                    stroke={colors.primary}
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {weightChartPoints.coords.map((pt) => (
                    <Circle
                      key={pt.date}
                      cx={pt.x}
                      cy={pt.y}
                      r={4.5}
                      fill={colors.surface}
                      stroke={colors.primary}
                      strokeWidth={2.5}
                    />
                  ))}
                </Svg>
              </View>
            ) : null}
          </View>

          {/* 7-Day Calorie Bar Chart */}
          <View style={styles.card}>
            <View style={styles.between}>
              <Text style={styles.cardTitle}>Últimos 7 días</Text>
              <Text style={styles.muted}>Meta {selectedDay?.goalKcal ?? 2200} kcal</Text>
            </View>

            <View style={styles.barChartBox}>
              {/* Dashed Goal Reference Line */}
              {history.length > 0 ? (
                <View
                  style={[
                    styles.goalLineWrap,
                    {
                      bottom:
                        24 +
                        Math.min(1, (history[history.length - 1].goalKcal / maxChartKcal)) * 108,
                    },
                  ]}
                  pointerEvents="none"
                >
                  <Svg height={2} width="100%">
                    <Line
                      x1="0"
                      y1="1"
                      x2="100%"
                      y2="1"
                      stroke={colors.muted}
                      strokeWidth={1.5}
                      strokeDasharray="4,4"
                    />
                  </Svg>
                </View>
              ) : null}

              <View style={styles.barsRow}>
                {history.map((day, idx) => {
                  const isSelected = idx === selectedDayIndex;
                  const barHeight = Math.max(
                    day.kcal > 0 ? 8 : 3,
                    Math.round((day.kcal / maxChartKcal) * 108),
                  );
                  const over = day.kcal > day.goalKcal;
                  const barColor =
                    day.kcal === 0
                      ? colors.border
                      : over
                        ? colors.dangerText
                        : isSelected
                          ? colors.primary
                          : colors.accent;

                  return (
                    <Pressable
                      key={day.date}
                      style={styles.barCol}
                      onPress={() => {
                        hapticLight();
                        setSelectedDayIndex(idx);
                      }}
                    >
                      <Text style={[styles.barKcalLabel, isSelected && styles.barLabelActive]}>
                        {day.kcal > 0 ? day.kcal : ''}
                      </Text>
                      <View style={styles.barTrackArea}>
                        <View
                          style={[
                            styles.barRect,
                            { height: barHeight, backgroundColor: barColor },
                          ]}
                        />
                      </View>
                      <Text style={[styles.barDayLabel, isSelected && styles.barLabelActive]}>
                        {weekdayShort(day.date)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {selectedDay ? (
              <View style={styles.dayDetailStrip}>
                <Text style={styles.dayDetailTitle}>
                  {weekdayShort(selectedDay.date)} {formatShortDate(selectedDay.date)} ·{' '}
                  {selectedDay.kcal} kcal
                </Text>
                <Text style={styles.muted}>
                  P {selectedDay.p}g · C {selectedDay.c}g · G {selectedDay.f}g · 💧{' '}
                  {selectedDay.waterGlasses} vasos
                </Text>
              </View>
            ) : null}
          </View>

          {/* Weight History */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Historial de peso</Text>
            {weights.length === 0 ? (
              <Text style={styles.muted}>Sin registros aún.</Text>
            ) : (
              weights.map((log, idx) => {
                const prev = weights[idx + 1];
                const diff = prev ? Math.round((log.value - prev.value) * 10) / 10 : null;
                return (
                  <View key={log.date} style={styles.historyRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.historyDate}>{log.date}</Text>
                      {diff !== null && diff !== 0 ? (
                        <Text
                          style={[
                            styles.historyDiff,
                            diff < 0 ? styles.deltaGood : styles.deltaWarn,
                          ]}
                        >
                          {diff > 0 ? `+${diff}` : diff} kg
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.historyVal}>{log.value.toFixed(1)} kg</Text>
                    <Pressable
                      style={styles.delBtn}
                      hitSlop={8}
                      onPress={() => handleDeleteWeight(log)}
                    >
                      <Text style={styles.delText}>×</Text>
                    </Pressable>
                  </View>
                );
              })
            )}
          </View>
        </ScrollView>

        {toastMsg ? (
          <View style={styles.toast} pointerEvents="none">
            <Text style={styles.toastText}>{toastMsg}</Text>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 18, gap: 14, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 26, fontWeight: '800', color: colors.text },
  addWeightBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.sm,
  },
  addWeightBtnActive: {
    backgroundColor: colors.muted,
  },
  addWeightBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  quickWeightCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.accent,
    padding: 16,
    gap: 8,
  },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  weightFormRow: { flexDirection: 'row', gap: 10 },
  weightInput: {
    flex: 1,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    height: 46,
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  saveWeightBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  saveWeightText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  statsGrid: { flexDirection: 'row', gap: 10 },
  statTile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 3,
  },
  statEmoji: { fontSize: 18 },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.text },
  statLabel: { fontSize: 11, fontWeight: '600', color: colors.muted, textAlign: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 14,
  },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardOverline: { fontSize: 11, fontWeight: '800', color: colors.muted, letterSpacing: 0.5 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  weightHeroRow: { flexDirection: 'row', alignItems: 'baseline', gap: 5, marginTop: 2 },
  bigWeight: { fontSize: 36, fontWeight: '800', color: colors.text, letterSpacing: -1 },
  bigUnit: { fontSize: 15, fontWeight: '700', color: colors.muted },
  goalBadge: {
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  goalBadgeLabel: { fontSize: 10, fontWeight: '700', color: colors.muted },
  goalBadgeVal: { fontSize: 15, fontWeight: '800', color: colors.primary },
  progressSection: { gap: 8 },
  track: { height: 8, backgroundColor: colors.accentTrack, borderRadius: 999, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.primary, borderRadius: 999 },
  deltaText: { fontSize: 12, fontWeight: '800' },
  deltaGood: { color: colors.primary },
  deltaWarn: { color: colors.dangerText },
  trendWrap: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    padding: 12,
    gap: 8,
  },
  chartCaption: { fontSize: 12, fontWeight: '700', color: colors.text },
  barChartBox: { position: 'relative', paddingTop: 10 },
  goalLineWrap: { position: 'absolute', left: 0, right: 0 },
  barsRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  barKcalLabel: { fontSize: 10, color: colors.muted, fontWeight: '600', height: 14 },
  barTrackArea: { height: 110, justifyContent: 'flex-end', width: '100%', alignItems: 'center' },
  barRect: { width: '68%', borderRadius: 6 },
  barDayLabel: { fontSize: 11, color: colors.muted, fontWeight: '600' },
  barLabelActive: { color: colors.primary, fontWeight: '800' },
  dayDetailStrip: {
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    padding: 12,
    gap: 3,
  },
  dayDetailTitle: { fontSize: 13, fontWeight: '800', color: colors.text },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  historyDate: { fontSize: 14, fontWeight: '700', color: colors.text },
  historyDiff: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  historyVal: { fontSize: 15, fontWeight: '800', color: colors.text },
  delBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  delText: { fontSize: 18, color: colors.muted, fontWeight: '700' },
  muted: { fontSize: 12, color: colors.muted },
  toast: {
    position: 'absolute',
    bottom: 18,
    alignSelf: 'center',
    backgroundColor: colors.text,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: radius.full,
  },
  toastText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
