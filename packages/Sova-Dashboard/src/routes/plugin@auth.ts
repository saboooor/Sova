
import { routeLoader$ } from '@qwik.dev/router';
import { getSessionFn } from '~/utils/auth';

// wrappers to use in server/client components
export const useSession = routeLoader$(async (requestEvent) => {
  const session = await getSessionFn(requestEvent);
  const { pathname } = requestEvent.url;
  if (!session && (pathname === '/dashboard' || pathname.startsWith('/dashboard/'))) {
    throw requestEvent.redirect(302, '/login');
  }
  return session ? { pfp: session.pfp } : null;
});
