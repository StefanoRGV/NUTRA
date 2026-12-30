import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getDatabase } from '../src/db/client';
import { colors } from '../src/theme/colors';

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getDatabase()
      .then(() => {
        if (active) setReady(true);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Error al iniciar la base de datos.');
      });
    return () => {
      active = false;
    };
  }, []);

  if (!ready) {
    return (
      <SafeAreaProvider>
        <View style={styles.splash}>
          <Text style={styles.brand}>
            nutra<Text style={styles.dot}>●</Text>
          </Text>
          {error ? (
            <Text style={styles.error}>{error}</Text>
          ) : (
            <ActivityIndicator color={colors.primary} style={styles.loader} />
          )}
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="add-food" options={{ presentation: 'card' }} />
        <Stack.Screen name="food-detail" options={{ presentation: 'card' }} />
        <Stack.Screen name="barcode-scanner" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="custom-food" options={{ presentation: 'modal' }} />
        <Stack.Screen name="create-recipe" options={{ presentation: 'card' }} />
        <Stack.Screen name="recipe-detail" options={{ presentation: 'card' }} />
      </Stack>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  brand: {
    fontSize: 34,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -1,
  },
  dot: {
    color: colors.accent,
  },
  loader: {
    marginTop: 18,
  },
  error: {
    marginTop: 16,
    color: colors.dangerText,
    textAlign: 'center',
  },
});
