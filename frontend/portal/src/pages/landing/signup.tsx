import { useMemo, useState, type ReactNode } from 'react';
import { registrationOpen } from '@damp/web-shared';
import { useAuth } from '@damp/web-shared/auth';
import { Modal } from '@damp/web-shared/ui';
import WaitlistForm from '../../components/WaitlistForm';
import { SignupContext, type Signup } from './useSignup';

export function SignupProvider({ children }: { children: ReactNode }) {
  const { register } = useAuth();
  const [formOpen, setFormOpen] = useState(false);
  const closed = !registrationOpen();
  const value = useMemo<Signup>(
    () => ({
      start: () => (closed ? setFormOpen(true) : void register({ returnTo: '/home' })),
      label: (openLabel) => (closed ? 'Join the waitlist' : openLabel),
    }),
    [closed, register],
  );
  return (
    <SignupContext.Provider value={value}>
      {children}
      {closed && (
        <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Join the waitlist">
          <WaitlistForm />
        </Modal>
      )}
    </SignupContext.Provider>
  );
}
