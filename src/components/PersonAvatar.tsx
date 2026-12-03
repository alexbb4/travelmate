import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

interface PersonAvatarProps {
  name: string;
  color: string;
  size?: number;
}

export function PersonAvatar({ name, color, size = 36 }: PersonAvatarProps) {
  const initial = (name.trim()[0] ?? '?').toUpperCase();
  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
      ]}
    >
      <Text style={[styles.letter, { fontSize: Math.round(size * 0.4) }]}>{initial}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
