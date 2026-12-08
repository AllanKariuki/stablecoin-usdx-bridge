import { createContext, useContext } from 'react';

export interface Signup {
  /** The landing's sign-up buttons: Keycloak registration when open, the waitlist form when closed. */
  start: () => void;
  label: (openLabel: string) => string;
}

export const SignupContext = createContext<Signup>({ start: () => undefined, label: (l) => l });

export const useSignup = () => useContext(SignupContext);
