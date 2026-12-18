import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Action, Feedback, QueryState, Select } from '../../components/ui';
import { post } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Workspace, Portfolio } from '../../lib/types';
import { refreshPortfolio } from '../catalog/photo-batch';
import { SampleBookingPicker, SamplePhoto, sampleImages } from './SampleBookingPicker';
import { matchesWorkspace } from './use-booking-workspace';

export { SampleBookingPicker };

type Decision =
  | { action: 'approve' | 'decline'; photographerId: string; studioId?: string }
  | { action: 'copy'; portfolioId?: string };

export function PortfolioSamples({ workspace: w }: { workspace: Workspace }) {
  const t = useStrings();
  const ui = t.workspaceUi;
  const { studioId } = useParams();
  const client = useQueryClient();
  const [portfolioId, setPortfolioId] = useState('');
  const samples = w.portfolioSamples;
  const eligible = Boolean(samples?.photographerId && w.isProvider);
  const canCopy =
    eligible && samples?.requests.some((r) => r.status === 'approved' || r.status === 'copied');
  const albums = useApi<Portfolio[]>('/v1/me/portfolios', Boolean(canCopy));
  const path = '/v1/bookings/' + w.booking.id;
  const task = useTask(async ({ ids, decision }: { ids: string[]; decision: Decision }) => {
    let draft = decision.action === 'copy' ? decision.portfolioId : undefined;
    try {
      for (const id of ids) {
        const result = await post<{ portfolioId?: string }>(
          path + '/deliveries/' + id + '/portfolio',
          decision.action === 'copy'
            ? { ...decision, portfolioId: draft, studioId: samples?.studioId }
            : decision,
        );
        if (result.portfolioId) {
          draft = result.portfolioId;
          setPortfolioId(draft);
        }
      }
    } finally {
      await client.invalidateQueries({
        predicate: (q) =>
          matchesWorkspace(q.queryKey[2], w.booking.id) ||
          (typeof q.queryKey[2] === 'string' &&
            q.queryKey[2].startsWith('/v1/me/portfolio-bookings')),
      });
      if (draft) await refreshPortfolio(client, draft);
    }
  });
  if (!samples || (!eligible && !w.isClient)) return null;
  const photos = sampleImages(w).filter(
    (f) => eligible || samples.requests.some((r) => r.deliveryId === f.id),
  );
  if (!photos.length && !eligible) return null;
  const states = new Map(samples.requests.map((r) => [r.deliveryId, r.status]));
  const canRequest = photos.some((f) => !states.has(f.id));
  const approved = photos
    .filter((f) => states.get(f.id) === 'approved' || states.get(f.id) === 'copied')
    .map((f) => f.id);
  return (
    <section className="portfolio-samples">
      <h3>{ui.sampleTitle}</h3>
      <Feedback error={task.error} />
      {eligible && <p className="muted">{photos.length ? ui.sampleHint : ui.sampleEligibility}</p>}
      {eligible && (
        <SampleBookingPicker bookingId={w.booking.id} hideTrigger={!canRequest || task.isPending} />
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
              ?.filter(
                (a) =>
                  (samples?.studioId
                    ? a.studioId === samples.studioId
                    : a.ownerType === 'photographer') && a.status === 'draft',
              )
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
              <strong title={file.fileName}>{file.fileName}</strong>
              {requests.map(
                ({
                  photographerId,
                  studioId: requestStudioId,
                  displayName,
                  status,
                  portfolioId: target,
                }) => (
                  <div key={photographerId}>
                    {status === 'pending' && w.isClient ? (
                      <>
                        <p>{ui.sampleReview.replace('{name}', displayName)}</p>
                        <div className="row wrap">
                          <Action
                            disabled={task.isPending}
                            onClick={() =>
                              act({ action: 'approve', photographerId, studioId: requestStudioId })
                            }
                          >
                            {ui.sampleApprove}
                          </Action>
                          <Action
                            secondary
                            disabled={task.isPending}
                            onClick={() =>
                              act({ action: 'decline', photographerId, studioId: requestStudioId })
                            }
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
                    {eligible && (status === 'approved' || status === 'copied') && (
                      <Action
                        pending={task.isPending && task.variables?.ids.includes(file.id)}
                        disabled={task.isPending}
                        onClick={() =>
                          act({ action: 'copy', portfolioId: portfolioId || undefined })
                        }
                      >
                        {ui.sampleCopy}
                      </Action>
                    )}
                    {eligible && target && (
                      <Link
                        className="text-button"
                        target={studioId ? '_blank' : undefined}
                        rel="noopener noreferrer"
                        to={'/portfolios/' + target + '?edit=1'}
                      >
                        {t.portfolio.openDraft}
                      </Link>
                    )}
                  </div>
                ),
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
