import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageState } from '../common/Page';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { apiClient } from '../../lib/api-client';
import { MonitorAccessContext } from '../../lib/monitor-access';

const sessionKey = ['monitor-access'] as const;

export function MonitorAccess({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const { data, error, refetch } = useQuery({
    queryKey: sessionKey,
    queryFn: () => apiClient.getMonitorSession(),
    retry: false,
  });
  const [token, setToken] = useState('');
  const [signInError, setSignInError] = useState('');
  const [pending, setPending] = useState(false);

  function signOut() {
    apiClient.setAccessToken('');
    setToken('');
    client.setQueryData(sessionKey, { shared: true, role: null });
    client.removeQueries({
      predicate: (query) => query.queryKey[0] !== sessionKey[0],
    });
    client.getMutationCache().clear();
  }

  useEffect(() => {
    apiClient.onUnauthorized = () => {
      void refetch();
    };
    return () => {
      apiClient.onUnauthorized = undefined;
    };
  }, [refetch]);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setSignInError('');
    try {
      const session = await apiClient.getMonitorSession(token.trim());
      if (!session.role) {
        setSignInError('Enter a valid monitor access token.');
        return;
      }
      apiClient.setAccessToken(token.trim());
      client.removeQueries({
        predicate: (query) => query.queryKey[0] !== sessionKey[0],
      });
      client.getMutationCache().clear();
      setToken('');
      client.setQueryData(sessionKey, session);
    } catch (error) {
      setSignInError(
        error instanceof Error ? error.message : 'Could not sign in.',
      );
    } finally {
      setPending(false);
    }
  }

  if (data?.role)
    return (
      <MonitorAccessContext.Provider
        value={{
          canManage: data.role === 'admin',
          signOut: data.shared ? signOut : undefined,
        }}
      >
        {children}
      </MonitorAccessContext.Provider>
    );

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-6">
      {data ? (
        <form
          onSubmit={signIn}
          className="space-y-4 rounded-lg border bg-card p-6"
        >
          <h1 className="text-xl font-semibold">Sign in to E2E Monitor</h1>
          <label className="block space-y-2 text-sm">
            <span>Access token</span>
            <Input
              type="password"
              autoComplete="current-password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              required
            />
          </label>
          {signInError && (
            <p className="text-sm text-destructive" role="alert">
              {signInError}
            </p>
          )}
          <Button type="submit" disabled={pending || !token.trim()}>
            {pending ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      ) : (
        <PageState
          title={
            error
              ? 'Could not connect to the monitor'
              : 'Connecting to the monitor…'
          }
          description={error?.message}
          retry={error ? () => void refetch() : undefined}
        />
      )}
    </main>
  );
}
