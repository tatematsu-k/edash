import { signIn } from '@/auth';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'ログイン — edash' };

export default function LoginPage() {
  const bypass = process.env.AUTH_DEV_BYPASS === 'true';
  const oneLoginConfigured = !!process.env.AUTH_ONELOGIN_ISSUER;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6">
      <div className="w-full rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">edash</h1>
        <p className="mt-2 text-sm text-slate-500">
          社内アカウント（OneLogin）でログインしてください。
        </p>

        {bypass ? (
          <p className="mt-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-700">
            開発バイパスが有効です。<a className="underline" href="/">ダッシュボードへ</a>
          </p>
        ) : oneLoginConfigured ? (
          <form
            className="mt-6"
            action={async () => {
              'use server';
              await signIn('onelogin', { redirectTo: '/' });
            }}
          >
            <button
              type="submit"
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              OneLogin でサインイン
            </button>
          </form>
        ) : (
          <p className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            OneLogin が未設定です。`.env` に AUTH_ONELOGIN_* を設定するか、開発時は
            AUTH_DEV_BYPASS=true を設定してください。
          </p>
        )}
      </div>
    </main>
  );
}
