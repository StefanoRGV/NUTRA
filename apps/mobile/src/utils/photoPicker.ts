import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

async function pickFromCamera(): Promise<string | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permiso requerido', 'Activa el permiso de cámara para tomar una foto.');
    return null;
  }
  const result = await ImagePicker.launchCameraAsync({
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.65,
  });
  return result.canceled ? null : (result.assets[0]?.uri ?? null);
}

async function pickFromLibrary(): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permiso requerido', 'Activa el acceso a tus fotos para elegir una imagen.');
    return null;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.65,
  });
  return result.canceled ? null : (result.assets[0]?.uri ?? null);
}

export function promptFoodPhoto(onPicked: (uri: string) => void): void {
  Alert.alert('Foto del plato', '¿Cómo quieres agregar la foto?', [
    {
      text: 'Tomar foto',
      onPress: async () => {
        const uri = await pickFromCamera();
        if (uri) onPicked(uri);
      },
    },
    {
      text: 'Elegir de galería',
      onPress: async () => {
        const uri = await pickFromLibrary();
        if (uri) onPicked(uri);
      },
    },
    { text: 'Cancelar', style: 'cancel' },
  ]);
}
