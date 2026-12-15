import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Stack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { useQuery } from '@tanstack/react-query';

import { LoadingState } from '../components/LoadingState';
import { env } from '../lib/env';
import { fetchHealth } from '../lib/health';
import { useStrings } from '../lib/i18n';

export function HomePage() {
  const strings = useStrings();

  const health = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => fetchHealth(env.VITE_API_URL, signal),
    refetchInterval: 30000,
  });
  return (
    <main>
      <Stack gap={6} align="start">
        <Text className="eyebrow">{strings.eyebrow}</Text>
        <Card maxWidth={680} elevation="low">
          <Stack gap={4} align="start">
            <Heading level={1}>{strings.title}</Heading>
            <Text>{strings.introduction}</Text>
            <div data-health={health.isError ? 'error' : health.isPending ? 'loading' : 'success'}>
              {health.isPending ? (
                <LoadingState size="compact" />
              ) : (
                <div role="status">
                  <Text>{health.isError ? strings.unavailable : strings.connected}</Text>
                </div>
              )}
            </div>
            <Button
              variant="primary"
              label={strings.retry}
              isDisabled={health.isFetching}
              onClick={() => {
                void health.refetch();
              }}
            />
          </Stack>
        </Card>
      </Stack>
    </main>
  );
}
