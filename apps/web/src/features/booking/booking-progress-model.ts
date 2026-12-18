import type { Workspace } from '../../lib/types';
import { workspaceProofingStage } from './booking-status';

export type ProgressStage =
  | 'negotiation'
  | 'confirmed'
  | 'shooting'
  | 'previews'
  | 'selection'
  | 'review'
  | 'delivery'
  | 'completion';

export function bookingProgress(w: Workspace, now: number) {
  const stages: ProgressStage[] = ['negotiation', 'confirmed', 'shooting', 'previews'];
  if (w.proofing && w.proofing.mode !== 'album' && w.proofing.quota > 0) stages.push('selection');
  stages.push('review', 'delivery', 'completion');
  const status = w.booking.status;
  const proof = w.proofing ? workspaceProofingStage(w) : undefined;
  let current: ProgressStage | undefined;
  if (status === 'pending') current = 'negotiation';
  if (status === 'confirmed')
    current = now < Date.parse(w.booking.scheduledStart) ? 'confirmed' : 'shooting';
  if (status === 'in_progress') current = 'previews';
  if (status === 'proofing')
    current =
      proof === 'selectingPhotos' && stages.includes('selection')
        ? 'selection'
        : proof === 'preparingDelivery'
          ? 'delivery'
          : 'review';
  if (status === 'delivered') current = 'delivery';
  if (status === 'completed') current = 'completion';
  const clientTurn =
    status === 'delivered' ||
    (status === 'proofing' &&
      [
        'selectingPhotos',
        'reviewingPhotos',
        'awaitingSelectionApproval',
        'awaitingProofApproval',
        'awaitingLayoutRequest',
      ].includes(proof ?? ''));
  const providerTurn =
    status === 'in_progress' ||
    (status === 'confirmed' && current === 'shooting') ||
    (status === 'proofing' && !clientTurn);
  return {
    stages,
    current,
    proof,
    responsible: clientTurn ? 'client' : providerTurn ? 'provider' : undefined,
  } as const;
}
