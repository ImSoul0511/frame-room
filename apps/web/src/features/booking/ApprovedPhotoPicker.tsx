import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Action, Modal, QueryState, Select } from '../../components/ui';
import { useApi } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Workspace } from '../../lib/types';
import { sampleImages, SamplePhoto } from './SampleBookingPicker';

export type ApprovedPhoto = {
  bookingId: string;
  deliveryId: string;
  info?: import('../catalog/PhotoFields').PhotoInfo;
};
function SelectedApprovedPhotos({
  bookingId,
  studioId,
  value,
  onRemove,
  disabled,
}: {
  bookingId: string;
  studioId?: string;
  value: ApprovedPhoto[];
  onRemove: (deliveryId: string) => void;
  disabled?: boolean;
}) {
  const t = useStrings();
  const workspace = useApi<Workspace>(
    '/v1/bookings/' + bookingId + '/workspace' + (studioId ? '?studioId=' + studioId : ''),
  );
  return (
    <div>
      <QueryState query={workspace} />
      <div className="sample-grid">
        {value
          .filter((photo) => photo.bookingId === bookingId)
          .map((photo) => {
            const file = workspace.data?.deliveries.find((file) => file.id === photo.deliveryId);
            return (
              <article key={photo.deliveryId}>
                {file && <SamplePhoto file={file} />}
                <div className="row wrap">
                  <span>
                    {t.profileUi.photo} {value.indexOf(photo) + 1}
                  </span>
                  <Action secondary disabled={disabled} onClick={() => onRemove(photo.deliveryId)}>
                    {t.workspaceUi.unselectPhoto}
                  </Action>
                </div>
              </article>
            );
          })}
      </div>
    </div>
  );
}
export function ApprovedPhotoPicker({
  studioId,
  value,
  onChange,
  disabled,
  hidePreview = false,
  onDone,
  attached = [],
}: {
  attached?: ApprovedPhoto[];
  onDone?: () => void;
  hidePreview?: boolean;
  studioId?: string;
  value: ApprovedPhoto[];
  onChange: (value: ApprovedPhoto[]) => void;
  disabled?: boolean;
}) {
  const t = useStrings();
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  const [bookingId, setBookingId] = useState('');
  const bookings = useApi<
    { id: string; projectTitle?: string; clientName: string; requests: { status: string }[] }[]
  >('/v1/me/portfolio-bookings' + (studioId ? '?studioId=' + studioId : ''), open);
  const candidates = (bookings.data ?? []).filter(
    (booking) =>
      (!bookingId || booking.id === bookingId) &&
      booking.requests.some(
        (request) => request.status === 'approved' || request.status === 'copied',
      ),
  );
  const workspaces = useQueries({
    queries: candidates.map((booking) => {
      const path =
        '/v1/bookings/' + booking.id + '/workspace' + (studioId ? '?studioId=' + studioId : '');
      return {
        queryKey: ['api', session?.user.id ?? 'public', path],
        queryFn: ({ signal }: { signal: AbortSignal }) => api<Workspace>(path, { signal }),
        enabled: open,
        retry: false,
      };
    }),
  });
  const photos = workspaces.flatMap((query, index) => {
    const workspace = query.data;
    const samples = workspace?.portfolioSamples;
    if (!workspace || !samples) return [];
    const ids = new Set(
      samples.requests
        .filter(
          (request) =>
            (request.status === 'approved' || request.status === 'copied') &&
            (studioId
              ? request.studioId === studioId
              : !request.studioId && request.photographerId === samples.photographerId),
        )
        .map((request) => request.deliveryId),
    );
    return sampleImages(workspace)
      .filter((file) => ids.has(file.id))
      .map((file) => ({
        file,
        bookingId: candidates[index].id,
        projectTitle: candidates[index].projectTitle,
      }));
  });
  const selectedIds = new Set([...attached, ...value].map((photo) => photo.deliveryId));
  const loading = workspaces.find((query) => query.isPending);
  return (
    <>
      <Action secondary disabled={disabled} onClick={() => setOpen(true)}>
        {t.workspaceUi.selectApprovedPhotos + ' (' + selectedIds.size + ')'}
      </Action>
      {!hidePreview && value.length > 0 && (
        <div className="sample-manager">
          {[...new Set(value.map((photo) => photo.bookingId))].map((id) => (
            <SelectedApprovedPhotos
              key={id}
              bookingId={id}
              studioId={studioId}
              value={value}
              disabled={disabled}
              onRemove={(id) => onChange(value.filter((photo) => photo.deliveryId !== id))}
            />
          ))}
        </div>
      )}
      {open && (
        <Modal title={t.workspaceUi.selectApprovedPhotos} onClose={() => setOpen(false)}>
          <div className="sample-manager">
            <QueryState query={bookings} />
            <Select label={t.project.name} value={bookingId} onChange={setBookingId}>
              <option value="">{t.permissions.allProjects}</option>
              {bookings.data?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.projectTitle} · {b.clientName}
                </option>
              ))}
            </Select>
            {loading && <QueryState query={loading} />}
            {workspaces
              .filter((query) => query.error)
              .map((query, index) => (
                <QueryState key={index} query={query} />
              ))}
            <div className="sample-grid">
              {photos.map(({ file, bookingId: sourceBooking, projectTitle }, index) => (
                <article key={file.id}>
                  <SamplePhoto file={file} />
                  <label>
                    <input
                      type="checkbox"
                      checked={selectedIds.has(file.id)}
                      disabled={attached.some((photo) => photo.deliveryId === file.id)}
                      onChange={(event) =>
                        onChange(
                          event.target.checked
                            ? [...value, { bookingId: sourceBooking, deliveryId: file.id }]
                            : value.filter((photo) => photo.deliveryId !== file.id),
                        )
                      }
                    />
                    {t.profileUi.photo} {index + 1}
                  </label>
                  {attached.some((photo) => photo.deliveryId === file.id) && (
                    <small className="muted">{t.site.photoSaved}</small>
                  )}
                  {!bookingId && projectTitle && <small className="muted">{projectTitle}</small>}
                </article>
              ))}
            </div>
            {bookings.isSuccess &&
              workspaces.every((query) => query.isSuccess) &&
              !photos.length && <p className="muted">{t.workspaceUi.noApprovedPhotos}</p>}
            <div className="modal-confirm-actions">
              <Action
                onClick={() => {
                  setOpen(false);
                  onDone?.();
                }}
              >
                {t.save}
              </Action>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
