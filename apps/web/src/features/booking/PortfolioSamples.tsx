import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Action, Feedback, Modal, QueryState, Select } from '../../components/ui';
import { dateTime, post } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Workspace, Portfolio } from '../../lib/types';
import { refreshPortfolio } from '../catalog/photo-batch';
import { SHOOT_TIME_ZONE } from './booking-schedule';

type SampleBooking = {
  id: string;
  serviceName: string;
  clientName: string;
  scheduledStart: string;
};

export function SampleBookingPicker() {
  const ui = useStrings().workspaceUi;
  const [open, setOpen] = useState(false);
  const bookings = useApi<SampleBooking[]>('/v1/me/portfolio-bookings', open);
  return (
    <>
      <Action secondary onClick={() => setOpen(true)}>
        {ui.samplePicker}
      </Action>
      {open && (
        <Modal title={ui.samplePicker} onClose={() => setOpen(false)}>
          <p>{ui.sampleEligibility}</p>
          <QueryState
            query={bookings}
            empty={bookings.data?.length === 0}
            emptyMessage={ui.sampleEmpty}
          />
          {bookings.data?.map((b) => (
            <Link className="list-row" key={b.id} to={`/bookings/${b.id}?tab=delivery`}>
              <strong>
                {b.serviceName} · {b.clientName}
              </strong>
              <time dateTime={b.scheduledStart}>
                {dateTime(b.scheduledStart, undefined, SHOOT_TIME_ZONE)}
              </time>
            </Link>
          ))}
        </Modal>
      )}
    </>
  );
}

type Decision =
  | { action: 'approve' | 'decline'; photographerId: string }
  | { action: 'request' }
  | { action: 'copy'; portfolioId?: string };

// Completed deliveries are immutable. Keep the loaded original across signed URL renewals.
function SamplePhoto({ file }: { file: Workspace['deliveries'][number] }) {
  const [url, setUrl] = useState(file.url);
  return (
    <a href={file.url} target="_blank" rel="noreferrer">
      <img loading="lazy" src={url} alt={file.fileName} onError={() => setUrl(file.url)} />
    </a>
  );
}

export function PortfolioSamples({ workspace: w }: { workspace: Workspace }) {
  const t = useStrings();
  const ui = t.workspaceUi;
  const client = useQueryClient();
  const [portfolioId, setPortfolioId] = useState('');
  const samples = w.portfolioSamples;
  const eligible = Boolean(samples?.photographerId && w.isProvider);
  const canCopy = eligible && samples?.requests.some((r) => r.status === 'approved');
  const albums = useApi<Portfolio[]>('/v1/me/portfolios', Boolean(canCopy));
  const path = '/v1/bookings/' + w.booking.id;
  const task = useTask(async ({ ids, decision }: { ids: string[]; decision: Decision }) => {
    let draft = decision.action === 'copy' ? decision.portfolioId : undefined;
    try {
      for (const id of ids) {
        const result = await post<{ portfolioId?: string }>(
          path + '/deliveries/' + id + '/portfolio',
          decision.action === 'copy' ? { ...decision, portfolioId: draft } : decision,
        );
        if (result.portfolioId) {
          draft = result.portfolioId;
          setPortfolioId(draft);
        }
      }
    } finally {
      await client.invalidateQueries({ predicate: (q) => q.queryKey[2] === path + '/workspace' });
      if (draft) await refreshPortfolio(client, draft);
    }
  });
  if (!samples || (!eligible && !w.isClient)) return null;
  const photos = w.deliveries.filter(
    (f) =>
      !f.driveUrl &&
      f.url &&
      ['image/jpeg', 'image/png', 'image/webp'].includes(f.mimeType ?? '') &&
      (eligible || samples.requests.some((r) => r.deliveryId === f.id)),
  );
  if (!photos.length && !eligible) return null;
  const states = new Map(samples.requests.map((r) => [r.deliveryId, r.status]));
  const unrequested = photos.filter((f) => !states.has(f.id)).map((f) => f.id);
  const approved = photos.filter((f) => states.get(f.id) === 'approved').map((f) => f.id);
  return (
    <section className="portfolio-samples">
      <h3>{ui.sampleTitle}</h3>
      <Feedback error={task.error} />
      {eligible && <p className="muted">{photos.length ? ui.sampleHint : ui.sampleEligibility}</p>}
      {eligible && unrequested.length > 1 && (
        <Action
          secondary
          disabled={task.isPending}
          onClick={() => task.mutate({ ids: unrequested, decision: { action: 'request' } })}
        >
          {`${ui.sampleRequestAll} (${unrequested.length})`}
        </Action>
      )}
      {canCopy && (
        <>
          <QueryState query={albums} />
          <Select
            label={ui.sampleDraft}
            value={portfolioId}
            onChange={setPortfolioId}
            disabled={task.isPending}
          >
            <option value="">{ui.sampleNew}</option>
            {albums.data
              ?.filter((a) => a.ownerType === 'photographer' && a.status === 'draft')
              .map((a) => (
                <option value={a.id} key={a.id}>
                  {a.title}
                </option>
              ))}
          </Select>
          {approved.length > 1 && (
            <Action
              secondary
              disabled={task.isPending}
              onClick={() =>
                task.mutate({
                  ids: approved,
                  decision: { action: 'copy', portfolioId: portfolioId || undefined },
                })
              }
            >
              {`${ui.sampleCopyAll} (${approved.length})`}
            </Action>
          )}
        </>
      )}
      {photos.map((file) => {
        const requests = samples.requests.filter((r) => r.deliveryId === file.id);
        const act = (decision: Decision) => task.mutate({ ids: [file.id], decision });
        return (
          <div key={file.id} className="sample-photo">
            <SamplePhoto file={file} />
            <div>
              <strong>{file.fileName}</strong>
              {eligible && !requests.length && (
                <div>
                  <Action
                    secondary
                    disabled={task.isPending}
                    onClick={() => act({ action: 'request' })}
                  >
                    {ui.sampleRequest}
                  </Action>
                </div>
              )}
              {requests.map(({ photographerId, displayName, status, portfolioId: target }) => (
                <div key={photographerId}>
                  {status === 'pending' && w.isClient ? (
                    <>
                      <p>{ui.sampleReview.replace('{name}', displayName)}</p>
                      <div className="row wrap">
                        <Action
                          disabled={task.isPending}
                          onClick={() => act({ action: 'approve', photographerId })}
                        >
                          {ui.sampleApprove}
                        </Action>
                        <Action
                          secondary
                          disabled={task.isPending}
                          onClick={() => act({ action: 'decline', photographerId })}
                        >
                          {ui.sampleDecline}
                        </Action>
                      </div>
                    </>
                  ) : (
                    <p>
                      {w.isClient && displayName + ' · '}
                      {status === 'declined'
                        ? ui.sampleDeclined
                        : status === 'pending'
                          ? ui.sampleWaiting
                          : status === 'copied'
                            ? ui.sampleCopied
                            : ui.sampleApproved}
                    </p>
                  )}
                  {eligible && status === 'approved' && (
                    <Action
                      pending={task.isPending && task.variables?.ids.includes(file.id)}
                      disabled={task.isPending}
                      onClick={() => act({ action: 'copy', portfolioId: portfolioId || undefined })}
                    >
                      {ui.sampleCopy}
                    </Action>
                  )}
                  {eligible && target && (
                    <Link className="text-button" to={'/portfolios/' + target + '?edit=1'}>
                      {t.portfolio.openDraft}
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
