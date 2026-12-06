import { createContext, useContext } from 'react';

export const MonitorAccessContext = createContext({
  canManage: true,
  signOut: undefined as (() => void) | undefined,
});

export const useMonitorAccess = () => useContext(MonitorAccessContext);
