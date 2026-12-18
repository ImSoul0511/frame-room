import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { ProviderDetail } from '../lib/types';
import { useApi, useTask } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { post } from '../lib/api';
import { Feedback, QueryState } from '../components/ui';
import { ProviderProfile } from '../features/profiles/ProviderProfile';
import { PersonalServices } from '../features/catalog/PersonalServices';
import { useLanguage, useStrings } from '../lib/i18n';
import { openDirectChat } from '../features/messaging/inbox-data';
import { Availability, type AvailableSlot } from '../features/booking/Availability';
import { readMessageDraft, writeTabDraft } from '../lib/tab-draft';
import { idSchema, genreSchema, type OwnPhotographer, type Service } from '@frameroom/shared';
import type { Studio } from '../lib/types';

export function ProviderPage() {
  const t = useStrings();
  const { language } = useLanguage();
  const client = useQueryClient();
  const auth = useAuth();
  const { type, id: identifier = '' } = useParams();
  const validType = type === 'studio' || type === 'photographer';
  const isUserName = /^[a-z0-9][a-z0-9_]{2,29}$/i.test(identifier);
  const plural = type === 'studio' ? 'studios' : 'photographers';
  const { hash } = useLocation();
  const detail = useApi<ProviderDetail>(
    isUserName
      ? `/v1/${plural}/by-username?userName=${encodeURIComponent(identifier)}`
      : `/v1/${plural}/${encodeURIComponent(identifier)}`,
    validType,
  );
  const id = detail.data?.provider.id ?? '';
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const publicIdentifier = detail.data?.userName ?? identifier;
  const providerPath = `/providers/${type}/${encodeURIComponent(publicIdentifier)}`;
  useEffect(() => {
    if (detail.data && identifier !== publicIdentifier) {
      client.setQueryData(
        [
          'api',
          auth.session?.user.id ?? 'public',
          `/v1/${plural}/by-username?userName=${encodeURIComponent(publicIdentifier)}`,
        ],
        detail.data,
      );
      navigate(`${providerPath}${params.size ? `?${params}` : ''}${hash}`, { replace: true });
    }
  }, [
    detail.data,
    identifier,
    publicIdentifier,
    providerPath,
    params,
    navigate,
    hash,
    client,
    auth.session?.user.id,
    plural,
  ]);
  const resumeStart = params.get('askStart');
  const resumeEnd = params.get('askEnd');
  const resumeGenre = genreSchema.safeParse(params.get('askGenre')).data;
  const contactTask = useTask(async (slot?: Pick<AvailableSlot, 'start' | 'end' | 'genre'>) => {
    const conversation = await post<{ id: string }>('/v1/conversations', {
      providerType: type,
      providerId: id,
    });
    const projectId = idSchema.safeParse(params.get('project')).data;
    if (auth.profile && detail.data) {
      const key = ['message-draft', auth.profile.id, conversation.id];
      const dateTime = new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Ho_Chi_Minh',
      });
      const service = detail.data.services.find(
        (s) => s.id === params.get('askService') && s.isActive,
      );
      const time = slot
        ? `${dateTime.format(new Date(slot.start))} – ${dateTime.format(new Date(slot.end))} (UTC+7)`
        : '';
      const greeting = t.site.providerGreeting.replace(
        '{name}',
        () => detail.data!.provider.displayName,
      );
      const question = slot
        ? [t.workspaceUi.slotInquiry, time, slot.genre && t.genreLabels[slot.genre]]
            .filter(Boolean)
            .join(' · ')
        : service
          ? t.site.serviceQuestion.replace('{service}', () => service.name) +
            '\n/services/' +
            service.id
          : t.site.providerQuestion;
      const text = greeting + '\n' + question;

      const previous =
        client.getQueryData<{ text?: string; storagePath?: string | null }>(key) ??
        readMessageDraft(key);
      if ((!previous?.text && !previous?.storagePath) || window.confirm(t.site.slotConflict)) {
        writeTabDraft(JSON.stringify(['booking-slot', auth.profile.id, conversation.id]), {
          start: slot?.start,
          end: slot?.end,
          genre: slot?.genre,
          projectId,
        });
        const draft = {
          ...previous,
          submissionId: crypto.randomUUID(),
          text,
          storagePath: previous?.storagePath ?? null,
        };
        client.setQueryData(key, draft);
        writeTabDraft(JSON.stringify(key), {
          submissionId: draft.submissionId,
          text,
          storagePath: draft.storagePath,
        });
      }
    }
    openDirectChat(conversation.id);
    if (params.get('intent') === 'contact')
      navigate(
        providerPath +
          (params.get('project') ? '?project=' + encodeURIComponent(params.get('project')!) : ''),
        { replace: true },
      );
  });
  const resumeContact = contactTask.mutate;
  const contactIntent = params.get('intent') === 'contact';
  const resumeKey = useRef('');
  useEffect(() => {
    if (
      !validType ||
      !id ||
      !auth.profile ||
      auth.onboardingRequired ||
      !contactIntent ||
      resumeKey.current === providerPath
    )
      return;
    resumeKey.current = providerPath;
    resumeContact(
      resumeStart &&
        resumeEnd &&
        Number.isFinite(Date.parse(resumeStart)) &&
        Number.isFinite(Date.parse(resumeEnd))
        ? { start: resumeStart, end: resumeEnd, genre: resumeGenre }
        : undefined,
    );
  }, [
    auth.onboardingRequired,
    auth.profile,
    contactIntent,
    providerPath,
    resumeContact,
    resumeStart,
    resumeEnd,
    resumeGenre,
    validType,
    id,
  ]);
  const studios = useApi<Studio[]>('/v1/me/studios', Boolean(auth.profile && type === 'studio'));
  const photographer = useApi<OwnPhotographer | null>(
    '/v1/photographers/me',
    Boolean(auth.profile?.roles.includes('photographer') && type === 'photographer'),
  );
  const own =
    type === 'studio'
      ? studios.data?.some((studio) => studio.id === id && studio.role === 'manager')
      : photographer.data?.id === id;
  const ask = (slot?: AvailableSlot) => {
    if (!auth.session || auth.onboardingRequired) {
      const query = new URLSearchParams({ intent: 'contact' });
      if (params.has('project')) query.set('project', params.get('project')!);
      if (slot) {
        query.set('askStart', slot.start);
        query.set('askEnd', slot.end);
        if (slot.genre) query.set('askGenre', slot.genre);
      }
      navigate(`/auth?next=${encodeURIComponent(`${providerPath}?${query}`)}`);
    } else if (!contactTask.isPending) contactTask.mutate(slot);
  };
  const book = (service?: Service) => {
    const query = new URLSearchParams({ providerType: type ?? '', providerId: id });
    if (service) query.set('service', service.id);
    const project = params.get('project');
    if (project) query.set('project', project);
    navigate(`/bookings/new?${query}`);
  };
  if (!validType) return <p>{t.notFound}</p>;
  if (!detail.data) return <QueryState query={detail} />;
  return (
    <>
      <Feedback error={contactTask.error} />
      <ProviderProfile
        key={id}
        detail={detail.data}
        canRequest={!own}
        serviceManager={own && type === 'photographer' ? <PersonalServices /> : undefined}
        onContact={() => ask()}
        onBook={book}
        availability={
          own && type !== 'studio' ? undefined : (
            <Availability
              type={type}
              id={id}
              studioGenres={detail.data.provider.genres}
              pending={contactTask.isPending}
              onAsk={own ? undefined : ask}
            />
          )
        }
      />
    </>
  );
}
