import { useState } from 'react';
import { MoneyField } from '../../components/MoneyField';
import {
  Action,
  Area,
  Feedback,
  Field,
  Form,
  Modal,
  QueryState,
  Select,
} from '../../components/ui';
import { currency, patch, post } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';

type AddOn = {
  id: string;
  name: string;
  price: number;
  description: string;
  isActive: boolean;
};

export function AddOnEditor({ serviceId }: { serviceId: string }) {
  const t = useStrings();
  const list = useApi<AddOn[]>(`/v1/me/services/${serviceId}/add-ons`);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [price, setPrice] = useState(0);
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [open, setOpen] = useState(false);
  const reset = () => {
    setEditing(null);
    setName('');
    setPrice(0);
    setDescription('');
    setIsActive(true);
    setOpen(false);
  };
  const task = useTask(async () => {
    const body = { name, price, description, isActive };
    if (editing) await patch(`/v1/services/${serviceId}/add-ons/${editing}`, body);
    else await post(`/v1/services/${serviceId}/add-ons`, body);
    reset();
  });
  return (
    <>
      <QueryState query={list} empty={list.data?.length === 0} />
      {list.data?.map((item) => (
        <article className="list-row" key={item.id}>
          <div className="row between wrap">
            <div>
              <strong>{item.name}</strong>
              <p>
                {currency(item.price)} · {item.isActive ? t.studio.active : t.studio.inactive}
              </p>
              {item.description ? <p>{item.description}</p> : null}
            </div>
            <Action
              secondary
              disabled={task.isPending}
              onClick={() => {
                task.reset();
                setEditing(item.id);
                setName(item.name);
                setPrice(item.price);
                setDescription(item.description);
                setIsActive(item.isActive);
                setOpen(true);
              }}
            >
              {t.workspaceUi.edit}
            </Action>
          </div>
        </article>
      ))}
      <Action
        secondary
        onClick={() => {
          task.reset();
          reset();
          setOpen(true);
        }}
      >
        {t.studio.addAddOn}
      </Action>
      {open ? (
        <Modal
          pending={task.isPending}
          title={t.studio.addOn}
          onClose={() => {
            if (task.isPending) return;
            task.reset();
            reset();
          }}
        >
          <Form onSubmit={() => task.mutate()}>
            <Field label={t.studio.addOnName} value={name} onChange={setName} required />
            <MoneyField
              label={t.studio.price}
              value={price}
              onChange={(digits) => setPrice(Number(digits))}
              required
            />
            <Area label={t.studio.addOnDescription} value={description} onChange={setDescription} />
            <Select
              label={t.studio.addOnStatus}
              value={isActive ? 'active' : 'inactive'}
              onChange={(value) => setIsActive(value === 'active')}
            >
              <option value="active">{t.studio.active}</option>
              <option value="inactive">{t.studio.inactive}</option>
            </Select>
            <Feedback error={task.error} />
            <Action
              type="submit"
              pending={task.isPending}
              disabled={!name.trim() || !Number.isInteger(price) || price < 0}
            >
              {editing ? t.save : t.studio.addAddOn}
            </Action>
            <Action secondary disabled={task.isPending} onClick={reset}>
              {t.cancel}
            </Action>
          </Form>
        </Modal>
      ) : null}
    </>
  );
}
