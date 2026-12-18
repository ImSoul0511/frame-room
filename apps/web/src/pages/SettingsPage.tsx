import { useState } from 'react';
import { useAuth } from '../lib/auth';
import { post } from '../lib/api';
import { useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { AvatarEditor } from '../features/catalog/AvatarEditor';
import { PhotographerForm, ProfileForm } from '../features/catalog/ProviderForms';
import { ChangePassword } from '../features/profiles/ChangePassword';
import { Action, Area, Feedback, Form, Modal, Select } from '../components/ui';
import '../features/profiles/settings.css';

export function SettingsPage() {
  const t = useStrings();
  const { profile, session } = useAuth();
  return (
    <div className="settings-page personal-settings">
      <header className="settings-heading">
        <h1>{t.workspaceUi.settings}</h1>
      </header>
      <section className="panel settings-profile-panel">
        <h2>{t.profileUi.account}</h2>
        <p className="muted">{t.profileUi.editProfileDescription}</p>
        {profile && (
          <>
            <div className="settings-media">
              <AvatarEditor profile={profile} className="settings-avatar" labeled />
            </div>
            <ProfileForm key={profile.id} profile={profile} />
          </>
        )}
      </section>
      <div className="settings-secondary">
        {session?.user.email && (
          <section className="panel settings-signin-panel">
            <h2>{t.profileUi.signInEmail}</h2>
            <p className="settings-signin-email">{session.user.email}</p>
            <p className="muted">{t.profileUi.signInEmailHint}</p>
            <ChangePassword key={session.user.id} />
          </section>
        )}
        <section className="panel settings-language-panel">
          <h2>{t.language.label}</h2>
          <LanguageSwitcher />
        </section>
      </div>
      {profile?.roles.includes('photographer') ? (
        <section className="panel">
          <h2>{t.portfolio.profile}</h2>
          <PhotographerForm />
        </section>
      ) : null}
    </div>
  );
}
export function ReportButton({
  targetType,
  targetId,
}: {
  targetType: 'portfolio' | 'portfolio_image' | 'review';
  targetId: string;
}) {
  const t = useStrings();
  const { profile, onboardingRequired } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('other');
  const [description, setDescription] = useState('');
  const task = useTask(async () =>
    post('/v1/reports', { targetType, targetId, reason, description }),
  );
  if (!profile || onboardingRequired) return null;
  return (
    <>
      <button
        className="text-button"
        onClick={() => {
          setOpen(true);
          task.reset();
        }}
      >
        {t.admin.report}
      </button>
      {open ? (
        <Modal title={t.admin.report} onClose={() => setOpen(false)}>
          <Form onSubmit={() => task.mutate()}>
            <Select label={t.admin.reason} value={reason} onChange={setReason} required>
              {['inappropriate', 'copyright', 'spam', 'other'].map((r) => (
                <option key={r} value={r}>
                  {t.reportReasons[r as keyof typeof t.reportReasons]}
                </option>
              ))}
            </Select>
            <Area label={t.admin.description} value={description} onChange={setDescription} />
            <Feedback error={task.error} success={task.isSuccess ? t.admin.reported : null} />
            <Action type="submit" pending={task.isPending} disabled={task.isSuccess}>
              {t.admin.submit}
            </Action>
          </Form>
        </Modal>
      ) : null}
    </>
  );
}
