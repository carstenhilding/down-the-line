import { redirect } from 'next/navigation';
import validateLang from '@/lib/lang';
import { fetchUserAccessLevel } from '@/lib/server/userAccess';
import { fetchSecureTranslations } from '@/i18n/getSecurePageTranslations';
import ClubAdminClient from './ClubAdminClient';

export default async function ClubAdminPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang: rawLang } = await params;
  const lang = validateLang(rawLang);

  const user = await fetchUserAccessLevel();
  if (!user) {
    redirect(`/${lang}/login`);
  }

  const dict = await fetchSecureTranslations(lang);

  return <ClubAdminClient lang={lang} dict={dict} />;
}