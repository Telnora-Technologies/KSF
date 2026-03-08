import { Stack } from 'expo-router';
import PinSetupScreen from '../../src/features/auth/screens/PinSetupScreen';

export default function PinSetupRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <PinSetupScreen />
    </>
  );
}
