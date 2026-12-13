import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  profileInputSchema,
  photographerInputSchema,
  type OwnPhotographer,
} from '@frameroom/shared';
import { supabase, post, api, isUnauthorized, RequestError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTask } from '../lib/hooks';
import { Action, Area, Field, Feedback, Form } from '../components/ui';
import { GenreChoices } from '../features/catalog/GenreChoices';
import { Botanical } from '../components/Botanical';
import { useStrings } from '../lib/i18n';
import { accountDestination, safeReturnPath, authErrorReason } from '../lib/auth-navigation';

function RoleChoices({
  value,
  onChange,
  disabled,
  details = false,
}: {
  value: string;
  onChange: (role: 'client' | 'photographer') => void;
  disabled: boolean;
  details?: boolean;
}) {
  const t = useStrings();
  return (
    <fieldset className="registration-role" disabled={disabled}>
      <legend>{t.role}</legend>
      <div className={details ? 'role-options' : 'role-options compact-roles'}>
        {(['client', 'photographer'] as const).map((role) => (
          <label key={role} className={value === role ? 'role-option selected' : 'role-option'}>
            <input
              type="radio"
              name="registration-role"
              value={role}
              checked={value === role}
              onChange={() => onChange(role)}
            />
            <strong>{t[role]}</strong>
            {details && (
              <span>
                {role === 'client'
                  ? t.discovery.clientDescription
                  : t.discovery.photographerDescription}
              </span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function AuthPage({
  recovery = false,
  callback = false,
}: {
  recovery?: boolean;
  callback?: boolean;
}) {
  const t = useStrings();
  const [params, setParams] = useSearchParams();
  const mode =
    params.get('mode') === 'signup' ? 'signup' : params.get('mode') === 'reset' ? 'reset' : 'login';
  const reauth = !recovery && !callback && mode === 'login' && params.get('reauth') === '1';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState('client');
  const [genres, setGenres] = useState<OwnPhotographer['genres']>(['portrait']);
  const [notice, setNotice] = useState<'' | 'checkEmail' | 'emailSent'>('');
  const auth = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const requested = params.get('next');
  const next = safeReturnPath(requested, accountDestination(auth.profile?.roles ?? []));
  const returnQuery = requested ? '?next=' + encodeURIComponent(safeReturnPath(requested)) : '';
  const onboarding = '/onboarding' + returnQuery;
  const redirectTo = location.origin + '/auth/callback' + returnQuery;
  const task = useTask(async () => {
    if (!supabase) throw new Error(t.authMissing);
    if ((mode !== 'reset' || recovery) && !password) throw new RequestError(400, 'invalid_input');
    if ((mode === 'signup' || recovery) && password.length < 8)
      throw new Error(t.discovery.passwordHint);
    if ((mode === 'signup' || recovery) && password !== confirmation)
      throw new Error(t.discovery.passwordMismatch);
    if (recovery) {
      if (!auth.session) throw new Error(t.discovery.callbackFailed);
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw new RequestError(400, authErrorReason(error.code));
      setPassword('');
      setConfirmation('');
      navigate(safeReturnPath(requested, '/settings'), { replace: true });
    } else if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw new RequestError(400, authErrorReason(error.code));
      setPassword('');
      if (reauth) {
        await queryClient.invalidateQueries({
          predicate: (query) =>
            query.queryKey[0] === 'profile' || isUnauthorized(query.state.error),
        });
        navigate(next, { replace: true });
      }
    } else if (mode === 'signup') {
      const profile = profileInputSchema.safeParse({ displayName: name, userName: username });
      if (!profile.success) throw new RequestError(400, 'invalid_input');
      if (role === 'photographer' && !genres.length) throw new RequestError(400, 'invalid_input');
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            display_name: profile.data.displayName,
            user_name: profile.data.userName,
            registration_role: role,
            ...(role === 'photographer' ? { registration_genres: genres } : {}),
          },
        },
      });
      if (error)
        throw new RequestError(
          400,
          error.code === 'user_already_exists' || error.code === 'email_exists'
            ? 'registration_email_unavailable'
            : authErrorReason(error.code),
        );
      setPassword('');
      setConfirmation('');
      if (data.user?.identities?.length === 0)
        throw new RequestError(400, 'registration_email_unavailable');
      if (data.session) navigate(onboarding, { replace: true });
      else setNotice('checkEmail');
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: location.origin + '/reset-password' + returnQuery,
      });
      if (error) throw new RequestError(400, authErrorReason(error.code));
      setNotice('checkEmail');
    }
  });
  const resend = useTask(async () => {
    if (!supabase) throw new Error(t.authMissing);
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: redirectTo },
    });
    if (error) throw new RequestError(400, authErrorReason(error.code));
    setNotice('emailSent');
  });
  const changeMode = (value: string) => {
    setParams({
      ...(requested ? { next: safeReturnPath(requested) } : {}),
      mode: value,
      ...(params.has('reauth') ? { reauth: '1' } : {}),
    });
    task.reset();
    resend.reset();
    setNotice('');
    setPassword('');
    setConfirmation('');
  };
  const profileMissing = auth.onboardingRequired;
  if (!reauth && !recovery && auth.session && !auth.loading && !auth.profileLoading) {
    if (profileMissing) return <Navigate to={onboarding} replace />;
    if (auth.profile && mode !== 'reset') return <Navigate to={next} replace />;
  }
  if (auth.loading || (auth.session && auth.profileLoading))
    return (
      <p className="auth-loading" role="status">
        {t.pending}
      </p>
    );
  if (!reauth && !recovery && auth.session && auth.profileError && !profileMissing)
    return (
      <section className="narrow-page">
        <h1>{t.discovery.welcome}</h1>
        <Feedback error={auth.profileError} />
        <Action onClick={() => void queryClient.invalidateQueries({ queryKey: ['profile'] })}>
          {t.retry}
        </Action>
      </section>
    );
  const title = recovery
    ? t.updatePassword
    : callback
      ? t.discovery.checkTitle
      : notice
        ? t.discovery.checkTitle
        : mode === 'login'
          ? t.discovery.welcome
          : mode === 'signup'
            ? t.signup
            : t.forgot;
  const description = recovery
    ? t.discovery.passwordHint
    : mode === 'signup'
      ? t.discovery.signupDescription
      : mode === 'reset'
        ? t.discovery.resetDescription
        : t.discovery.loginDescription;
  const invalidRecovery =
    recovery &&
    (!auth.session ||
      params.has('error') ||
      new URLSearchParams(location.hash.slice(1)).has('error'));
  const callbackError = callback && (!auth.session || params.has('error'));
  return (
    <div className="auth-layout">
      <section className="auth-story">
        <span className="eyebrow">{t.authKicker}</span>
        <h1>{t.authTitle}</h1>
        <p>{t.authDescription}</p>
        <Botanical className="auth-flower" />
        <Link to="/explore">{t.nav.explore}</Link>
      </section>
      <section className="auth-form">
        <div>
          <p className="eyebrow">FRAMEROOM</p>
          <h2>{title}</h2>
          {!notice && !callback && !invalidRecovery ? (
            <p className="auth-description">{description}</p>
          ) : null}
        </div>
        {auth.profileError && !profileMissing ? <Feedback error={auth.profileError} /> : null}
        {reauth && (
          <p className="notice" role="status">
            {t.site.sessionInterrupted}
          </p>
        )}
        {invalidRecovery ? (
          <>
            <p role="alert">{t.site.recoveryUnavailable}</p>
            <Link
              className="button-link dark"
              to={
                requested ? '/auth?mode=reset&next=' + encodeURIComponent(next) : '/auth?mode=reset'
              }
            >
              {t.reset}
            </Link>
          </>
        ) : callbackError ? (
          <>
            <p role="alert">{t.discovery.callbackFailed}</p>
            <Link className="button-link dark" to={'/auth' + returnQuery}>
              {t.discovery.backToLogin}
            </Link>
          </>
        ) : notice ? (
          <div className="confirmation-panel">
            <Feedback success={notice === 'emailSent' ? t.discovery.emailSent : t.checkEmail} />
            <strong>{email}</strong>
            {mode === 'signup' ? (
              <Action secondary pending={resend.isPending} onClick={() => resend.mutate()}>
                {t.discovery.resend}
              </Action>
            ) : null}
            <Feedback error={resend.error} />
            <button className="text-button" onClick={() => changeMode('login')}>
              {t.discovery.backToLogin}
            </button>
          </div>
        ) : !callback ? (
          <>
            <Form
              onSubmit={() => {
                if (!task.isPending) task.mutate();
              }}
            >
              {mode === 'signup' && !recovery ? (
                <>
                  <Field
                    label={t.displayName}
                    value={name}
                    onChange={setName}
                    autoComplete="name"
                    required
                  />
                  <Field
                    label={t.userName}
                    value={username}
                    onChange={setUsername}
                    autoComplete="username"
                    description={t.discovery.usernameHint}
                    required
                  />
                  <RoleChoices value={role} onChange={setRole} disabled={task.isPending} />
                  {role === 'photographer' && <GenreChoices value={genres} onChange={setGenres} />}
                </>
              ) : null}
              {!recovery ? (
                <Field label={t.email} value={email} onChange={setEmail} type="email" required />
              ) : null}
              {recovery || mode !== 'reset' ? (
                <Field
                  label={recovery ? t.newPassword : t.password}
                  value={password}
                  onChange={setPassword}
                  type="password"
                  autoComplete={mode === 'signup' || recovery ? 'new-password' : 'current-password'}
                  description={mode === 'signup' || recovery ? t.discovery.passwordHint : undefined}
                  required
                />
              ) : null}
              {recovery || mode === 'signup' ? (
                <Field
                  label={t.discovery.confirmPassword}
                  value={confirmation}
                  onChange={setConfirmation}
                  type="password"
                  autoComplete="new-password"
                  required
                />
              ) : null}
              <Feedback error={task.error} />
              <Action
                type="submit"
                pending={task.isPending}
                disabled={
                  !supabase ||
                  (recovery && !auth.session) ||
                  (mode === 'signup' && role === 'photographer' && !genres.length)
                }
              >
                {recovery
                  ? t.updatePassword
                  : mode === 'login'
                    ? t.login
                    : mode === 'signup'
                      ? t.signup
                      : t.reset}
              </Action>
            </Form>
            {!recovery ? (
              <>
                <small className="muted">
                  {t.site.signInStorage}{' '}
                  <Link className="text-button" to="/privacy">
                    {t.site.privacyShort}
                  </Link>
                </small>
                <div className="auth-secondary">
                  {mode === 'login' ? (
                    <button className="text-button" onClick={() => changeMode('reset')}>
                      {t.forgot}
                    </button>
                  ) : null}
                  <p>
                    {mode === 'signup' ? t.discovery.haveAccount : t.discovery.newAccount}{' '}
                    <button
                      className="text-button"
                      onClick={() => changeMode(mode === 'signup' ? 'login' : 'signup')}
                    >
                      {mode === 'signup' ? t.login : t.signup}
                    </button>
                  </p>
                  {mode === 'reset' ? (
                    <button className="text-button" onClick={() => changeMode('login')}>
                      {t.discovery.backToLogin}
                    </button>
                  ) : null}
                </div>
              </>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
}

export function OnboardingPage() {
  const t = useStrings();
  const auth = useAuth();
  const [params] = useSearchParams();
  if (auth.loading || auth.profileLoading)
    return (
      <p className="loading" role="status">
        {t.pending}
      </p>
    );
  if (!auth.session)
    return (
      <Navigate
        to={`/auth?next=${encodeURIComponent(safeReturnPath(params.get('next')))}`}
        replace
      />
    );
  return <OnboardingForm key={auth.session.user.id} />;
}

function OnboardingForm() {
  const t = useStrings();
  const auth = useAuth();
  const [params] = useSearchParams();
  const next = params.get('next');
  const navigate = useNavigate();
  const client = useQueryClient();
  const metadata = auth.session?.user.user_metadata;
  const [name, setName] = useState(
    auth.profile?.displayName ?? String(metadata?.display_name ?? ''),
  );
  const [username, setUsername] = useState(
    auth.profile?.userName ?? String(metadata?.user_name ?? ''),
  );
  const [role, setRole] = useState(
    metadata?.registration_role === 'photographer' ? 'photographer' : 'client',
  );
  const [genres, setGenres] = useState<OwnPhotographer['genres']>(() => {
    const saved = photographerInputSchema.shape.genres.safeParse(metadata?.registration_genres);
    return saved.success ? [...new Set(saved.data)] : ['portrait'];
  });
  const [bio, setBio] = useState('');
  const task = useTask(async () => {
    const parsed = profileInputSchema.safeParse({ displayName: name, userName: username });
    if (!parsed.success) throw new RequestError(400, 'invalid_input');
    const photographer =
      role === 'photographer'
        ? photographerInputSchema.parse({ displayName: name, bio, genres })
        : null;
    await post('/v1/me', parsed.data);
    if (photographer) {
      const existing = await api('/v1/photographers/me');
      if (!existing) await post('/v1/photographers/me', photographer);
    }
    await client.invalidateQueries({ queryKey: ['profile'] });
    navigate(safeReturnPath(next, accountDestination([...(auth.profile?.roles ?? []), role])), {
      replace: true,
    });
  });
  if (auth.loading)
    return (
      <p className="loading" role="status">
        {t.pending}
      </p>
    );
  if (!auth.session) return <Navigate to="/auth" replace />;
  return (
    <section className="onboarding-page narrow-page">
      <p className="eyebrow">FRAMEROOM</p>
      <h1>{t.onboarding}</h1>
      <p className="auth-description">{t.discovery.onboardingDescription}</p>
      <Form
        onSubmit={() => {
          if (!task.isPending) task.mutate();
        }}
      >
        <RoleChoices
          value={role}
          onChange={setRole}
          details
          disabled={
            metadata?.registration_role === 'client' ||
            metadata?.registration_role === 'photographer' ||
            task.isPending
          }
        />
        <Field label={t.displayName} value={name} onChange={setName} autoComplete="name" required />
        <Field
          label={t.userName}
          value={username}
          onChange={setUsername}
          autoComplete="username"
          description={t.discovery.usernameHint}
          required
        />
        {role === 'photographer' ? (
          <>
            <GenreChoices value={genres} onChange={setGenres} />
            <Area label={t.bio} value={bio} onChange={setBio} />
          </>
        ) : null}
        <Feedback error={task.error} />
        <Action
          type="submit"
          pending={task.isPending}
          disabled={role === 'photographer' && !genres.length}
        >
          {t.continue}
        </Action>
      </Form>
    </section>
  );
}
