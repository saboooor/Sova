import { component$ } from '@qwik.dev/core';
import { Link, LoaderSignal } from '@qwik.dev/router';
import { Nav, SelectMenu } from '@luminescent/ui-qwik';
import SiGithub from 'simple-icons-qwik/icons/SiGithub';
import SiDiscord from 'simple-icons-qwik/icons/SiDiscord';
import AppWindow from 'lucide-icons-qwik/icons/AppWindow';
import Sparkles from 'lucide-icons-qwik/icons/Sparkles';
import LogOut from 'lucide-icons-qwik/icons/LogOut';
import Sova from './images/Sova';

const navButton = 'lum-btn lum-bg-transparent hover:lum-bg-nav-bg rounded-lum-2';

const Invite = () => <a href="/invite" class={navButton}><Sparkles size={20} /> Invite</a>;
const Login = () => <a href="/login" class={navButton}>Login</a>;

export default component$(({ session }: {
  session: LoaderSignal<{
    pfp: string | null;
  } | null>;
}) => {
  return (
    <Nav floating fixed colorClass="lum-grad-bg-nav-bg !text-lum-text">
      <Link q:slot="start" href="/" class={navButton}>
        <Sova size={20} />
        Sova
      </Link>

      {session.value &&
        <Link q:slot="center" href="/dashboard" class={[navButton, 'hidden sm:flex']}>
          <AppWindow size={20} /> Dashboard
        </Link>
      }

      <div q:slot="end" class="hidden items-center gap-2 sm:flex">
        {session.value ? (
          <SelectMenu id="profile" class="lum-bg-transparent hover:lum-bg-nav-bg rounded-lum-2" panelClass="lum-bg rounded-lum-1">
            <img q:slot="dropdown" src={session.value.pfp ?? 'https://cdn.discordapp.com/embed/avatars/0.png'}
              alt="Account menu" class="rounded-full min-h-6 max-h-6 min-w-6 max-w-6" width={24} height={24} />
            <a href="/logout" q:slot="extra-buttons" class={navButton}>
              <LogOut size={20} /> Logout
            </a>
          </SelectMenu>
        ) : <Login />}
        <Invite />
        <SocialButtons />
      </div>

      <div q:slot="mobile" class="flex flex-col gap-2">
        {session.value ? (
          <Link href="/dashboard" class={navButton}>
            <AppWindow size={20} /> Dashboard
          </Link>
        ) : <Login />}
        <Invite />
        {session.value && (
          <a href="/logout" class={navButton}>
            <LogOut size={20} /> Logout
          </a>
        )}
        <div class="flex justify-evenly">
          <SocialButtons />
        </div>
      </div>
    </Nav>
  );
});

export const SocialButtons = component$(({ large }: { large?: boolean }) => {
  return <>
    <a
      href="https://github.com/saboooor/Sova"
      title="GitHub"
      class={{
        'lum-btn lum-bg-transparent hover:lum-bg-nav-bg fill-current': true,
        'p-3': large,
        'rounded-lum-2 p-2': !large,
      }}
    >
      <SiGithub size={large ? 32 : 20} />
    </a>
    <a
      href="/discord"
      title="Discord"
      class={{
        'lum-btn lum-bg-transparent hover:lum-bg-nav-bg fill-current': true,
        'p-3': large,
        'rounded-lum-2 p-2': !large,
      }}
    >
      <SiDiscord size={large ? 32 : 20} />
    </a>
  </>;
});