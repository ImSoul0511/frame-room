import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { CreativeProject } from '@frameroom/shared';
import { Action, Modal } from '../../components/ui';
import { useApi } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { openChat, projectMessagesUrl } from '../messaging/inbox-data';
import type { Conversation } from '../messaging/types';
import { dateTime } from '../../lib/api';
import { SHOOT_TIME_ZONE } from '../booking/booking-schedule';

export function ProjectDiscussion({ project }: { project: CreativeProject }) {
  const t = useStrings();
  const { studioId } = useParams();
  const [open, setOpen] = useState(false);
  const query = new URLSearchParams({ project: project.id });
  if (studioId) query.set('studioId', studioId);
  const rooms = useApi<Conversation[]>(
    `/v1/project-conversations?${query}`,
    Boolean(project.bookingId),
    30000,
  );
  const group = (!studioId || project.studioId === studioId) && project.groupId;
  const options = group
    ? [
        {
          id: group,
          kind: 'project_group' as const,
          name: t.workspaceUi.projectGroup,
          url: `/studio/${studioId}?tab=messages&conversation=${group}`,
        },
      ]
    : [];
  const choices = [
    ...options,
    ...(rooms.data ?? []).flatMap((room) => {
      if (
        room.projectId !== project.id ||
        !room.bookingId ||
        (studioId && room.studioId !== studioId)
      )
        return [];
      const booking = project.projectBookings?.find((b) => b.id === room.bookingId);
      return [
        {
          id: room.id,
          kind: 'project' as const,
          name: [
            room.providerName,
            booking?.serviceName,
            booking && dateTime(booking.scheduledStart, undefined, SHOOT_TIME_ZONE),
          ]
            .filter(Boolean)
            .join(' · '),
          url: projectMessagesUrl(project.id, studioId, room.bookingId),
        },
      ];
    }),
  ];
  function entry(choice: (typeof choices)[number], label: string) {
    return studioId ? (
      <Link key={choice.id} className="button-link project-group-link" to={choice.url}>
        {label}
      </Link>
    ) : (
      <button
        key={choice.id}
        className="button-link project-group-link"
        type="button"
        onClick={() => {
          setOpen(false);
          openChat({ id: choice.id, kind: choice.kind, tab: 'work' });
        }}
      >
        {label}
      </button>
    );
  }
  if (rooms.isLoading) return <Action pending>{t.project.discuss}</Action>;
  if (choices.length === 1 && !open) return entry(choices[0], t.project.discuss);
  return (
    <>
      <Action secondary onClick={() => setOpen(true)}>
        {t.project.discuss}
      </Action>
      {open && (
        <Modal title={t.project.discuss} onClose={() => setOpen(false)}>
          <div className="project-room-list">
            {choices.map((choice) => entry(choice, choice.name))}
            {!choices.length && <p role="status">{t.project.noRoom}</p>}
            {rooms.isError && (
              <Action secondary onClick={() => void rooms.refetch()}>
                {t.retry}
              </Action>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
