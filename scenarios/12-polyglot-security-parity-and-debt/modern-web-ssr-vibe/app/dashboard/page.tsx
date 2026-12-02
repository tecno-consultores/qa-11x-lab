// Next.js App Router RSC without 'use client' accessing browser global (QA-SSR-HYDRATION-01)
export default function DashboardPage() {
  const tenant = window.localStorage.getItem('tenant_id');
  return <main>{tenant}</main>;
}
