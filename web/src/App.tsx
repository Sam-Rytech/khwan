import {useEffect} from 'react';
import {OrderRail} from './components/OrderRail';
import {Closing, Gram, Header, Hero, Ordering, Problem, Safety, Staff} from './components/Sections';
import {Tickets} from './components/Tickets';
import {useReducedMotion} from './hooks/useReducedMotion';
import {startScroll} from './lib/scroll';

export default function App() {
  const reduced = useReducedMotion();
  useEffect(() => startScroll(reduced), [reduced]);

  return (
    <>
      <Header />
      <main>
        <Hero />
        <OrderRail />
        <Problem />
        <Ordering />
        <Tickets />
        <Gram />
        <Staff />
        <Safety />
      </main>
      <Closing />
    </>
  );
}
