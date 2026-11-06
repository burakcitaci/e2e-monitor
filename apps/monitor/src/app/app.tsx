import React from 'react';
import { SidebarInset, SidebarProvider } from './components/ui/sidebar';
import { Routes, Route, Navigate } from 'react-router';
import { AppSidebar } from './components/layout/AppSidebar';
import { SiteHeader } from './components/layout/SiteHeader';
import { useSidebarState } from './hooks/useSidebarState';
import { ChatFloatingAction } from './features/messaging-chat/components/ChatFloatingAction';
const MessagingResources = React.lazy(
  () => import('./features/messaging-resources'),
);
const MessagingChatPage = React.lazy(() => import('./features/messaging-chat'));
const MessageDetailPage = React.lazy(() => import('./features/message-detail'));
const MessagesPage = React.lazy(() =>
  import('./features/messages').then((module) => ({
    default: module.MessagesPage,
  })),
);
const PoliciesPage = React.lazy(() => import('./features/policies'));
const PolicyDetailPage = React.lazy(() => import('./features/policy-detail'));

export function App() {
  const { isOpen } = useSidebarState();

  return (
    <SidebarProvider
      defaultOpen={isOpen}
      style={
        {
          '--sidebar-width': 'calc(var(--spacing) * 48)',
        } as React.CSSProperties
      }
    >
      <AppSidebar />
      <SidebarInset>
        <SiteHeader />
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pt-(--header-height)">
          <Routes>
            <Route path="/" element={<MessagesPage />} />
            <Route path="/messages/:id" element={<MessageDetailPage />} />
            <Route path="/policies" element={<PoliciesPage />} />
            <Route path="/policies/:id" element={<PolicyDetailPage />} />
            <Route
              path="/messaging-resources"
              element={<MessagingResources />}
            />
            <Route path="/chat" element={<MessagingChatPage />} />
            <Route
              path="/e2e-tests"
              element={<Navigate to="/chat" replace />}
            />
            <Route path="/sqs" element={<Navigate to="/" replace />} />
            <Route
              path="/azure-service-bus"
              element={<Navigate to="/" replace />}
            />
            <Route
              path="*"
              element={
                <div className="p-6">
                  <h1>Page not found</h1>
                  <a href="/">Back to messages</a>
                </div>
              }
            />
          </Routes>
        </div>
        <ChatFloatingAction />
      </SidebarInset>
    </SidebarProvider>
  );
}

export default App;
