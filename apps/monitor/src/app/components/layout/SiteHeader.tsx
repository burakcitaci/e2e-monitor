import { useLocation } from 'react-router';
import { Separator } from '../ui/separator';
import { SidebarTrigger } from '../ui/sidebar';
import { ModeToggle } from '../common/mode-toggle';
import { pageTitle } from '../../lib/navigation';
import { useMonitorAccess } from '../../lib/monitor-access';
import { Button } from '../ui/button';
import { PolicyNotifications } from '../../features/policies/components/PolicyNotifications';

export function SiteHeader() {
  const { pathname } = useLocation();
  const title = pageTitle(pathname);
  const { signOut } = useMonitorAccess();
  return (
    <header className="fixed inset-x-0 top-0 z-40 flex h-(--header-height) items-center border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/75 md:left-(--sidebar-width) md:peer-data-[state=collapsed]:left-(--sidebar-width-icon)">
      <div className="flex w-full items-center px-4 lg:px-6">
        <div className="flex items-center gap-2">
          <SidebarTrigger className="-ml-1" />
          <Separator
            orientation="vertical"
            className="mx-2 data-[orientation=vertical]:h-4"
          />
          <div className="text-lg font-default flex items-center gap-2 font-medium">
            {title}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <PolicyNotifications />
          {signOut && (
            <Button size="sm" variant="ghost" onClick={signOut}>
              Sign out
            </Button>
          )}
          <ModeToggle />
        </div>
      </div>
    </header>
  );
}
