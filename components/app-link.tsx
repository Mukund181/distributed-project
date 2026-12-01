import type { ComponentProps } from 'react';

// Use document navigation while Vinext's RSC link handler fails in this build.
// Native links also cleanly dispose camera tracks when leaving Creator Studio.
export default function AppLink({ children, ...props }: ComponentProps<'a'>) {
  return <a {...props}>{children}</a>;
}
