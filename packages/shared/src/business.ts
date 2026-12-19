import { z } from 'zod';

export const idSchema = z.string().uuid();
export const maxEmailLength = 254;
export const lookupEmailSchema = z.string().trim().email().max(maxEmailLength).toLowerCase();
export const genres = [
  'portrait',
  'fashion',
  'wedding',
  'family',
  'product',
  'food',
  'event',
  'cosplay',
  'drink',
  'yearbook',
  'outdoor',
  'tet_holiday',
] as const;
export const genreSchema = z.enum(genres);
export const discoveryHours = ['09', '11', '13', '15'] as const;
export function discoveryDays(now = Date.now()) {
  const local = now + 7 * 3600000;
  return Array.from({ length: 7 }, (_, i) =>
    new Date(local + i * 86400000).toISOString().slice(0, 10),
  );
}
export function validDiscoveryTime(day?: string, hour?: string, now = Date.now()) {
  if (!day) return !hour || discoveryHours.some((h) => h === hour);
  return (
    discoveryDays(now).includes(day) &&
    discoveryHours.some(
      (h) => (!hour || h === hour) && Date.parse(day + 'T' + h + ':00:00+07:00') > now,
    )
  );
}
export const providerTypeSchema = z.enum(['photographer', 'studio']);
export const conversationInputSchema = z.object({
  providerType: providerTypeSchema,
  providerId: idSchema,
});
export const conversationMessageInputSchema = z
  .object({
    submissionId: idSchema,
    text: z.string().trim().max(4000).default(''),
    storagePath: z.string().max(500).nullable().default(null),
  })
  .refine((message) => Boolean(message.text || message.storagePath));
export const provenanceSchema = z.enum(['captured', 'manipulated', 'ai_generated']);
export const bookingStatusSchema = z.enum([
  'pending',
  'confirmed',
  'rejected',
  'cancelled',
  'in_progress',
  'proofing',
  'delivered',
  'completed',
]);
export const jobKindSchema = z.enum(['concept', 'edit', 'cull']);
export const jobStatusSchema = z.enum(['queued', 'running', 'succeeded', 'failed', 'uncertain']);
const shortText = z.string().trim().min(1).max(120);
const description = z.string().trim().max(2000).default('');
const nonnegative = z.number().int().min(0);
export const profileInputSchema = z.object({
  userName: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9_]{2,29}$/),
  displayName: z.string().trim().min(1).max(60),
});
export const professionalRoleSchema = z.enum(['photographer', 'retoucher', 'art_director']);
export const onboardingInputSchema = z.discriminatedUnion('accountType', [
  profileInputSchema
    .extend({
      accountType: z.literal('client'),
      city: z.string().trim().max(100).default(''),
      interestedGenres: z.array(genreSchema).max(5).default([]),
    })
    .strict(),
  profileInputSchema
    .extend({
      accountType: z.literal('photographer'),
      city: z.string().trim().min(1).max(100),
      district: z.string().trim().max(100).default(''),
      bio: description,
      genres: z.array(genreSchema).min(1).max(5),
      styles: z.array(z.string().trim().max(30)).max(10).default([]),
      professionalRoles: z.array(professionalRoleSchema).max(3).default(['photographer']),
    })
    .strict(),
]);
export type OnboardingInput = z.output<typeof onboardingInputSchema>;
export const profileSchema = profileInputSchema.extend({
  id: idSchema,
  avatarPath: z.string().nullable().optional(),
  roles: z.array(z.string()),
  createdAt: z.string(),
});
export const photographerInputSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  bio: description,
  city: z.string().trim().max(100).default(''),
  district: z.string().trim().max(100).default(''),
  genres: z.array(genreSchema).min(1).max(5),
  styles: z.array(z.string().trim().max(30)).max(10).default([]),
  contactEmail: z.string().trim().email().max(254).nullable().optional(),
  professionalRoles: z
    .array(z.enum(['photographer', 'retoucher', 'art_director']))
    .max(3)
    .optional(),
});
/** The caller's own photographer row; public discovery uses providerSchema instead. */
export const ownPhotographerSchema = photographerInputSchema.extend({
  id: idSchema,
  userId: idSchema,
  coverPath: z.string().nullable().optional(),
  genres: z.array(genreSchema),
  isHidden: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type OwnPhotographer = z.output<typeof ownPhotographerSchema>;
export const providerSchema = z.object({
  id: idSchema,
  type: providerTypeSchema,
  displayName: z.string(),
  bio: z.string(),
  city: z.string(),
  district: z.string(),
  genres: z.array(genreSchema),
  styles: z.array(z.string()),
  priceFrom: z.number().nullable(),
  ratingAvg: z.number().nullable(),
  reviewCount: z.number(),
});
export const studioInputSchema = z.object({
  userName: profileInputSchema.shape.userName.optional(),
  name: z.string().trim().min(1).max(80),
  description,
  city: z.string().trim().max(100).default(''),
  district: z.string().trim().max(100).default(''),
  address: z.string().trim().max(200).default(''),
  genres: z.array(genreSchema).min(1).max(5),
  contactEmail: z.string().trim().email().max(254).nullish(),
});
export const maxDeliveryDays = 32767;
export const deliveryTermsSchema = z.object({
  deliveryDays: nonnegative.max(maxDeliveryDays).nullish(),
  highlightsDays: nonnegative.max(maxDeliveryDays).nullish(),
  previewDays: nonnegative.max(maxDeliveryDays).nullish(),
  selectionDays: nonnegative.max(maxDeliveryDays).nullish(),
});
type DeliveryTerms = z.infer<typeof deliveryTermsSchema>;

function validDeliveryOrder({
  deliveryDays,
  highlightsDays,
  previewDays,
  selectionDays,
}: DeliveryTerms) {
  const stages = [previewDays, selectionDays, deliveryDays].filter((days) => days != null);
  return (
    stages.every((days, i) => i === 0 || days >= stages[i - 1]) &&
    (deliveryDays == null || highlightsDays == null || highlightsDays <= deliveryDays)
  );
}

export function bookingDeliveryDeadlines(shootEnd: number, terms: DeliveryTerms) {
  const dueAt = (days: number | null | undefined) => {
    if (days == null) return undefined;
    const due = new Date(shootEnd + days * 86400000);
    return Number.isFinite(due.getTime()) ? due.toISOString() : undefined;
  };
  return {
    deliveryDueAt: dueAt(terms.deliveryDays),
    highlightsDueAt: dueAt(terms.highlightsDays),
    previewDueAt: dueAt(terms.previewDays),
    selectionDueAt: dueAt(terms.selectionDays),
  };
}

export const maxBookingDurationMinutes = 1440;
export const serviceTimingSchema = z.object({
  durationMinutes: z.number().int().min(15).max(maxBookingDurationMinutes),
  billingUnit: z.enum(['package', 'hour', 'sku', 'dish', 'day']).optional(),
});
export type ServiceTiming = z.infer<typeof serviceTimingSchema>;

export function bookingDurationMinutes(
  { durationMinutes, billingUnit }: ServiceTiming,
  quantity: number,
) {
  return billingUnit && billingUnit !== 'package' ? durationMinutes * quantity : durationMinutes;
}

export function bookingSchedule(
  booking: Pick<Booking, 'scheduledStart' | 'scheduledEnd' | 'quantity'> & {
    serviceSnapshot?: unknown;
  },
  start = Date.parse(booking.scheduledStart),
  quantity = booking.quantity ?? 1,
) {
  const previousStart = Date.parse(booking.scheduledStart);
  const previousEnd = Date.parse(booking.scheduledEnd);
  const timing = serviceTimingSchema.safeParse(booking.serviceSnapshot).data;
  const duration = timing
    ? bookingDurationMinutes(timing, quantity) * 60000
    : previousEnd - previousStart;
  const changed =
    start !== previousStart ||
    (timing != null && duration !== bookingDurationMinutes(timing, booking.quantity ?? 1) * 60000);
  return { end: changed ? start + duration : previousEnd, changed };
}

export const serviceInputSchema = deliveryTermsSchema.merge(serviceTimingSchema).extend({
  name: shortText,
  description,
  genre: genreSchema,
  price: nonnegative.max(1000000000),
  photoCount: nonnegative.default(10),
  retouchedCount: nonnegative.default(5),
  selectionQuota: nonnegative.max(200).nullish(),
  revisionLimit: nonnegative.max(100).nullish(),
  isActive: z.boolean().default(true),
  proofingMode: z.enum(['select', 'album', 'print']).nullish(),
});
export const quantitySchema = z.number().int().min(1).max(1000);
export const quoteInputSchema = serviceInputSchema
  .omit({ isActive: true })
  .extend({ quantity: quantitySchema })
  .refine(validDeliveryOrder, { path: ['highlightsDays'] });
export const quoteSchema = z.object({
  providerId: idSchema.optional(),
  providerType: providerTypeSchema.optional(),
  id: idSchema,
  bookingId: idSchema.nullable(),
  version: z.number().int(),
  terms: quoteInputSchema,
});
export type PrivateQuote = z.infer<typeof quoteSchema>;
export const serviceSchema = serviceInputSchema.extend({
  id: idSchema,
  ownerType: providerTypeSchema,
  photographerId: idSchema.nullable(),
  studioId: idSchema.nullable(),
});
export const addOnInputSchema = z.object({
  name: shortText,
  price: nonnegative,
  description,
  isActive: z.boolean().default(true),
});
const servicePortfolioIdsSchema = z.array(idSchema).optional();
export const catalogServiceInputSchema = serviceInputSchema
  .extend({
    portfolioIds: servicePortfolioIdsSchema.transform(
      (ids) => ids && [...new Set(ids.map((id) => id.toLowerCase()))],
    ),
  })
  .refine(validDeliveryOrder, { path: ['highlightsDays'] });
export type CatalogService = Service & { portfolioIds?: string[] };

export const serviceDetailSchema = z.object({
  service: serviceSchema,
  provider: providerSchema.pick({ id: true, type: true, displayName: true }).extend({
    userName: z.string().nullable(),
  }),
  portfolios: z.array(
    z.object({
      id: idSchema,
      title: z.string(),
      description: z.string(),
      previews: z.array(
        z.object({
          id: idSchema,
          caption: z.string(),
          url: z.string(),
          width: z.number().int().positive().optional(),
          height: z.number().int().positive().optional(),
        }),
      ),
    }),
  ),
  addOns: z.array(
    addOnInputSchema.pick({ name: true, description: true, price: true }).extend({ id: idSchema }),
  ),
});
export type ServiceDetail = z.infer<typeof serviceDetailSchema>;
export const resourceInputSchema = z.object({
  name: shortText,
  type: z.enum(['room', 'equipment']),
  description,
  isActive: z.boolean().default(true),
});
export const invitationInputSchema = z.object({
  photographerId: idSchema,
  role: z.enum(['manager', 'photographer']).default('photographer'),
});
export const invitationResponseSchema = z.object({
  status: z.enum(['accepted', 'declined', 'revoked']),
});
export const portfolioInputSchema = z.object({
  title: shortText,
  description,
  genre: genreSchema,
  status: z.enum(['draft', 'published']).default('draft'),
});
export const photoCaptionLimit = 300;
export const portfolioImageInputSchema = z.object({
  storagePath: z.string().min(1).max(500),
  caption: z.string().trim().max(photoCaptionLimit).default(''),
  provenance: provenanceSchema.default('captured'),
  source: z.string().max(500).nullable().default(null),
  licenseNote: z.string().max(500).nullable().default(null),
});
export const photoTargetSchema = z.object({
  originalImageId: idSchema.optional(),
  round: z.number().int().positive().optional(),
});
export const galleryImageInputSchema = portfolioImageInputSchema.merge(photoTargetSchema);
export const projectInputSchema = z.object({
  studioId: idSchema.optional(),
  title: shortText,
  idea: z.string().trim().max(4000).default(''),
});
export const briefContentSchema = z.object({
  title: shortText,
  concept: z.string().max(4000),
  shotList: z.array(z.string().max(500)).max(30),
  lighting: z.array(z.string().max(500)).max(20),
  checklist: z.array(z.string().max(500)).max(30),
  milestones: z.array(z.string().max(200)).max(20),
  requirements: z
    .object({
      genre: genreSchema,
      locationType: z.enum(['outdoor', 'indoor', 'studio']).optional(),
      location: z.string().trim().max(500).default(''),
      people: z.number().int().min(1).max(10000),
      quantity: quantitySchema.optional(),
      photoCount: nonnegative.max(10000),
      retouchedCount: nonnegative.max(10000),
      revisionLimit: nonnegative.max(100),
      budget: nonnegative.max(2_147_483_647),
      crew: z.string().trim().max(1000).default(''),
      notes: description,
      referencePaths: z.array(z.string().max(500)).max(12).default([]),
      scheduledStart: z.string().datetime().optional(),
      scheduledEnd: z.string().datetime().optional(),
      deliveryDueAt: z.string().datetime().optional(),
      highlightsDueAt: z.string().datetime().optional(),
      previewDueAt: z.string().datetime().optional(),
      selectionDueAt: z.string().datetime().optional(),
    })
    .refine((value) => value.retouchedCount <= value.photoCount, { path: ['retouchedCount'] })
    .optional(),
});
export const projectPatchSchema = z.object({
  selectedArtifactIds: z.array(idSchema).max(12).optional(),
  title: shortText.optional(),
  idea: z.string().trim().max(4000).optional(),
  brief: briefContentSchema.optional(),
  referencePaths: z.array(z.string().max(500)).max(12).optional(),
});
const proofingStageSchema = z.enum([
  'preparingProof',
  'selectingPhotos',
  'reviewingPhotos',
  'awaitingSelectionApproval',
  'awaitingProofApproval',
  'awaitingLayoutRequest',
  'revisionRequested',
  'preparingDelivery',
]);

export const projectArchiveSchema = z.object({ archived: z.boolean() }).strict();
const projectProvider = z.object({
  providerId: idSchema,
  providerType: providerTypeSchema,
  name: z.string(),
});
export const projectSchema = projectInputSchema.extend({
  rosterLockedAt: z.string().nullish(),
  pendingPhotographers: z.number().int().nonnegative().optional(),
  roster: z.array(projectProvider.extend({ available: z.boolean() })).optional(),
  projectBookings: z
    .array(
      projectProvider.extend({
        id: idSchema,
        status: bookingStatusSchema,
        scheduledStart: z.string(),
        serviceName: z.string(),
      }),
    )
    .optional(),
  selectedArtifactIds: z.array(idSchema),
  id: idSchema,
  ownerId: idSchema.nullable(),
  studioId: idSchema.nullish(),
  studioName: z.string().nullish(),
  serviceStudioName: z.string().nullish(),
  serviceStudioId: idSchema.nullish(),
  bookingRole: z.enum(['client', 'photographer', 'manager']).nullish(),
  bookingStatus: bookingStatusSchema.nullish(),
  archived: z.boolean().optional(),
  sampleAction: z.boolean().optional(),
  proofingStage: proofingStageSchema.optional(),
  scheduledStart: z.string().nullish(),
  sentInvitation: z
    .object({
      serviceName: z.string(),
      recipientName: z.string().nullable(),
      scheduledStart: z.string(),
    })
    .nullish(),
  canManageProject: z.boolean().optional(),
  groupId: idSchema.nullish(),
  bookingId: idSchema.nullable(),
  canAccessBooking: z.boolean().optional(),
  brief: briefContentSchema.nullable(),
  referencePaths: z.array(z.string()),
  version: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const projectMemberSchema = z.object({
  providerId: idSchema.nullish(),
  providerType: z.enum(['photographer', 'studio']).nullish(),
  available: z.boolean().optional(),
  userId: idSchema,
  userName: z.string(),
  displayName: z.string(),
  role: z.enum(['owner', 'manager', 'member', 'pending', 'booked']),
});
export const projectInvitationSchema = z.object({
  id: idSchema,
  title: z.string(),
  inviter: z.string(),
  studioName: z.string().nullish(),
  locked: z.boolean().optional(),
});
export type ProjectInvitation = z.infer<typeof projectInvitationSchema>;
export const projectMemberCandidateSchema = projectMemberSchema.omit({ role: true }).extend({
  avatarPath: z.string().nullish(),
});
export const projectMemberSearchInputSchema = z.object({
  term: z.string().trim().min(2).max(maxEmailLength),
});
export const projectMemberInputSchema = z
  .object({
    studioId: idSchema.optional(),
    userId: idSchema.optional(),
    userName: profileInputSchema.shape.userName.optional(),
    email: lookupEmailSchema.optional(),
  })
  .refine((input) => Object.values(input).filter(Boolean).length === 1);
export type ProjectMemberInput = z.infer<typeof projectMemberInputSchema>;
export type ProjectMemberCandidate = z.infer<typeof projectMemberCandidateSchema>;
export type ProjectMember = z.infer<typeof projectMemberSchema>;
const bookingRequestFields = z.object({
  serviceId: idSchema.optional(),
  quoteId: idSchema.optional(),
  quantity: quantitySchema.optional(),
  scheduledStart: z.string().datetime(),
  scheduledEnd: z.string().datetime().optional(),
  addOnIds: z.array(idSchema).max(20).default([]),
  note: z.string().max(2000).default(''),
});
export const bookingInputSchema = bookingRequestFields
  .extend({ projectId: idSchema, serviceId: idSchema })
  .refine((value) => !value.quoteId, { path: ['quoteId'] })
  .refine(
    (v) => !v.scheduledEnd || Date.parse(v.scheduledEnd) > Date.parse(v.scheduledStart),
    'End must follow start',
  );
export const initialBookingInputSchema = bookingRequestFields
  .extend({
    projectId: idSchema.optional(),
    brief: briefContentSchema.extend({
      concept: z.string().trim().max(4000),
      requirements: briefContentSchema.shape.requirements.unwrap(),
    }),
  })
  .refine((value) => Boolean(value.serviceId) !== Boolean(value.quoteId), { path: ['serviceId'] })
  .refine(
    (value) =>
      !value.scheduledEnd || Date.parse(value.scheduledEnd) > Date.parse(value.scheduledStart),
    { path: ['scheduledEnd'] },
  );
export const assignmentInputSchema = z.object({
  version: z.number().int().min(1),
  photographerId: idSchema,
});
export const reassignmentInputSchema = assignmentInputSchema.extend({
  reason: z.string().trim().min(1).max(1000),
});
export const bookingReasonSchema = z.object({ reason: z.string().trim().min(1).max(1000) });
export const cancellationResponseSchema = z.object({ accept: z.boolean() });
export const scheduleInputSchema = z
  .object({
    scheduledStart: z.string().datetime(),
    scheduledEnd: z.string().datetime(),
    assignedPhotographerId: idSchema.optional(),
    resourceIds: z.array(idSchema).max(20).optional(),
    version: z.number().int().min(1),
  })
  .refine(
    (v) => Date.parse(v.scheduledEnd) > Date.parse(v.scheduledStart),
    'End must follow start',
  );
export const transitionInputSchema = z.object({
  to: bookingStatusSchema,
  version: z.number().int().min(1),
  reason: z.string().max(1000).default(''),
  scheduledStart: z.string().datetime().optional(),
  scheduledEnd: z.string().datetime().optional(),
  assignedPhotographerId: idSchema.optional(),
  resourceIds: z.array(idSchema).max(20).default([]),
});
export const completionHoldInputSchema = z.object({
  hold: z.boolean(),
  version: z.number().int().min(1),
  reason: z.string().trim().min(1).max(1000),
});
export function proofingStage(
  terms: { mode?: 'select' | 'print' | 'album'; quota: number },
  gallery: {
    status: string;
    round: number;
    revisionRequestedAt?: string | null;
    approvedRound?: number | null;
  },
): z.infer<typeof proofingStageSchema> {
  const selection = terms.mode !== 'album' && terms.quota > 0 && gallery.round === 1;
  if (gallery.status === 'draft' && gallery.round > 1) return 'preparingProof';
  if (gallery.status !== 'selection_submitted')
    return selection ? 'selectingPhotos' : 'reviewingPhotos';
  if (gallery.revisionRequestedAt) return 'revisionRequested';
  if (terms.mode === 'print' && gallery.round === 1) return 'awaitingLayoutRequest';
  if (!terms.mode || gallery.approvedRound === gallery.round) return 'preparingDelivery';
  return selection ? 'awaitingSelectionApproval' : 'awaitingProofApproval';
}

export function canStageDelivery(stage: z.infer<typeof proofingStageSchema>) {
  return stage === 'awaitingSelectionApproval' || stage === 'preparingDelivery';
}

export const bookingSchema = z.object({
  proofingStage: proofingStageSchema.optional(),
  studioName: z.string().nullish(),
  id: idSchema,
  clientId: idSchema,
  clientName: z.string().optional(),
  projectId: idSchema,
  serviceId: idSchema.nullable(),
  quoteId: idSchema.nullable().optional(),
  quantity: quantitySchema.optional(),
  ownerType: providerTypeSchema,
  photographerId: idSchema.nullable(),
  studioId: idSchema.nullable(),
  assignedPhotographerId: idSchema.nullable(),
  status: bookingStatusSchema,
  scheduledStart: z.string(),
  scheduledEnd: z.string(),
  totalPrice: z.number(),
  serviceName: z.string(),
  note: z.string().optional(),
  version: z.number(),
  agreedBriefVersion: z.number().nullable(),
  completionDueAt: z.string().datetime().nullable().optional(),
  completionHoldAt: z.string().datetime().nullable().optional(),
  completionRemainingMs: z.number().int().nonnegative().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const blockInputSchema = z
  .object({
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    resourceId: idSchema.optional(),
    label: shortText,
  })
  .refine((v) => Date.parse(v.endsAt) > Date.parse(v.startsAt), 'End must follow start');
export const messageInputSchema = z
  .object({
    text: z.string().trim().max(4000).default(''),
    storagePath: z.string().max(500).nullable().default(null),
  })
  .refine((v) => Boolean(v.text || v.storagePath), 'Message cannot be empty');
export const milestoneInputSchema = z.object({
  title: shortText,
  dueAt: z.string().datetime().nullable().default(null),
});
export const decisionInputSchema = z.object({
  title: shortText,
  description,
  changes: z
    .object({
      scheduledStart: z.string().datetime().optional(),
      scheduledEnd: z.string().datetime().optional(),
      quantity: quantitySchema.optional(),
      notes: z.string().trim().max(2000).optional(),
    })
    .refine((value) => !value.scheduledEnd || Boolean(value.scheduledStart), {
      path: ['scheduledEnd'],
    })
    .optional(),
});
export const galleryDriveUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .url()
  .regex(
    /^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/[A-Za-z0-9_-]+(?:\?[^\s#]*)?$/,
  );
export const driveShareUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .url()
  .regex(
    /^https:\/\/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/[\w-]+|file\/(?:u\/\d+\/)?d\/[\w-]+(?:\/(?:view|edit|preview))?)\/?(?:[?#][^\s]*)?$/,
  );
export const deliveryDriveInputSchema = z
  .object({
    round: z.number().int().positive(),
    url: driveShareUrlSchema.nullable(),
    id: idSchema.optional(),
    label: z.string().trim().max(120).default(''),
  })
  .refine((input) => input.url || input.id);
export function driveFolderId(url: string) {
  return new URL(url).pathname.match(/\/(?:folders|d)\/([\w-]+)/)?.[1] ?? '';
}

export function isValidSelectionCount(
  count: number,
  { mode, quota }: { mode?: 'select' | 'print' | 'album'; quota: number },
  round: number,
) {
  if (count > 10000) return false;
  if (mode === 'album') return true;
  if ((mode && round > 1) || quota === 0) return count === 0;
  return count > 0 && count <= quota;
}

export const selectionInputSchema = z.object({
  skipRetouch: z.boolean().optional(),
  round: z.number().int().positive().optional(),
  approve: z.boolean().optional(),
  imageIds: z.array(idSchema).max(10000),
  albumNote: z.string().trim().max(2000).optional(),
  driveSelections: z
    .array(
      z.object({
        sourceId: idSchema,
        names: z.array(z.string().trim().min(1).max(255)).min(1).max(10000),
      }),
    )
    .max(10000)
    .optional(),
  drivePhotoNames: z.array(z.string().trim().min(1).max(255)).max(10000).optional(),
  feedback: z
    .array(
      z
        .object({
          imageId: idSchema,
          note: z.string().trim().min(1).max(1000),
          x: z.number().min(0).max(1).nullable(),
          y: z.number().min(0).max(1).nullable(),
        })
        .refine((value) => (value.x === null) === (value.y === null)),
    )
    .max(10000)
    .optional(),
});
export const photoFeedbackInputSchema = z
  .object({
    imageId: idSchema,
    round: z.number().int().min(1),
    note: z.string().trim().min(1).max(1000),
    x: z.number().min(0).max(1).nullable().default(null),
    y: z.number().min(0).max(1).nullable().default(null),
  })
  .refine((value) => (value.x === null) === (value.y === null));
export const reviewInputSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).default(''),
});
export const reportInputSchema = z.object({
  targetType: z.enum([
    'portfolio',
    'portfolio_image',
    'photographer',
    'studio',
    'review',
    'message',
  ]),
  targetId: idSchema,
  reason: z.enum(['inappropriate', 'copyright', 'spam', 'other']),
  description: z.string().trim().max(1000).default(''),
});
export const moderationInputSchema = z.object({ isHidden: z.boolean() });
export const reportDecisionSchema = z.object({
  decision: z.enum(['actioned', 'dismissed', 'deferred']),
  reason: z.string().trim().min(1).max(1000),
});
export const reassessmentDecisionSchema = z.object({
  approve: z.boolean(),
  reason: z.string().trim().min(1).max(1000),
});
export const assistantInputSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  mode: z.enum(['chat', 'brief', 'summary', 'feedback', 'action']).default('chat'),
});
export const actionKindSchema = z.enum([
  'update_brief',
  'create_milestone',
  'request_booking',
  'reschedule_booking',
  'assign_photographer',
]);
export const actionProposalSchema = z.object({
  kind: actionKindSchema,
  explanation: z.string().max(1000),
  payload: z.record(z.unknown()),
});
export const jobInputSchema = z.object({
  kind: jobKindSchema,
  prompt: z.string().trim().max(2000).default(''),
  imageIds: z.array(idSchema).max(50).default([]),
  referencePath: z.string().max(500).optional(),
});
export const cullingOutputSchema = z.object({
  suggestions: z
    .array(z.object({ imageId: idSchema, selected: z.boolean(), reason: z.string().max(500) }))
    .max(50),
});
export const jobSchema = z.object({
  id: idSchema,
  projectId: idSchema.nullable(),
  kind: z.union([jobKindSchema, z.literal('index')]),
  status: jobStatusSchema,
  result: z.unknown().nullable(),
  error: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const artifactSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  storagePath: z.string(),
  url: z.string(),
  provenance: provenanceSchema,
  originalImageId: idSchema.nullable(),
  prompt: z.string(),
  createdAt: z.string(),
});
export const actionSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  kind: actionKindSchema,
  explanation: z.string(),
  payload: z.record(z.unknown()),
  status: z.enum(['proposed', 'applied', 'rejected']),
  projectVersion: z.number(),
  bookingVersion: z.number().nullable(),
  expiresAt: z.string(),
});
export const assistantMessageSchema = z.object({
  id: idSchema,
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  createdAt: z.string(),
});
export const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(
      z.object({
        field: z.string().optional(),
        reason: z.string().optional(),
        message: z.string().optional(),
      }),
    ),
  }),
});
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export type Profile = z.infer<typeof profileSchema>;
export type Provider = z.infer<typeof providerSchema>;
export type CreativeProject = z.infer<typeof projectSchema>;
export type Booking = z.infer<typeof bookingSchema>;
export type BookingCompletion = Pick<
  Booking,
  | 'id'
  | 'serviceName'
  | 'version'
  | 'completionDueAt'
  | 'completionHoldAt'
  | 'completionRemainingMs'
>;
export type BriefContent = z.infer<typeof briefContentSchema>;
export type AiJob = z.infer<typeof jobSchema>;
export type AiAction = z.infer<typeof actionSchema>;
export type Artifact = z.infer<typeof artifactSchema>;
export type Service = z.infer<typeof serviceSchema>;
