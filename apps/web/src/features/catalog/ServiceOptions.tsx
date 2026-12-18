import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { CatalogService } from '@frameroom/shared';
import { Action, Feedback, Modal } from '../../components/ui';
import { request } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { AddOnEditor } from './ServiceAddOnEditor';

export function ServiceOptions({
  service,
  onRemoved,
}: {
  service: CatalogService;
  onRemoved: () => void;
}) {
  const t = useStrings();
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const remove = useTask(async () => {
    // Keep the editor mounted until the server confirms retirement.
    await request('/v1/services/' + service.id, { method: 'DELETE' });
    onRemoved();
    client.setQueriesData<CatalogService[]>(
      { predicate: ({ queryKey }) => queryKey[0] === 'api' && queryKey[2] === '/v1/me/services' },
      (list) => list?.filter((item) => item.id !== service.id),
    );
    client.removeQueries({
      predicate: ({ queryKey }) => queryKey[2] === '/v1/services/' + service.id,
    });
    void client.invalidateQueries({ queryKey: ['api'] });
  });
  return (
    <>
      <section className="service-edit-panel">
        <h2>{t.studio.addOn}</h2>
        <AddOnEditor key={service.id} serviceId={service.id} />
      </section>
      <div className="service-retire">
        <Action
          secondary
          onClick={() => {
            remove.reset();
            setConfirm(true);
          }}
        >
          {t.packages.remove}
        </Action>
      </div>
      {confirm && (
        <Modal
          className="service-delete-dialog"
          title={t.packages.remove}
          closeDisabled={remove.isPending}
          onClose={() => setConfirm(false)}
        >
          <p>
            <strong>{service.name}</strong>
          </p>
          <p>{t.packages.consequence}</p>
          <Feedback error={remove.error} />
          <div className="row wrap modal-confirm-actions">
            <Action secondary disabled={remove.isPending} onClick={() => setConfirm(false)}>
              {t.cancel}
            </Action>
            <Action pending={remove.isPending} onClick={() => remove.mutate()}>
              {t.packages.remove}
            </Action>
          </div>
        </Modal>
      )}
    </>
  );
}
