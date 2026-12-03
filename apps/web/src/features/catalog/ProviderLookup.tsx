import type { ComponentProps } from 'react';
import type { Provider } from '@frameroom/shared';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AccountLookup } from '../../components/AccountLookup';
import { api } from '../../lib/api';
import { useStrings } from '../../lib/i18n';

type ProviderSuggestion = Pick<Provider, 'id' | 'type' | 'displayName'> & {
  userName?: string | null;
  avatarPath?: string | null;
};

export function ProviderLookup({
  providerType,
  ...props
}: Omit<
  ComponentProps<typeof AccountLookup<ProviderSuggestion>>,
  'scope' | 'search' | 'onSelect'
> & {
  providerType?: Provider['type'];
}) {
  const t = useStrings();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  return (
    <AccountLookup<ProviderSuggestion>
      {...props}
      scope={`public-providers:${providerType ?? 'all'}`}
      search={async (term, signal) => {
        const query = new URLSearchParams({ q: term, pageSize: '5' });
        const types = providerType ? [providerType] : (['photographer', 'studio'] as const);
        const matches = await Promise.all(
          types.map((type) =>
            api<ProviderSuggestion[]>(
              `/v1/${type === 'photographer' ? 'photographers' : 'studios'}?${query}`,
              { signal },
            ),
          ),
        );
        return matches
          .flat()
          .map((provider) => ({ ...provider, subtitle: t.explore[provider.type] }));
      }}
      onSelect={(provider) => {
        const project = params.get('project');
        const id =
          provider.type === 'photographer' ? (provider.userName ?? provider.id) : provider.id;
        navigate(
          `/providers/${provider.type}/${encodeURIComponent(id)}${project ? `?project=${encodeURIComponent(project)}` : ''}`,
        );
      }}
    />
  );
}
