import {createContext,useContext} from 'react';
import {decideRoute,type Availability} from './availability';
import type {Data} from './types';

export const AvailabilityContext = createContext<{availability:Availability;data:Data|null}|null>(null);

export function useAvailability() {
  const context = useContext(AvailabilityContext);
  if (!context) throw Error('Availability context is missing');
  return context.availability;
}

export function useDestination(to: string) {
  const context = useContext(AvailabilityContext);
  return !context || decideRoute(to,context.availability,context.data) === 'allowed';
}
