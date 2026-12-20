import type { Metadata } from 'next';
import { headers } from 'next/headers';
import AdminAccess from '../../components/AdminAccess';
import Workspace from '../../components/Workspace';
import PreviewBanner from '../../components/PreviewBanner';
import { getAdminAccess } from '../../lib/admin-auth';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin workspace', robots: { index: false, follow: false } };

export default async function AdminPage() {
  const access = await getAdminAccess(new Headers(await headers()));
  if (access.state !== 'unlocked') return <><PreviewBanner admin /><AdminAccess state={access.state} username={access.state === 'setup' || access.state === 'locked' ? access.identity?.email : undefined} /></>;
  return <><PreviewBanner admin /><Workspace expiresAt={access.expiresAt} /></>;
}
