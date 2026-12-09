import { DashboardHeader } from './dashboard-header';
import { SessionProvider } from '@/components/session-provider';

export default function DashboardLayout({ children }: LayoutProps<'/dashboard'>) {
  return (
    <SessionProvider>
      <div className="flex min-h-full flex-1 flex-col">
        <DashboardHeader />
        <main className="flex flex-1 flex-col">{children}</main>
      </div>
    </SessionProvider>
  );
}
