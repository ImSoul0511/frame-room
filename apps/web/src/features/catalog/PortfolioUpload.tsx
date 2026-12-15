import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { FittedImage } from '../../components/FittedImage';
import { Action, Area, Feedback, FilePicker, Form, Modal, Select } from '../../components/ui';
import { post, upload } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Image, Tag } from '../../lib/types';
import { TagPicker } from './TagPicker';

type Draft = {
  id: string;
  file: File;
  preview: string;
  sortOrder: number;
  storagePath?: string;
  caption: string;
  provenance: Image['provenance'];
  tagIds: string[];
  error?: Error;
};

export function PortfolioUpload({ portfolioId, photos }: { portfolioId: string; photos: Image[] }) {
  const t = useStrings();
  const client = useQueryClient();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const [completed, setCompleted] = useState(0);
  const previews = useRef(new Set<string>());
  const selected = drafts.find(({ id }) => id === selectedId);
  const tags = useApi<Tag[]>('/v1/tags', Boolean(selected));

  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function release(preview: string) {
    URL.revokeObjectURL(preview);
    previews.current.delete(preview);
  }

  function close() {
    drafts.forEach(({ preview }) => release(preview));
    setDrafts([]);
    setSelectedId(undefined);
  }

  function edit(id: string, changes: Partial<Draft>) {
    setDrafts((previous) =>
      previous.map((draft) => (draft.id === id ? { ...draft, ...changes } : draft)),
    );
  }

  const batch = useTask(async (queued: Draft[]) => {
    const failed: Draft[] = [];
    for (const [index, draft] of queued.entries()) {
      let storagePath = draft.storagePath;
      try {
        storagePath ??= (await upload(draft.file, 'portfolio-images', portfolioId)).storagePath;
        const { caption, provenance, sortOrder, tagIds } = draft;
        await post(
          `/v1/portfolios/${portfolioId}/images`,
          {
            storagePath,
            caption,
            provenance,
            sortOrder,
            tagIds,
          },
          draft.id,
        );
      } catch (error) {
        failed.push({ ...draft, storagePath, error: error as Error });
      }
      setCompleted(index + 1);
    }
    const paths = [
      '/v1/me/portfolios',
      `/v1/me/portfolios/${portfolioId}`,
      `/v1/portfolios/${portfolioId}`,
    ];
    await client.invalidateQueries({
      predicate: ({ queryKey }) => queryKey[0] === 'api' && paths.includes(String(queryKey[2])),
    });
    const failedIds = new Set(failed.map(({ id }) => id));
    for (const draft of queued) if (!failedIds.has(draft.id)) release(draft.preview);
    setSelectedId(undefined);
    setDrafts(failed);
  });

  const pending = batch.isPending;
  const firstError = drafts.find(({ error }) => error);
  return (
    <>
      <FilePicker
        label={t.portfolio.upload}
        multiple
        disabled={pending}
        onFiles={(files) => {
          const start = photos.reduce((max, photo) => Math.max(max, photo.sortOrder ?? 0), -1) + 1;
          setSelectedId(undefined);
          setDrafts(
            files.map((file, index) => {
              const preview = URL.createObjectURL(file);
              previews.current.add(preview);
              return {
                id: crypto.randomUUID(),
                file,
                preview,
                sortOrder: start + index,
                caption: '',
                provenance: 'captured',
                tagIds: [],
              };
            }),
          );
        }}
      />
      {drafts.length ? (
        <Modal
          title={t.portfolio.upload}
          onClose={() => {
            if (!pending) close();
          }}
        >
          <Form
            onSubmit={() => {
              if (pending || drafts.some(({ caption }) => caption.trim().length > 300)) return;
              setCompleted(0);
              batch.mutate(drafts);
            }}
          >
            <p className="muted">
              {drafts.length} {t.profileUi.photos}
            </p>
            <div className="portfolio-upload-thumbnails">
              {drafts.map((draft) => (
                <button
                  key={draft.id}
                  type="button"
                  disabled={pending}
                  aria-pressed={draft.id === selectedId}
                  aria-label={draft.file.name}
                  onClick={() => setSelectedId(draft.id === selectedId ? undefined : draft.id)}
                >
                  <FittedImage src={draft.preview} alt="" />
                  {draft.error ? <span>{draft.file.name}</span> : null}
                </button>
              ))}
            </div>
            {selected && !pending ? (
              <fieldset className="photo-upload-fields">
                <legend>{selected.file.name}</legend>
                <Area
                  label={t.portfolio.caption}
                  value={selected.caption}
                  onChange={(caption) => edit(selected.id, { caption })}
                  error={selected.caption.trim().length > 300 ? t.errors.invalid_input : undefined}
                />
                <Select
                  label={t.portfolio.provenance}
                  value={selected.provenance}
                  onChange={(value) =>
                    edit(selected.id, { provenance: value as Image['provenance'] })
                  }
                >
                  <option value="captured">{t.project.captured}</option>
                  <option value="manipulated">{t.project.manipulated}</option>
                  <option value="ai_generated">{t.project.aiGenerated}</option>
                </Select>
                {tags.data?.length ? (
                  <details>
                    <summary>{t.design.allTags}</summary>
                    <TagPicker
                      tags={tags.data}
                      selected={selected.tagIds}
                      onChange={(tagIds) => edit(selected.id, { tagIds })}
                    />
                  </details>
                ) : null}
                <div>
                  <Action
                    secondary
                    onClick={() => {
                      release(selected.preview);
                      setDrafts((previous) => previous.filter(({ id }) => id !== selected.id));
                      setSelectedId(undefined);
                    }}
                  >
                    {t.workspaceUi.deletePhoto}
                  </Action>
                </div>
              </fieldset>
            ) : null}
            {pending ? (
              <ProgressBar
                label={t.portfolio.uploadingSelection}
                value={completed}
                max={batch.variables.length}
                hasValueLabel
                formatValueLabel={(value, max) => `${value}/${max}`}
              />
            ) : null}
            {!pending && firstError ? <Feedback error={firstError.error} /> : null}
            <div className="row wrap">
              <Action
                type="submit"
                pending={pending}
                disabled={drafts.some(({ caption }) => caption.trim().length > 300)}
              >
                {firstError ? t.portfolio.retryUpload : t.portfolio.uploadSelection}
              </Action>
              <Action secondary disabled={pending} onClick={close}>
                {t.cancel}
              </Action>
            </div>
          </Form>
        </Modal>
      ) : null}
    </>
  );
}
