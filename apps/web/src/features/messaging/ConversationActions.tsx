import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { PrivateQuote, Service } from '@frameroom/shared';
import { Action, Feedback, Modal, QueryState } from '../../components/ui';
import { currency, post } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { isOptimisticId } from '../../lib/optimistic-cache';
import type { ProviderDetail } from '../../lib/types';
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
}: {
  conversation: Conversation;
  isClient: boolean;
  quotes: ReturnType<typeof useApi<PrivateQuote[]>>;
  onClose: () => void;
  onRecommend: (text: string, submissionId: string) => Promise<void>;
}) {
  const t = useStrings();
  const [screen, setScreen] = useState<Screen>({ kind: 'options' });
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
    const latestQuote = quotes.data?.[0];
    return (
      <Modal key="booking" title={t.workspaceUi.bookQuote} onClose={onClose}>
        <div className="messenger-action-content">
          <Action secondary onClick={back}>
            {t.back}
          </Action>
          <strong>{service.name}</strong>
          {quote && (latestQuote?.id !== quote.id || latestQuote.bookingId) ? (
            <p role="alert">{t.messaging.quoteUnavailable}</p>
          ) : (
            <BookingForm service={service} quote={quote} onBooked={onClose} />
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      key="options"
      title={isClient ? t.booking.new : t.messaging.providerActions}
      pending={recommendation.isPending}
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
                  <Link to={`/bookings/${quote.bookingId}`} onClick={onClose}>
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
