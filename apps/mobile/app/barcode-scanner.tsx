import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { isValidBarcode, localDateString } from '@nutra/core';
import { lookupBarcodeWithCache } from '../src/services/barcodeCache';
import { colors, radius } from '../src/theme/colors';
import { hapticLight, hapticMedium, hapticSuccess } from '../src/utils/haptics';

export default function BarcodeScannerScreen() {
  const params = useLocalSearchParams<{ date?: string; meal?: string }>();
  const date = params.date || localDateString();
  const meal = params.meal ?? '0';

  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [scanningCode, setScanningCode] = useState<string | null>(null);
  const [torch, setTorch] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const lockRef = useRef(false);

  const resetScanner = () => {
    lockRef.current = false;
    setBusy(false);
    setScanningCode(null);
  };

  const handleCode = async (rawCode: string) => {
    const code = rawCode.trim();
    if (lockRef.current || !isValidBarcode(code)) return;
    lockRef.current = true;
    setBusy(true);
    setScanningCode(code);
    hapticMedium();

    try {
      // 3-tier cache lookup: L1 Local SQLite -> L2 Global Supabase -> L3 Open Food Facts
      const { food } = await lookupBarcodeWithCache(code);

      if (!food) {
        Alert.alert(
          'Producto no encontrado',
          `El código ${code} no está en Open Food Facts. ¿Quieres crearlo ahora?`,
          [
            { text: 'Escanear otro', onPress: resetScanner },
            {
              text: 'Crear alimento',
              onPress: () =>
                router.replace({
                  pathname: '/custom-food',
                  params: { date, meal, barcode: code },
                }),
            },
          ],
        );
        return;
      }

      hapticSuccess();
      router.replace({
        pathname: '/food-detail',
        params: { foodId: food.id, date, meal },
      });
    } catch (err) {
      Alert.alert(
        'Error de consulta',
        err instanceof Error ? err.message : 'No pudimos consultar el producto.',
        [{ text: 'Reintentar', onPress: resetScanner }],
      );
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <Text style={styles.title}>Escanear envase</Text>
          <View style={styles.topActions}>
            {permission?.granted ? (
              <Pressable
                style={[styles.iconBtn, torch && styles.iconBtnActive]}
                onPress={() => {
                  hapticLight();
                  setTorch((v) => !v);
                }}
              >
                <Text style={styles.iconBtnText}>🔦</Text>
              </Pressable>
            ) : null}
            <Pressable style={styles.closeBtn} onPress={() => router.back()}>
              <Text style={styles.closeText}>Cerrar</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.cameraBox}>
          {permission?.granted ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{
                barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128'],
              }}
              onBarcodeScanned={busy ? undefined : ({ data }) => handleCode(data)}
            />
          ) : (
            <View style={styles.permBox}>
              <Text style={styles.permTitle}>Permiso de cámara</Text>
              <Text style={styles.permText}>
                Activa la cámara para leer códigos de barras al instante.
              </Text>
              <Pressable style={styles.permBtn} onPress={requestPermission}>
                <Text style={styles.permBtnText}>Activar cámara</Text>
              </Pressable>
            </View>
          )}

          <View style={styles.reticle} pointerEvents="none" />

          {busy ? (
            <View style={styles.overlay}>
              <ActivityIndicator size="large" color="#FFFFFF" />
              <Text style={styles.overlayText}>
                {scanningCode ? `Buscando ${scanningCode}…` : 'Buscando producto…'}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.manualBox}>
          <Text style={styles.manualLabel}>Ingreso manual:</Text>
          <View style={styles.manualRow}>
            <TextInput
              style={styles.manualInput}
              placeholder="Código de barras"
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              value={manualCode}
              onChangeText={setManualCode}
              returnKeyType="search"
              onSubmitEditing={() => handleCode(manualCode)}
            />
            <Pressable
              style={[
                styles.manualBtn,
                (!isValidBarcode(manualCode) || busy) && styles.disabled,
              ]}
              disabled={!isValidBarcode(manualCode) || busy}
              onPress={() => handleCode(manualCode)}
            >
              <Text style={styles.manualBtnText}>Buscar</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#121E18' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 38,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: '#25392F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnActive: {
    backgroundColor: colors.accent,
  },
  iconBtnText: { fontSize: 16 },
  closeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: '#25392F',
  },
  closeText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  cameraBox: {
    flex: 1,
    marginHorizontal: 16,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: '#1A2921',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticle: {
    width: '78%',
    height: 140,
    borderWidth: 2,
    borderColor: colors.accent,
    borderRadius: radius.md,
  },
  permBox: { padding: 24, alignItems: 'center', gap: 12 },
  permTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  permText: { color: '#C6D2CA', fontSize: 14, textAlign: 'center' },
  permBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: radius.sm,
  },
  permBtnText: { color: colors.text, fontWeight: '800', fontSize: 14 },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(18,30,24,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  overlayText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  manualBox: { padding: 16, gap: 8 },
  manualLabel: { color: '#C6D2CA', fontSize: 12 },
  manualRow: { flexDirection: 'row', gap: 10 },
  manualInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    height: 46,
    fontSize: 15,
    color: colors.text,
  },
  manualBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  manualBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  disabled: { opacity: 0.45 },
});
