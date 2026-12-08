import { Text } from 'react-native';

/** Emoji tab icons for now; swap for an icon set when the design is final. */
export function tabIcon(emoji: string) {
  return ({ focused }: { focused: boolean }) => <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.55 }}>{emoji}</Text>;
}
