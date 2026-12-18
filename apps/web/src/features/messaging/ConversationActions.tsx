import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Booking, PrivateQuote, Service } from '@frameroom/shared';
import { Action, Feedback, Modal, QueryState } from '../../components/ui';
import { currency, post } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { isOptimisticId } from '../../lib/optimistic-cache';
import type { ProviderDetail } from '../../lib/types';
import { z } from 'zod';
import { readTabDraft, writeTabDraft } from '../../lib/tab-draft';
import { useAuth } from '../../lib/auth';
import { shootLocalDateTime } from '../booking/booking-time';
import { BookingForm } from '../booking/BookingForm';
import { ServiceForm } from '../catalog/ProviderForms';
import type { Conversation } from './types';

type Screen =
  | { kind: 'options' }
  | { kind: 'quote' }
  | { kind: 'book'; service: Service }
  | { kind: 'bookQuote'; quote: PrivateQuote };

export function ConversationActions({
  conversation,
  isClient,
  quotes,
  onClose,
  onRecommend,
  onViewQuote,
  onBooked,
}: {
  conversation: Conversation;
  isClient: boolean;
  quotes: ReturnType<typeof useApi<PrivateQuote[]>>;
  onClose: () => void;
  onRecommend: (text: string, submissionId: string) => Promise<void>;
  onViewQuote: (id: string) => void;
  onBooked: (booking: Booking) => void;
}) {
  const t = useStrings();
  const { studioId } = useParams();
  const { session } = useAuth();
  const slotKey = JSON.stringify(['booking-slot', session?.user.id, conversation.id]);
  const [context, setContext] = useState(() => {
    const value = readTabDraft(
      slotKey,
      z.object({
        start: z.string().optional(),
        end: z.string().optional(),
        genre: z.string().nullish(),
        projectId: z.string().uuid().nullish(),
      }),
    );
    if (!value) return undefined;
    const { start, end, genre, projectId } = value;
    return {
      projectId,
      slot:
        start && end && Date.parse(start) > Date.now() && Date.parse(end) > Date.parse(start)
          ? { start, end, genre }
          : undefined,
    };
  });
  const slot = context?.slot;
  const initialStart = slot ? shootLocalDateTime(Date.parse(slot.start)) : undefined;
  const project = useApi<import('@frameroom/shared').CreativeProject>(
    '/v1/creative-projects/' + context?.projectId,
    Boolean(context?.projectId && isClient),
  );
  const [screen, setScreen] = useState<Screen>({ kind: 'options' });
  const [bookingPending, setBookingPending] = useState(false);
  const latestQuote = quotes.data?.[0];
  const latestQuoteId =
    isClient && latestQuote && !isOptimisticId(latestQuote.id) ? latestQuote.id : undefined;
  useEffect(() => {
    if (!latestQuoteId || screen.kind !== 'options') return;
    const mark = () => {
      if (document.visibilityState === 'visible') onViewQuote(latestQuoteId);
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [latestQuoteId, onViewQuote, screen.kind]);
  const providerId = conversation.studioId ?? conversation.photographerId;
  const provider = useApi<ProviderDetail>(
    `/v1/${conversation.studioId ? 'studios' : 'photographers'}/${providerId}`,
    Boolean(providerId),
  );
  const services = provider.data?.services.filter(
    (service) => service.isActive && !isOptimisticId(service.id),
  );
  const recommendation = useTask(({ text, submissionId }: { text: string; submissionId: string }) =>
    onRecommend(text, submissionId),
  );
  const priceFor = (service: Pick<Service, 'price' | 'billingUnit'>) =>
    `${currency(service.price)} / ${t.workspaceUi[`unit_${service.billingUnit ?? 'package'}`]}`;
  const sendService = (service: Service) => {
    if (recommendation.isPending) return;
    const text = `${service.name}\n${priceFor(service)}\n/services/${service.id}`;
    const previous = recommendation.variables;
    recommendation.mutate(
      { text, submissionId: previous?.text === text ? previous.submissionId : crypto.randomUUID() },
      { onSuccess: onClose },
    );
  };
  const back = () => setScreen({ kind: 'options' });

  if (screen.kind === 'quote' && !isClient) {
    return (
      <Modal key="quote" title={t.workspaceUi.quote} onClose={onClose}>
        <div className="messenger-action-content">
          <Action secondary onClick={back}>
            {t.back}
          </Action>
          <ServiceForm
            onDone={onClose}
            onQuote={async (terms) => {
              await post(`/v1/conversations/${conversation.id}/quotes`, terms);
              void quotes.refetch();
            }}
          />
        </div>
      </Modal>
    );
  }

  if (screen.kind === 'book' || screen.kind === 'bookQuote') {
    const quote = screen.kind === 'bookQuote' ? screen.quote : undefined;
    const service = screen.kind === 'book' ? screen.service : screen.quote.terms;
    return (
      <Modal
        key="booking"
        title={t.workspaceUi.bookQuote}
        onClose={onClose}
        closeDisabled={bookingPending}
      >
        <div className="messenger-action-content">
          <Action secondary onClick={back} disabled={bookingPending}>
            {t.back}
          </Action>
          <strong>{service.name}</strong>
          {!bookingPending && quote && (latestQuote?.id !== quote.id || latestQuote.bookingId) ? (
            <p role="alert">{t.messaging.quoteUnavailable}</p>
          ) : context?.projectId && !project.data ? (
            <>
              <QueryState query={project} />
              {project.isError && (
                <Action
                  secondary
                  onClick={() => {
                    writeTabDraft(slotKey, slot);
                    setContext({ projectId: undefined, slot });
                  }}
                >
                  {t.project.new}
                </Action>
              )}
            </>
          ) : (
            <BookingForm
              providerId={providerId ?? undefined}
              providerType={conversation.studioId ? 'studio' : 'photographer'}
              project={project.data}
              inquiry={slot}
              service={service}
              quote={quote}
              initialStart={initialStart}
              onBooked={(booking) => {
                writeTabDraft(slotKey, undefined);
                onBooked(booking);
              }}
              onPendingChange={setBookingPending}
            />
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      key="options"
      title={isClient ? t.booking.new : t.messaging.providerActions}
      closeDisabled={recommendation.isPending}
      onClose={onClose}
    >
      <div className="messenger-action-content">
        {!isClient && (
          <Action
            secondary
            disabled={recommendation.isPending}
            onClick={() => setScreen({ kind: 'quote' })}
          >
            {t.messaging.createQuote}
          </Action>
        )}
        <QueryState query={quotes} />
        {Boolean(quotes.data?.length) && (
          <section className="messenger-action-list">
            <h3>{isClient ? t.messaging.receivedQuotes : t.messaging.sentQuotes}</h3>
            {quotes.data?.map((quote, index) => (
              <div key={quote.id} className="list-row">
                <div>
                  <strong>{quote.terms.name}</strong>
                  <p>
                    {quote.terms.quantity} × {priceFor(quote.terms)}
                  </p>
                </div>
                {quote.bookingId ? (
                  <Link
                    to={`${studioId ? '/studio/' + studioId : ''}/bookings/${quote.bookingId}`}
                    onClick={onClose}
                  >
                    {t.booking.title}
                  </Link>
                ) : index > 0 ? (
                  <span>{t.workspaceUi.previousQuotes}</span>
                ) : isClient && !isOptimisticId(quote.id) ? (
                  <Action secondary onClick={() => setScreen({ kind: 'bookQuote', quote })}>
                    {t.booking.new}
                  </Action>
                ) : null}
              </div>
            ))}
          </section>
        )}
        <section className="messenger-action-list">
          <h3>{isClient ? t.profileUi.services : t.messaging.recommendService}</h3>
          <QueryState
            query={provider}
            empty={services?.length === 0}
            emptyMessage={t.profileUi.noServices}
          />
          {services?.map((service) => (
            <div key={service.id} className="list-row">
              <div>
                <strong>{service.name}</strong>
                <p>{priceFor(service)}</p>
              </div>
              {isClient ? (
                <Action secondary onClick={() => setScreen({ kind: 'book', service })}>
                  {t.booking.new}
                </Action>
              ) : (
                <Action
                  secondary
                  disabled={recommendation.isPending}
                  onClick={() => sendService(service)}
                >
                  {t.messaging.sendService}
                </Action>
              )}
            </div>
          ))}
          <Feedback error={recommendation.error} />
          {recommendation.isPending && <small role="status">{t.messaging.sending}</small>}
        </section>
      </div>
    </Modal>
  );
}
