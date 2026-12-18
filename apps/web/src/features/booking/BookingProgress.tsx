import { bookingDeliveryDeadlines, deliveryTermsSchema } from '@frameroom/shared';
import type { Workspace } from '../../lib/types';
import { useLanguage, useStrings } from '../../lib/i18n';
import { dateTime } from '../../lib/api';
import { bookingStatusLabel } from './booking-status';
import { bookingProgress, type ProgressStage } from './booking-progress-model';
import { SHOOT_TIME_ZONE } from './booking-schedule';
import './booking-progress.css';

const labels: Record<
  'en' | 'vi',
  Record<ProgressStage, string> & {
    next: string;
    wait: string;
    round: string;
    cancellation: string;
    awaitingShoot: string;
    skipped: string;
    choose: string;
    prepare: string;
  }
> = {
  en: {
    skipped: 'Retouching skipped',
    choose: 'Select photos or skip retouching',
    prepare: 'Prepare the final files',
    negotiation: 'Negotiation',
    confirmed: 'Booking confirmed',
    shooting: 'Shooting',
    previews: 'Prepare previews',
    selection: 'Photo selection',
    review: 'Retouch and review',
    delivery: 'Delivery',
    completion: 'Completion',
    next: 'Next action',
    wait: 'Waiting for',
    round: 'Review round',
    cancellation: 'Cancellation request pending',
    awaitingShoot: 'Scheduled start',
  },
  vi: {
    skipped: 'Đã bỏ qua retouch',
    choose: 'Chọn ảnh hoặc bỏ qua retouch',
    prepare: 'Chuẩn bị tệp bàn giao',
    negotiation: 'Thỏa thuận',
    confirmed: 'Đã xác nhận',
    shooting: 'Buổi chụp',
    previews: 'Chuẩn bị ảnh xem trước',
    selection: 'Chọn ảnh',
    review: 'Chỉnh sửa và duyệt',
    delivery: 'Bàn giao',
    completion: 'Hoàn tất',
    next: 'Bước tiếp theo',
    wait: 'Đang chờ',
    round: 'Vòng duyệt',
    cancellation: 'Đang chờ xử lý yêu cầu hủy',
    awaitingShoot: 'Giờ chụp theo lịch',
  },
};

export function BookingProgress({ workspace: w, now }: { workspace: Workspace; now: number }) {
  const t = useStrings();
  const { language } = useLanguage();
  const l = labels[language === 'vi' ? 'vi' : 'en'];
  const { stages, current, proof, responsible } = bookingProgress(w, now);
  if (!current) return null;
  const index = stages.indexOf(current);
  const detail = bookingStatusLabel(
    t,
    { status: w.booking.status, proofingStage: proof },
    w.isClient,
  );
  const terms = deliveryTermsSchema.safeParse(w.booking.serviceSnapshot).data;
  const deadlines =
    terms && Object.values(terms).some((value) => value !== undefined)
      ? bookingDeliveryDeadlines(Date.parse(w.booking.scheduledEnd), terms)
      : w.briefs?.find((brief) => brief.version === w.booking.agreedBriefVersion)?.content
          .requirements;
  const dueLabel =
    current === 'previews'
      ? t.workspaceUi.previewDue
      : current === 'selection'
        ? t.workspaceUi.selectionDue
        : t.workspaceUi.deliveryDue;
  const deadline =
    current === 'previews'
      ? deadlines?.previewDueAt
      : current === 'selection'
        ? deadlines?.selectionDueAt
        : (current === 'review' || current === 'delivery') && w.booking.status !== 'delivered'
          ? deadlines?.deliveryDueAt
          : undefined;
  const mine =
    (responsible === 'client' && w.isClient) || (responsible === 'provider' && w.isProvider);
  const action =
    proof === 'selectingPhotos' && w.proofing.mode === 'select'
      ? l.choose
      : proof === 'preparingDelivery'
        ? l.prepare
        : proof === 'awaitingSelectionApproval'
          ? t.workspaceUi.confirmSelection
          : w.booking.status === 'confirmed'
            ? t.workspaceUi.confirmShootCompleted
            : w.booking.status === 'in_progress'
              ? t.booking.proofing
              : detail;
  return (
    <nav className="booking-progress" aria-label={t.site.bookingStatus}>
      <header>
        <strong>{t.site.steps}</strong>
        <span>
          {index + 1} / {stages.length} · {l[current]}
        </span>
      </header>
      <progress
        className="shoot-track"
        aria-label={t.site.steps}
        max={stages.length}
        value={index + 1}
      />
      <ol data-count={stages.length}>
        {stages.map((stage, i) => (
          <li
            key={stage}
            data-state={i < index ? 'done' : i === index ? 'current' : 'upcoming'}
            aria-current={i === index ? 'step' : undefined}
          >
            <span aria-hidden="true">
              {stage === 'review' && w.gallery?.skippedRetouch ? '–' : i < index ? '✓' : i + 1}
            </span>
            <span>{stage === 'review' && w.gallery?.skippedRetouch ? l.skipped : l[stage]}</span>
          </li>
        ))}
      </ol>
      {w.booking.status !== 'delivered' && (
        <div className="progress-action">
          <p role="status">
            {responsible ? (
              <>
                <strong>{mine ? l.next : l.wait}:</strong>{' '}
                {mine
                  ? action
                  : `${responsible === 'client' ? t.client : t.photographer} · ${action}`}
              </>
            ) : current === 'confirmed' ? (
              <>
                {l.awaitingShoot}:{' '}
                <time dateTime={w.booking.scheduledStart}>
                  {dateTime(w.booking.scheduledStart, language, SHOOT_TIME_ZONE)}
                </time>
              </>
            ) : (
              detail
            )}
          </p>
          {w.gallery && w.booking.status === 'proofing' && (
            <p>
              {l.round}: {w.gallery.round}
            </p>
          )}
          {deadline && (
            <p>
              {Date.parse(deadline) < now && <strong>{t.booking.pastDeadline} · </strong>}
              {dueLabel}{' '}
              <time dateTime={deadline}>{dateTime(deadline, language, SHOOT_TIME_ZONE)}</time>
            </p>
          )}
          {w.cancellation && <p role="status">{l.cancellation}</p>}
        </div>
      )}
    </nav>
  );
}
