import { useRef } from 'react';
import { PageHero } from '../components/PageHero';
import { LEGAL } from '../config/legal';
import { EMERGENCY_DISCLAIMER, playLive, site } from '../config/site';
import { useMotion } from '../motion/kinetic';

const ext = { target: '_blank', rel: 'noopener noreferrer', className: 'text-link' } as const;

// Licences as declared by the installed packages.
const LIBRARIES = [
  { name: 'React and React DOM', licence: 'MIT', url: 'https://github.com/facebook/react' },
  { name: 'three.js', licence: 'MIT', url: 'https://github.com/mrdoob/three.js' },
  { name: 'GSAP', licence: 'GSAP Standard “no charge” licence', url: 'https://gsap.com/standard-license' },
  { name: 'esbuild (build tool)', licence: 'MIT', url: 'https://github.com/evanw/esbuild' },
  { name: 'TypeScript (build tool)', licence: 'Apache 2.0', url: 'https://github.com/microsoft/TypeScript' },
];

// Only confirmed details are shown. Missing ones are listed in src/config/legal.ts, never on the page.
const OWNER = LEGAL.filter((l) => l.value);
const copyrightOwner = LEGAL.find((l) => l.label === 'Copyright owner')?.value;

export default function Legal() {
  const ref = useRef<HTMLDivElement>(null);
  useMotion(ref);
  return (
    <div className="page" ref={ref}>
      <PageHero kicker="Legal" title="Legal & credits" icon="scale" lede={`App status, third-party credits and licences for the ${site.name} website.`} />
      <section className="section">
        <div className="container legal-body" data-depth-panels>
          {OWNER.length > 0 && (
            <article className="legal-block glass">
              <h2 className="h3">Owner details</h2>
              <dl className="legal-dl">
                {OWNER.map((l) => (
                  <div key={l.label}>
                    <dt>{l.label}</dt>
                    <dd>{l.value}</dd>
                  </div>
                ))}
              </dl>
            </article>
          )}
          <article className="legal-block glass">
            <h2 className="h3">App status</h2>
            <p>
              {playLive ? 'The Android app is on Google Play. ' : `${site.name} is in development and is not public on Google Play yet. `}
              No stations or hosts are listed on this website, nothing can be booked or paid for here, and all app screens, maps, locations and sample data are illustrations.
            </p>
            <p>{EMERGENCY_DISCLAIMER}</p>
            <p>
              Read the <a className="text-link" href={`${site.base}terms.html`}>Terms of Use</a>, the <a className="text-link" href={`${site.base}privacy.html`}>Privacy Policy</a> and{' '}
              <a className="text-link" href={`${site.base}delete-account.html`}>how to delete your data</a>.
            </p>
          </article>
          <article className="legal-block glass">
            <h2 className="h3">Logo and brand</h2>
            <p>The {site.name} name, logo and app icon are used on this website as brand assets of {site.name}.</p>
            <p>Google Play is a trademark of Google LLC. App Store is a trademark of Apple Inc.</p>
          </article>
          <article className="legal-block glass">
            <h2 className="h3">Image and 3D model credits</h2>
            <p>
              “Car Concept” © 2024 Darmstadt Graphics Group GmbH (artist Eric Chadwick), based on a CC0 model by Unity Fan, used under{' '}
              <a href="https://creativecommons.org/licenses/by/4.0/" {...ext}>
                Creative Commons Attribution 4.0 (CC BY 4.0)
              </a>
              . Logos removed; materials and parts modified for this website.
            </p>
          </article>
          <article className="legal-block glass">
            <h2 className="h3">Original artwork</h2>
            <p>The charger, scooter, charging connector, cable, city and charging-network graphics and all animations are original work made for {site.name}.</p>
            <p>The intro film “Home Plug” is original 3D CGI: the residential neighbourhood, houses, trees, wall-mounted home charger, connector, map, app screens, animation and sound design were made for {site.name}. It includes the “Car Concept” model credited above. The battery levels, distances, places, slots and booking shown in it are an illustrative concept demo, not live data.</p>
          </article>
          <article className="legal-block glass">
            <h2 className="h3">Font and icon credits</h2>
            <p>
              Icons:{' '}
              <a href="https://lucide.dev/license" {...ext}>
                Lucide
              </a>{' '}
              (ISC licence). Fonts: Manrope and Instrument Sans, under the{' '}
              <a href="https://openfontlicense.org/" {...ext}>
                SIL Open Font License 1.1
              </a>
              .
            </p>
          </article>
          <article className="legal-block glass">
            <h2 className="h3">Open-source libraries</h2>
            <ul>
              {LIBRARIES.map((l) => (
                <li key={l.name}>
                  <a href={l.url} {...ext}>
                    {l.name}
                  </a>
                  : {l.licence}
                </li>
              ))}
            </ul>
          </article>
          <p className="muted small">
            © {new Date().getFullYear()} {site.name}. All rights reserved for original content.{copyrightOwner && ` Copyright owner: ${copyrightOwner}.`}
          </p>
        </div>
      </section>
    </div>
  );
}
