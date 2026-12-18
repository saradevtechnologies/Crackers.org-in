import { Text } from 'react-native';

/** Emoji tab icons for now; swap for an icon set when the design is final. */
export function tabIcon(emoji: string) {
  return function TabIcon({ focused }: { focused: boolean }) {
    return <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.55 }}>{emoji}</Text>;
  };
}
