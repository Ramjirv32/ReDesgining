import React from 'react';

import { LegalScreen } from '../components/ui/LegalScreen';
import { PRIVACY_SECTIONS } from '../data/misc';

export default function PrivacyScreen() {
  return <LegalScreen title="Privacy policy" updated="Feb 22, 2026" sections={PRIVACY_SECTIONS} />;
}
