import { use } from 'react';
import SuperAdminClient from './SuperAdminClient';

export default function SuperAdminPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = use(params);

  return <SuperAdminClient lang={lang} />;
}