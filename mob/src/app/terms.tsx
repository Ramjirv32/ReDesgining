import React from 'react';

import { LegalScreen } from '../components/ui/LegalScreen';
import { TERMS_SECTIONS } from '../data/misc';

export default function TermsScreen() {
  return <LegalScreen title="Terms of service" updated="Feb 22, 2026" sections={TERMS_SECTIONS} />;
}
