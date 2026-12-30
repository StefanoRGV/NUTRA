import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import {
  calculateTDEE,
  localDateString,
  type ActivityLevel,
  type BiologicalSex,
  type DietStyle,
  type GoalMode,
  type GoalPace,
  type UserProfile,
} from '@nutra/core';
import {
  DEFAULT_USER_PROFILE,
  getEffectiveGoal,
  getUserProfile,
  saveUserProfileAndGoals,
} from '../../src/db/repository';
import { colors, radius } from '../../src/theme/colors';
import { hapticLight, hapticSuccess } from '../../src/utils/haptics';

const ACTIVITY_OPTIONS: Array<{ key: ActivityLevel; title: string; detail: string }> = [
  { key: 'sedentary', title: 'Sedentario', detail: 'Trabajo de oficina, poco ejercicio' },
  { key: 'light', title: 'Ligero', detail: 'Entreno 1–2 días por semana' },
  { key: 'moderate', title: 'Moderado', detail: 'Entreno 3–4 días por semana' },
  { key: 'active', title: 'Activo', detail: 'Entreno 5–6 días por semana' },
  { key: 'very_active', title: 'Muy activo', detail: 'Entrenamiento intenso diario' },
];

const GOAL_OPTIONS: Array<{ key: GoalMode; label: string; emoji: string }> = [
  { key: 'lose', label: 'Perder grasa', emoji: '🔥' },
  { key: 'maintain', label: 'Mantener', emoji: '⚖️' },
  { key: 'gain', label: 'Ganar músculo', emoji: '💪' },
];

const DIET_OPTIONS: Array<{ key: DietStyle; label: string }> = [
  { key: 'balanced', label: 'Balanceada' },
  { key: 'high_protein', label: 'Alta proteína' },
  { key: 'low_carb', label: 'Baja en carbos' },
  { key: 'low_fat', label: 'Baja en grasas' },
];

function parsePositive(raw: string, fallback: number): number {
  const value = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export default function SettingsScreen() {
  const [name, setName] = useState(DEFAULT_USER_PROFILE.name);
  const [sex, setSex] = useState<BiologicalSex>(DEFAULT_USER_PROFILE.sex);
  const [ageText, setAgeText] = useState(String(DEFAULT_USER_PROFILE.ageYears));
  const [heightText, setHeightText] = useState(String(DEFAULT_USER_PROFILE.heightCm));
  const [weightText, setWeightText] = useState(String(DEFAULT_USER_PROFILE.weightKg));
  const [targetWeightText, setTargetWeightText] = useState(
    String(DEFAULT_USER_PROFILE.targetWeightKg),
  );
  const [activity, setActivity] = useState<ActivityLevel>(DEFAULT_USER_PROFILE.activity);
  const [goal, setGoal] = useState<GoalMode>(DEFAULT_USER_PROFILE.goal);
  const [pace, setPace] = useState<GoalPace>(DEFAULT_USER_PROFILE.pace);
  const [dietStyle, setDietStyle] = useState<DietStyle>(DEFAULT_USER_PROFILE.dietStyle);
  const [manualOverride, setManualOverride] = useState(false);

  // Manual override inputs
  const [manualKcal, setManualKcal] = useState('2200');
  const [manualP, setManualP] = useState('140');
  const [manualC, setManualC] = useState('260');
  const [manualF, setManualF] = useState('67');
  const [manualGlasses, setManualGlasses] = useState('10');

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      Promise.all([getUserProfile(), getEffectiveGoal(localDateString())]).then(
        ([profile, currentGoal]) => {
          if (!active) return;
          setName(profile.name);
          setSex(profile.sex);
          setAgeText(String(profile.ageYears));
          setHeightText(String(profile.heightCm));
          setWeightText(String(profile.weightKg));
          setTargetWeightText(String(profile.targetWeightKg));
          setActivity(profile.activity);
          setGoal(profile.goal);
          setPace(profile.pace);
          setDietStyle(profile.dietStyle);
          setManualOverride(profile.manualOverride);

          setManualKcal(String(Math.round(currentGoal.k)));
          setManualP(String(Math.round(currentGoal.p)));
          setManualC(String(Math.round(currentGoal.c)));
          setManualF(String(Math.round(currentGoal.f)));
          setManualGlasses(String(Math.max(1, Math.round(currentGoal.water / 250))));
        },
      );
      return () => {
        active = false;
      };
    }, []),
  );

  const ageYears = Math.min(100, Math.max(14, Math.round(parsePositive(ageText, 25))));
  const heightCm = Math.min(240, Math.max(120, parsePositive(heightText, 175)));
  const weightKg = Math.min(300, Math.max(30, parsePositive(weightText, 75)));
  const targetWeightKg = Math.min(300, Math.max(30, parsePositive(targetWeightText, 70)));

  const smartPlan = useMemo(
    () =>
      calculateTDEE({
        sex,
        ageYears,
        weightKg,
        heightCm,
        activity,
        goal,
        pace,
        dietStyle,
        targetWeightKg,
      }),
    [sex, ageYears, weightKg, heightCm, activity, goal, pace, dietStyle, targetWeightKg],
  );

  const activeKcal = manualOverride ? Math.round(parsePositive(manualKcal, smartPlan.targetKcal)) : smartPlan.targetKcal;
  const activeP = manualOverride ? Math.round(parsePositive(manualP, smartPlan.proteinGrams)) : smartPlan.proteinGrams;
  const activeC = manualOverride ? Math.round(parsePositive(manualC, smartPlan.carbsGrams)) : smartPlan.carbsGrams;
  const activeF = manualOverride ? Math.round(parsePositive(manualF, smartPlan.fatGrams)) : smartPlan.fatGrams;
  const activeGlasses = manualOverride
    ? Math.min(40, Math.max(1, Math.round(parsePositive(manualGlasses, smartPlan.waterGlasses))))
    : smartPlan.waterGlasses;

  const paceOptions: Array<{ key: GoalPace; label: string; rate: string }> =
    goal === 'gain'
      ? [
          { key: 'mild', label: 'Suave', rate: '0.15 kg/sem' },
          { key: 'moderate', label: 'Moderado', rate: '0.25 kg/sem' },
          { key: 'aggressive', label: 'Intenso', rate: '0.4 kg/sem' },
        ]
      : [
          { key: 'mild', label: 'Suave', rate: '0.25 kg/sem' },
          { key: 'moderate', label: 'Moderado', rate: '0.5 kg/sem' },
          { key: 'aggressive', label: 'Intenso', rate: '0.75 kg/sem' },
        ];

  const handleToggleManual = () => {
    hapticLight();
    if (!manualOverride) {
      setManualKcal(String(smartPlan.targetKcal));
      setManualP(String(smartPlan.proteinGrams));
      setManualC(String(smartPlan.carbsGrams));
      setManualF(String(smartPlan.fatGrams));
      setManualGlasses(String(smartPlan.waterGlasses));
    }
    setManualOverride((v) => !v);
  };

  const handleSave = async () => {
    if (saving) return;
    const cleanName = name.trim() || 'Mi espacio';
    if (activeKcal < 1000 || activeKcal > 10000) {
      Alert.alert('Calorías fuera de rango', 'Usa un objetivo entre 1000 y 10000 kcal.');
      return;
    }

    setSaving(true);
    try {
      const profile: UserProfile = {
        name: cleanName,
        sex,
        ageYears,
        heightCm,
        weightKg,
        targetWeightKg,
        activity,
        goal,
        pace,
        dietStyle,
        manualOverride,
      };
      await saveUserProfileAndGoals(
        profile,
        {
          effectiveDate: localDateString(),
          name: cleanName,
          k: activeKcal,
          p: activeP,
          c: activeC,
          f: activeF,
          water: activeGlasses * 250,
        },
        true,
      );
      hapticSuccess();
      setSavedBanner(true);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      setTimeout(() => setSavedBanner(false), 3000);
    } catch (err) {
      Alert.alert(
        'No se pudo guardar',
        err instanceof Error ? err.message : 'Ocurrió un error al guardar tu plan.',
      );
    } finally {
      setSaving(false);
    }
  };

  const bmiBadgeColor =
    smartPlan.bmi.category === 'Saludable'
      ? { bg: colors.pillBg, text: colors.primary }
      : smartPlan.bmi.category === 'Bajo peso'
        ? { bg: '#E4F0F5', text: '#2D6B8A' }
        : { bg: colors.dangerBg, text: colors.dangerText };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.headerRow}>
              <Text style={styles.title}>Tu perfil y plan</Text>
              {savedBanner ? (
                <View style={styles.savedPill}>
                  <Text style={styles.savedPillText}>✓ Guardado</Text>
                </View>
              ) : null}
            </View>

            {/* Live Smart Plan Summary */}
            <View style={styles.heroCard}>
              <View style={styles.between}>
                <Text style={styles.heroLabel}>
                  {manualOverride ? 'PLAN PERSONALIZADO' : 'PLAN INTELIGENTE'}
                </Text>
                <View style={styles.deltaPill}>
                  <Text style={styles.deltaText}>
                    {smartPlan.dailyDeltaKcal === 0
                      ? 'Mantenimiento'
                      : `${smartPlan.dailyDeltaKcal > 0 ? '+' : ''}${smartPlan.dailyDeltaKcal} kcal/día`}
                  </Text>
                </View>
              </View>

              <View style={styles.kcalLine}>
                <Text style={styles.kcalBig}>{activeKcal}</Text>
                <Text style={styles.kcalUnit}>kcal / día</Text>
              </View>

              <View style={styles.macroStrip}>
                <View style={styles.macroChip}>
                  <Text style={[styles.macroChipVal, { color: '#2B654B' }]}>{activeP} g</Text>
                  <Text style={styles.macroChipLabel}>Proteínas</Text>
                </View>
                <View style={styles.macroChip}>
                  <Text style={[styles.macroChipVal, { color: '#D48A29' }]}>{activeC} g</Text>
                  <Text style={styles.macroChipLabel}>Carbos</Text>
                </View>
                <View style={styles.macroChip}>
                  <Text style={[styles.macroChipVal, { color: '#C76850' }]}>{activeF} g</Text>
                  <Text style={styles.macroChipLabel}>Grasas</Text>
                </View>
                <View style={styles.macroChip}>
                  <Text style={[styles.macroChipVal, { color: '#3B82A6' }]}>
                    {activeGlasses}
                  </Text>
                  <Text style={styles.macroChipLabel}>Vasos</Text>
                </View>
              </View>

              <View style={styles.divider} />

              {/* Live Vitality Metrics */}
              <View style={styles.vitalityRow}>
                <View style={styles.vitalityItem}>
                  <Text style={styles.vitalityLabel}>IMC</Text>
                  <View style={styles.bmiLine}>
                    <Text style={styles.vitalityVal}>{smartPlan.bmi.value}</Text>
                    <View style={[styles.bmiTag, { backgroundColor: bmiBadgeColor.bg }]}>
                      <Text style={[styles.bmiTagText, { color: bmiBadgeColor.text }]}>
                        {smartPlan.bmi.category}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.vitalityItem}>
                  <Text style={styles.vitalityLabel}>Metabolismo basal</Text>
                  <Text style={styles.vitalityVal}>{smartPlan.bmr} kcal</Text>
                </View>
                <View style={styles.vitalityItem}>
                  <Text style={styles.vitalityLabel}>Gasto diario</Text>
                  <Text style={styles.vitalityVal}>{smartPlan.tdee} kcal</Text>
                </View>
              </View>

              {smartPlan.estimatedWeeks ? (
                <View style={styles.timelineBanner}>
                  <Text style={styles.timelineText}>
                    Meta estimada hacia {targetWeightKg} kg: ~{smartPlan.estimatedWeeks}{' '}
                    {smartPlan.estimatedWeeks === 1 ? 'semana' : 'semanas'} ({smartPlan.weeklyKgRate} kg/sem)
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Body Metrics */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Datos de vitalidad</Text>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Nombre</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="Tu nombre"
                  placeholderTextColor={colors.muted}
                  maxLength={50}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Sexo biológico</Text>
                <View style={styles.rowGap}>
                  {(
                    [
                      { key: 'male', label: 'Hombre' },
                      { key: 'female', label: 'Mujer' },
                    ] as const
                  ).map((item) => {
                    const active = sex === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        style={[styles.segBtn, active && styles.segBtnActive]}
                        onPress={() => {
                          hapticLight();
                          setSex(item.key);
                        }}
                      >
                        <Text style={[styles.segText, active && styles.segTextActive]}>
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.rowGap}>
                <View style={styles.halfField}>
                  <Text style={styles.fieldLabel}>Edad (años)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="number-pad"
                    value={ageText}
                    onChangeText={setAgeText}
                    placeholder="25"
                    placeholderTextColor={colors.muted}
                  />
                </View>
                <View style={styles.halfField}>
                  <Text style={styles.fieldLabel}>Altura (cm)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    value={heightText}
                    onChangeText={setHeightText}
                    placeholder="175"
                    placeholderTextColor={colors.muted}
                  />
                </View>
              </View>

              <View style={styles.rowGap}>
                <View style={styles.halfField}>
                  <Text style={styles.fieldLabel}>Peso actual (kg)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    value={weightText}
                    onChangeText={setWeightText}
                    placeholder="75"
                    placeholderTextColor={colors.muted}
                  />
                </View>
                <View style={styles.halfField}>
                  <Text style={styles.fieldLabel}>Peso objetivo (kg)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    value={targetWeightText}
                    onChangeText={setTargetWeightText}
                    placeholder="70"
                    placeholderTextColor={colors.muted}
                  />
                </View>
              </View>
            </View>

            {/* Goal & Pace */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Objetivo y ritmo</Text>
              <View style={styles.rowGap}>
                {GOAL_OPTIONS.map((opt) => {
                  const active = goal === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      style={[styles.goalCard, active && styles.goalCardActive]}
                      onPress={() => {
                        hapticLight();
                        setGoal(opt.key);
                      }}
                    >
                      <Text style={styles.goalEmoji}>{opt.emoji}</Text>
                      <Text style={[styles.goalLabel, active && styles.goalLabelActive]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {goal !== 'maintain' ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Ritmo semanal</Text>
                  <View style={styles.rowGap}>
                    {paceOptions.map((opt) => {
                      const active = pace === opt.key;
                      return (
                        <Pressable
                          key={opt.key}
                          style={[styles.paceCard, active && styles.segBtnActive]}
                          onPress={() => {
                            hapticLight();
                            setPace(opt.key);
                          }}
                        >
                          <Text style={[styles.segText, active && styles.segTextActive]}>
                            {opt.label}
                          </Text>
                          <Text style={[styles.paceRate, active && styles.paceRateActive]}>
                            {opt.rate}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </View>

            {/* Activity Level */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Nivel de actividad</Text>
              <View style={styles.stackGap}>
                {ACTIVITY_OPTIONS.map((opt) => {
                  const active = activity === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      style={[styles.activityRow, active && styles.activityRowActive]}
                      onPress={() => {
                        hapticLight();
                        setActivity(opt.key);
                      }}
                    >
                      <View style={styles.activityTextWrap}>
                        <Text style={[styles.activityTitle, active && styles.activityTitleActive]}>
                          {opt.title}
                        </Text>
                        <Text style={styles.activityDetail}>{opt.detail}</Text>
                      </View>
                      <View style={[styles.radio, active && styles.radioActive]}>
                        {active ? <View style={styles.radioDot} /> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Diet Style & Optional Manual Override */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Distribución de macros</Text>
              <View style={styles.pillsWrap}>
                {DIET_OPTIONS.map((opt) => {
                  const active = !manualOverride && dietStyle === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      style={[styles.pill, active && styles.pillActive]}
                      onPress={() => {
                        hapticLight();
                        setManualOverride(false);
                        setDietStyle(opt.key);
                      }}
                    >
                      <Text style={[styles.pillText, active && styles.pillTextActive]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable style={styles.manualToggle} onPress={handleToggleManual}>
                <Text style={styles.manualToggleText}>
                  {manualOverride ? 'Volver al cálculo inteligente' : 'Ajustar macros a mano'}
                </Text>
              </Pressable>

              {manualOverride ? (
                <View style={styles.manualGrid}>
                  <View style={styles.halfField}>
                    <Text style={styles.fieldLabel}>Calorías (kcal)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="number-pad"
                      value={manualKcal}
                      onChangeText={setManualKcal}
                    />
                  </View>
                  <View style={styles.halfField}>
                    <Text style={styles.fieldLabel}>Vasos de agua</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="number-pad"
                      value={manualGlasses}
                      onChangeText={setManualGlasses}
                    />
                  </View>
                  <View style={styles.thirdField}>
                    <Text style={styles.fieldLabel}>Proteínas (g)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="number-pad"
                      value={manualP}
                      onChangeText={setManualP}
                    />
                  </View>
                  <View style={styles.thirdField}>
                    <Text style={styles.fieldLabel}>Carbos (g)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="number-pad"
                      value={manualC}
                      onChangeText={setManualC}
                    />
                  </View>
                  <View style={styles.thirdField}>
                    <Text style={styles.fieldLabel}>Grasas (g)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="number-pad"
                      value={manualF}
                      onChangeText={setManualF}
                    />
                  </View>
                </View>
              ) : null}
            </View>

            <Pressable
              style={[
                styles.saveBtn,
                savedBanner && styles.saveBtnSaved,
                saving && { opacity: 0.7 },
              ]}
              disabled={saving}
              onPress={handleSave}
            >
              {saving ? (
                <View style={styles.saveBtnRow}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.saveBtnText}>Guardando…</Text>
                </View>
              ) : (
                <Text style={styles.saveBtnText}>
                  {savedBanner ? '✓ Plan guardado' : 'Guardar plan nutricional'}
                </Text>
              )}
            </Pressable>
          </ScrollView>
          {savedBanner ? (
            <View style={styles.toast} pointerEvents="none">
              <Text style={styles.toastText}>✓ Plan nutricional actualizado</Text>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 18, paddingBottom: 42, gap: 14 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 26, fontWeight: '800', color: colors.text },
  savedPill: {
    backgroundColor: colors.pillBg,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  savedPillText: { fontSize: 12, fontWeight: '800', color: colors.primary },
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 14,
  },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroLabel: { fontSize: 11, fontWeight: '800', color: colors.muted, letterSpacing: 0.6 },
  deltaPill: {
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  deltaText: { fontSize: 11, fontWeight: '700', color: colors.primary },
  kcalLine: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  kcalBig: { fontSize: 38, fontWeight: '800', color: colors.primary, letterSpacing: -1 },
  kcalUnit: { fontSize: 14, fontWeight: '600', color: colors.muted },
  macroStrip: { flexDirection: 'row', gap: 8 },
  macroChip: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 2,
  },
  macroChipVal: { fontSize: 15, fontWeight: '800' },
  macroChipLabel: { fontSize: 11, color: colors.muted, fontWeight: '600' },
  divider: { height: 1, backgroundColor: colors.border },
  vitalityRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  vitalityItem: { flex: 1, gap: 4 },
  vitalityLabel: { fontSize: 11, color: colors.muted, fontWeight: '600' },
  vitalityVal: { fontSize: 14, fontWeight: '800', color: colors.text },
  bmiLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  bmiTag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  bmiTagText: { fontSize: 10, fontWeight: '700' },
  timelineBanner: {
    backgroundColor: colors.surfaceSoft,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  timelineText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 14,
  },
  cardTitle: { fontSize: 17, fontWeight: '800', color: colors.text },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  input: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  rowGap: { flexDirection: 'row', gap: 10 },
  halfField: { flex: 1, gap: 6 },
  thirdField: { width: '31%', gap: 6 },
  segBtn: {
    flex: 1,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingVertical: 12,
    alignItems: 'center',
  },
  segBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  segText: { fontSize: 13, fontWeight: '700', color: colors.text },
  segTextActive: { color: '#FFFFFF' },
  goalCard: {
    flex: 1,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 14,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 6,
  },
  goalCardActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  goalEmoji: { fontSize: 22 },
  goalLabel: { fontSize: 12, fontWeight: '700', color: colors.text, textAlign: 'center' },
  goalLabelActive: { color: '#FFFFFF' },
  paceCard: {
    flex: 1,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 2,
  },
  paceRate: { fontSize: 11, color: colors.muted, fontWeight: '600' },
  paceRateActive: { color: '#D7E7D0' },
  stackGap: { gap: 8 },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  activityRowActive: {
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.primary,
  },
  activityTextWrap: { flex: 1, gap: 2 },
  activityTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  activityTitleActive: { color: colors.primary },
  activityDetail: { fontSize: 12, color: colors.muted },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  pillsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { fontSize: 13, fontWeight: '700', color: colors.text },
  pillTextActive: { color: '#FFFFFF' },
  manualToggle: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  manualToggleText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  manualGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  saveBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 16,
    alignItems: 'center',
  },
  saveBtnSaved: {
    backgroundColor: '#3B7D5C',
  },
  saveBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  toast: {
    position: 'absolute',
    bottom: 18,
    alignSelf: 'center',
    backgroundColor: colors.text,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: radius.full,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  toastText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
