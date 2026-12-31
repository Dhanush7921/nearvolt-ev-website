import { useRef } from 'react';
import { useMotion } from '../motion/kinetic';
import { Benefits } from '../sections/home/Benefits';
import { Cinema } from '../sections/home/Cinema';
import { Features } from '../sections/home/Features';
import { FindCharging } from '../sections/home/FindCharging';
import { Pricing } from '../sections/home/Pricing';
import { StoreSection } from '../sections/home/StoreSection';
import { TrustSection } from '../sections/home/TrustSection';

export function Home() {
  const ref = useRef<HTMLDivElement>(null);
  useMotion(ref);
  return (
    <div className="page page-home" ref={ref}>
      <Cinema />
      <FindCharging />
      <Pricing />
      <Features />
      <Benefits />
      <TrustSection />
      <StoreSection />
    </div>
  );
}
