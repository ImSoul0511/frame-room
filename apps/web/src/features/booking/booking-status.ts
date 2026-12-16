import { proofingStage, type Booking } from '@frameroom/shared';
import type { Translations } from '../../lib/i18n';
import type { Workspace } from '../../lib/types';

export function workspaceProofingStage({ booking, gallery, proofing }: Workspace) {
  return booking.status === 'proofing' && gallery ? proofingStage(proofing, gallery) : undefined;
}

export function bookingStatusLabel(
  t: Translations,
  { status, proofingStage }: Pick<Booking, 'status' | 'proofingStage'>,
  isClient: boolean,
) {
  if (status !== 'proofing' || !proofingStage) return t.statuses[status];
  if (proofingStage === 'reviewingPhotos' && !isClient) return t.statuses.clientPhotoReview;
  if (proofingStage === 'revisionRequested' && !isClient) return t.statuses.providerRevision;
  if (isClient) {
    if (proofingStage === 'awaitingProofApproval') return t.statuses.clientProofApproval;
    if (proofingStage === 'awaitingSelectionApproval') return t.statuses.clientSelectionApproval;
    if (proofingStage === 'awaitingLayoutRequest') return t.statuses.clientLayoutRequest;
  }
  return t.statuses[proofingStage];
}
