import { component$, Slot } from '@qwik.dev/core';

export default component$(() => {
  return (
    <nav aria-label="Server settings" class="hidden lg:flex flex-col sticky self-start top-25 mt-25 max-h-[calc(100dvh-7rem)] overflow-y-auto pl-6 pr-3">
      <div class={{
        'motion-safe:transition-all lum-card lum-bg-gray-900/50 gap-2 p-6 font-futura': true,
      }}>
        <Slot />
      </div>
    </nav>
  );
});

export const MenuCategory = component$(() => {
  return (
    <div class="flex flex-col gap-2">
      <Slot name="name" />
      <div class={{
        'flex flex-col gap-1 flex-wrap': true,
      }}>
        <Slot />
      </div>
    </div>
  );
});

export const MobileMenu = component$(() => {
  return (
    <nav aria-label="Server settings" class="lg:hidden fixed top-18 z-10 inset-x-4 lum-card flex-row gap-1 *:lum-btn *:rounded-lum-1 p-1 overflow-x-auto font-futura backdrop-blur-md">
      <Slot />
    </nav>
  );
});