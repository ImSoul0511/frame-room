import type { Booking, BriefContent, CreativeProject, Provider, Service } from '@frameroom/shared';
export interface Studio {
  avatarPath?: string | null;
  id: string;
  userName?: string;
  name: string;
  description: string;
  city: string;
  district: string;
  address: string;
  contactEmail?: string | null;
  genres: string[];
  role: 'manager' | 'photographer';
}
export interface Portfolio {
  publishedAt?: string | null;
  id: string;
  title: string;
  description: string;
  genre: string;
  status: 'draft' | 'published' | 'hidden';
  ownerType: 'photographer' | 'studio';
  ownerName?: string | null;
  studioId: string | null;
  coverUrl?: string | null;
  photographerId?: string | null;
  tags?: Tag[];
}
export interface Tag {
  aliases?: string[];
  id: string;
  slug: string;
  name: string;
  nameVi?: string | null;
  kind: 'tone' | 'setting' | 'mood';
  category?: string | null;
}
export interface Image {
  width?: number;
  height?: number;
  source?: string | null;
  licenseNote?: string | null;
  proofRound?: number;
  originalImageId?: string | null;
  sortOrder?: number;
  similarityGroupKey?: string | null;
  id: string;
  storagePath: string;
  url: string;
  thumbnailUrl?: string;
  caption: string;
  crewCredits?: string;
  tags?: { id: string; name: string; nameVi?: string | null; assignmentSource?: string }[];
  provenance: 'captured' | 'manipulated' | 'ai_generated';
}
export interface PhotoFeedback {
  id: string;
  imageId: string;
  round: number;
  note: string;
  x: number | null;
  y: number | null;
}
export interface Brief {
  createdBy?: string | null;
  authorName?: string | null;
  status?: 'open' | 'closed';
  revisionReason?: string | null;
  createdAt?: string;
  id: string;
  version: number;
  content: BriefContent;
  clientApproved: boolean;
  providerApproved: boolean;
}
export interface Message {
  id: string;
  submissionId?: string | null;
  senderId: string | null;
  text: string;
  type: 'text' | 'image' | 'system';
  storagePath: string | null;
  createdAt: string;
}
export interface Milestone {
  id: string;
  title: string;
  dueAt: string | null;
  status: 'todo' | 'done';
  updatedAt?: string | null;
  updatedBy?: string | null;
}
export interface Decision {
  id: string;
  title: string;
  description: string;
  proposedBy: string;
  status: 'proposed' | 'agreed' | 'rejected';
  changes?: {
    before: { scheduledStart?: string; scheduledEnd?: string; quantity?: number };
    proposed: { scheduledStart?: string; scheduledEnd?: string; quantity?: number; notes?: string };
  };
}
export interface Member {
  userId: string;
  displayName: string;
  userName: string;
  avatarPath?: string | null;
  photographerId: string | null;
  role: 'manager' | 'photographer';
}
export interface Resource {
  id: string;
  name: string;
  type: 'room' | 'equipment';
  description: string;
  isActive: boolean;
}
export interface Invitation {
  id: string;
  studioName: string;
  status: string;
  role: string;
}
export interface Workspace {
  attendanceConfirmed?: boolean;
  incident?: { open: boolean; decision?: string } | null;
  previewSentAt?: string | null;
  finalSentAt?: string | null;
  booking: Booking & { serviceSnapshot?: unknown };
  project: CreativeProject;
  room: { id: string; status: string } | null;
  isProvider: boolean;
  canManage: boolean;
  isClient: boolean;
  briefs: Brief[];
  cancellation: { id: string; isClientProposal: boolean; reason: string } | null;
  messages: Message[];
  decisions: Decision[];
  milestones: Milestone[];
  gallery: {
    id: string;
    status: string;
    round: number;
    revisionRequestedAt: string | null;
    approvedRound?: number | null;
    skippedRetouch?: boolean;
    groupingStatus?: 'pending' | 'running' | 'ready' | 'failed' | null;
  } | null;
  proofing: { quota: number; revisions: number; mode?: 'select' | 'album' | 'print' };
  roundNotes?: { round: number; note: string }[];
  studioName?: string | null;
  photographers?: { id: string; displayName: string }[];
  driveSources?: {
    id?: string;
    label?: string;
    round: number;
    url: string;
    selectedNames: string[];
  }[];
  photoFeedback: PhotoFeedback[];
  images: Image[];
  selections: { imageId: string }[];
  portfolioSamples?: {
    studioId?: string;
    photographerId?: string;
    requests: {
      deliveryId: string;
      photographerId: string;
      studioId?: string;
      displayName: string;
      status: 'pending' | 'approved' | 'declined' | 'copied';
      portfolioId?: string | null;
    }[];
  } | null;
  deliveries: {
    mimeType?: string;
    id: string;
    originalImageId?: string | null;
    driveUrl?: string | null;
    fileName: string;
    url: string;
    sizeBytes?: string | number | null;
  }[];
  resources: { resourceId: string; name: string }[];
  review: {
    rating: number;
    comment: string;
    isHidden?: boolean;
    moderationReason?: string;
    reassessmentRequestedAt?: string;
    deletedAt?: string;
  } | null;
}
export interface ProviderDetail {
  userName?: string | null;
  provider: Provider;
  coverPath?: string | null;
  avatarPath?: string | null;
  services: Service[];
  portfolios: Portfolio[];
  reviews: { id: string; rating: number; comment: string; authorName: string }[];
}
