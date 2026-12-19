import { BackControl } from '../components/BackControl';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  onboardingInputSchema,
  profileInputSchema,
  type OwnPhotographer,
  type Profile,
} from '@frameroom/shared';
import { supabase, post, isUnauthorized, RequestError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi, useTask } from '../lib/hooks';
import { Action, Area, Field, Feedback, Form, LoadingState } from '../components/ui';
import { Botanical } from '../components/Botanical';
import { GenreChoices } from '../features/catalog/GenreChoices';
import { ProvinceSelect } from '../features/catalog/ProvinceSelect';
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
            <BackControl to={'/auth' + returnQuery} label={t.discovery.backToLogin} />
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
            <BackControl onClick={() => changeMode('login')} label={t.discovery.backToLogin} />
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
                    <BackControl
                      onClick={() => changeMode('login')}
                      label={t.discovery.backToLogin}
                    />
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
  if (auth.loading || auth.profileLoading) return <LoadingState />;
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

const PROFESSIONAL_ROLE_OPTIONS = ['photographer', 'retoucher', 'art_director'] as const;

function OnboardingForm() {
  const t = useStrings();
  const auth = useAuth();
  const client = useQueryClient();
  const metadata = auth.session?.user.user_metadata;
  const initialName = auth.profile?.displayName ?? String(metadata?.display_name ?? '');
  const initialUsername = auth.profile?.userName ?? String(metadata?.user_name ?? '');
  const metadataValid = profileInputSchema.safeParse({
    displayName: initialName,
    userName: initialUsername,
  }).success;
  const [name, setName] = useState(initialName);
  const [username, setUsername] = useState(initialUsername);
  const [editingIdentity, setEditingIdentity] = useState(!metadataValid);
  const [accountType, setAccountType] = useState<'client' | 'photographer'>('client');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [bio, setBio] = useState('');
  const [selectedGenres, setSelectedGenres] = useState<OwnPhotographer['genres']>([]);
  const [professionalRoles, setProfessionalRoles] = useState<
    ('photographer' | 'retoucher' | 'art_director')[]
  >(['photographer']);
  const [validationError, setValidationError] = useState<string>();
  const profile = useProfileValidation(name, username);
  const section = useRef<HTMLElement>(null);
  const task = useTask(
    async () => {
      if (!profile.data) return;
      const payload =
        accountType === 'photographer'
          ? onboardingInputSchema.parse({
              accountType: 'photographer',
              displayName: profile.data.displayName,
              userName: profile.data.userName,
              city,
              district,
              bio,
              genres: selectedGenres,
              styles: [],
              professionalRoles: professionalRoles.length ? professionalRoles : ['photographer'],
            })
          : onboardingInputSchema.parse({
              accountType: 'client',
              displayName: profile.data.displayName,
              userName: profile.data.userName,
              city,
              interestedGenres: selectedGenres,
            });
      const saved = await post<Profile>('/v1/me/onboarding', payload);
      if (accountType === 'client' && supabase && (city || selectedGenres.length)) {
        await supabase.auth
          .updateUser({
            data: {
              ...(city ? { preferred_city: city } : {}),
              ...(selectedGenres.length ? { interested_genres: selectedGenres } : {}),
            },
          })
          .catch(() => {});
      }
      client.setQueryData(['profile', saved.id], saved);
    },
    {
      onError: (error) => {
        if (error instanceof RequestError && error.reason === 'user_name_taken') {
          setEditingIdentity(true);
          window.requestAnimationFrame(() =>
            section.current
              ?.querySelector<HTMLInputElement>('input[autocomplete="username"]')
              ?.focus(),
          );
        }
      },
    },
  );
  const candidate = editingIdentity
    ? profileInputSchema.shape.userName.safeParse(username).data
    : undefined;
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
  if (auth.loading) return <LoadingState />;
  if (!auth.session) return <Navigate to="/auth" replace />;
  return (
    <section className="onboarding-page narrow-page" ref={section}>
      <p className="eyebrow">FRAMEROOM</p>
      <h1>{t.onboarding}</h1>
      <p className="auth-description">{t.onboardingFlow.subtitle}</p>
      <Form
        onSubmit={() => {
          if (task.isPending || taken) return;
          setValidationError(undefined);
          if (!profile.validate(section.current)) {
            setEditingIdentity(true);
            return task.reset();
          }
          if (accountType === 'photographer') {
            if (!city.trim()) {
              setValidationError(t.onboardingFlow.cityRequired);
              return;
            }
            if (!selectedGenres.length) {
              setValidationError(t.onboardingFlow.genresRequired);
              return;
            }
          }
          task.mutate();
        }}
      >
        <fieldset className="onboarding-roles">
          <legend>{t.onboardingFlow.roleLabel}</legend>
          <div className="onboarding-role-grid">
            <button
              type="button"
              className={`onboarding-role-card${accountType === 'client' ? ' is-selected' : ''}`}
              aria-pressed={accountType === 'client'}
              onClick={() => {
                setAccountType('client');
                setValidationError(undefined);
              }}
            >
              <strong>{t.onboardingFlow.clientTitle}</strong>
              <span>{t.onboardingFlow.clientDescription}</span>
            </button>
            <button
              type="button"
              className={`onboarding-role-card${accountType === 'photographer' ? ' is-selected' : ''}`}
              aria-pressed={accountType === 'photographer'}
              onClick={() => {
                setAccountType('photographer');
                setValidationError(undefined);
              }}
            >
              <strong>{t.onboardingFlow.photographerTitle}</strong>
              <span>{t.onboardingFlow.photographerDescription}</span>
            </button>
          </div>
        </fieldset>

        <div className="onboarding-details">
          <h2>
            {accountType === 'photographer'
              ? t.onboardingFlow.photographerBasicsTitle
              : t.onboardingFlow.clientBasicsTitle}
          </h2>
          {accountType === 'photographer' ? (
            <>
              <div className="two-col">
                <ProvinceSelect value={city} onChange={setCity} required />
                <Field
                  label={t.onboardingFlow.photographerDistrictLabel}
                  value={district}
                  onChange={setDistrict}
                />
              </div>
              <GenreChoices value={selectedGenres} onChange={setSelectedGenres} />
              <fieldset className="genre-choices">
                <legend>{t.onboardingFlow.photographerRolesLabel}</legend>
                <div>
                  {PROFESSIONAL_ROLE_OPTIONS.map((role) => {
                    const checkedRole = professionalRoles.includes(role);
                    return (
                      <label key={role}>
                        <input
                          type="checkbox"
                          checked={checkedRole}
                          onChange={() =>
                            setProfessionalRoles((current) => {
                              if (checkedRole) {
                                return current.length > 1
                                  ? current.filter((item) => item !== role)
                                  : current;
                              }
                              return [...current, role];
                            })
                          }
                        />
                        {t.onboardingFlow.photographerRoles[role]}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <Area
                label={t.onboardingFlow.photographerBioLabel}
                placeholder={t.onboardingFlow.photographerBioPlaceholder}
                value={bio}
                onChange={setBio}
              />
            </>
          ) : (
            <>
              <ProvinceSelect value={city} onChange={setCity} />
              <GenreChoices
                value={selectedGenres}
                onChange={setSelectedGenres}
                label={t.onboardingFlow.clientGenresLabel}
                required={false}
              />
            </>
          )}
        </div>

        {editingIdentity ? (
          <div className="onboarding-identity">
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
          </div>
        ) : (
          <p className="onboarding-identity-summary muted">
            {t.onboardingFlow.identityNote}{' '}
            <strong>
              {name} (@{username})
            </strong>{' '}
            <button type="button" className="text-button" onClick={() => setEditingIdentity(true)}>
              {t.onboardingFlow.changeIdentity}
            </button>
          </p>
        )}

        <Feedback
          error={validationError ? new Error(validationError) : taken ? null : task.error}
        />
        <Action type="submit" disabled={taken} pending={task.isPending}>
          {t.onboardingFlow.finish}
        </Action>
      </Form>
    </section>
  );
}
