import { describe, expect, it } from 'vitest';
import type { BriefContent } from '@frameroom/shared';
import { briefDiff } from './brief-diff';

const brief: BriefContent = {
  title: 'Shoot',
  concept: 'Portrait',
  shotList: [],
  lighting: [],
  checklist: [],
  milestones: [],
  requirements: {
    genre: 'portrait',
    location: '',
    people: 1,
    photoCount: 10,
    retouchedCount: 2,
    revisionLimit: 1,
    budget: 100,
    crew: '',
    notes: '',
    referencePaths: ['a', 'b'],
    scheduledStart: '2026-12-18T10:00:00Z',
  },
};

describe('briefDiff', () => {
  it('ignores equivalent timestamps and reference ordering', () => {
    expect(
      briefDiff(brief, {
        ...brief,
        requirements: {
          ...brief.requirements!,
          referencePaths: ['b', 'a'],
          scheduledStart: '2026-12-18T17:00:00+07:00',
        },
      }),
    ).toEqual([]);
  });
  it('reports changed and removed values', () => {
    expect(
      briefDiff(brief, {
        ...brief,
        concept: '',
        requirements: { ...brief.requirements!, people: 3 },
      }).map((change) => change.key),
    ).toEqual(['concept', 'people']);
  });
});
