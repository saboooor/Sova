import { component$ } from '@qwik.dev/core';
import { Link, LoaderSignal } from '@qwik.dev/router';
import { Nav, Dropdown } from '@luminescent/ui-qwik';
import SiGithub from 'simple-icons-qwik/icons/SiGithub';
import SiDiscord from 'simple-icons-qwik/icons/SiDiscord';
import AppWindow from 'lucide-icons-qwik/icons/AppWindow';
import Sparkles from 'lucide-icons-qwik/icons/Sparkles';
import LogOut from 'lucide-icons-qwik/icons/LogOut';
import Menu from 'lucide-icons-qwik/icons/Menu';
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
    <Nav floating fixed nohamburger colorClass="lum-grad-bg-nav-bg !text-lum-text" mobileNavProps={{ hidden: true, class: 'hidden!' }}>
      <Link q:slot="start" href="/" class={navButton}>
        <Sova size={20} />
        Sova
      </Link>

      {session.value &&
        <Link q:slot="center" href="/dashboard" class={[navButton, 'hidden sm:flex']}>
          <AppWindow size={20} /> Dashboard
        </Link>
      }

      <div q:slot="end" onFocusOut$={(event, group) => {
        // Tab can move to a form control underneath the dropdown without a dismissing click.
        if (event.relatedTarget instanceof Node && !group.contains(event.relatedTarget)) {
          group.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.click();
        }
      }}>
        <div class="hidden items-center gap-2 sm:flex">
          {session.value ? (
            <Dropdown id="profile" class="lum-bg-transparent hover:lum-bg-nav-bg rounded-lum-2" panelProps={{ class: 'lum-bg rounded-lum-1' }}>
              <img q:slot="dropdown" src={session.value.pfp ?? 'https://cdn.discordapp.com/embed/avatars/0.png'}
                alt="Account menu" class="rounded-full min-h-6 max-h-6 min-w-6 max-w-6" width={24} height={24} />
              <a href="/logout" class={navButton}>
                <LogOut size={20} /> Logout
              </a>
            </Dropdown>
          ) : <Login />}
          <Invite />
          <SocialButtons />
        </div>

        <Dropdown title="Navigation Menu" aria-label="Navigation Menu" aria-haspopup={false} noChevron align="right"
          class="lum-bg-transparent rounded-lum-2 p-2" outerProps={{ class: 'sm:hidden' }}
          panelProps={{ class: 'w-[calc(100vw-3rem)] max-h-[calc(100dvh-5rem)]! gap-2 p-2! lum-bg-gray-950/95 rounded-lum' }}>
          <Menu q:slot="dropdown" size={24} />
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
        </Dropdown>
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