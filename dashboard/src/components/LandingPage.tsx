import React, { useState, useEffect } from 'react';
import { FrantLandingPage } from './FrantLandingPage';
import { DiazLabLandingPage } from './DiazLabLandingPage';
import { MobileFrantLanding } from '../mobile/views/landing/MobileFrantLanding';
import { MobileDiazLabLanding } from '../mobile/views/landing/MobileDiazLabLanding';

interface LandingPageProps {
  onLoginClick: () => void;
  onOpenLearnClick?: () => void;
  forcedSite?: 'frant' | 'diazlab';
}

export const LandingPage: React.FC<LandingPageProps> = ({ onLoginClick, onOpenLearnClick, forcedSite }) => {
  const [site, setSite] = useState<'frant' | 'diazlab'>(() => {
    if (forcedSite) return forcedSite;
    const host = window.location.hostname.toLowerCase();
    const path = window.location.pathname.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    const siteParam = params.get('site');

    if (siteParam === 'diazlab' || path === '/diazlab' || host === 'diazlab.online' || host === 'www.diazlab.online') {
      return 'diazlab';
    }
    return 'frant';
  });

  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (site === 'diazlab') {
    if (isMobile) {
      return (
        <MobileDiazLabLanding
          onLoginClick={onLoginClick}
          onGoToFrant={() => setSite('frant')}
        />
      );
    }
    return (
      <DiazLabLandingPage
        onLoginClick={onLoginClick}
        onGoToFrant={() => setSite('frant')}
      />
    );
  }

  if (isMobile) {
    return (
      <MobileFrantLanding
        onLoginClick={onLoginClick}
        onOpenLearnClick={onOpenLearnClick}
        onGoToDiazLab={() => setSite('diazlab')}
      />
    );
  }

  return (
    <FrantLandingPage
      onLoginClick={onLoginClick}
      onOpenLearnClick={onOpenLearnClick}
      onGoToDiazLab={() => setSite('diazlab')}
    />
  );
};
