import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import { colors } from '../theme/colors';

const CATEGORY_TINTS: Record<string, string> = {
  'Carnes y huevos': '#F5ECE8',
  Pescados: '#E7F1F5',
  'Cereales y panes': '#F6F1E4',
  Frutas: '#F6EBF0',
  Verduras: '#E9F2E7',
  Lácteos: '#EDF2F6',
  Legumbres: '#F2ECE4',
  Tubérculos: '#F4EFE4',
  'Frutos secos y semillas': '#F2ECE2',
  'Aceites y condimentos': '#F3F2E4',
  Bebidas: '#EAF1F2',
  Envasados: '#EFEFF2',
  Escaneados: '#EBF1E4',
  'Mis alimentos': '#EBF1E4',
};

interface FoodAvatarProps {
  uri?: string | null;
  localSource?: ImageSource | null;
  emoji?: string;
  category?: string;
  size?: number;
  rounded?: number;
}

export function FoodAvatar({
  uri,
  localSource,
  emoji = '🍽️',
  category,
  size = 46,
  rounded = 13,
}: FoodAvatarProps) {
  const source: ImageSource | string | null = localSource ?? (uri ? { uri } : null);

  if (source) {
    return (
      <View
        style={[
          styles.frame,
          { width: size, height: size, borderRadius: rounded },
        ]}
      >
        <Image
          source={source}
          style={{ width: size, height: size, borderRadius: rounded }}
          contentFit="cover"
          transition={180}
          cachePolicy="memory-disk"
        />
      </View>
    );
  }

  const bg = (category && CATEGORY_TINTS[category]) || colors.surfaceSoft;
  const emojiSize = Math.round(size * 0.5);

  return (
    <View
      style={[
        styles.fallback,
        { width: size, height: size, borderRadius: rounded, backgroundColor: bg },
      ]}
    >
      <Text style={{ fontSize: emojiSize }}>{emoji}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSoft,
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
});
