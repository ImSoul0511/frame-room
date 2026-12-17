import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { profileInputSchema, type Profile } from '@frameroom/shared';
import { supabase, post, isUnauthorized, RequestError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi, useTask } from '../lib/hooks';
import { Action, Field, Feedback, Form } from '../components/ui';
import { Botanical } from '../components/Botanical';
import { useStrings } from '../lib/i18n';
import { signedInDestination, safeReturnPath, authErrorReason } from '../lib/auth-navigation';

function useProfileValidation(displayName: string, userName: string) {
  const t = useStrings();
  const [attempted, setAttempted] = useState(false);
  const parsed = profileInputSchema.safeParse({ displayName, userName });
  const invalid = (field: 'displayName' | 'userName') =>
    parsed.error?.issues.some((issue) => issue.path[0] === field);

  return {
    data: parsed.data,
    displayNameError:
      attempted && invalid('displayName') ? t.profileUi.displayNameInvalid : undefined,
    usernameError: attempted && invalid('userName') ? t.profileUi.usernameInvalid : undefined,
    reset: () => setAttempted(false),
    validate(section: HTMLElement | null) {
      setAttempted(true);
      if (parsed.success) return true;
      const field = invalid('displayName') ? 'name' : 'username';
      section?.querySelector<HTMLInputElement>(`input[autocomplete="${field}"]`)?.focus();
      return false;
    },
  };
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
  const profile = useProfileValidation(name, username);
  const section = useRef<HTMLElement>(null);
  const [notice, setNotice] = useState<'' | 'checkEmail' | 'emailSent'>('');
  const auth = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const requested = params.get('next');
  const next = signedInDestination(requested, auth.profile?.roles ?? []);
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
      if (!profile.data) return;
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            display_name: profile.data.displayName,
            user_name: profile.data.userName,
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
    profile.reset();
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
      <section className="auth-form" ref={section}>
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
                if (task.isPending) return;
                if (mode === 'signup' && !recovery && !profile.validate(section.current))
                  return task.reset();
                task.mutate();
              }}
            >
              {mode === 'signup' && !recovery ? (
                <>
                  <Field
                    label={t.displayName}
                    value={name}
                    onChange={setName}
                    autoComplete="name"
                    error={profile.displayNameError}
                    required
                  />
                  <Field
                    label={t.userName}
                    value={username}
                    onChange={setUsername}
                    autoComplete="username"
                    description={profile.usernameError ? undefined : t.profileUi.usernameHint}
                    error={profile.usernameError}
                    required
                  />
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
                disabled={!supabase || (recovery && !auth.session)}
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
  if (auth.profile)
    return <Navigate to={signedInDestination(params.get('next'), auth.profile.roles)} replace />;
  if (!auth.onboardingRequired)
    return (
      <section className="narrow-page">
        <Feedback error={auth.profileError} />
        <Action onClick={auth.retryProfile}>{t.retry}</Action>
      </section>
    );
  return <OnboardingForm key={auth.session.user.id} />;
}

function OnboardingForm() {
  const t = useStrings();
  const auth = useAuth();
  const client = useQueryClient();
  const metadata = auth.session?.user.user_metadata;
  const [name, setName] = useState(
    auth.profile?.displayName ?? String(metadata?.display_name ?? ''),
  );
  const [username, setUsername] = useState(
    auth.profile?.userName ?? String(metadata?.user_name ?? ''),
  );
  const profile = useProfileValidation(name, username);
  const section = useRef<HTMLElement>(null);
  const task = useTask(
    async () => {
      if (!profile.data) return;
      const saved = await post<Profile>('/v1/me', profile.data);
      client.setQueryData(['profile', saved.id], saved);
    },
    {
      onError: (error) => {
        if (error instanceof RequestError && error.reason === 'user_name_taken')
          section.current
            ?.querySelector<HTMLInputElement>('input[autocomplete="username"]')
            ?.focus();
      },
    },
  );
  const candidate = profileInputSchema.shape.userName.safeParse(username).data;
  const [checked, setChecked] = useState<string>();
  useEffect(() => {
    const timer = window.setTimeout(() => setChecked(candidate), 350);
    return () => window.clearTimeout(timer);
  }, [candidate]);
  const checking = Boolean(candidate && candidate === checked);
  const availability = useApi<{ available: boolean }>(
    '/v1/me/username-availability?userName=' + (checked ?? ''),
    checking,
  );
  const result =
    checking && !availability.isFetching && !availability.isError
      ? availability.data?.available
      : undefined;
  const taken =
    (task.error instanceof RequestError && task.error.reason === 'user_name_taken') ||
    result === false;
  if (auth.loading)
    return (
      <p className="loading" role="status">
        {t.pending}
      </p>
    );
  if (!auth.session) return <Navigate to="/auth" replace />;
  return (
    <section className="onboarding-page narrow-page" ref={section}>
      <p className="eyebrow">FRAMEROOM</p>
      <h1>{t.onboarding}</h1>
      <p className="auth-description">{t.adminAuth.profileHint}</p>
      <Form
        onSubmit={() => {
          if (task.isPending || taken) return;
          if (!profile.validate(section.current)) return task.reset();
          task.mutate();
        }}
      >
        <Field
          label={t.displayName}
          value={name}
          onChange={setName}
          autoComplete="name"
          error={profile.displayNameError}
          required
        />
        <Field
          label={t.userName}
          value={username}
          onChange={(value) => {
            setUsername(value);
            if (taken) task.reset();
          }}
          autoComplete="username"
          description={profile.usernameError || taken ? undefined : t.profileUi.usernameHint}
          error={taken ? t.errors.user_name_taken : profile.usernameError}
          required
        />
        <div role="status">
          {!taken && candidate && (!checking || availability.isFetching) ? t.pending : null}
          {!taken && result && t.adminAuth.available}
          {checking && availability.isError && <Feedback error={availability.error} />}
        </div>
        <Feedback error={taken ? null : task.error} />
        <Action type="submit" disabled={taken} pending={task.isPending}>
          {t.continue}
        </Action>
      </Form>
    </section>
  );
}
