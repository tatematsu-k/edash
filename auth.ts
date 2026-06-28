import NextAuth from 'next-auth';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { members } from '@/db/schema';
import { resolveRole, type Role } from '@/lib/auth/roles';

/**
 * 認証=OneLogin(OIDC) / 認可(role)=アプリDB(members.role)。
 *
 * - 社内IDP(OneLogin)でログインできる人＝アクセス可。
 * - role はログイン時に email→members を引いて解決し JWT に載せる。
 * - 初回管理者は EDASH_BOOTSTRAP_ADMIN_EMAIL で1名指定（初回ログインでadmin化）。
 */

const oneLoginIssuer = process.env.AUTH_ONELOGIN_ISSUER;

// OneLogin が設定されている場合のみプロバイダを有効化（dev bypass時は未設定でも起動できるように）。
const providers = oneLoginIssuer
  ? [
      {
        id: 'onelogin',
        name: 'OneLogin',
        type: 'oidc' as const,
        issuer: oneLoginIssuer,
        clientId: process.env.AUTH_ONELOGIN_CLIENT_ID,
        clientSecret: process.env.AUTH_ONELOGIN_CLIENT_SECRET,
      },
    ]
  : [];

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: 'jwt' },
  providers,
  pages: { signIn: '/login' },
  callbacks: {
    async jwt({ token, profile }) {
      // 初回ログイン時(profileあり)に role と GitHub login を解決して載せる。
      if (profile?.email) {
        const email = profile.email;
        const bootstrapEmail = process.env.EDASH_BOOTSTRAP_ADMIN_EMAIL;

        const existing = await db
          .select({ role: members.role, login: members.login })
          .from(members)
          .where(eq(members.email, email))
          .limit(1);

        const role: Role = resolveRole({
          email,
          memberRole: existing[0]?.role ?? null,
          bootstrapEmail,
        });

        // bootstrap管理者で members 未登録/未昇格なら role を反映（emailで紐付く行があれば更新）。
        if (existing[0] && existing[0].role !== role) {
          await db.update(members).set({ role }).where(eq(members.email, email));
        }

        token.role = role;
        token.login = existing[0]?.login ?? null;
        token.email = email;
      }
      return token;
    },
    async session({ session, token }) {
      session.user.role = (token.role as Role) ?? 'member';
      session.user.login = (token.login as string | null) ?? null;
      if (token.email) session.user.email = token.email as string;
      return session;
    },
  },
});
