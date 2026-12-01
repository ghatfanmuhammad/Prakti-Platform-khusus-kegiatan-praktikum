import { View } from 'react-native';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
export function PracticumLoading({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  return <View accessibilityLiveRegion="polite">{error ? <ErrorState message={error} onRetry={onRetry} /> : <LoadingState label="Memuat data praktikum…" />}</View>;
}
