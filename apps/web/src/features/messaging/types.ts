export type Conversation = {
  id: string;
  clientId: string | null;
  kind?: 'client' | 'studio_team' | 'project_group';
  title?: string;
  clientName: string;
  clientAvatarPath?: string | null;
  providerName: string;
  providerAvatarPath?: string | null;
  latestIncomingMessageId?: string | null;
  latestMessageAt?: string | null;
  photographerId: string | null;
  studioId: string | null;
  studioName?: string | null;
  canReplyAsStudio?: boolean;
  bookingId?: string;
  projectId?: string;
  projectStudioId?: string | null;
  projectTitle?: string;
  roomStatus?: 'open' | 'closed';
};

export type Message = {
  id: string;
  senderId: string | null;
  senderStudioId?: string | null;
  senderName: string | null;
  senderAvatarPath?: string | null;
  bookingId: string | null;
  bookingServiceName?: string | null;
  text: string;
  type: 'text' | 'image' | 'system';
  createdAt: string;
  storagePath: string | null;
  submissionId?: string | null;
};

export type Messages = { items: Message[]; before: string | null };
